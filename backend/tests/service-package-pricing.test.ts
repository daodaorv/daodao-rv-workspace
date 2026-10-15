import { describe, expect, it } from 'vitest'
import { validateFixedServicePackage } from '../src/services/service-package.js'

describe('固定整备套餐价格', () => {
  it('接受固定套餐并冻结服务明细与执行价', () => {
    expect(validateFixedServicePackage({
      serviceCode: 'cleaning',
      executorAmountCents: 18000,
      packageSnapshot: {
        id: 'standard-return-prep',
        version: 3,
        name: '标准回场整备',
        fixedAmountCents: 18000,
        items: [
          { code: 'exterior-cleaning', name: '外观清洁', required: true },
          { code: 'interior-cleaning', name: '内饰清洁', required: true },
          { code: 'disinfection', name: '消毒', required: true },
        ],
      },
    })).toMatchObject({
      id: 'standard-return-prep',
      version: 3,
      fixedAmountCents: 18000,
      items: expect.arrayContaining([expect.objectContaining({ code: 'disinfection' })]),
    })
  })

  it('拒绝整备任务绕过套餐或自行改价', () => {
    expect(() => validateFixedServicePackage({
      serviceCode: 'cleaning',
      executorAmountCents: 17000,
      packageSnapshot: {
        id: 'standard-return-prep',
        version: 3,
        name: '标准回场整备',
        fixedAmountCents: 18000,
        items: [{ code: 'exterior-cleaning', name: '外观清洁', required: true }],
      },
    })).toThrow('整备任务必须使用套餐固定执行价')

    expect(() => validateFixedServicePackage({
      serviceCode: 'repair',
      executorAmountCents: 17000,
      packageSnapshot: null,
    })).not.toThrow()
  })
})
