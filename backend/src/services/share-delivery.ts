import { hostingAllowsNewRental } from './hosting-rental-admission.js'
import { createHash, randomBytes, randomUUID } from 'node:crypto'
import { mkdir, readFile, rename, stat, writeFile } from 'node:fs/promises'
import path from 'node:path'
import sharp from 'sharp'
import type { PrismaClient } from '@prisma/client'
import { env } from '../config/env.js'
import { createHttpError } from '../routes/admin-helpers.js'
import { getSystemSettingPayload } from './system-settings-service.js'
import { resolveWechatAccessToken } from './notification-service.js'

const routes: Record<string, string> = {
  vehicle: 'pages/vehicle/detail', campsite: 'pages/business/campsite/detail',
  coupon: 'pages/business/coupon-mall/detail', special_offer: 'pages/business/special-offer/detail',
  hosting: 'pages/hosting/index', invite: 'pages/auth/register'
}

export function sharePage(scene: string) {
  const page = routes[scene]
  if (!page) throw createHttpError(400, '该内容暂不支持此分享方式')
  return page
}

export const newShareTicket = () => randomBytes(18).toString('base64url')
export const ticketAge = 30 * 86400_000

export async function requirePublicShareTarget(db: PrismaClient, scene: string, id: string) {
  if (scene === 'vehicle') {
    const vehicle = await db.vehicle.findFirst({ where: { id, ...hostingAllowsNewRental, status: 'available', businessForms: { array_contains: ['rental'] }, brandModelProfile: { is: { status: 'active' } } }, select: { name: true, image: true } })
    if (vehicle) return vehicle
  } else if (scene === 'special_offer') {
    const offer = await db.specialOfferProduct.findFirst({ where: { id, active: true }, select: { pickupStore: { select: { city: true } }, returnStores: { where: { store: { status: 'active' } }, select: { store: { select: { city: true } } } }, vehicle: { select: { image: true } } } })
    if (offer) return { name: offer.pickupStore.city.name + '至' + [...new Set(offer.returnStores.map(row => row.store.city.name))].join('、'), image: offer.vehicle.image }
  } else if (scene === 'campsite') {
    const camp = await db.campsite.findFirst({ where: { id, status: 'active' }, select: { name: true, coverImage: true } })
    if (camp) return { name: camp.name, image: camp.coverImage }
  } else if (scene === 'coupon') {
    const coupon = await db.coupon.findFirst({ where: { id, status: 'active' }, select: { name: true } })
    if (coupon) return { name: coupon.name, image: '' }
  } else if (scene === 'hosting' && id === 'hosting_center') {
    return { name: '车辆托管服务', image: '' }
  } else if (scene === 'invite' && await db.account.findFirst({ where: { inviteCode: id, status: 'active' }, select: { id: true } })) {
    return { name: '邀请好友，共享优惠', image: '' }
  }
  throw createHttpError(404, '分享内容不存在或已下架')
}

export async function shareCapabilities(db: PrismaClient) {
  const { config } = await getSystemSettingPayload(db, 'wechat')
  const configured = Boolean(config.appId?.trim() && config.appSecret?.trim())
  return {
    poster: configured && process.env.WECHAT_SHARE_POSTER_ENABLED === 'true',
    link: configured && process.env.WECHAT_SHARE_LINK_ENABLED === 'true'
  }
}

async function wechatCall(db: PrismaClient, endpoint: string, payload: object) {
  const { config } = await getSystemSettingPayload(db, 'wechat')
  if (!config.appId || !config.appSecret) throw createHttpError(503, '微信分享服务尚未配置')
  let response: Response
  try {
    const token = await resolveWechatAccessToken(config.appId, config.appSecret)
    response = await fetch('https://api.weixin.qq.com/' + endpoint + '?access_token=' + encodeURIComponent(token), {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload), signal: AbortSignal.timeout(12000)
    })
  } catch {
    throw createHttpError(502, '微信分享服务暂时不可用')
  }
  if (!response.ok) throw createHttpError(502, '微信分享服务暂时不可用')
  return response
}

export async function createWechatLink(db: PrismaClient, page: string, ticket: string) {
  const response = await wechatCall(db, 'wxa/generate_urllink', { path: page, query: 'ticket=' + ticket, expire_type: 1, expire_interval: 30 })
  const result = await response.json() as { url_link?: string; errcode?: number }
  if (result.errcode || !result.url_link?.startsWith('https://')) throw createHttpError(502, '微信未签发分享链接，请检查链接权限和配额')
  return result.url_link
}

