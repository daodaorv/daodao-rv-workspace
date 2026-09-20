import { describe, expect, it, vi } from 'vitest'
import { JunziqianClient } from '../src/services/junziqian-client.js'

const config = { appKey: 'test', appSecret: 'test-secret' }
const contract = {
  title: '测试合同', html: '<p>甲方签署处</p>', callbackUrl: 'https://callback.example.test/junziqian',
  signers: [{ fullName: '测试企业', identityType: 12 as const, identityCard: 'TEST-COMPANY', email: 'test@example.test', searchKey: '甲方签署处' }]
}

describe('君子签发起适配（模拟，不发送真实合同）', () => {
  it('发起使用 multipart、CA、手签及验证，不自动盖章', async () => {
    const transport = vi.fn<typeof fetch>().mockResolvedValue(new Response('{"success":true,"data":"APL123"}'))
  expect(await new JunziqianClient(config, { fetch: transport }).createPdfTemplateContract({ ...contract, templateNo: 'TPL-1', templateParams: { orderNo: 'O-1' }, title: '测试合同' })).toBe('APL123')
    const body = transport.mock.calls[0]?.[1]?.body as FormData
    expect(body).toBeInstanceOf(FormData)
    expect(body.get('serverCa')).toBe('1')
    expect(body.get('dealType')).toBe('0')
    expect(JSON.parse(String(body.get('signatories')))[0]).toMatchObject({ serverCaAuto: 0, noNeedVerify: 0 })
  })
  it('缺签字位置或重复身份在网络请求前拒绝', async () => {
    const transport = vi.fn<typeof fetch>()
    const client = new JunziqianClient(config, { fetch: transport })
  await expect(client.createPdfTemplateContract({ ...contract, templateNo: 'TPL-1', templateParams: {}, title: '测试合同', signers: [{ ...contract.signers[0], searchKey: '' }] })).rejects.toThrow('INVALID_SIGNER')
  await expect(client.createPdfTemplateContract({ ...contract, templateNo: 'TPL-1', templateParams: {}, title: '测试合同', signers: [...contract.signers, ...contract.signers] })).rejects.toThrow('DUPLICATE_SIGNER')
    expect(transport).not.toHaveBeenCalled()
  })
  it('请求超时不自动重建合同', async () => {
    const transport = vi.fn<typeof fetch>().mockRejectedValue(new Error('timeout'))
  await expect(new JunziqianClient(config, { fetch: transport }).createPdfTemplateContract({ ...contract, templateNo: 'TPL-1', templateParams: {}, title: '测试合同' })).rejects.toThrow()
    expect(transport).toHaveBeenCalledTimes(1)
  })
  it('已签未保全不能当作最终归档件；签署链接设置小程序域名参数', async () => {
    const transport = vi.fn<typeof fetch>().mockResolvedValueOnce(new Response('{"success":true,"data":1}'))
      .mockResolvedValueOnce(new Response('{"success":true,"data":"https://s.junziqian.com/test"}'))
    const client = new JunziqianClient(config, { fetch: transport })
    await expect(client.fileLink('APL123')).rejects.toThrow('NOT_PRESERVED')
    await client.signingLink('APL123', contract.signers[0]!)
    const body = transport.mock.calls[1]?.[1]?.body as URLSearchParams
    expect(body.get('useCustomDomain')).toBe('1')
    expect(body.get('validDays')).toBe('1')
  })
})
