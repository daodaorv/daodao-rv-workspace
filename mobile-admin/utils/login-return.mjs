const tabs = new Set(['pages/workbench/index', 'pages/orders/index', 'pages/mine/index'])
const listPages = new Set([
  'pages/orders/aftersale-ledger',
  'pages/orders/aftersale-export',
  'pages/orders/aftersale',
  'pages/hosting/purchase',
  'pages/hosting/owner-car',
  'pages/hosting/static-parking-management',
  'pages/hosting/operations',
  'pages/enterprise-orders/bookings',
  'pages/content/rental-rules',
  'pages/finance/center',
  'pages/finance/operations',
  'pages/finance/reconciliation',
  'pages/finance/hosting-costs',
  'pages/content/decoration',
  'pages/content/help',
  'pages/content/community-operations',
  'pages/content/moderation',
  'pages/reception/conversations', 'pages/marketing/share', 'pages/special-offers/index', 'pages/coupons/index',
  'pages/media/index', 'pages/campsites/index', 'pages/notifications/index',
  'pages/users/index',
  'pages/membership/catalog',
  'pages/tours/index',
  'pages/reception/channels',
  'pages/vehicles/types',
  'pages/vehicles/brands',
  'pages/vehicles/intake',
  'pages/system/settings',
  'pages/system/contracts',
  'pages/system/identity', 'pages/system/audit-logs',
  'pages/stores/index',
  'pages/vehicles/pricing',
  'pages/vehicles/calendar', 'pages/vehicles/index', 'pages/value-fees/index', 'pages/enterprise-orders/index', 'pages/cooperation/onsite',
  'pages/hosting/static-parking', 'pages/workbench/notifications', 'pages/hosting/verify',
  'pages/mall/onsite', 'pages/mall/leads', 'pages/mall/appointments', 'pages/service-work-orders/index', 'pages/service-work-orders/manage', 'pages/finance/refunds',
  'pages/mall/listings', 'pages/mall/sales', 'pages/mall/consignments',
])

function entry(page) {
  const route = page?.route
  const options = page?.options || page?.$page?.options || {}
  if (route === 'pages/vehicles/intake' && options.application) return null
  if (tabs.has(route) || listPages.has(route)) return '/' + route
  if (!['pages/vehicles/detail', 'pages/vehicles/operations', 'pages/orders/detail', 'pages/orders/handoff', 'pages/orders/incident', 'pages/enterprise-orders/platform'].includes(route)) return null
  const key = route === 'pages/orders/incident' ? 'orderId' : 'id'
  if (typeof options[key] !== 'string' || !/^[a-z\d_-]{1,120}$/i.test(options[key])) return route === 'pages/enterprise-orders/platform' ? '/' + route : null
  let url = `/${route}?${key}=${encodeURIComponent(options[key])}`
  if (route === 'pages/orders/detail' && typeof options.taskId === 'string' && /^[a-z\d_-]{1,120}$/i.test(options.taskId)) {
    url += '&taskId=' + encodeURIComponent(options.taskId)
  } else if (route === 'pages/orders/detail' && typeof options.incidentId === 'string' && /^[a-z\d_-]{1,120}$/i.test(options.incidentId)) {
    url += '&incidentId=' + encodeURIComponent(options.incidentId)
  }
  return url
}

export function captureLoginReturn(pages, accountId) {
  const page = pages[pages.length - 1]
  const target = entry(page)
  if (!accountId || !target) return null
  const urls = [target]
  if (page.route === 'pages/orders/incident') {
    const previous = pages[pages.length - 2]
    const parent = entry(previous)
    if (parent && ['pages/orders/detail', 'pages/orders/handoff'].includes(previous.route)) urls.unshift(parent)
  }
  return { accountId, urls }
}

export function openAfterLogin(target, accountId) {
  const urls = target && target.accountId === accountId ? [...target.urls] : []
  const first = urls[0]?.slice(1)
  const tab = tabs.has(first) ? urls.shift() : '/pages/workbench/index'
  function openNext() {
    const url = urls.shift()
    if (url) uni.navigateTo({ url, success: openNext, fail: () => uni.showToast({ title: '请从工作台重新进入办理', icon: 'none' }) })
  }
  return new Promise((resolve, reject) => {
    function enteredTab() {
      openNext()
      resolve()
    }
    uni.switchTab({
      url: tab,
      success: enteredTab,
      fail: () => uni.reLaunch({
        url: tab,
        success: enteredTab,
        fail: () => reject(new Error('登录成功，但页面未能打开，请重新点击登录'))
      })
    })
  })
}