function assetKey(...parts: string[]) {
  return createHash('sha256').update(JSON.stringify(parts)).digest('hex')
}

async function cachePng(key: string, make: () => Promise<Buffer>) {
  const dir = path.resolve(env.UPLOAD_BASE_DIR, 'generated')
  const name = key + '.png'
  const file = path.join(dir, name)
  if (!(await stat(file).catch(() => undefined))?.isFile()) {
    await mkdir(dir, { recursive: true })
    const png = await make()
    const temp = file + '.' + randomUUID()
    await writeFile(temp, png)
    await rename(temp, file)
  }
  return { file, url: new URL('/uploads/generated/' + name, env.PUBLIC_BASE_URL).href }
}

export async function createWechatCode(db: PrismaClient, page: string, scene: string, width: number) {
  const { config } = await getSystemSettingPayload(db, 'wechat')
  return cachePng('share-code-' + assetKey(config.appId ?? '', page, scene, String(width)), async () => {
    const response = await wechatCall(db, 'wxa/getwxacodeunlimit', { page, scene, width: Math.max(280, width), check_path: true })
    if (!/^image\/(?:jpeg|png)/i.test(response.headers.get('content-type') ?? '')) throw createHttpError(502, '微信未生成小程序码，请检查页面发布状态和接口权限')
    return sharp(Buffer.from(await response.arrayBuffer())).png().toBuffer()
  })
}

async function loadCover(source: string) {
  const url = new URL(source, env.PUBLIC_BASE_URL)
  const localOrigin = new URL(env.PUBLIC_BASE_URL).origin
  if (url.origin === localOrigin && url.pathname.startsWith('/uploads/')) {
    const root = path.resolve(env.UPLOAD_BASE_DIR)
    const file = path.resolve(root, decodeURIComponent(url.pathname.slice('/uploads/'.length)))
    if (!file.startsWith(root + path.sep) || (await stat(file)).size > 12 * 1024 * 1024) throw createHttpError(422, '封面图片不可用')
    return readFile(file)
  }
  if (url.origin !== new URL(env.OSS_MEDIA_BASE_URL).origin || url.protocol !== 'https:') throw createHttpError(422, '请为分享内容配置已发布的媒体库封面')
  const response = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(8000) })
  if (!response.ok || !response.body) throw createHttpError(422, '封面图片加载失败')
  const chunks: Buffer[] = []
  let bytes = 0
  const reader = response.body.getReader()
  for (;;) {
    const { value, done } = await reader.read()
    if (done) break
    bytes += value.byteLength
    if (bytes > 12 * 1024 * 1024) { await reader.cancel(); throw createHttpError(422, '封面图片过大') }
    chunks.push(Buffer.from(value))
  }
  return Buffer.concat(chunks)
}

function xml(value: string) {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}

export async function renderSharePoster(code: { file: string; url: string }, target: { name: string; image: string }, subtitle: string, width: number) {
  const file = await cachePng('share-poster-' + assetKey(code.url, target.name, target.image, subtitle, String(width)), async () => {
    const cover = target.image ? await sharp(await loadCover(target.image), { limitInputPixels: 40_000_000 }).resize(750, 500, { fit: 'cover' }).png().toBuffer() : null
    const start = cover ? 510 : 40
    const height = start + 340
    const title = [...target.name].slice(0, 22).join('')
    const header = Buffer.from(`<svg width="750" height="${height}" xmlns="http://www.w3.org/2000/svg"><g font-family="sans-serif" fill="#2a343b"><text x="36" y="${start + 55}" font-size="32" font-weight="bold">${xml(title)}</text><text x="36" y="${start + 102}" font-size="23">${xml([...subtitle].slice(0, 26).join(''))}</text><text x="36" y="${start + 220}" font-size="32" font-weight="bold">叨叨房车</text><text x="36" y="${start + 267}" font-size="22">微信扫码查看详情</text></g></svg>`)
    const qr = await sharp(code.file).resize(210, 210).png().toBuffer()
    const layers = [{ input: header, top: 0, left: 0 }, { input: qr, top: start + 112, left: 512 }]
    if (cover) layers.push({ input: cover, top: 0, left: 0 })
    const composed = await sharp({ create: { width: 750, height, channels: 3, background: '#ffffff' } }).composite(layers).png().toBuffer()
    return sharp(composed).resize({ width }).png().toBuffer()
  })
  return file.url
}
