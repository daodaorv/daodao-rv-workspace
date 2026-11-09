import type { PrismaClient } from '@prisma/client'
import { createBusinessHttpError } from '../lib/http-error.js'
import { matchesMediaObjectKey } from '../lib/media-key.js'
import { createOssClient, resolveOssConfig } from './oss-config-service.js'
import { readOssAssetContent } from './media-asset-service.js'
import { getSystemSettingPayload } from './system-settings-service.js'
import { resolveRolePermissions } from './system-role-service.js'

const MAX_IMAGE_BYTES = 2 * 1024 * 1024
const OCR_TTL_MS = 15 * 60 * 1000
const permittedLicenseRequirements: Record<string, readonly string[]> = {
  A1: ['A1', 'B1', 'B2', 'C1', 'C2'],
  A2: ['A2', 'B1', 'B2', 'C1', 'C2', 'C6'],
  B1: ['B1', 'C1', 'C2'],
  B2: ['B2', 'C1', 'C2'],
  C1: ['C1', 'C2'],
  C2: ['C2'],
  C6: ['C6']
}
let tokenCache: { appId: string; token: string; expiresAt: number } | null = null

export function maskLicenseNo(value: string) {
  return value.length <= 6 ? '******' : `${value.slice(0, 3)}******${value.slice(-3)}`
}

export function parseDriverLicenseValidTo(value: string) {
  const normalized = value.trim()
  if (!normalized) throw createBusinessHttpError(422, '微信未识别出驾驶证有效期，请重新拍摄清晰正面')
  // 数据库存储的是日期；9999-12-31 专用于表示微信识别的“长期”，不得解释为实际到期日。
  // 微信偶尔把紧邻有效期的短数字串合并到“长期”后面；仅接受已观察到的 1–3 位尾随数字。
  if (/^长期(?:有效)?\d{0,3}$/.test(normalized)) return new Date('9999-12-31T15:59:59.000Z')

  const parts = normalized.match(/\d{4}(?:[-./年])\d{1,2}(?:[-./月])\d{1,2}日?|\d{8}/g) ?? []
  const separatorsOnly = normalized.replace(/\d{4}(?:[-./年])\d{1,2}(?:[-./月])\d{1,2}日?|\d{8}/g, '').replace(/[\s~～至到—–-]/g, '') === ''
  if (!separatorsOnly || parts.length < 1 || parts.length > 2) throw createBusinessHttpError(422, '微信返回的驾驶证有效期格式无法解析，请联系管理员')
  const digits = parts[parts.length - 1].replace(/[^0-9]/g, '')
  if (!/^\d{8}$/.test(digits)) throw createBusinessHttpError(422, '微信返回的驾驶证有效期格式无法解析，请联系管理员')
  const year = Number(digits.slice(0, 4))
  const month = Number(digits.slice(4, 6))
  const day = Number(digits.slice(6, 8))
  const date = new Date(Date.UTC(year, month - 1, day, 15, 59, 59))
  if (date.getUTCFullYear() !== year || date.getUTCMonth() + 1 !== month || date.getUTCDate() !== day) throw createBusinessHttpError(422, '微信返回的驾驶证有效期日期无效，请联系管理员')
  return date
}

async function notifyOcrAdmins(db: PrismaClient, errorType: string) {
  const admins = await db.account.findMany({ where: { userType: 'pc_admin', status: 'active' }, select: { id: true, roles: true } })
  for (const admin of admins) {
    const permissions = await resolveRolePermissions(db, admin.roles)
    if (!permissions.includes('system.settings.manage')) continue
    const recentlyNotified = await db.notificationMessage.findFirst({ where: { recipientAccountId: admin.id, type: 'driver_license_ocr_alert', createdAt: { gte: new Date(Date.now() - 30 * 60 * 1000) } } })
    if (recentlyNotified) continue
    await db.notificationMessage.create({ data: { recipientAccountId: admin.id, type: 'driver_license_ocr_alert', channel: 'in_app', title: '驾驶证识别服务异常', content: errorType === 'quota' ? '微信驾驶证 OCR 额度已耗尽，请检查接口额度' : '微信驾驶证 OCR 暂不可用，请检查服务配置', status: 'sent', sentAt: new Date(), metadata: { errorType } } })
  }
}

