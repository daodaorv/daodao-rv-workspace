import type { FastifyInstance, FastifyRequest } from 'fastify'
import { expect, it, vi } from 'vitest'
import { persistMultipartUpload, proofMimeTypes } from '../src/lib/upload-asset.js'

it('returns a readable Chinese validation error when a multipart upload contains no file', async () => {
  const request = { file: vi.fn().mockResolvedValue(undefined) } as unknown as FastifyRequest
  await expect(persistMultipartUpload({} as FastifyInstance, request, 'test-attachment', { mediaOnly: true, maxBytes: 1024 }))
    .rejects.toMatchObject({ statusCode: 400, message: '缺少上传文件' })
})

it.each([
  ['file.shtml ', 'image/jpeg', Buffer.from([255, 216, 255])],
  ['file.exe', 'application/pdf', Buffer.from('%PDF-1.7')],
  ['photo.jpg', 'image/jpeg', Buffer.from('ordinary text\n<html>')],
  ['photo.jpg', 'image/jpeg', Buffer.from([255, 216, 255, ...Buffer.from('\n<html>')])],
  ['photo.png', 'image/png', Buffer.from('unrecognized')],
  ['document.pdf', 'application/pdf', Buffer.from('unrecognized')],
  ['document.txt', 'text/plain', Buffer.from('unrecognized')]
])('rejects invalid proof %s (%s) before storage', async (filename, mimetype, buffer) => {
  const request = { file: async () => ({ filename, mimetype, toBuffer: async () => buffer }) } as unknown as FastifyRequest
  await expect(persistMultipartUpload({} as FastifyInstance, request, 'proof', { mediaOnly: false, allowedMimeTypes: proofMimeTypes, maxBytes: 1024 })).rejects.toMatchObject({ statusCode: 400 })
})
