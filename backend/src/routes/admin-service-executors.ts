import type { FastifyInstance } from "fastify";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { success } from "../lib/response.js";
import { createHttpError, getAdminDataScope } from "./admin-helpers.js";

const types = z
  .array(z.enum(["cleaning", "repair", "maintenance", "inspection"]))
  .min(1)
  .max(4);
const input = z
  .object({
    executorNo: z.string().trim().min(2).max(80),
    name: z.string().trim().min(2).max(120),
    subjectType: z.enum(["account", "partner"]),
    accountId: z.string().trim().nullable().optional(),
    partnerId: z.string().trim().nullable().optional(),
    status: z.enum(["active", "inactive"]).default("active"),
    effectiveFrom: z.string().datetime({ offset: true }).nullable().optional(),
    effectiveTo: z.string().datetime({ offset: true }).nullable().optional(),
    serviceTypes: types,
    storeIds: z.array(z.string().trim().min(1)).max(100).default([]),
    remark: z.string().trim().max(500).default(""),
  })
  .strict();

async function platformOnly(
  app: FastifyInstance,
  request: Parameters<typeof getAdminDataScope>[1],
) {
  const scope = await getAdminDataScope(app, request);
  if (scope.type !== "platform")
    throw createHttpError(403, "服务执行目录仅平台授权人员可维护");
}
async function validateSubject(
  app: FastifyInstance,
  data: z.infer<typeof input>,
) {
  if (data.subjectType === "account") {
    if (!data.accountId) throw createHttpError(400, "账号主体必须绑定账号");
    const account = await app.prisma.account.findUnique({
      where: { id: data.accountId },
      select: { id: true, status: true },
    });
    if (!account || account.status !== "active")
      throw createHttpError(400, "只能绑定有效账号");
    if (data.partnerId)
      throw createHttpError(400, "账号主体不能同时绑定合作方");
  } else {
    if (!data.partnerId) throw createHttpError(400, "合作方主体必须绑定合作方");
    const partner = await app.prisma.cooperationPartner.findUnique({
      where: { id: data.partnerId },
      select: { id: true, status: true },
    });
    if (!partner || partner.status !== "active")
      throw createHttpError(400, "只能绑定有效合作方");
    if (data.accountId)
      throw createHttpError(400, "合作方主体不能同时绑定账号");
  }
  if (
    data.effectiveFrom &&
    data.effectiveTo &&
    Date.parse(data.effectiveTo) < Date.parse(data.effectiveFrom)
  )
    throw createHttpError(400, "失效时间不能早于生效时间");
  if (
    data.storeIds.length &&
    (await app.prisma.store.count({ where: { id: { in: data.storeIds } } })) !==
      data.storeIds.length
  )
    throw createHttpError(400, "所选门店存在无效项");
}
function output(row: any) {
  return {
    ...row,
    serviceTypes: row.types.map((x: any) => x.serviceType),
    storeIds: row.stores.map((x: any) => x.storeId),
    types: undefined,
    stores: undefined,
  };
}