async function getWechatToken(db: PrismaClient) {
  const { config } = await getSystemSettingPayload(db, 'wechat')
  const appId = config.appId?.trim()
  const secret = config.appSecret?.trim()
  if (!appId || !secret) throw createBusinessHttpError(503, '微信 OCR 尚未配置，请联系管理员')
  if (tokenCache?.appId === appId && tokenCache.expiresAt > Date.now() + 60_000) return tokenCache.token
  const response = await fetch(`https://api.weixin.qq.com/cgi-bin/token?grant_type=client_credential&appid=${encodeURIComponent(appId)}&secret=${encodeURIComponent(secret)}`, { signal: AbortSignal.timeout(8_000) })
  const payload = await response.json() as { access_token?: string; expires_in?: number }
  if (!response.ok || !payload.access_token) throw createBusinessHttpError(503, '微信 OCR 暂不可用，请稍后重试')
  tokenCache = { appId, token: payload.access_token, expiresAt: Date.now() + Math.max(60, payload.expires_in ?? 7200) * 1000 }
  return payload.access_token
}

export async function recognizeDriverLicense(db: PrismaClient, accountId: string, frontAssetId: string, backAssetId: string) {
  const oss = await resolveOssConfig(db)
  const client = createOssClient(oss)
  if (!client) throw createBusinessHttpError(503, '证件图片服务暂不可用')
  const assets = await db.fileAsset.findMany({ where: { id: { in: [frontAssetId, backAssetId] } }, include: { uploadSession: true } })
  if (frontAssetId === backAssetId || assets.length !== 2) throw createBusinessHttpError(400, '请分别上传驾驶证正反面')
  for (const asset of assets) {
    const ownedKey = matchesMediaObjectKey(asset.objectKey ?? '', { domain: 'users', entityId: accountId, purpose: 'driver-license', visibility: 'private' }, oss.pathPrefix)
    const session = asset.uploadSession
    const draftPrefix = [oss.pathPrefix, 'private', 'draft', session?.id, 'driver-license'].filter(Boolean).join('/') + '/'
    const ownedDraft = session?.createdBy === accountId && session.purpose === 'driver-license' && session.visibility === 'private' && session.expiresAt > new Date() && asset.objectKey?.startsWith(draftPrefix)
    if (asset.uploadedBy !== accountId || asset.storageProvider !== 'oss' || !asset.objectKey || !['image/jpeg', 'image/png'].includes(asset.mimeType) || asset.size <= 0 || asset.size >= MAX_IMAGE_BYTES || (!ownedKey && !ownedDraft)) throw createBusinessHttpError(400, '驾驶证照片无效，请重新上传小于 2MB 的 JPG 或 PNG 图片')
  }
  const front = assets.find(asset => asset.id === frontAssetId)!
  const image = await readOssAssetContent({ objectKey: front.objectKey!, storage: { get: async key => client.get(key) } })
  if (image.length >= MAX_IMAGE_BYTES) throw createBusinessHttpError(400, '驾驶证照片需小于 2MB')
  let result: { errcode?: number; errmsg?: string; id_num?: string; name?: string; car_class?: string; valid_to?: string }
  try {
    const token = await getWechatToken(db)
    const form = new FormData()
    form.append('img', new Blob([Uint8Array.from(image)], { type: front.mimeType }), 'license.jpg')
    const response = await fetch(`https://api.weixin.qq.com/cv/ocr/drivinglicense?access_token=${encodeURIComponent(token)}`, { method: 'POST', body: form, signal: AbortSignal.timeout(10_000) })
    result = await response.json() as typeof result
    if (!response.ok || result.errcode) {
      const quota = [45009, 45011].includes(result.errcode ?? 0)
      const unavailable = quota || response.status >= 500 || [40001, 40013, 41001, 42001, 48001].includes(result.errcode ?? 0)
      if (unavailable) await notifyOcrAdmins(db, quota ? 'quota' : 'upstream')
      throw createBusinessHttpError(unavailable ? 503 : 422, quota ? '驾驶证识别额度暂不可用，请稍后重试' : unavailable ? '驾驶证识别服务暂不可用，请稍后重试' : '驾驶证识别失败，请重拍')
    }
  } catch (error) {
    if (error instanceof Error && 'statusCode' in error) {
      if (Number((error as { statusCode: number }).statusCode) === 503) await notifyOcrAdmins(db, 'upstream')
      throw error
    }
    await notifyOcrAdmins(db, 'upstream')
    throw createBusinessHttpError(503, '驾驶证识别服务暂不可用，请稍后重试')
  }
  const licenseNo = result.id_num?.trim() ?? ''
  const name = result.name?.trim() ?? ''
  const carClass = result.car_class?.trim().toUpperCase() ?? ''
  if (!/^[0-9A-Z]{6,20}$/.test(licenseNo) || !name || !/^[A-Z][0-9]?$/.test(carClass)) throw createBusinessHttpError(422, '驾驶证关键资料无法识别，请重拍')
  let validTo: Date
  try {
    validTo = parseDriverLicenseValidTo(result.valid_to ?? '')
  } catch (error) {
    // 只记录格式形态，绝不记录证件号码、姓名或 OCR 原文。
    console.warn('微信驾驶证 OCR 有效期字段无法解析', { present: Boolean(result.valid_to), length: result.valid_to?.length ?? 0, longTerm: /长期/.test(result.valid_to ?? '') })
    throw error
  }
  if (validTo <= new Date()) throw createBusinessHttpError(422, '驾驶证已过有效期，请更换证件')
  await db.driverLicenseOcrSession.deleteMany({ where: { expiresAt: { lt: new Date() } } })
  const session = await db.driverLicenseOcrSession.create({ data: { accountId, frontAssetId, backAssetId, licenseNo, name, carClass, validTo, expiresAt: new Date(Date.now() + OCR_TTL_MS) } })
  return { ocrToken: session.id, name, maskedNumber: maskLicenseNo(licenseNo), carClass, validTo: validTo.getUTCFullYear() === 9999 ? '长期' : validTo.toISOString().slice(0, 10) }
}

