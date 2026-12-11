import type { FastifyInstance, FastifyRequest } from "fastify";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { success } from "../lib/response.js";
import { createHttpError, getAdminAuthorizationContext } from "./admin-helpers.js";
import { persistMultipartUpload } from "../lib/upload-asset.js";
import { matchesMediaObjectKey } from "../lib/media-key.js";
import { resolveOssConfig } from "../services/oss-config-service.js";
import { findActiveCooperationPartner } from '../services/cooperation-partner-identity-service.js'

async function executorDirectories(
  app: FastifyInstance,
  accountId: string,
  serviceType?: string,
  storeId?: string,
) {
  const partner = await findActiveCooperationPartner(app.prisma, accountId)
  const account = await app.prisma.account.findUnique({ where: { id: accountId }, select: { status: true } })
  if (account?.status !== 'active') throw createHttpError(403, '当前账号已停用')
  return app.prisma.serviceExecutorDirectory.findMany({
    where: {
      status: "active",
      OR: [{ accountId }, ...(partner ? [{ partnerId: partner.id }] : [])],
      AND: [
        ...(serviceType ? [{ types: { some: { serviceCatalogItem: { serviceCode: serviceType } } } }] : []),
        ...(storeId
          ? [
              {
                OR: [
                  { stores: { none: {} } },
                  { stores: { some: { storeId } } },
                ],
              },
            ]
          : []),
      ],
    },
    select: { id: true, stores: { select: { storeId: true } }, types: { select: { serviceCatalogItem: { select: { serviceCode: true } } } } },
  });
}

async function requireExecutorDirectory(
  app: FastifyInstance,
  accountId: string,
  workOrder: {
    executorDirectoryId: string | null;
    serviceType: string;
    serviceCode?: string | null;
    storeId: string | null;
  },
) {
  const directories = await executorDirectories(
    app,
    accountId,
    workOrder.serviceCode ?? workOrder.serviceType,
    workOrder.storeId ?? undefined,
  );
  if (
    !workOrder.executorDirectoryId ||
    !directories.some((item) => item.id === workOrder.executorDirectoryId)
  )
    throw createHttpError(403, "当前账号无权执行该工单");
  return workOrder.executorDirectoryId;
}

function publicWorkOrder(row: {
  id: string;
  workOrderNo: string;
  serviceType: string;
  serviceCode: string | null;
  sourceType: string | null;
  sourceNo: string | null;
  vehicleId: string | null;
  storeId: string | null;
  status: string;
  assigneeId: string | null;
  executorAmountCents: number;
  requirementSnapshot: unknown;
  evidence: unknown;
  acceptedAt: Date | null;
  completedAt: Date | null;
}) {
  return {
    ...row,
    executorAmountCents: row.executorAmountCents,
    requirementSnapshot: row.requirementSnapshot,
    evidence: row.evidence,
    acceptedAt: row.acceptedAt,
    completedAt: row.completedAt,
  };
}

async function authorizeProxy(app: FastifyInstance, request: FastifyRequest, id: string) {
  const order = await app.prisma.serviceWorkOrder.findUnique({ where: { id }, include: { executorDirectory: true } })
  const directory = order?.executorDirectory
  if (!order || !directory || directory.status !== 'active') throw createHttpError(404, '未找到有效工单和执行主体')
  const partner = directory.subjectType === 'partner' && directory.partnerId
  if (directory.subjectType === 'technician' && directory.accountId) throw createHttpError(409, '该技师已绑定账号，请由技师提交')
  if (!partner && (directory.subjectType !== 'technician' || order.serviceType !== 'repair')) throw createHttpError(403, '该工单应由执行人自行提交')
  const { dataScope } = await getAdminAuthorizationContext(app, request, partner ? 'fulfillment.partner.record' : 'fulfillment.repair.record')
  if (dataScope.type !== 'store' || !dataScope.storeId || dataScope.storeId !== order.storeId) throw createHttpError(403, '仅执行门店可办理代录')
  if (partner && await app.prisma.cooperationPartnerAccountBinding.count({ where: { partnerId: partner, status: 'active', account: { status: 'active' } } })) throw createHttpError(409, '该合作方已有账号，请由合作方提交')
  if (!['published', 'returned_for_rework'].includes(order.status)) throw createHttpError(409, '当前工单不能代录完工')
  return { order, directory }
}

