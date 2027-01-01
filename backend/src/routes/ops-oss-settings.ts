import { sealSystemConfig } from '../services/system-settings-service.js'
import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { success } from '../lib/response.js'
import { createHttpError, ensurePlatformStaffPermission } from './admin-helpers.js'
import { createAdminAuditLog } from './admin-system.js'
import { getSystemSettingDefinition, getSystemSettingPayload, redactSystemSettingConfig } from '../services/system-settings-service.js'

export function registerOpsOssSettings(app: FastifyInstance) {
  const path = '/v1/system/settings/oss'
  app.get(path, { preHandler: [app.authenticate] }, async (request, reply) => {
    reply.header('Cache-Control', 'private, no-store')
    await ensurePlatformStaffPermission(app, request, 'system.settings.manage')
    const { config, updatedAt } = await getSystemSettingPayload(app.prisma, 'oss')
    return success({ config: redactSystemSettingConfig('oss', config), updatedAt })
  })
  app.put(path, { preHandler: [app.authenticate] }, async (request, reply) => {
    reply.header('Cache-Control', 'private, no-store')
    await ensurePlatformStaffPermission(app, request, 'system.settings.manage')
    const body = z.object({ config: getSystemSettingDefinition('oss').schema, reason: z.string().trim().min(1).max(200), updatedAt: z.string().datetime().nullable() }).strict().parse(request.body)
    const result = await app.prisma.$transaction(async tx => {
      const previous = await getSystemSettingPayload(tx, 'oss')
      if (previous.updatedAt !== body.updatedAt) throw createHttpError(409, '配置已变化，请重新读取')
      if (body.config.endpoint !== previous.config.endpoint && body.config.accessKeySecret === '[REDACTED]' && previous.config.accessKeySecret) throw createHttpError(400, '更换存储端点时请重新填写访问密钥')
      const config = { ...body.config, accessKeySecret: body.config.accessKeySecret === '[REDACTED]' ? previous.config.accessKeySecret : body.config.accessKeySecret }
      if (config.enabled && (!config.endpoint || !config.region || !config.bucket || !config.accessKeyId || !config.accessKeySecret || !config.mediaBaseUrl)) throw createHttpError(400, '启用对象存储前请补齐连接参数与凭据')
      const data = { value: sealSystemConfig('oss', config), updatedById: request.user.sub }
      const changed = previous.updatedAt
        ? await tx.systemConfig.updateMany({ where: { category: 'oss', updatedAt: new Date(previous.updatedAt) }, data })
        : await tx.systemConfig.createMany({ data: [{ category: 'oss', ...data }], skipDuplicates: true })
      if (!changed.count) throw createHttpError(409, '配置已变化，请重新读取')
      const saved = await getSystemSettingPayload(tx, 'oss')
      const masked = redactSystemSettingConfig('oss', saved.config)
      await createAdminAuditLog({ prisma: tx }, { actorId: request.user.sub, actorPhone: request.user.phone, module: 'system', action: 'system.settings.update', targetType: 'system_setting', targetId: 'oss', reason: body.reason, before: { enabled: previous.config.enabled }, after: { enabled: saved.config.enabled, changedFields: Object.keys(config).filter(key => config[key as keyof typeof config] !== previous.config[key as keyof typeof config]) } })
      return { config: masked, updatedAt: saved.updatedAt }
    })
    return success(result)
  })
}
