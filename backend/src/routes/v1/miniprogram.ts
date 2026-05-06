import { customAlphabet } from 'nanoid'
import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { prisma } from '../../lib/prisma.js'
import { success } from '../../lib/response.js'

const resourceId = customAlphabet('abcdefghijklmnopqrstuvwxyz0123456789', 12)

const bannerSchema = z.object({
  id: z.string().min(1).optional(),
  title: z.string().trim().min(1).max(60).optional(),
  image: z.string().trim().min(1),
  link: z.string().trim().min(1).optional(),
  sort: z.coerce.number().int().min(0).default(0),
  active: z.boolean().optional().default(true)
})

const noticeSchema = z.object({
  id: z.string().min(1).optional(),
  content: z.string().trim().min(1).max(120),
  link: z.string().trim().min(1).optional(),
  sort: z.coerce.number().int().min(0).default(0),
  active: z.boolean().optional().default(true)
})

function isAdminUser(request: { user: { userType: string } }) {
  return request.user.userType === 'pc_admin' || request.user.userType === 'mobile_admin'
}

function ensureAdminUser(request: { user: { userType: string } }) {
  if (!isAdminUser(request)) {
    const error = new Error('admin permission required') as Error & { statusCode: number }
    error.statusCode = 403
    throw error
  }
}

async function replaceBanners(items: Array<z.infer<typeof bannerSchema>>) {
  await prisma.$transaction(async (tx) => {
    await tx.contentBanner.deleteMany()

    if (items.length === 0) {
      return
    }

    await tx.contentBanner.createMany({
      data: items.map((item, index) => ({
        id: item.id ?? `banner_${resourceId()}`,
        title: item.title ?? null,
        image: item.image,
        link: item.link ?? null,
        sort: item.sort ?? index,
        active: item.active ?? true
      }))
    })
  })

  return prisma.contentBanner.findMany({
    where: { active: true },
    orderBy: [{ sort: 'asc' }, { createdAt: 'asc' }]
  })
}

async function replaceNotices(items: Array<z.infer<typeof noticeSchema>>) {
  await prisma.$transaction(async (tx) => {
    await tx.contentNotice.deleteMany()

    if (items.length === 0) {
      return
    }

    await tx.contentNotice.createMany({
      data: items.map((item, index) => ({
        id: item.id ?? `notice_${resourceId()}`,
        content: item.content,
        link: item.link ?? null,
        sort: item.sort ?? index,
        active: item.active ?? true
      }))
    })
  })

  return prisma.contentNotice.findMany({
    where: { active: true },
    orderBy: [{ sort: 'asc' }, { createdAt: 'asc' }]
  })
}

export async function registerMiniprogramRoutes(app: FastifyInstance) {
  app.get('/v1/miniprogram/banners', async () => {
    const banners = await prisma.contentBanner.findMany({
      where: { active: true },
      orderBy: [{ sort: 'asc' }, { createdAt: 'asc' }]
    })

    return success(
      banners.map((item) => ({
        id: item.id,
        title: item.title ?? '',
        image: item.image,
        link: item.link ?? '',
        sort: item.sort
      }))
    )
  })

  app.put('/v1/miniprogram/banners', { preHandler: [app.authenticate] }, async (request) => {
    ensureAdminUser(request)
    const banners = await replaceBanners(z.array(bannerSchema).parse(request.body))

    return success(
      banners.map((item) => ({
        id: item.id,
        title: item.title ?? '',
        image: item.image,
        link: item.link ?? '',
        sort: item.sort
      }))
    )
  })

  app.get('/v1/miniprogram/notices', async () => {
    const notices = await prisma.contentNotice.findMany({
      where: { active: true },
      orderBy: [{ sort: 'asc' }, { createdAt: 'asc' }]
    })

    return success(
      notices.map((item) => ({
        id: item.id,
        content: item.content,
        link: item.link ?? '',
        sort: item.sort
      }))
    )
  })

  app.put('/v1/miniprogram/notices', { preHandler: [app.authenticate] }, async (request) => {
    ensureAdminUser(request)
    const notices = await replaceNotices(z.array(noticeSchema).parse(request.body))

    return success(
      notices.map((item) => ({
        id: item.id,
        content: item.content,
        link: item.link ?? '',
        sort: item.sort
      }))
    )
  })
}
