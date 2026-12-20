import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const root = new URL('../../', import.meta.url)
const read = (path) => readFileSync(new URL(path, root), 'utf8')

test('transfer proof page submits uploaded asset ids instead of preview urls', () => {
  const source = read('pages/order/transfer-pay.vue')
  assert.match(source, /uploadAssetResult/)
  assert.match(source, /const proofAssetIds[\s\S]*\.map\(\(item\) => item\.assetId\)/)
  assert.doesNotMatch(source, /assetIds:\s*proofUrls/)
})

test('rating page keeps asset ids separately from preview urls', () => {
  const source = read('pages/business/rating/create.vue')
  assert.match(source, /imageAssetIds/)
  assert.match(source, /uploaded\.map\(\(item\) => item\.assetId\)/)
  assert.match(source, /images:\s*images\.value/)
  assert.match(source, /const media = \{ images: images\.value, imageAssetIds: imageAssetIds\.value \}/)
  assert.match(source, /updateRating\(ratingId\.value,[^\n]+media/)
  assert.match(source, /createRating\(\{[\s\S]*?\.\.\.media/)
})

test('upload API exposes a structured asset result', () => {
  const source = read('api/upload.ts')
  assert.match(source, /export interface UploadAssetResult/)
  assert.match(source, /export function uploadAssetResult/)
  assert.match(source, /export function uploadPrivateAsset[\s\S]*result\.assetId/)
  assert.match(source, /uploadDriverLicenseImage[\s\S]*uploadPrivateAsset/)
})

test('transfer proof API submits private asset ids without legacy public URL input', () => {
  const source = read('api/payment.ts')
  const params = source.match(/export interface TransferProofParams \{([\s\S]*?)\n\}/)?.[1] ?? ''

  assert.match(params, /assetIds:\s*string\[\]/)
  assert.doesNotMatch(params, /imageUrls\??\s*:/)
  assert.doesNotMatch(source, /TransferProofResult[\s\S]*imageUrls\??\s*:/)
  assert.match(source, /uploadTransferProof\(data:\s*TransferProofParams\)/)
})
