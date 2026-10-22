import type { FastifyInstance, FastifyRequest } from 'fastify'
import { createHttpError } from '../routes/admin-helpers.js'
import { createOssClient, isOssConfigUsable, resolveOssConfig } from './oss-config-service.js'
import { persistOssAsset, readOssAssetContent } from './media-asset-service.js'
import type { MediaDescriptor } from '../lib/media-contract.js'

export const financeMediaKind = (billId: string) => `cooperation-finance:${billId}`
export async function saveFinanceProof(app: FastifyInstance, request: FastifyRequest, billId: string) {
  const part = await request.file({ limits: { files: 1, fileSize: 5 * 1024 * 1024 } })
  if (!part) throw createHttpError(400, '请选择凭证图片')
  const extension = ({ 'image/png': '.png', 'image/jpeg': '.jpg', 'image/webp': '.webp' } as Record<string,string>)[part.mimetype]
  if (!extension) throw createHttpError(400, '凭证仅支持PNG、JPG或WebP，每张不超过5MB')
  const data = await part.toBuffer()
  const valid = part.mimetype === 'image/png' ? data.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])) : part.mimetype === 'image/jpeg' ? data.subarray(0,3).equals(Buffer.from([255,216,255])) : data.toString('ascii',0,4)==='RIFF' && data.toString('ascii',8,12)==='WEBP'
  if (!valid || part.file.truncated) throw createHttpError(400, '图片内容无效或超过大小限制')
  const config = await resolveOssConfig(app.prisma)
  const client = createOssClient(config)
  if (!client || !isOssConfigUsable(config)) throw createHttpError(503, 'OSS 当前不可用，财务凭证上传失败')
  const descriptor: MediaDescriptor = { domain: 'finance', entityId: billId, purpose: 'evidence', visibility: 'private' }
  const asset = await persistOssAsset({
    descriptor,
    filename: part.filename,
    mimeType: part.mimetype,
    buffer: data,
    kind: financeMediaKind(billId),
    mediaBaseUrl: config.mediaBaseUrl,
    pathPrefix: config.pathPrefix,
    uploadedBy: request.user.sub,
    storage: {
      put: async (key, content, options) => { await client.put(key, content, options) },
      delete: async key => { await client.delete(key) }
    },
    database: {
      create: async input => app.prisma.$transaction(async tx => {
      await tx.$queryRaw`SELECT \`id\` FROM \`CooperationBill\` WHERE \`id\`=${billId} FOR UPDATE`
      if (!await tx.cooperationBill.findUnique({where:{id:billId}})) throw createHttpError(404,'账单不存在')
      const kind=financeMediaKind(billId)
      if(await tx.fileAsset.count({where:{kind}})>=200) throw createHttpError(409,'本账单凭证已达200张，请联系管理员核查')
      const row = await tx.fileAsset.create({data:input})
      await tx.fileAssetReference.create({data:{assetId:row.id,ownerType:'cooperation-bill',ownerId:billId,field:'proofs',purpose:'evidence',visibility:'private'}})
      return {...input,id:row.id}
    })
    }
  })
  return {id:asset.id,mimeType:asset.mimeType,size:asset.size}
}

export async function financeProofContent(app: FastifyInstance, asset: { storageProvider: string; objectKey: string | null }) {
  if (asset.storageProvider !== 'oss' || !asset.objectKey) throw createHttpError(409, '凭证尚未进入 OSS')
  const config = await resolveOssConfig(app.prisma)
  const client = createOssClient(config)
  if (!client || !isOssConfigUsable(config)) throw createHttpError(503, 'OSS 当前不可用，无法读取财务凭证')
  try {
    return await readOssAssetContent({ objectKey: asset.objectKey, storage: { get: key => client.get(key) } })
  } catch {
    throw createHttpError(409, '凭证文件缺失，请恢复后再读取')
  }
}
