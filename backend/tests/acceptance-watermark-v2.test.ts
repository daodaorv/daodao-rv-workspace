import sharp from 'sharp'
import { expect, it } from 'vitest'
import { evidenceQuery, watermarkedPhoto } from '../src/services/acceptance-watermark.js'

it('现场拍摄允许拒绝定位，补传不接受现场采集信息', () => {
  const camera = { source: 'camera', label: '底盘', requestKey: '现场一', capturedAt: '2026-12-05T04:00:00Z' }
  expect(evidenceQuery.safeParse(camera).success).toBe(true)
  expect(evidenceQuery.safeParse({ ...camera, latitude: 20 }).success).toBe(false)
  expect(evidenceQuery.safeParse({ ...camera, source: 'album' }).success).toBe(false)
})

it('展示图保留完整原始画面，定位水印只显示约略坐标', async () => {
  const original = await sharp({ create: { width: 540, height: 320, channels: 3, background: '#448833' } }).png().toBuffer()
  const time = new Date('2026-12-05T04:00:00Z')
  const evidence = { assetId: 'a', source: 'camera', receivedAt: time, capturedAt: time, locationAt: time, accuracy: 12, latitude: 30.12345, longitude: 110.12345, place: null, vehicleLabel: '样车', label: '车顶', action: '进场', requestKey: 'A' }
  const image = await watermarkedPhoto(original, evidence, 'image/png')
  const picture = await sharp(image).extract({ left: 0, top: 0, width: 540, height: 320 }).removeAlpha().raw().toBuffer()
  expect(picture.equals(await sharp(original).raw().toBuffer())).toBe(true)
  expect((await sharp(image).metadata()).height).toBeGreaterThan(320)
  expect(image.equals(await watermarkedPhoto(original, { ...evidence, latitude: 30.12346 }, 'image/png'))).toBe(true)
  expect(image.equals(await watermarkedPhoto(original, { ...evidence, latitude: 31.12 }, 'image/png'))).toBe(false)
})