export async function requireDriverLicenseOcr(db: PrismaClient, input: { accountId: string; ocrToken: string; renterName: string; returnTime: Date; parameters: unknown }) {
  const session = await db.driverLicenseOcrSession.findFirst({ where: { id: input.ocrToken, accountId: input.accountId, expiresAt: { gt: new Date() } } })
  if (!session) throw createBusinessHttpError(422, '驾驶证识别已过期，请重新拍照识别')
  validateDriverLicenseEligibility({ name: session.name, carClass: session.carClass, validTo: session.validTo }, input)
  return session
}

export function validateDriverLicenseEligibility(license: { name: string; carClass: string; validTo: Date }, input: { renterName: string; returnTime: Date; parameters: unknown }) {
  if (license.name.replace(/\s/g, '') !== input.renterName.replace(/\s/g, '')) throw createBusinessHttpError(422, '租车人姓名与驾驶证不一致，请核对或重拍')
  if (license.validTo < input.returnTime) throw createBusinessHttpError(422, '驾驶证有效期不足以覆盖租期，请更换证件')
  const params = input.parameters && typeof input.parameters === 'object' && !Array.isArray(input.parameters) ? input.parameters as { licenseTypes?: unknown } : {}
  const required = Array.isArray(params.licenseTypes) ? params.licenseTypes.filter((item): item is string => typeof item === 'string') : []
  if (!required.length) throw createBusinessHttpError(422, '车辆准驾要求尚未配置，请联系管理员')
  const permitted = permittedLicenseRequirements[license.carClass]
  if (!permitted || !required.some(item => permitted.includes(item))) throw createBusinessHttpError(422, '驾驶证准驾车型不符合车辆要求，请更换车辆')
}
