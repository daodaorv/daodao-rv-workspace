import { BusinessHttpError } from '../lib/http-error.js'
import { unresolvedOwnerPlan } from '../services/hosting-owner-plans.js'
import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { success } from '../lib/response.js'
import { ensurePlatformStaffPermission } from './admin-helpers.js'
import {
  HOSTING_OWNER_CAR_PENDING_STATUSES,
  reviewHostingOwnerCarApplication,
  toHostingOwnerCarApplicationPayload
} from '../services/hosting-service.js'

const listHostingOwnerCarApplicationsQuerySchema = z.object({
  status: z.enum(['pending', 'approved', 'rejected', 'verify_pending', 'verified']).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(20)
})

const reviewHostingOwnerCarApplicationSchema = z.object({
  action: z.enum(['approve', 'reject']),
  remark: z.string().trim().max(200).optional()
})

function sendError(reply: { status: (code: number) => { send: (payload: unknown) => unknown } }, statusCode: number, message: string) {
  return reply.status(statusCode).send({
    code: statusCode,
    message,
    data: null
  })
}

export async function registerAdminHostingOwnerCarApplicationRoutes(app: FastifyInstance, mobile = false) {
  app.get('/v1/hosting/owner-car-applications', { preHandler: [app.authenticate] }, async (request, reply) => {
    await ensurePlatformStaffPermission(app, request, 'hosting.owner_car.review')
    try {
      const query = listHostingOwnerCarApplicationsQuerySchema.parse(request.query)
      const skip = (query.page - 1) * query.pageSize
      const where = query.status
        ? { status: query.status }
        : {
            status: {
              in: HOSTING_OWNER_CAR_PENDING_STATUSES as unknown as string[]
            }
          }

      const [total, applications] = await Promise.all([
        app.prisma.hostingOwnerCarApplication.count({ where }),
        app.prisma.hostingOwnerCarApplication.findMany({
          where,
          include: {
            account: {
              select: {
                id: true,
                nickname: true,
                phone: true
              }
            },
            city: {
              select: {
                id: true,
                name: true
              }
            },
            store: {
              select: {
                id: true,
                name: true,
                address: true,
                phone: true,
                latitude: true,
                longitude: true,
                businessHours: true,
                vehicleCount: true,
                rating: true,
                images: true,
                facilities: true,
                services: true
              }
            },
            fulfillmentTasks: {
              where: {
                taskType: 'hosting_verify'
              },
              include: {
                assignee: {
                  select: {
                    id: true,
                    nickname: true,
                    phone: true
                  }
                }
              },
              orderBy: [
                {
                  updatedAt: 'desc'
                },
                {
                  createdAt: 'desc'
                }
              ]
            }
          },
          orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
          skip,
          take: query.pageSize
        })
      ])

      return success({
        applications: applications.map(toHostingOwnerCarApplicationPayload),
        pagination: {
          current: query.page,
          pageSize: query.pageSize,
          total,
          pages: total === 0 ? 0 : Math.ceil(total / query.pageSize)
        }
      })
    } catch (error) {
      const message = error instanceof Error ? error.message : 'failed to load owner-car applications'
      const statusCode = message === 'pc admin permission required' ? 403 : 400
      return sendError(reply, statusCode, mobile ? '自有车托管申请读取失败，请重试' : message)
    }
  })

  app.post('/v1/hosting/owner-car-applications/:id/review', { preHandler: [app.authenticate] }, async (request, reply) => {
    await ensurePlatformStaffPermission(app, request, 'hosting.owner_car.review')
    try {
      const { id } = request.params as { id: string }
      const body = reviewHostingOwnerCarApplicationSchema.parse(request.body)

      const application = await app.prisma.$transaction((tx) =>
        reviewHostingOwnerCarApplication(tx, {
          applicationId: id,
          reviewerId: request.user.sub,
          actorType: request.user.userType,
          action: body.action,
          reviewRemark: body.remark
        })
      )

      return success({
        ...toHostingOwnerCarApplicationPayload(application),
        action: body.action
      })
    } catch (error) {
      if (error instanceof BusinessHttpError) return sendError(reply, error.statusCode, error.message)
      const message = error instanceof Error ? error.message : 'failed to review owner-car application'
      const statusCode =
        message === 'pc admin permission required'
          ? 403
          : message === 'owner-car application not found'
            ? 404
            : message === 'owner-car application already reviewed'
              ? 409
              : [unresolvedOwnerPlan, '托管申请媒体尚未完成，暂不能审核通过'].includes(message)
                ? 409
                : 400

      const mobileMessage = [unresolvedOwnerPlan, '托管申请媒体尚未完成，暂不能审核通过'].includes(message) ? message :
        statusCode === 404 ? '未找到自有车托管申请' : statusCode === 409 ? '申请已审核，请刷新后查看' : '请核对审核结果与备注'
      if (message === 'owner-car application already reviewed') return sendError(reply, 409, '申请已处理或已签约，请刷新后查看')
      return sendError(reply, statusCode, mobile ? mobileMessage : message)
    }
  })
}