export async function registerOpsServiceWorkOrderRoutes(app: FastifyInstance) {
  app.get('/v1/service-work-orders/recordable', { preHandler: [app.authenticate] }, async request => {
    const { dataScope, permissions } = await getAdminAuthorizationContext(app, request)
    const choices: Prisma.ServiceWorkOrderWhereInput[] = []
    if (permissions.includes('fulfillment.repair.record')) choices.push({ serviceType: 'repair', executorDirectory: { status: 'active', subjectType: 'technician', accountId: null } })
    if (permissions.includes('fulfillment.partner.record')) choices.push({ executorDirectory: { status: 'active', subjectType: 'partner', partner: { accountBindings: { none: { status: 'active', account: { status: 'active' } } } } } })
    if (!dataScope.storeId || !choices.length) throw createHttpError(403, '当前账号没有本店工单代录权限')
    const { page, pageSize } = z.object({ page: z.coerce.number().int().positive().default(1), pageSize: z.coerce.number().int().min(1).max(50).default(20) }).parse(request.query)
    const where: Prisma.ServiceWorkOrderWhereInput = { storeId: dataScope.storeId, assigneeId: null, status: { in: ['published', 'returned_for_rework'] }, OR: choices }
    const [total, items] = await app.prisma.$transaction([
      app.prisma.serviceWorkOrder.count({ where }),
      app.prisma.serviceWorkOrder.findMany({ where, select: { id: true, workOrderNo: true, serviceType: true, serviceCode: true, status: true, sourceNo: true, executorDirectory: { select: { name: true, subjectType: true } } }, orderBy: { id: 'asc' }, skip: (page - 1) * pageSize, take: pageSize })
    ])
    return success({ items, page, total })
  })
  app.get(
    "/v1/service-work-orders/mine",
    { preHandler: [app.authenticate] },
    async (request) => {
      const query = z
        .object({
          status: z.string().trim().optional(),
          page: z.coerce.number().int().min(1).default(1),
          pageSize: z.coerce.number().int().min(1).max(50).default(20),
        })
        .parse(request.query);
      const account = await app.prisma.account.findUnique({
        where: { id: request.user.sub },
        select: { adminStoreId: true },
      });
      const directories = await executorDirectories(app, request.user.sub);
      if (!directories.length)
        throw createHttpError(403, "当前账号没有有效的服务执行目录");
      const directoryIds = directories.map((item) => item.id);
      const where: Prisma.ServiceWorkOrderWhereInput = {
        ...(query.status ? { status: query.status } : {}),
        AND: [
          {
            OR: [
              { executorDirectoryId: { in: directoryIds }, assigneeId: request.user.sub },
              {
                executorDirectoryId: { in: directoryIds },
                assigneeId: null,
                status: "published",
                ...(account?.adminStoreId ? { storeId: account.adminStoreId } : {}),
              },
              ...directories.map((directory): Prisma.ServiceWorkOrderWhereInput => ({
                executorDirectoryId: null,
                assigneeId: null,
                status: "published",
                serviceCode: "cleaning",
                AND: [
                  { serviceCode: { in: directory.types.map(item => item.serviceCatalogItem.serviceCode) } },
                  { storeId: directory.stores.length ? { in: directory.stores.map(item => item.storeId) } : { not: null } },
                  ...(account?.adminStoreId ? [{ storeId: account.adminStoreId }] : []),
                ],
              })),
            ],
          },
        ],
      };
      const [items, total] = await Promise.all([
        app.prisma.serviceWorkOrder.findMany({
          where,
          orderBy: [{ createdAt: "desc" }, { id: "desc" }],
          skip: (query.page - 1) * query.pageSize,
          take: query.pageSize,
          select: {
            id: true,
            workOrderNo: true,
            serviceType: true,
            serviceCode: true,
            sourceType: true,
            sourceNo: true,
            vehicleId: true,
            storeId: true,
            status: true,
            assigneeId: true,
            executorAmountCents: true,
            requirementSnapshot: true,
            evidence: true,
            acceptedAt: true,
            completedAt: true,
          },
        }),
        app.prisma.serviceWorkOrder.count({ where }),
      ]);
      return success({
        items,
        total,
        page: query.page,
        pageSize: query.pageSize,
      });
    },
  );

  app.post(
    "/v1/service-work-orders/:id/accept",
    { preHandler: [app.authenticate] },
    async (request) => {
      const { id } = z.object({ id: z.string().min(1) }).parse(request.params);
      const account = await app.prisma.account.findUnique({
        where: { id: request.user.sub },
        select: { adminStoreId: true },
      });
      const workOrder = await app.prisma.serviceWorkOrder.findUnique({
        where: { id },
        select: { executorDirectoryId: true, serviceType: true, serviceCode: true, storeId: true, status: true },
      });
      if (!workOrder) throw createHttpError(404, "服务工单不存在");
      const directories = await executorDirectories(app, request.user.sub, workOrder.serviceCode ?? workOrder.serviceType, workOrder.storeId ?? undefined);
      if (!directories.length) throw createHttpError(403, "当前账号无权执行该工单");
      if (workOrder.executorDirectoryId && !directories.some(item => item.id === workOrder.executorDirectoryId)) throw createHttpError(403, "当前账号无权执行该工单");
      if (!workOrder.executorDirectoryId && ((workOrder.serviceCode ?? workOrder.serviceType) !== 'cleaning' || !workOrder.storeId)) throw createHttpError(403, "该服务须先由管理员指定执行主体");
      await app.prisma.$transaction(async tx => {
        const row = await tx.serviceWorkOrder.updateMany({
          where: {
            id,
            status: { in: ["published", "returned_for_rework"] },
            executorDirectoryId: workOrder.executorDirectoryId,
            OR: [
              { assigneeId: null, status: "published", ...(account?.adminStoreId ? { storeId: account.adminStoreId } : {}) },
              { assigneeId: request.user.sub },
            ],
          },
          data: { status: "accepted", assigneeId: request.user.sub, executorDirectoryId: workOrder.executorDirectoryId ?? directories[0].id, acceptedAt: new Date(), acceptedById: request.user.sub },
        });
        if (row.count !== 1) throw createHttpError(409, "工单已被其他人员接单或不再可接");
        await tx.adminAuditLog.create({ data: { module: 'fulfillment', action: 'service_work_order.accept', actorId: request.user.sub, targetType: 'service_work_order', targetId: id, before: { status: workOrder.status }, after: { status: 'accepted', assigneeId: request.user.sub } } });
      });
      return success(
        publicWorkOrder(
          await app.prisma.serviceWorkOrder.findUniqueOrThrow({
            where: { id },
            select: {
              id: true,
              workOrderNo: true,
              serviceType: true,
              serviceCode: true,
              sourceType: true,
              sourceNo: true,
              vehicleId: true,
              storeId: true,
              status: true,
              assigneeId: true,
              executorAmountCents: true,
              requirementSnapshot: true,
              evidence: true,
              acceptedAt: true,
              completedAt: true,
            },
          }),
        ),
      );
    },
  );

  app.post(
    "/v1/service-work-orders/:id/evidence/upload",
    { preHandler: [app.authenticate] },
    async (request) => {
      const { id } = z.object({ id: z.string().min(1) }).parse(request.params);
      const workOrder = await app.prisma.serviceWorkOrder.findUnique({
        where: { id },
        select: {
          assigneeId: true,
          status: true,
          serviceType: true,
          storeId: true,
          executorDirectoryId: true,
        },
      });
      if (!workOrder) throw createHttpError(404, "服务工单不存在");
      if (workOrder.assigneeId !== request.user.sub) {
        await authorizeProxy(app, request, id)
      } else {
        await requireExecutorDirectory(app, request.user.sub, workOrder);
        if (workOrder.status !== "accepted") throw createHttpError(409, "只有已接单工单可以上传证据");
      }
      return success(
        await persistMultipartUpload(app, request, "service-work-order-evidence", {
          mediaOnly: true,
          maxBytes: 50 * 1024 * 1024,
          mediaDescriptor: { domain: 'service-work-orders', entityId: id, purpose: 'evidence', visibility: 'private' }
        }),
      );
    },
  );

  app.post(
    "/v1/service-work-orders/:id/rework-accept",
    { preHandler: [app.authenticate] },
    async (request) => {
      const { id } = z.object({ id: z.string().min(1) }).parse(request.params);
      const workOrder = await app.prisma.serviceWorkOrder.findUnique({
        where: { id },
        select: { executorDirectoryId: true, serviceType: true, serviceCode: true, storeId: true, status: true, assigneeId: true },
      });
      if (!workOrder) throw createHttpError(404, "服务工单不存在");
      await requireExecutorDirectory(app, request.user.sub, { ...workOrder, serviceType: workOrder.serviceCode ?? workOrder.serviceType });
      if (workOrder.status !== "returned_for_rework") throw createHttpError(409, "只有退回整改工单可以重新接单");
      await app.prisma.$transaction(async tx => {
        await tx.$queryRaw`SELECT \`id\` FROM \`ServiceWorkOrder\` WHERE \`id\` = ${id} FOR UPDATE`;
        const row = await tx.serviceWorkOrder.updateMany({
          where: { id, executorDirectoryId: workOrder.executorDirectoryId, status: "returned_for_rework", OR: [{ assigneeId: null }, { assigneeId: request.user.sub }] },
          data: { status: "accepted", assigneeId: request.user.sub, acceptedAt: new Date(), acceptedById: request.user.sub },
        });
        if (row.count !== 1) throw createHttpError(409, "工单已被其他人员重新接单或状态已变化");
        await tx.adminAuditLog.create({ data: { module: 'fulfillment', action: 'service_work_order.rework_accept', actorId: request.user.sub, targetType: 'service_work_order', targetId: id, before: { status: 'returned_for_rework' }, after: { status: 'accepted', assigneeId: request.user.sub } } });
      });
      return success({ id, status: 'accepted', assigneeId: request.user.sub });
    },
  );

  app.post(
    "/v1/service-work-orders/:id/complete",
    { preHandler: [app.authenticate] },
    async (request) => {
      const { id } = z.object({ id: z.string().min(1) }).parse(request.params);
      const body = z
        .object({ assetIds: z.array(z.string().trim().min(1)).min(1).max(30),
          proxy: z.object({ actualWorker: z.string().trim().min(1).max(120), result: z.string().trim().min(1).max(2000), serviceDocumentNo: z.string().trim().min(1).max(120).optional() }).strict().optional() })
        .strict()
        .parse(request.body);
      const workOrder = await app.prisma.serviceWorkOrder.findUnique({
        where: { id },
        select: { executorDirectoryId: true, serviceType: true, storeId: true },
      });
      if (!workOrder) throw createHttpError(404, "服务工单不存在");
      const proxy = body.proxy ? await authorizeProxy(app, request, id) : null
      if (!proxy) await requireExecutorDirectory(app, request.user.sub, workOrder);
      if (proxy?.directory.subjectType === 'partner' && !body.proxy?.serviceDocumentNo) throw createHttpError(400, '请填写合作服务单号并上传对应凭证')
      await app.prisma.$transaction(async tx => {
        const assetIds = [...new Set(body.assetIds)]
        const pathPrefix = tx.systemConfig ? (await resolveOssConfig(tx as any)).pathPrefix : ''
        const objectPrefix = [pathPrefix, 'private', 'service-work-orders', id].filter(Boolean).join('/') + '/'
        const candidates = await tx.fileAsset.findMany({
          where: { id: { in: assetIds }, uploadedBy: request.user.sub, storageProvider: 'oss', objectKey: { startsWith: objectPrefix } },
          select: { id: true, objectKey: true }
        })
        const assets = candidates.filter(asset => matchesMediaObjectKey(asset.objectKey, { domain: 'service-work-orders', entityId: id, purpose: 'evidence', visibility: 'private' }, pathPrefix))
        if (assets.length !== assetIds.length) throw createHttpError(400, '工单证据必须使用当前人员上传的私有 OSS 资产，不得提交 URL 或本地临时路径')
        const executorCondition: Prisma.ServiceWorkOrderWhereInput = proxy ? {
          status: proxy.order.status,
          assigneeId: null,
          executorDirectory: proxy.directory.subjectType === 'partner'
            ? { status: 'active', subjectType: 'partner', partnerId: proxy.directory.partnerId, partner: { accountBindings: { none: { status: 'active', account: { status: 'active' } } } } }
            : { status: 'active', subjectType: 'technician', accountId: null }
        } : { assigneeId: request.user.sub, status: 'accepted' }
        const row = await tx.serviceWorkOrder.updateMany({
          where: { id, executorDirectoryId: workOrder.executorDirectoryId, storeId: workOrder.storeId, ...executorCondition },
          data: { status: 'pending_acceptance', evidence: assetIds, completedAt: new Date() }
        })
        if (row.count !== 1) throw createHttpError(409, '工单状态或执行主体已变化，请刷新后重新办理')
        await tx.fileAssetReference.deleteMany({ where: { ownerType: 'service_work_order', ownerId: id, field: 'evidence' } })
        await tx.fileAssetReference.createMany({ data: assetIds.map((assetId, sort) => ({ assetId, ownerType: 'service_work_order', ownerId: id, field: 'evidence', purpose: 'evidence', sort, visibility: 'private' })), skipDuplicates: true })
        await tx.adminAuditLog.create({ data: { module: 'fulfillment', action: proxy ? 'service_work_order.proxy_complete' : 'service_work_order.complete', actorId: request.user.sub, targetType: 'service_work_order', targetId: id, before: { status: proxy?.order.status ?? 'accepted' }, after: { status: 'pending_acceptance', evidence: assetIds, ...(proxy && body.proxy ? { ...body.proxy, executorDirectoryId: proxy.directory.id, partnerId: proxy.directory.partnerId } : {}) } } });
      });
      return success(
        publicWorkOrder(
          await app.prisma.serviceWorkOrder.findUniqueOrThrow({
            where: { id },
            select: {
              id: true,
              workOrderNo: true,
              serviceType: true,
              serviceCode: true,
              sourceType: true,
              sourceNo: true,
              vehicleId: true,
              storeId: true,
              status: true,
              assigneeId: true,
              executorAmountCents: true,
              requirementSnapshot: true,
              evidence: true,
              acceptedAt: true,
              completedAt: true,
            },
          }),
        ),
      );
    },
  );
}
