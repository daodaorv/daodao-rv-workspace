import { createHash, randomUUID } from 'node:crypto'
import type { PrismaClient, ElectronicContract } from '@prisma/client'
import { JunziqianClient, junziqianConfigFromEnv, type JunziqianSigner } from './junziqian-client.js'
import { createOssClient, isOssConfigUsable, resolveOssConfig } from './oss-config-service.js'
import { readOssAssetContent } from './media-asset-service.js'
import { buildMediaObjectKey } from '../lib/media-key.js'
import { matchesMediaObjectKey } from '../lib/media-key.js'
import { cancelRentalOrderInTransaction } from './rental-order-cancellation-service.js'
import { lockRentalOrder } from './rental-payment-progression-service.js'

export const contractHash = (value: string | Uint8Array) => createHash('sha256').update(value).digest('hex')
export function matchesContractTemplateAssetKey(objectKey: string | null | undefined, templateId: string, version: number, pathPrefix = '') {
  return matchesMediaObjectKey(objectKey, { domain: 'contracts', entityId: `template-${templateId}-${version}`, purpose: 'template', visibility: 'private' }, pathPrefix)
}

export function matchesContractArchiveKey(objectKey: string | null | undefined, contractId: string, pathPrefix = '') {
  return matchesMediaObjectKey(objectKey, { domain: 'contracts', entityId: contractId, purpose: 'signed', visibility: 'private' }, pathPrefix)
}

async function readAssetBytes(db: PrismaClient, asset: { storageProvider: string; objectKey: string | null }, templateId: string, templateVersion: number) {
  if (asset.storageProvider !== 'oss' || !asset.objectKey) throw new Error('合同媒体尚未进入 OSS')
  const config = await resolveOssConfig(db)
  const client = createOssClient(config)
  if (!client || !isOssConfigUsable(config)) throw new Error('OSS 当前不可用')
  if (!matchesContractTemplateAssetKey(asset.objectKey, templateId, templateVersion, config.pathPrefix)) throw new Error('合同模板目录校验失败')
  const result = await client.get(asset.objectKey)
  return Buffer.isBuffer(result.content) ? result.content : Buffer.from(result.content as Uint8Array)
}

type ContractArchiveAsset = { id: string; storageProvider: string; objectKey: string | null; mimeType: string }

export async function readContractArchiveContent(db: PrismaClient, asset: ContractArchiveAsset) {
  if (asset.storageProvider !== 'oss' || !asset.objectKey) throw new Error('合同归档尚未进入 OSS')
  const config = await resolveOssConfig(db)
  const client = createOssClient(config)
  if (!client || !isOssConfigUsable(config)) throw new Error('OSS 当前不可用')
  const reference = await db.fileAssetReference.findFirst({ where: { assetId: asset.id, ownerType: 'electronic-contract', field: 'archive', purpose: 'signed', visibility: 'private' }, select: { ownerId: true } })
  if (!reference || !matchesContractArchiveKey(asset.objectKey, reference.ownerId, config.pathPrefix)) throw new Error('合同归档目录校验失败')
  return readOssAssetContent({ objectKey: asset.objectKey, storage: { get: key => client.get(key) } })
}
export function contractSummary(record: ElectronicContract) {
  return { id: record.id, businessType: record.businessType, businessId: record.businessId, templateId: record.templateId,
    version: record.version, title: record.title, contentHash: record.contentHash, status: record.status,
    archiveStatus: record.archiveStatus, createdAt: record.createdAt, updatedAt: record.updatedAt }
}

/** Provider-confirmed refusal is the only contract event that cancels a rental order. */
export async function cancelRentalOrderAfterContractRefusal(db: PrismaClient, orderId: string, contractId: string) {
  try {
    return await db.$transaction(async tx => {
      await lockRentalOrder(tx, orderId)
      const latest = await tx.electronicContract.findFirst({ where: { businessType: 'rental', businessId: orderId }, orderBy: [{ createdAt: 'desc' }, { version: 'desc' }] })
      if (!latest || latest.id !== contractId || latest.status !== 'refused') return false
      const result = await cancelRentalOrderInTransaction(tx, { orderId, actorId: 'system', reason: '用户明确拒签租赁主合同', source: 'contract_refusal' })
      return result.created
    })
  } catch (error) {
    if (error && typeof error === 'object' && 'statusCode' in error && (error as { statusCode?: number }).statusCode === 409) return false
    throw error
  }
}

