import type { FastifyInstance, FastifyRequest } from 'fastify'
import { expect, it, vi } from 'vitest'
import { persistMultipartUpload } from '../src/lib/upload-asset.js'

it('returns a readable Chinese validation error when a multipart upload contains no file', async () => {
  const request = { file: vi.fn().mockResolvedValue(undefined) } as unknown as FastifyRequest
  await expect(persistMultipartUpload({} as FastifyInstance, request, 'test-attachment'))
    .rejects.toMatchObject({ statusCode: 400, message: '缺少上传文件' })
})
