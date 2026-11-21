import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  find: vi.fn(), claim: vi.fn(), read: vi.fn(), account: vi.fn(), balance: vi.fn(),
  withdrawal: vi.fn(), ledger: vi.fn(), fundingLot: vi.fn(), fundingMovement: vi.fn()
}))
vi.mock('../src/lib/prisma.js', () => ({ prisma: {
  $transaction: (fn: (tx: unknown) => unknown) => fn({
    $queryRaw: vi.fn().mockResolvedValue([]),
    walletTransfer: { findUnique: mocks.find, updateMany: mocks.claim, findUniqueOrThrow: mocks.read },
    account: { update: mocks.account, findUniqueOrThrow: mocks.balance }, walletWithdrawal: { update: mocks.withdrawal },
    walletFundingLot: { create: mocks.fundingLot }, walletFundingMovement: { create: mocks.fundingMovement },
    walletTransaction: { create: mocks.ledger }
  })
} }))
import { settleWalletWechatTransfer } from '../src/services/wechat-transfer-service.js'

describe('微信转账资金结算边界', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.find.mockResolvedValue({ id: 't1', transferNo: 'WT1', status: 'TRANSFERING', accountId: 'a1', withdrawalId: 'w1', amount: 10000 })
    mocks.claim.mockResolvedValue({ count: 1 })
    mocks.read.mockResolvedValue({ id: 't1' })
    mocks.balance.mockResolvedValue({ balance: 25000 })
    mocks.fundingLot.mockResolvedValue({ id: 'lot1' })
  })
  it('异常结果保留冻结资金并允许后续核查', async () => {
    await settleWalletWechatTransfer({ transferNo: 'WT1', state: 'ABNORMAL' })
    expect(mocks.account).not.toHaveBeenCalled()
    expect(mocks.ledger).not.toHaveBeenCalled()
  })
  it('失败退回使用原子更新后的真实余额', async () => {
    await settleWalletWechatTransfer({ transferNo: 'WT1', state: 'FAIL' })
    expect(mocks.account).toHaveBeenCalledTimes(1)
    expect(mocks.fundingLot).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ withdrawableAmount: 10000 }) }))
    expect(mocks.fundingMovement).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ lotId: 'lot1', amount: 10000 }) }))
    expect(mocks.ledger).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ balanceAfter: 25000, amount: 10000 }) }))
  })
  it('终态和重复通知不能再次退回余额', async () => {
    mocks.find.mockResolvedValue({ status: 'CLOSED' })
    await settleWalletWechatTransfer({ transferNo: 'WT1', state: 'CLOSED' })
    expect(mocks.claim).not.toHaveBeenCalled()
    expect(mocks.account).not.toHaveBeenCalled()
  })
  it('并发结算未取得状态更新权时不入账', async () => {
    mocks.claim.mockResolvedValue({ count: 0 })
    await settleWalletWechatTransfer({ transferNo: 'WT1', state: 'FAIL' })
    expect(mocks.account).not.toHaveBeenCalled()
  })
  it('拒绝未知状态', async () => {
    await expect(settleWalletWechatTransfer({ transferNo: 'WT1', state: 'UNKNOWN' })).rejects.toThrow('未知状态')
    expect(mocks.find).not.toHaveBeenCalled()
  })
})
