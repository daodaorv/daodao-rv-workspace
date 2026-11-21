export type NativePaymentProvider = 'wechat' | 'alipay'

export function getNativePaymentProvider(): NativePaymentProvider | '' {
  let provider: NativePaymentProvider | '' = ''
  // #ifdef MP-WEIXIN
  provider = 'wechat'
  // #endif
  // #ifdef MP-ALIPAY
  provider = 'alipay'
  // #endif
  return provider
}

export function getPaymentAuthCode(provider: NativePaymentProvider) {
  return new Promise<string>((resolve, reject) => {
    // Shared DCloud types omit the Alipay mini-program adapter overload.
    const options = {
      provider: provider === 'wechat' ? 'weixin' : 'alipay',
      success: (result: { code?: string; authCode?: string }) => {
        const code = provider === 'alipay' ? result.authCode || result.code : result.code
        if (code) resolve(code)
        else reject(new Error('获取支付授权失败'))
      },
      fail: () => reject(new Error('获取支付授权失败，请重试'))
    }
    uni.login(options as UniApp.LoginOptions)
  })
}
