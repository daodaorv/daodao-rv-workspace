export const mainlandMobilePattern = /^1[3-9]\d{9}$/
export const cooperationPhoneRequired = '该账号未绑定手机号，请先让对方绑定手机号'
export const enterprisePhoneRequired = '请先绑定手机号后再申请企业用车'

export function hasMainlandMobile(phone: unknown): boolean {
  return typeof phone === 'string' && mainlandMobilePattern.test(phone)
}
