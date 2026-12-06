import sharp from 'sharp'
import { z } from 'zod'
import type { AcceptancePhotoEvidence } from '@prisma/client'

export const evidenceQuery = z
  .object({
    source: z.enum(['camera', 'album', 'pc']),
    label: z.string().trim().min(1).max(100),
    requestKey: z.string().trim().min(1).max(100),
    capturedAt: z.string().datetime({ offset: true }).optional(),
    latitude: z.coerce.number().min(-90).max(90).optional(),
    longitude: z.coerce.number().min(-180).max(180).optional(),
    accuracy: z.coerce.number().finite().nonnegative().optional(),
    locationAt: z.string().datetime({ offset: true }).optional(),
    place: z.string().trim().max(100).optional()
  })
  .strict()
  .superRefine((v, ctx) => {
    const invalid = (message: string) => ctx.addIssue({ code: 'custom', message })
    if (v.source === 'camera' && !v.capturedAt) invalid('请提供现场拍摄时间')
    if (
      v.source !== 'camera' &&
      [v.capturedAt, v.latitude, v.longitude, v.accuracy, v.place, v.locationAt].some(
        (value) => value !== undefined
      )
    )
      invalid('补传照片只能记录上传时间')
    if (
      (v.latitude !== undefined ||
        v.longitude !== undefined ||
        v.place ||
        v.accuracy !== undefined ||
        v.locationAt) &&
      (v.latitude === undefined || v.longitude === undefined || !v.locationAt)
    )
      invalid('定位信息不完整')
  })

const escape = (value: string) =>
  value.replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' })[c]!
  )
export async function watermarkedPhoto(
  original: Buffer,
  evidence: AcceptancePhotoEvidence,
  mimeType: string
) {
  const rotation = await sharp(original, { limitInputPixels: 40000000 })
    .rotate()
    .resize({ width: 1920, height: 1920, fit: 'inside', withoutEnlargement: true })
    .toBuffer({ resolveWithObject: true })
  const width = Math.max(rotation.info.width, 520)
  const size = Math.min(32, Math.max(15, Math.floor(width / 40)))
  const maxChars = Math.max(12, Math.floor((width - 24) / size))
  const stamp = new Intl.DateTimeFormat('zh-CN', {
    timeZone: 'Asia/Shanghai',
    dateStyle: 'short',
    timeStyle: 'medium',
    hour12: false
  }).format(evidence.capturedAt ?? evidence.receivedAt)
  const source =
    evidence.source === 'camera' ? '现场拍摄' : evidence.source === 'album' ? '相册补传' : '电脑补传'
  const texts = [
    `${evidence.vehicleLabel}　${evidence.action}　${evidence.label}`,
    `${source}　${stamp}`,
    ...(evidence.source === 'camera'
      ? [evidence.place || (evidence.latitude === null || evidence.longitude === null
          ? '未取得定位'
          : `约${evidence.latitude < 0 ? '南纬' : '北纬'}${Math.abs(evidence.latitude).toFixed(2)}°，${evidence.longitude < 0 ? '西经' : '东经'}${Math.abs(evidence.longitude).toFixed(2)}°`)]
      : [])
  ]
  const lines = texts.flatMap((text) =>
    Array.from({ length: Math.ceil(text.length / maxChars) }, (_, i) =>
      text.slice(i * maxChars, (i + 1) * maxChars)
    )
  )
  const height = (lines.length + 1) * (size + 6)
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><rect width="100%" height="100%" fill="#183e3e"/>${lines.map((line, i) => `<text x="12" y="${(i + 1) * (size + 6)}" fill="white" font-family="Microsoft YaHei,Noto Sans CJK SC,sans-serif" font-size="${size}">${escape(line)}</text>`).join('')}</svg>`
  const out = sharp({
    create: { width, height: rotation.info.height + height, channels: 3, background: '#eef1ef' }
  }).composite([
    { input: rotation.data, top: 0, left: Math.floor((width - rotation.info.width) / 2) },
    { input: Buffer.from(svg), top: rotation.info.height, left: 0 }
  ])
  return (
    mimeType === 'image/png' ? out.png() : mimeType === 'image/webp' ? out.webp() : out.jpeg()
  ).toBuffer()
}
