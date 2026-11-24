const orderListRoute = 'pages/order/list'
let showAllOrdersOnReturn = false

export function takeOrderListFilterReset(): boolean {
  const reset = showAllOrdersOnReturn
  showAllOrdersOnReturn = false
  return reset
}

export function returnToOrderList(showAllOrders = false): void {
  const pages = getCurrentPages()
  const url = `/${orderListRoute}`
  const openList = () => {
    showAllOrdersOnReturn = false
    uni.redirectTo({ url, fail: () => uni.reLaunch({ url }) })
  }

  for (let index = pages.length - 2; index >= 0; index--) {
    if (pages[index].route !== orderListRoute) continue
    showAllOrdersOnReturn = showAllOrders
    uni.navigateBack({ delta: pages.length - 1 - index, fail: openList })
    return
  }

  openList()
}
