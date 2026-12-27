import { sealSystemConfig } from '../src/services/system-settings-service.js'
import { randomUUID } from 'node:crypto'
import { mkdir, readFile, unlink, writeFile } from 'node:fs/promises'
import path from 'node:path'
import sharp from 'sharp'
import type { PrismaClient } from '@prisma/client'
import { expect, it, vi } from 'vitest'
import { createWechatCode, createWechatLink, renderSharePoster } from '../src/services/share-delivery.js'
import { env } from '../src/config/env.js'

it('signs a ticket link and composes the returned platform code with the stored vehicle cover', async () => {
  const id = randomUUID()
  const db = { systemConfig: { findUnique: async () => ({ value: sealSystemConfig('wechat', { appId: id, appSecret: 'test' }), updatedAt: new Date(), updatedById: null }) } } as unknown as PrismaClient
  const cover = await sharp({ create: { width: 64, height: 48, channels: 3, background: '#994422' } }).png().toBuffer()
  const platformImage = await sharp({ create: { width: 300, height: 300, channels: 3, background: '#223344' } }).png().toBuffer()
  const dir = path.resolve(env.UPLOAD_BASE_DIR)
  const name = id + '.png'
  const files: string[] = [path.join(dir, name)]
  const page = 'pages/vehicle/detail'
  const ticket = id.replace(/-/g,'').slice(0,24)
  let codeCalls = 0
  vi.stubGlobal('fetch', async (input: string, init?: RequestInit) => {
    const url = new URL(input)
    expect(url.origin).toBe('https://api.weixin.qq.com')
    if (url.pathname === '/cgi-bin/token') return Response.json({access_token:'test-token'})
    expect(url.searchParams.get('access_token')).toBe('test-token')
    const body = JSON.parse(String(init?.body))
    if (url.pathname === '/wxa/generate_urllink') {
      expect(body).toMatchObject({path:page,query:'ticket='+ticket})
      return Response.json({url_link:'https://wxaurl.cn/test'})
    }
    expect(url.pathname).toBe('/wxa/getwxacodeunlimit')
    expect(body).toMatchObject({page,scene:ticket,width:300})
    codeCalls++
    return new Response(new Uint8Array(platformImage), {headers:{'content-type':'image/png'}})
  })
  try {
    await mkdir(dir,{recursive:true}); await writeFile(files[0]!,cover)
    expect(await createWechatLink(db,page,ticket)).toBe('https://wxaurl.cn/test')
    const code = await createWechatCode(db,page,ticket,300); files.push(code.file)
    expect(await createWechatCode(db,page,ticket,300)).toEqual(code)
    expect(codeCalls).toBe(1)
    const poster = await renderSharePoster(code,{name:'测试房车',image:'/uploads/'+name},'四座',750)
    const file = path.join(dir,'generated',path.basename(new URL(poster).pathname)); files.push(file)
    const {data,info} = await sharp(await readFile(file)).removeAlpha().raw().toBuffer({resolveWithObject:true})
    expect(info.width).toBe(750)
    const pixel = (x:number,y:number) => [...data.subarray((y*info.width+x)*3,(y*info.width+x)*3+3)]
    expect(pixel(50,50)).toEqual([153,68,34]); expect(pixel(600,700)).toEqual([34,51,68])
  } finally {
    vi.unstubAllGlobals(); await Promise.all(files.map(file => unlink(file).catch(() => undefined)))
  }
})
