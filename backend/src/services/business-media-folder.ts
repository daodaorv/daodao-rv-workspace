import { createHash } from 'node:crypto'
import type { Prisma } from '@prisma/client'

/** Keep the same folder across renames and distinguish records with identical titles. */
export async function businessMediaFolder(db: Pick<Prisma.TransactionClient, 'mediaAssetFolder'>, domain: string, ownerId: string, title: string) {
  const identity = createHash('sha256').update(JSON.stringify([domain, ownerId])).digest('hex')
  const id = `business_${identity}`
  const existing = await db.mediaAssetFolder.findUnique({ where: { id } })
  if (existing) return existing
  const name = title.trim().slice(0, 120) || '未命名素材'
  const save = (folderName: string) => db.mediaAssetFolder.upsert({ where: { id }, create: { id, name: folderName }, update: {} })
  try {
    return await save(name)
  } catch (error) {
    if (!error || typeof error !== 'object' || !('code' in error) || error.code !== 'P2002') throw error
    // Another request can claim the label between lookup and insertion.
    return save(`${name}（${identity.slice(0, 12)}）`)
  }
}
