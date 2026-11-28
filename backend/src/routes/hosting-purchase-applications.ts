import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { success } from '../lib/response.js'
import { ensurePlatformStaffPermission } from './admin-helpers.js'
import {
  HOSTING_PURCHASE_PENDING_STATUSES,
  reviewHostingPurchaseApplication,
  toHostingPurchaseApplicationPayload
} from '../services/hosting-service.js'

const listHostingPurchaseApplicationsQuerySchema = z.object({
  status: z.enum(['pending', 'approved', 'rejected']).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(20)
})

const reviewHostingPurchaseApplicationSchema = z.object({
  action: z.enum(['approve', 'reject']),
  remark: z.string().trim().max(200).optional()
})

function ensurePcAdminUser(request: { user: { userType: string } }) {
  if (request.user.userType !== 'pc_admin') {
    throw new Error('pc admin permission required')
  }
}

function sendError(reply: { status: (code: number) => { send: (payload: unknown) => unknown } }, statusCode: number, message: string) {
  return reply.status(statusCode).send({
    code: statusCode,
    message,
    data: null
  })
}

export async function registerAdminHostingPurchaseApplicationRoutes(app: FastifyInstance, mobile = false) {
  app.get('/v1/hosting/purchase-applications', { preHandler: [app.authenticate] }, async (request, reply) => {
    if (mobile) await ensurePlatformStaffPermission(app, request, 'hosting.purchase.review')
    try {
      if (!mobile) ensurePcAdminUser(request)
      const query = listHostingPurchaseApplicationsQuerySchema.parse(request.query)
      const skip = (query.page - 1) * query.pageSize
      const where = query.status
        ? { status: query.status }
        : {
            status: {
              in: HOSTING_PURCHASE_PENDING_STATUSES as unknown as string[]
            }
          }

      const [total, applications] = await Promise.all([
        app.prisma.hostingPurchaseApplication.count({ where }),
        app.prisma.hostingPurchaseApplication.findMany({
          where,
          include: {
            account: {
              select: {
                id: true,
                nickname: true,
                phone: true
              }
            },
            model: {
              select: {
                id: true,
                name: true,
                brand: true,
                image: true
              }
            }
          },
          orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
          skip,
          take: query.pageSize
        })
      ])

      return success({
        applications: applications.map(toHostingPurchaseApplicationPayload),
        pagination: {
          current: query.page,
          pageSize: query.pageSize,
          total,
          pages: total === 0 ? 0 : Math.ceil(total / query.pageSize)
        }
      })
    } catch (error) {
      const message = error instanceof Error ? error.message : 'failed to load purchase applications'
      const statusCode = message === 'pc admin permission required' ? 403 : 400
      return sendError(reply, statusCode, mobile ? '托管购车申请读取失败，请重试' : message)
    }
  })

  app.post('/v1/hosting/purchase-applications/:id/review', { preHandler: [app.authenticate] }, async (request, reply) => {
    if (mobile) await ensurePlatformStaffPermission(app, request, 'hosting.purchase.review')
    try {
      if (!mobile) ensurePcAdminUser(request)
      const { id } = request.params as { id: string }
      const body = reviewHostingPurchaseApplicationSchema.parse(request.body)

      const application = await app.prisma.$transaction((tx) =>
        reviewHostingPurchaseApplication(tx, {
          applicationId: id,
          reviewerId: request.user.sub,
          action: body.action,
          reviewRemark: body.remark
        })
      )

      return success({
        ...toHostingPurchaseApplicationPayload(application),
        action: body.action
      })
    } catch (error) {
      const message = error instanceof Error ? error.message : 'failed to review purchase application'
      const statusCode =
        message === 'pc admin permission required'
          ? 403
          : message === 'purchase application not found'
            ? 404
            : message === 'purchase application already reviewed'
              ? 409
              : 400

      const mobileMessage = statusCode === 404 ? '未找到托管购车申请' : statusCode === 409 ? '申请已审核，请刷新后查看' : '请核对审核结果与备注'
      return sendError(reply, statusCode, mobile ? mobileMessage : message)
    }
  })
}
