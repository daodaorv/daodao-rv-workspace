import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { success } from '../lib/response.js'
import {
  HOSTING_SELF_USE_PENDING_STATUSES,
  reviewHostingSelfUseRequest,
  toHostingSelfUseRequestPayload
} from '../services/hosting-self-use-service.js'

const listHostingSelfUseRequestsQuerySchema = z.object({
  status: z.enum(['pending', 'approved', 'rejected']).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(20)
})

const reviewHostingSelfUseRequestSchema = z.object({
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

export async function registerAdminHostingSelfUseRequestRoutes(app: FastifyInstance) {
  app.get('/v1/hosting/self-use-requests', { preHandler: [app.authenticate] }, async (request, reply) => {
    try {
      ensurePcAdminUser(request)
      const query = listHostingSelfUseRequestsQuerySchema.parse(request.query)
      const skip = (query.page - 1) * query.pageSize
      const where = query.status
        ? { status: query.status }
        : {
            status: {
              in: HOSTING_SELF_USE_PENDING_STATUSES as unknown as string[]
            }
          }

      const [total, applications] = await Promise.all([
        app.prisma.hostingSelfUseRequest.count({ where }),
        app.prisma.hostingSelfUseRequest.findMany({
          where,
          include: {
            account: {
              select: {
                id: true,
                nickname: true,
                phone: true
              }
            },
            binding: {
              include: {
                vehicle: {
                  include: {
                    store: {
                      include: {
                        city: true
                      }
                    }
                  }
                }
              }
            },
            vehicle: {
              include: {
                store: {
                  include: {
                    city: true
                  }
                }
              }
            },
            pickupStore: {
              include: {
                city: true
              }
            },
            returnStore: {
              include: {
                city: true
              }
            },
            order: {
              include: {
                fulfillmentTasks: {
                  orderBy: [{ createdAt: 'asc' }]
                }
              }
            }
          },
          orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
          skip,
          take: query.pageSize
        })
      ])

      return success({
        applications: applications.map(toHostingSelfUseRequestPayload),
        pagination: {
          current: query.page,
          pageSize: query.pageSize,
          total,
          pages: total === 0 ? 0 : Math.ceil(total / query.pageSize)
        }
      })
    } catch (error) {
      const message = error instanceof Error ? error.message : 'failed to load self-use applications'
      const statusCode = message === 'pc admin permission required' ? 403 : 400
      return sendError(reply, statusCode, message)
    }
  })

  app.post('/v1/hosting/self-use-requests/:id/review', { preHandler: [app.authenticate] }, async (request, reply) => {
    try {
      ensurePcAdminUser(request)
      const { id } = request.params as { id: string }
      const body = reviewHostingSelfUseRequestSchema.parse(request.body)

      const application = await app.prisma.$transaction((tx) =>
        reviewHostingSelfUseRequest(tx, {
          applicationId: id,
          reviewerId: request.user.sub,
          action: body.action,
          reviewRemark: body.remark
        })
      )

      if (!application) {
        return sendError(reply, 500, 'failed to review self-use application')
      }

      return success({
        ...toHostingSelfUseRequestPayload(application),
        action: body.action
      })
    } catch (error) {
      const message = error instanceof Error ? error.message : 'failed to review self-use application'
      const statusCode =
        message === 'pc admin permission required'
          ? 403
          : message === 'self-use application not found'
            ? 404
            : message === 'self-use application already reviewed' || message === 'hosting self-use window unavailable'
              ? 409
              : 400

      return sendError(reply, statusCode, message)
    }
  })
}
