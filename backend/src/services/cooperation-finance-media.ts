import { mkdir, writeFile, unlink } from 'node:fs/promises'
import { createReadStream } from 'node:fs'
import { randomUUID } from 'node:crypto'
import path from 'node:path'
import type { FastifyInstance, FastifyRequest } from 'fastify'
import { env } from '../config/env.js'
import { createHttpError } from '../routes/admin-helpers.js'

const directory = path.resolve(env.UPLOAD_BASE_DIR, '..', 'private-cooperation-finance')
export const financeMediaKind = (billId: string) => `cooperation-finance:${billId}`
export async function saveFinanceProof(app: FastifyInstance, request: FastifyRequest, billId: string) {
  const part = await request.file({ limits: { files: 1, fileSize: 5 * 1024 * 1024 } })
  if (!part) throw createHttpError(400, '请选择凭证图片')
  const extension = ({ 'image/png': '.png', 'image/jpeg': '.jpg', 'image/webp': '.webp' } as Record<string,string>)[part.mimetype]
  if (!extension) throw createHttpError(400, '凭证仅支持PNG、JPG或WebP，每张不超过5MB')
  const data = await part.toBuffer()
  const valid = part.mimetype === 'image/png' ? data.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])) : part.mimetype === 'image/jpeg' ? data.subarray(0,3).equals(Buffer.from([255,216,255])) : data.toString('ascii',0,4)==='RIFF' && data.toString('ascii',8,12)==='WEBP'
  if (!valid || part.file.truncated) throw createHttpError(400, '图片内容无效或超过大小限制')
  await mkdir(directory, { recursive: true })
  const filename = randomUUID()+extension, filePath = path.join(directory,filename)
  await writeFile(filePath, data, { flag: 'wx' })
  try {
    const asset = await app.prisma.$transaction(async tx => {
      await tx.$queryRaw`SELECT "id" FROM "CooperationBill" WHERE "id"=${billId} FOR UPDATE`
      if (!await tx.cooperationBill.findUnique({where:{id:billId}})) throw createHttpError(404,'账单不存在')
      const kind=financeMediaKind(billId)
      if(await tx.fileAsset.count({where:{kind}})>=200) throw createHttpError(409,'本账单凭证已达200张，请联系管理员核查')
      return tx.fileAsset.create({data:{kind,filename,path:filePath,url:'',mimeType:part.mimetype,size:data.length,uploadedBy:request.user.sub}})
    })
    return {id:asset.id,mimeType:asset.mimeType,size:asset.size}
  } catch(error) { await unlink(filePath).catch(()=>undefined); throw error }
}
export function financeProofStream(filePath:string) {
  const relative=path.relative(directory,path.resolve(filePath))
  if(!relative||relative.startsWith('..')||path.isAbsolute(relative))throw createHttpError(404,'凭证文件不存在')
  return createReadStream(filePath)
}
