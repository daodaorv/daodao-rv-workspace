import { computed, shallowRef } from 'vue'
import { onReady, onUnload } from '@dcloudio/uni-app'
import { measureNavigation } from './nav-bar.ts'

declare const wx: Parameters<typeof measureNavigation>[1]
declare const my: Parameters<typeof measureNavigation>[1]

export function useNavigationBar(transparentAlipay = false) {
  function measure() {
    let result = measureNavigation('web')
    // #ifdef MP-WEIXIN
    result = measureNavigation('wechat', wx)
    // #endif
    // #ifdef MP-ALIPAY
    result = measureNavigation('alipay', my, transparentAlipay)
    // #endif
    return result
  }

  const bounds = shallowRef(measure())
  let retry: ReturnType<typeof setTimeout> | undefined
  onReady(() => {
    if (!bounds.value.retry) return
    bounds.value = measure()
    if (bounds.value.retry) retry = setTimeout(() => { bounds.value = measure() }, 200)
  })
  onUnload(() => { if (retry !== undefined) clearTimeout(retry) })

  return {
    native: computed(() => bounds.value.native),
    style: computed(() => {
      const { native, top, row, left, right } = bounds.value
      let inset = `${top}px`
      // #ifdef H5
      inset = 'env(safe-area-inset-top, 0px)'
      // #endif
      return {
        '--navigation-top': native ? '0px' : inset,
        '--navigation-row': `${row}px`,
        '--navigation-left': `${left}px`,
        '--navigation-right': `${right}px`,
      }
    })
  }
}