export async function sendContract(db: PrismaClient, id: string, client = new JunziqianClient(junziqianConfigFromEnv())) {
  const record = await db.electronicContract.findUniqueOrThrow({ where: { id } })
  if (record.status !== 'draft') return contractSummary(record)
  if (process.env.JUNZIQIAN_SIGNING_ENABLED !== 'true') throw new Error('沙箱合同发起尚未启用')
  const callbackUrl = process.env.JUNZIQIAN_CALLBACK_URL || ''
  if (!/^https:\/\//.test(callbackUrl)) throw new Error('缺少HTTPS回调地址')
  let pdf: {templateNo:string;templateParams:Record<string,string>;fileAssetId:string;fileHash:string;templateVersion:number}
  try { pdf=JSON.parse(record.html) } catch { throw new Error('请用已发布PDF模板重新准备合同') }
  if(!pdf.fileAssetId||!pdf.fileHash||!pdf.templateVersion||!pdf.templateNo||!pdf.templateParams)throw new Error('旧草稿未绑定已发布PDF，请新建合同版本')
  const asset=await db.fileAsset.findUnique({where:{id:pdf.fileAssetId}})
  if(!asset||contractHash(await readAssetBytes(db, asset, record.templateId, pdf.templateVersion))!==pdf.fileHash)throw new Error('冻结PDF文件校验失败')
  const signers = record.signers as unknown as Array<JunziqianSigner & { accountId: string }>
  for (const signer of signers.filter(s => s.identityType >= 11)) {
    if (await client.organizationStatus(signer.email!) !== 1) throw new Error('合同企业认证尚未通过')
  }
  const claim = { where: { id, status: 'draft' }, data: { status: 'sending' } }
  const claimed = record.businessType === 'rental'
    ? await db.$transaction(async tx => {
      await tx.$queryRaw`SELECT id FROM \`Order\` WHERE id = ${record.businessId} FOR UPDATE`
      return tx.electronicContract.updateMany(claim)
    })
    : await db.electronicContract.updateMany(claim)
  if (!claimed.count) return contractSummary(await db.electronicContract.findUniqueOrThrow({ where: { id } }))
  try {
    const applyNo = await client.createPdfTemplateContract({ title: record.title, ...pdf,
      signers: signers.map(({ accountId: _accountId, ...signer }) => signer), callbackUrl })
    return contractSummary(await db.electronicContract.update({ where: { id }, data: { applyNo, status: 'pending' } }))
  } catch {
    // Every post-send failure is conservatively uncertain. No automatic second contract.
    await db.electronicContract.update({ where: { id }, data: { status: 'uncertain', errorCode: 'SEND_REQUIRES_RECONCILIATION' } })
    throw new Error('发起结果待核实，请勿重复发起')
  }
}

/** Allowlisted HTTPS downloads; never follow provider redirects or fetch arbitrary contract URLs. */
export async function downloadContractFile(urlText: string, kind: 'pdf' | 'zip', transport: typeof fetch = fetch) {
  const url = new URL(urlText)
  const allowed = (process.env.JUNZIQIAN_DOWNLOAD_HOSTS || 's.junziqian.com').split(',').map(s => s.trim()).filter(Boolean)
  if (url.protocol !== 'https:' || url.username || url.password || url.port || !allowed.includes(url.hostname)) throw new Error('合同下载域名尚未批准')
  const response = await transport(url, { redirect: 'error', signal: AbortSignal.timeout(30000) })
  if (!response.ok || !response.body || Number(response.headers.get('content-length')) > 32 * 1024 * 1024) throw new Error('归档下载失败')
  const chunks: Uint8Array[] = []; let length = 0
  const reader = response.body.getReader()
  try {
    for (;;) {
      const part = await reader.read(); if (part.done) break
      length += part.value.length
      if (length > 32 * 1024 * 1024) throw new Error('归档文件过大')
      chunks.push(part.value)
    }
  } finally { await reader.cancel().catch(() => undefined) }
  const bytes = Buffer.concat(chunks)
  if (kind === 'pdf' ? bytes.subarray(0, 5).toString() !== '%PDF-' : bytes.subarray(0, 2).toString() !== 'PK') throw new Error('归档文件格式错误')
  return bytes
}

async function archiveContractFiles(db: PrismaClient, record: ElectronicContract, pdf: Buffer, evidence: Buffer) {
  const config = await resolveOssConfig(db)
  const client = createOssClient(config)
  if (!client || !isOssConfigUsable(config)) throw new Error('OSS 当前不可用，合同归档失败')
  const token = randomUUID()
  const archiveKey = [config.pathPrefix, buildMediaObjectKey({ domain: 'contracts', entityId: record.id, purpose: 'signed', visibility: 'private' }, `${token}.pdf`)].filter(Boolean).join('/')
  const evidenceKey = [config.pathPrefix, buildMediaObjectKey({ domain: 'contracts', entityId: record.id, purpose: 'evidence', visibility: 'private' }, `${token}.zip`)].filter(Boolean).join('/')
  const uploaded: string[] = []
  try {
    await client.put(archiveKey, pdf, { mime: 'application/pdf', headers: { 'x-oss-object-acl': 'private', 'x-oss-forbid-overwrite': 'true' } })
    uploaded.push(archiveKey)
    await client.put(evidenceKey, evidence, { mime: 'application/zip', headers: { 'x-oss-object-acl': 'private', 'x-oss-forbid-overwrite': 'true' } })
    uploaded.push(evidenceKey)
    return await db.$transaction(async tx => {
      const archive = await tx.fileAsset.create({ data: {
        kind: `electronic-contract:${record.id}:signed`, filename: `${record.id}.pdf`, path: archiveKey, url: '', objectKey: archiveKey,
        mimeType: 'application/pdf', size: pdf.length, storageProvider: 'oss', mirrorStatus: 'synced', uploadedBy: record.createdBy
      } })
      const evidenceAsset = await tx.fileAsset.create({ data: {
        kind: `electronic-contract:${record.id}:evidence`, filename: `${record.id}-evidence.zip`, path: evidenceKey, url: '', objectKey: evidenceKey,
        mimeType: 'application/zip', size: evidence.length, storageProvider: 'oss', mirrorStatus: 'synced', uploadedBy: record.createdBy
      } })
      await tx.fileAssetReference.create({ data: { assetId: archive.id, ownerType: 'electronic-contract', ownerId: record.id, field: 'archive', purpose: 'signed', visibility: 'private' } })
      await tx.fileAssetReference.create({ data: { assetId: evidenceAsset.id, ownerType: 'electronic-contract', ownerId: record.id, field: 'evidence', purpose: 'evidence', visibility: 'private' } })
      await tx.electronicContract.update({ where: { id: record.id }, data: {
        archiveStatus: 'archived', archiveAssetId: archive.id, evidenceAssetId: evidenceAsset.id,
        archiveHash: contractHash(pdf), evidenceHash: contractHash(evidence), errorCode: null
      } })
      return { archiveAssetId: archive.id, evidenceAssetId: evidenceAsset.id }
    })
  } catch (error) {
    const cleanupErrors: unknown[] = []
    for (const key of uploaded) {
      try { await client.delete(key) } catch (cleanupError) { cleanupErrors.push(cleanupError) }
    }
    if (cleanupErrors.length) throw new AggregateError([error, ...cleanupErrors], '合同归档写库失败且 OSS 补偿删除失败')
    throw error
  }
}

export async function syncContract(db: PrismaClient, id: string, client = new JunziqianClient(junziqianConfigFromEnv())) {
  const startedAt = new Date()
  const record = await db.electronicContract.findUniqueOrThrow({ where: { id } })
  if (!record.applyNo) return contractSummary(record)
  const claimed = await db.electronicContract.updateMany({ where: { id, OR: [{ leaseUntil: null }, { leaseUntil: { lt: new Date() } }] },
    data: { leaseUntil: new Date(Date.now() + 180000) } })
  if (!claimed.count) return contractSummary(record)
  try {
    const status = await client.status(record.applyNo)
    // Keep confirmed signatures when the provider returns an earlier or conflicting signing state.
    if (record.status === 'voided'
      || record.status === 'superseded'
      || (record.status === 'preserved' && status !== 'voided' && status !== 'preserved')
      || (record.status === 'signed' && (status === 'pending' || status === 'refused'))) {
      await db.electronicContractEvent.updateMany({ where: { contractId: id, processed: false, createdAt: { lte: startedAt } }, data: { processed: true } })
      return contractSummary(record)
    }
    if (record.businessType === 'rental_incident' && (status === 'signed' || status === 'preserved')) {
      await db.$transaction(async tx => {
        const updated = await tx.electronicContract.updateMany({ where: { id, status: record.status }, data: { status } })
        if (!updated.count) return
        await tx.$queryRaw`SELECT id FROM OrderIncidentResolutionLedger WHERE id = ${record.businessId} FOR UPDATE`
        const latest = await tx.electronicContract.findFirst({ where: { businessType: record.businessType, businessId: record.businessId }, orderBy: { version: 'desc' }, select: { id: true } })
        if (latest?.id !== id) return
        await tx.orderIncidentResolutionLedger.updateMany({
          where: { id: record.businessId, accountId: record.accountId, agreementSignedAt: null },
          data: { agreementSignedAt: startedAt, agreementSignedById: record.accountId }
        })
      })
    } else {
      const updated = await db.electronicContract.updateMany({ where: { id, status: record.status }, data: { status } })
      if (!updated.count) return contractSummary(await db.electronicContract.findUniqueOrThrow({ where: { id } }))
    }
    if (status === 'refused' && record.businessType === 'rental') await cancelRentalOrderAfterContractRefusal(db, record.businessId, record.id)
    if (status === 'preserved' && record.archiveStatus !== 'archived') {
      try {
        const signer = (record.signers as unknown as JunziqianSigner[])[0]!
        const pdf = await downloadContractFile(await client.fileLink(record.applyNo), 'pdf')
        const evidence = await downloadContractFile(await client.evidenceLink(record.applyNo, signer), 'zip')
        await archiveContractFiles(db, record, pdf, evidence)
      } catch {
        await db.electronicContract.update({ where: { id }, data: { archiveStatus: 'failed', errorCode: 'ARCHIVE_RETRY_REQUIRED' } })
      }
    }
    await db.electronicContractEvent.updateMany({ where: { contractId: id, processed: false, createdAt: { lte: startedAt } }, data: { processed: true } })
    return contractSummary(await db.electronicContract.findUniqueOrThrow({ where: { id } }))
  } finally { await db.electronicContract.update({ where: { id }, data: { leaseUntil: null } }) }
}