export async function registerAdminServiceExecutorRoutes(app: FastifyInstance) {
  app.get(
    "/v1/cooperation/service-executors",
    { preHandler: [app.authenticate] },
    async (request) => {
      await platformOnly(app, request);
      const q = z
        .object({
          keyword: z.string().trim().default(""),
          status: z.enum(["active", "inactive"]).optional(),
        })
        .parse(request.query);
      const rows = await app.prisma.serviceExecutorDirectory.findMany({
        where: {
          ...(q.status ? { status: q.status } : {}),
          ...(q.keyword
            ? {
                OR: [
                  { executorNo: { contains: q.keyword } },
                  { name: { contains: q.keyword } },
                ],
              }
            : {}),
        },
        include: {
          types: true,
          stores: true,
          account: { select: { id: true, phone: true, nickname: true } },
          partner: { select: { id: true, partnerNo: true, name: true } },
        },
        orderBy: [{ status: "asc" }, { name: "asc" }],
      });
      return success(rows.map(output));
    },
  );
  app.post(
    "/v1/cooperation/service-executors",
    { preHandler: [app.authenticate] },
    async (request) => {
      await platformOnly(app, request);
      const body = input.parse(request.body);
      await validateSubject(app, body);
      if (
        await app.prisma.serviceExecutorDirectory.findUnique({
          where: { executorNo: body.executorNo },
          select: { id: true },
        })
      )
        throw createHttpError(409, "执行目录编号已存在");
      const row = await app.prisma.serviceExecutorDirectory.create({
        data: {
          executorNo: body.executorNo,
          name: body.name,
          subjectType: body.subjectType,
          accountId: body.accountId ?? null,
          partnerId: body.partnerId ?? null,
          status: body.status,
          effectiveFrom: body.effectiveFrom
            ? new Date(body.effectiveFrom)
            : null,
          effectiveTo: body.effectiveTo ? new Date(body.effectiveTo) : null,
          remark: body.remark,
          createdById: request.user.sub,
          types: {
            create: body.serviceTypes.map((serviceType) => ({ serviceType })),
          },
          stores: { create: body.storeIds.map((storeId) => ({ storeId })) },
        },
        include: {
          types: true,
          stores: true,
          account: { select: { id: true, phone: true, nickname: true } },
          partner: { select: { id: true, partnerNo: true, name: true } },
        },
      });
      return success(output(row));
    },
  );
  app.put(
    "/v1/cooperation/service-executors/:id",
    { preHandler: [app.authenticate] },
    async (request) => {
      await platformOnly(app, request);
      const { id } = z.object({ id: z.string().min(1) }).parse(request.params);
      const body = input.parse(request.body);
      await validateSubject(app, body);
      const existing = await app.prisma.serviceExecutorDirectory.findUnique({
        where: { id },
        select: {
          id: true,
          subjectType: true,
          accountId: true,
          partnerId: true,
          _count: { select: { workOrders: true } },
        },
      });
      if (!existing) throw createHttpError(404, "执行目录不存在");
      const duplicate = await app.prisma.serviceExecutorDirectory.findFirst({
        where: { executorNo: body.executorNo, NOT: { id } },
        select: { id: true },
      });
      if (duplicate) throw createHttpError(409, "执行目录编号已存在");
      if (
        existing._count.workOrders > 0 &&
        (existing.subjectType !== body.subjectType ||
          existing.accountId !== (body.accountId ?? null) ||
          existing.partnerId !== (body.partnerId ?? null))
      )
        throw createHttpError(
          409,
          "已有工单引用的执行目录不能更换应付主体，请停用后新建目录",
        );
      const row = await app.prisma.$transaction(async (tx) => {
        await tx.serviceExecutorDirectoryType.deleteMany({
          where: { executorDirectoryId: id },
        });
        await tx.serviceExecutorDirectoryStore.deleteMany({
          where: { executorDirectoryId: id },
        });
        return tx.serviceExecutorDirectory.update({
          where: { id },
          data: {
            executorNo: body.executorNo,
            name: body.name,
            subjectType: body.subjectType,
            accountId: body.accountId ?? null,
            partnerId: body.partnerId ?? null,
            status: body.status,
            effectiveFrom: body.effectiveFrom
              ? new Date(body.effectiveFrom)
              : null,
            effectiveTo: body.effectiveTo ? new Date(body.effectiveTo) : null,
            remark: body.remark,
            types: {
              create: body.serviceTypes.map((serviceType) => ({ serviceType })),
            },
            stores: { create: body.storeIds.map((storeId) => ({ storeId })) },
          },
          include: {
            types: true,
            stores: true,
            account: { select: { id: true, phone: true, nickname: true } },
            partner: { select: { id: true, partnerNo: true, name: true } },
          },
        });
      });
      return success(output(row));
    },
  );
}
