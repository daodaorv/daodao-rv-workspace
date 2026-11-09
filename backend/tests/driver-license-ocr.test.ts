import { describe, expect, it } from 'vitest'
import { maskLicenseNo, parseDriverLicenseValidTo, validateDriverLicenseEligibility } from '../src/services/driver-license-ocr.js'

const license = { name: '张三', carClass: 'C1', validTo: new Date('2030-12-31T15:59:59.000Z') }
const input = { renterName: '张三', returnTime: new Date('2029-12-31T00:00:00.000Z'), parameters: { licenseTypes: ['C1'] } }

describe('驾驶证 OCR 下单资格', () => {
  it('解析有效期的日期、区间与长期格式，拒绝无效日期', () => {
    expect(parseDriverLicenseValidTo('2032-12-31').toISOString()).toBe('2032-12-31T15:59:59.000Z')
    expect(parseDriverLicenseValidTo('2026.01.01 - 2032.12.31').toISOString()).toBe('2032-12-31T15:59:59.000Z')
    expect(parseDriverLicenseValidTo('长期').getUTCFullYear()).toBe(9999)
    expect(parseDriverLicenseValidTo('长期123').getUTCFullYear()).toBe(9999)
    expect(() => parseDriverLicenseValidTo('长期1234')).toThrow('格式无法解析')
    expect(() => parseDriverLicenseValidTo('2032-02-31')).toThrow('有效期日期无效')
    expect(() => parseDriverLicenseValidTo('')).toThrow('未识别出驾驶证有效期')
  })
  it('只向页面提供脱敏证号', () => {
    expect(maskLicenseNo('330102199001011234')).toBe('330******234')
  })

  it('接受同名、有效且明确准驾的结果', () => {
    expect(() => validateDriverLicenseEligibility(license, input)).not.toThrow()
    expect(() => validateDriverLicenseEligibility({ ...license, carClass: 'A2' }, { ...input, parameters: { licenseTypes: ['C6'] } })).not.toThrow()
  })

  it('拒绝姓名不符、过期、缺失车辆准驾规则及车型不符', () => {
    expect(() => validateDriverLicenseEligibility(license, { ...input, renterName: '李四' })).toThrow('姓名与驾驶证不一致')
    expect(() => validateDriverLicenseEligibility(license, { ...input, returnTime: new Date('2031-01-01T00:00:00.000Z') })).toThrow('有效期不足')
    expect(() => validateDriverLicenseEligibility(license, { ...input, parameters: {} })).toThrow('准驾要求尚未配置')
    expect(() => validateDriverLicenseEligibility(license, { ...input, parameters: { licenseTypes: ['C6'] } })).toThrow('准驾车型不符合')
  })
})
