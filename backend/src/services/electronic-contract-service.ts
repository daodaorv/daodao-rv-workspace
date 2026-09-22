import { createHash, randomUUID } from 'node:crypto'
import { mkdir, writeFile, readFile } from 'node:fs/promises'
import path from 'node:path'
import type { PrismaClient, ElectronicContract } from '@prisma/client'
import { JunziqianClient, junziqianConfigFromEnv, type JunziqianSigner } from './junziqian-client.js'

export const contractHash = (value: string | Uint8Array) => createHash('sha256').update(value).digest('hex')
export function contractSummary(record: ElectronicContract) {
  return { id: record.id, businessType: record.businessType, businessId: record.businessId, templateId: record.templateId,
    version: record.version, title: record.title, contentHash: record.contentHash, status: record.status,
    archiveStatus: record.archiveStatus, createdAt: record.createdAt, updatedAt: record.updatedAt }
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
  if(!asset||contractHash(await readFile(asset.path))!==pdf.fileHash)throw new Error('冻结PDF文件校验失败')
  const signers = record.signers as unknown as Array<JunziqianSigner & { accountId: string }>
  for (const signer of signers.filter(s => s.identityType >= 11)) {
    if (await client.organizationStatus(signer.email!) !== 1) throw new Error('合同企业认证尚未通过')
  }
  const claimed = await db.electronicContract.updateMany({ where: { id, status: 'draft' }, data: { status: 'sending' } })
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

export function archiveRoot() {
  const root = path.resolve(process.env.CONTRACT_PRIVATE_DIR || 'storage/private-contracts')
  const publicRoot = path.resolve(process.env.UPLOAD_BASE_DIR || 'storage/uploads')
  if (root === publicRoot || root.startsWith(publicRoot + path.sep)) throw new Error('合同归档不可存入公开上传目录')
  return root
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
    // A stale provider response cannot regress a preserved/voided record.
    if (record.status === 'voided' || (record.status === 'preserved' && status !== 'voided' && status !== 'preserved')) {
      await db.electronicContractEvent.updateMany({ where: { contractId: id, processed: false, createdAt: { lte: startedAt } }, data: { processed: true } })
      return contractSummary(record)
    }
    await db.electronicContract.update({ where: { id }, data: { status } })
    if (status === 'preserved' && record.archiveStatus !== 'archived') {
      try {
        const signer = (record.signers as unknown as JunziqianSigner[])[0]!
        const pdf = await downloadContractFile(await client.fileLink(record.applyNo), 'pdf')
        const evidence = await downloadContractFile(await client.evidenceLink(record.applyNo, signer), 'zip')
        const folder = path.join(archiveRoot(), id)
        await mkdir(folder, { recursive: true })
        const token = randomUUID()
        const archivePath = path.join(folder, `${token}.pdf`)
        const evidencePath = path.join(folder, `${token}.zip`)
        await writeFile(archivePath, pdf, { flag: 'wx', mode: 0o600 })
        await writeFile(evidencePath, evidence, { flag: 'wx', mode: 0o600 })
        await db.electronicContract.update({ where: { id }, data: { archiveStatus: 'archived', archivePath, evidencePath,
          archiveHash: contractHash(pdf), evidenceHash: contractHash(evidence), errorCode: null } })
      } catch {
        await db.electronicContract.update({ where: { id }, data: { archiveStatus: 'failed', errorCode: 'ARCHIVE_RETRY_REQUIRED' } })
      }
    }
    await db.electronicContractEvent.updateMany({ where: { contractId: id, processed: false, createdAt: { lte: startedAt } }, data: { processed: true } })
    return contractSummary(await db.electronicContract.findUniqueOrThrow({ where: { id } }))
  } finally { await db.electronicContract.update({ where: { id }, data: { leaseUntil: null } }) }
}
