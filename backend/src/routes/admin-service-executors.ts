import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { success } from "../lib/response.js";
import { createHttpError, getAdminDataScope } from "./admin-helpers.js";

const types = z
  .array(z.enum(["cleaning", "repair", "maintenance", "inspection"]))
  .min(1)
  .max(4);
const input = z
  .object({
    name: z.string().trim().min(2).max(120),
    subjectType: z.enum(["account", "partner", "technician"]),
    accountId: z.string().trim().nullable().optional(),
    partnerId: z.string().trim().nullable().optional(),
    status: z.enum(["active", "inactive"]).default("active"),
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
  } else if (data.subjectType === "technician") {
    if (data.accountId || data.partnerId || !data.serviceTypes.includes("repair"))
      throw createHttpError(400, "无账号技师应登记维修服务并使用独立人员档案");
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
    data.storeIds.length &&
    (await app.prisma.store.count({ where: { id: { in: data.storeIds } } })) !==
      data.storeIds.length
  )
    throw createHttpError(400, "所选门店存在无效项");
}
async function resolveServiceTypes(app: FastifyInstance, serviceTypes: string[]) {
  const items = await app.prisma.serviceCatalogItem.findMany({ where: { serviceCode: { in: serviceTypes }, status: 'active' }, select: { id: true, serviceCode: true } })
  if (items.length !== serviceTypes.length) throw createHttpError(400, '服务类型必须来自启用的服务目录')
  return items
}
function output(row: any) {
  return {
    ...row,
    serviceTypes: row.types.map((x: any) => x.serviceCatalogItem?.serviceCode).filter(Boolean),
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
                  { name: { contains: q.keyword } },
                ],
              }
            : {}),
        },
        include: {
          types: { include: { serviceCatalogItem: { select: { serviceCode: true } } } },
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
      const catalogItems = await resolveServiceTypes(app, body.serviceTypes)
      const row = await app.prisma.serviceExecutorDirectory.create({
        data: {
          name: body.name,
          subjectType: body.subjectType,
          accountId: body.accountId ?? null,
          partnerId: body.partnerId ?? null,
          status: body.status,
          remark: body.remark,
          createdById: request.user.sub,
          types: {
            create: body.serviceTypes.map((serviceType) => ({ serviceCatalogItemId: catalogItems.find(item => item.serviceCode === serviceType)!.id })),
          },
          stores: { create: body.storeIds.map((storeId) => ({ storeId })) },
        },
        include: {
          types: { include: { serviceCatalogItem: { select: { serviceCode: true } } } },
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
      const catalogItems = await resolveServiceTypes(app, body.serviceTypes)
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
            name: body.name,
            subjectType: body.subjectType,
            accountId: body.accountId ?? null,
            partnerId: body.partnerId ?? null,
            status: body.status,
            remark: body.remark,
            types: {
              create: body.serviceTypes.map((serviceType) => ({ serviceCatalogItemId: catalogItems.find(item => item.serviceCode === serviceType)!.id })),
            },
            stores: { create: body.storeIds.map((storeId) => ({ storeId })) },
          },
          include: {
          types: { include: { serviceCatalogItem: { select: { serviceCode: true } } } },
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
