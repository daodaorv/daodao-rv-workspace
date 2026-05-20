import { Prisma } from '@prisma/client'
import { customAlphabet } from 'nanoid'
import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { success } from '../../lib/response.js'
import { findAccountById, toUserPayload, updateProfile } from '../../services/account-service.js'
import { getWalletSummary } from '../../services/wallet-service.js'
import { createHttpError, buildPagination, toIsoString } from '../admin-helpers.js'
import {
  findSystemRoleDefinition,
  isStaffApplicationRoleAllowed
} from '../../services/system-role-service.js'

const staffApplicationNoAlphabet = customAlphabet('0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ', 6)

const updateProfileSchema = z.object({
  nickname: z.string().min(2).max(20).optional(),
  avatar: z.string().min(1).optional(),
  gender: z.number().int().min(0).max(2).nullable().optional()
})

const listStaffApplicationsQuerySchema = z.object({
  status: z.enum(['pending', 'approved', 'rejected']).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(20)
})

const submitStaffApplicationSchema = z.object({
  targetUserType: z.enum(['pc_admin', 'mobile_admin']),
  roleCode: z.string().trim().min(1).max(64),
  applicantName: z.string().trim().min(1).max(60),
  applicantPhone: z.string().trim().min(6).max(20),
  storeId: z.string().trim().max(64).optional(),
  identityDocumentNo: z.string().trim().max(64).optional(),
  identityDocumentFront: z.string().trim().url().max(500).optional(),
  identityDocumentBack: z.string().trim().url().max(500).optional(),
  businessLicenseImage: z.string().trim().url().max(500).optional(),
  reason: z.string().trim().min(1).max(300)
})

function generateStaffApplicationNo() {
  const now = new Date()
  const date = [
    now.getFullYear(),
    `${now.getMonth() + 1}`.padStart(2, '0'),
    `${now.getDate()}`.padStart(2, '0')
  ].join('')
  return `SAA${date}${staffApplicationNoAlphabet()}`
}

function blankToNull(value?: string) {
  const normalized = value?.trim()
  return normalized ? normalized : null
}

function toStaffApplicationPayload(application: {
  id: string
  applicationNo: string
  accountId: string
  targetUserType: string
  roleCode: string
  applicantName: string
  applicantPhone: string
  storeId: string | null
  identityDocumentNo: string | null
  identityDocumentFront: string | null
  identityDocumentBack: string | null
  businessLicenseImage: string | null
  reason: string
  status: string
  reviewRemark: string | null
  reviewedAt: Date | null
  reviewedById: string | null
  createdAt: Date
  updatedAt: Date
}) {
  return {
    id: application.id,
    applicationNo: application.applicationNo,
    accountId: application.accountId,
    targetUserType: application.targetUserType,
    roleCode: application.roleCode,
    applicantName: application.applicantName,
    applicantPhone: application.applicantPhone,
    storeId: application.storeId,
    identityDocumentNo: application.identityDocumentNo,
    identityDocumentFront: application.identityDocumentFront,
    identityDocumentBack: application.identityDocumentBack,
    businessLicenseImage: application.businessLicenseImage,
    reason: application.reason,
    status: application.status,
    reviewRemark: application.reviewRemark,
    reviewedAt: toIsoString(application.reviewedAt),
    reviewedById: application.reviewedById,
    createdAt: application.createdAt.toISOString(),
    updatedAt: application.updatedAt.toISOString()
  }
}

export async function registerUserRoutes(app: FastifyInstance) {
  app.get('/v1/users/profile', { preHandler: [app.authenticate] }, async (request, reply) => {
    const account = await findAccountById(request.user.sub)
    if (!account) {
      return reply.status(404).send({ code: 404, message: '用户不存在', data: null })
    }

    return success(await toUserPayload(account))
  })

  app.put('/v1/users/profile', { preHandler: [app.authenticate] }, async (request, reply) => {
    const body = updateProfileSchema.parse(request.body)
    const account = await updateProfile(request.user.sub, body)

    if (!account) {
      return reply.status(404).send({ code: 404, message: '用户不存在', data: null })
    }

    return success(await toUserPayload(account))
  })

  app.get('/v1/users/wallet', { preHandler: [app.authenticate] }, async (request, reply) => {
    const account = await findAccountById(request.user.sub)
    if (!account) {
      return reply.status(404).send({ code: 404, message: '用户不存在', data: null })
    }

    const summary = await getWalletSummary(request.user.sub)
    if (!summary) {
      return reply.status(404).send({ code: 404, message: '用户不存在', data: null })
    }

    return success(summary)
  })

  app.post('/v1/users/staff-applications', { preHandler: [app.authenticate] }, async (request) => {
    const body = submitStaffApplicationSchema.parse(request.body)
    const role = findSystemRoleDefinition(body.roleCode)

    if (!role || !isStaffApplicationRoleAllowed(body.targetUserType, body.roleCode)) {
      throw createHttpError(400, 'staff application role invalid')
    }

    if (body.roleCode === 'store_operator') {
      const storeId = blankToNull(body.storeId)
      if (!storeId) {
        throw createHttpError(400, 'staff account application store binding required')
      }
      const store = await app.prisma.store.findUnique({
        where: { id: storeId },
        select: { id: true }
      })
      if (!store) {
        throw createHttpError(404, 'store not found')
      }
    }

    const existingPending = await app.prisma.staffAccountApplication.findFirst({
      where: {
        accountId: request.user.sub,
        status: 'pending'
      }
    })
    if (existingPending) {
      throw createHttpError(409, 'staff account application already pending')
    }

    const created = await app.prisma.staffAccountApplication.create({
      data: {
        applicationNo: generateStaffApplicationNo(),
        accountId: request.user.sub,
        targetUserType: body.targetUserType,
        roleCode: body.roleCode,
        applicantName: body.applicantName,
        applicantPhone: body.applicantPhone,
        storeId: blankToNull(body.storeId),
        identityDocumentNo: blankToNull(body.identityDocumentNo),
        identityDocumentFront: blankToNull(body.identityDocumentFront),
        identityDocumentBack: blankToNull(body.identityDocumentBack),
        businessLicenseImage: blankToNull(body.businessLicenseImage),
        reason: body.reason
      }
    })

    return success(toStaffApplicationPayload(created))
  })

  app.get('/v1/users/staff-applications', { preHandler: [app.authenticate] }, async (request) => {
    const query = listStaffApplicationsQuerySchema.parse(request.query)
    const where: Prisma.StaffAccountApplicationWhereInput = {
      accountId: request.user.sub,
      status: query.status
    }
    const skip = (query.page - 1) * query.pageSize
    const [total, applications] = await Promise.all([
      app.prisma.staffAccountApplication.count({ where }),
      app.prisma.staffAccountApplication.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip,
        take: query.pageSize
      })
    ])

    return success({
      applications: applications.map(toStaffApplicationPayload),
      pagination: buildPagination({
        page: query.page,
        pageSize: query.pageSize,
        total
      })
    })
  })
}
