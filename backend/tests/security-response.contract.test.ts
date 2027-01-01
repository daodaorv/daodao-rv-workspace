import { randomUUID } from 'node:crypto'
import { unlink, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { persistMultipartUpload, proofMimeTypes } from '../src/lib/upload-asset.js'
import Fastify from 'fastify'
import { expect, it, vi } from 'vitest'
import { createApp } from '../src/app.js'
import { env } from '../src/config/env.js'
import { registerWechatCustomerMessageRoutes } from '../src/routes/wechat-customer-message.js'

it('serves static files in a sandbox and downloads private non-images as attachments', async () => {
  const app = await createApp()
  const name = randomUUID() + '.txt'
  const file = path.join(env.UPLOAD_BASE_DIR, name)
  try {
    app.get('/private-test/:type', async (request, reply) => {
      const { type } = request.params as { type: string }
      return reply.header('Cache-Control', 'private, no-store').type(type === 'pdf' ? 'application/pdf' : 'image/png').send(Buffer.from('fixture'))
    })
    app.post('/proof-test', async request => persistMultipartUpload(app, request, 'proof', { mediaOnly: false, allowedMimeTypes: proofMimeTypes, maxBytes: 1024 }))
    await writeFile(file, 'fixture')
    for (const [filename, content] of [['test.shtml', '%PDF-1.7'], ['test.exe', '%PDF-1.7'], ['test.pdf', '%PDF-1.7\n<html>']]) {
      const response = await app.inject({ method: 'POST', url: '/proof-test', headers: { 'content-type': 'multipart/form-data; boundary=test' },
        payload: '--test\r\nContent-Disposition: form-data; name="file"; filename="' + filename + '"\r\nContent-Type: application/pdf\r\n\r\n' + content + '\r\n--test--\r\n' })
      expect(response.statusCode).toBe(400)
    }
    const upload = await app.inject({ url: '/uploads/' + name })
    expect(upload.statusCode).toBe(200)
    expect(upload.headers['x-frame-options']).toBe('DENY')
    expect((await app.inject({ url: '/private-test/pdf' })).headers['cache-control']).toBe('private, no-store')
    expect(upload.headers['x-content-type-options']).toBe('nosniff')
    expect(upload.headers['content-security-policy']).toBe('sandbox')
    expect((await app.inject({ url: '/private-test/pdf' })).headers['content-disposition']).toBe('attachment')
    expect((await app.inject({ url: '/private-test/png' })).headers['content-disposition']).toBeUndefined()
  } finally {
    await app.close()
    await unlink(file)
  }
})

it('logs only status for a failed WeChat callback', async () => {
  const app = Fastify()
  const log = vi.fn()
  app.addHook('onRequest', async request => { request.log.error = log })
  app.decorate('prisma', { receptionChannelAccount: { findUnique: async () => { throw new Error('private response body') } } } as never)
  try {
    await registerWechatCustomerMessageRoutes(app)
    const response = await app.inject({ method: 'POST', url: '/api/integrations/wechat/customer-message/fixture', payload: {} })
    expect(response.statusCode).toBe(500)
    expect(log.mock.calls).toEqual([[{ status: 500 }, 'WeChat customer callback failed']])
  } finally {
    await app.close()
  }
})
