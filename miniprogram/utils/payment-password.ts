export function openPaymentPasswordSettings() {
  uni.navigateTo({
    url: '/pages/profile-sub/password-pay',
    fail: () => uni.showToast({ title: '无法打开支付密码设置，请重试', icon: 'none' })
  })
}

export function showPaymentPasswordSetup(remindOnly = false): Promise<boolean> {
  return new Promise(resolve => {
    uni.showModal({
      title: '设置支付密码',
      content: remindOnly ? '建议设置6位支付密码，方便后续使用余额。' : '请先设置6位支付密码，再回来重新发起操作。',
      confirmText: '去设置',
      cancelText: remindOnly ? '稍后设置' : '取消',
      success: ({ confirm }) => {
        if (confirm) openPaymentPasswordSettings()
        resolve(remindOnly && !confirm)
      },
      fail: () => resolve(false)
    })
  })
}
