import type { FastifyInstance } from 'fastify'
import type { AppConfig } from '../config.js'
import { z } from 'zod'
import { success } from '../lib/response.js'
import { acquireTransactionLock } from '../lib/transaction-lock.js'
import { pdfTemplateLock, publishedVersions, readPdfTemplates } from '../services/contract-template-registry.js'
import { createHttpError } from './admin-helpers.js'

const types = ['user_agreement', 'privacy_policy'] as const
const confirmation = z.object({
  businessType: z.enum(types),
  version: z.number().int().positive().max(10000),
  confirmed: z.literal(true)
}).strict()

type ConsentRecord = {
  businessType: typeof types[number]
  version: number
  action: 'confirm'
  confirmedAt: Date
  source: 'miniprogram' | 'admin' | 'ops'
}

// Only the isolated contract fixture supplies this option. Normal startup never queries the draft table.
export async function consentDraftEnabled(app: FastifyInstance, config: AppConfig, database?: string) {
  if (!database || config.nodeEnv !== 'test' || process.env.NODE_ENV !== 'test' ||
      process.env.ALLOW_TEST_DATA_MUTATION !== 'true' || !config.isolatedTestToken ||
      config.databaseUrl !== process.env.TEST_DATABASE_URL || config.databaseUrl !== process.env.DATABASE_URL ||
      !/^daodao_test_run_[a-z0-9][a-z0-9-]{2,47}$/.test(database)) return false
  const target = new URL(config.databaseUrl)
  if (target.protocol !== 'mysql:' || !['localhost', '127.0.0.1', '[::1]'].includes(target.hostname) ||
      target.pathname !== '/' + database) return false
  const rows = await app.prisma.$queryRaw<{ name: string }[]>`
    SELECT DATABASE() AS name FROM information_schema.TABLES
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'AgreementConsent' AND TABLE_TYPE = 'BASE TABLE'
  `
  return rows.length === 1 && rows[0].name === database
}

export function registerAgreementConsents(app: FastifyInstance, source: ConsentRecord['source'], enabled: boolean) {
  app.route({
    method: ['GET', 'POST'], url: '/v1/agreements/me', preHandler: [app.authenticate],
    async handler(request, reply) {
      reply.header('Cache-Control', 'private, no-store')
      if (!enabled) throw createHttpError(503, '协议确认记录暂未开放')
      if (request.user.userType !== (source === 'miniprogram' ? 'customer' : 'staff')) {
        throw createHttpError(403, '请使用本端对应的本人账号')
      }
      if (Object.keys(request.query as object).length) throw createHttpError(400, '仅支持查询本人协议记录')
      const input = request.method === 'POST' ? confirmation.safeParse(request.body) : undefined
      if (input && !input.success) throw createHttpError(400, '请单独确认一个文种及其发布版本')
      const accountId = request.user.sub
      return app.prisma.$transaction(async tx => {
        // Serialize validation and insertion with PDF publication, including concurrent retries.
        if (input) await acquireTransactionLock(tx, pdfTemplateLock)
        const templates = await readPdfTemplates(tx)
        if (input) {
          const { businessType, version } = input.data
          if (publishedVersions(templates, businessType)[0]?.version !== version) {
            throw createHttpError(409, '协议尚未发布或版本已变化，请刷新后重新查看')
          }
          await tx.$executeRaw`
            INSERT INTO AgreementConsent (accountId, businessType, version, action, source)
            VALUES (${accountId}, ${businessType}, ${version}, 'confirm', ${source})
            ON DUPLICATE KEY UPDATE version = version
          `
        }
        const records = await tx.$queryRaw<ConsentRecord[]>`
          SELECT businessType, version, action, confirmedAt, source FROM AgreementConsent
          WHERE accountId = ${accountId} ORDER BY confirmedAt DESC, businessType ASC
        `
        const documents = types.map(businessType => {
          const versions = publishedVersions(templates, businessType)
          const version = versions[0]?.version ?? null
          const last = records.filter(r => r.businessType === businessType).reduce((max, r) => Math.max(max, r.version), 0)
          const status = !version ? 'unpublished' : !last ? 'required' : last === version ? 'confirmed'
            : versions.some(t => t.version > last && t.requiresReconfirmation) ? 'reconfirm' : 'updated'
          return { businessType, version, status }
        })
        return success({ documents, records })
      })
    }
  })
}
