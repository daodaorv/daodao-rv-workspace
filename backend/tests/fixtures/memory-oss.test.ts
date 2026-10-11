import { describe, expect, it } from 'vitest'
import { createMemoryOssClient } from './memory-oss.js'

const png = Buffer.from('png bytes')

describe('memory OSS fixture', () => {
  it('stores ACL and metadata, reads bytes and streams', async () => {
    const client = createMemoryOssClient({ mediaBaseUrl: 'https://media.test' })
    await client.put('private/users/u1/identity/id.png', png, {
      mime: 'image/png',
      headers: { 'x-oss-object-acl': 'private', 'x-oss-forbid-overwrite': 'true' }
    })

    await expect(client.get('private/users/u1/identity/id.png')).resolves.toMatchObject({ content: png })
    await expect(client.head('private/users/u1/identity/id.png')).resolves.toMatchObject({
      meta: { 'content-type': 'image/png', 'content-length': String(png.length), 'x-oss-object-acl': 'private' }
    })
    const streamResult = await client.getStream('private/users/u1/identity/id.png')
    const chunks: Buffer[] = []
    for await (const chunk of streamResult.stream) chunks.push(Buffer.from(chunk))
    expect(Buffer.concat(chunks)).toEqual(png)
    expect(client.object('private/users/u1/identity/id.png')?.acl).toBe('private')
  })

  it('enforces no-overwrite and supports prefix listing/deletion', async () => {
    const client = createMemoryOssClient()
    await client.put('public/campsites/c1/gallery/a.jpg', Buffer.from('a'), { headers: { 'x-oss-forbid-overwrite': 'true' } })
    await expect(client.put('public/campsites/c1/gallery/a.jpg', Buffer.from('b'), { headers: { 'x-oss-forbid-overwrite': 'true' } })).rejects.toThrow('already exists')
    await client.put('public/campsites/c1/cover.jpg', Buffer.from('cover'))
    await client.put('public/tours/t1/cover.jpg', Buffer.from('tour'))
    await expect(client.list({ prefix: 'public/campsites/c1/', 'max-keys': 10 })).resolves.toMatchObject({ objects: [{ name: 'public/campsites/c1/cover.jpg' }, { name: 'public/campsites/c1/gallery/a.jpg' }] })
    await client.delete('public/campsites/c1/gallery/a.jpg')
    expect(client.has('public/campsites/c1/gallery/a.jpg')).toBe(false)
  })

  it('injects dependency failures without touching filesystem or credentials', async () => {
    const client = createMemoryOssClient()
    client.setFailure('put', 'test OSS unavailable')
    await expect(client.put('public/x/a.jpg', Buffer.from('a'))).rejects.toThrow('test OSS unavailable')
    client.clearFailure('put')
    await client.put('public/x/a.jpg', Buffer.from('a'))
    client.setFailure('get', 'read unavailable')
    await expect(client.get('public/x/a.jpg')).rejects.toThrow('read unavailable')
  })
})
