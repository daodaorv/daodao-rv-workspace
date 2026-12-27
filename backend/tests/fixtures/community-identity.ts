import { sealSystemConfig } from '../../src/services/system-settings-service.js'
import { prisma } from '../../src/lib/prisma.js'
import { assertTestDataMutationAllowed } from '../../src/lib/test-data-mutation-guard.js'
export async function setupCommunityIdentity() {
  if (assertTestDataMutationAllowed().nodeEnv !== 'test') throw new Error('仅允许隔离测试')
  const account = await prisma.account.findUniqueOrThrow({ where: { phone: '13800000000' } })
  const old = await prisma.systemConfig.findUnique({ where: { category: 'wechat' } })
  const value = { appId: 'wxCommunityTest', enabled: true, appSecret: 'fixture-only' }
  await prisma.systemConfig.upsert({
    where: { category: 'wechat' },
    create: { category: 'wechat', value: sealSystemConfig('wechat', value) },
    update: { value: sealSystemConfig('wechat', value) }
  })
  const identity = await prisma.customerIdentity.create({
    data: {
      channel: 'wechat',
      externalId: 'community-test-only',
      accountId: account.id,
      metadata: { appId: value.appId }
    }
  })
  return async () => {
    await prisma.communityCheck.deleteMany({ where: { identityId: identity.id } })
    await prisma.customerIdentity.deleteMany({ where: { id: identity.id } })
    if (old)
      await prisma.systemConfig.update({
        where: { category: 'wechat' },
        data: { value: old.value as object }
      })
    else await prisma.systemConfig.deleteMany({ where: { category: 'wechat' } })
  }
}
