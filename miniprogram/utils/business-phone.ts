export const cooperationPhoneRequired = '该账号未绑定手机号，请先让对方绑定手机号'
export const enterprisePhoneRequired = '请先绑定手机号后再申请企业用车'

export function hasMainlandMobile(phone: unknown) {
  return typeof phone === 'string' && /^1[3-9]\d{9}$/.test(phone)
}

export function openBusinessPhoneBinding(from: 'enterprise' | 'cooperation') {
  uni.navigateTo({ url: '/pages/auth/bind-phone?from=' + from })
}

export function backToTab(fallback: '/pages/profile/index' | '/pages/index/index') {
  if (getCurrentPages().length > 1) {
    uni.navigateBack({ fail: () => uni.switchTab({ url: fallback }) })
  } else {
    uni.switchTab({ url: fallback })
  }
}
