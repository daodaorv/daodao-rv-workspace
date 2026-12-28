interface NavigationRect {
  top: number
  bottom: number
  left: number
  right: number
  width: number
  height: number
}

interface NavigationWindow {
  statusBarHeight?: number
  titleBarHeight?: number
  windowWidth?: number
  windowHeight?: number
  safeArea?: { top?: number; left?: number; right?: number }
}

interface NavigationApi {
  canIUse?: (name: string) => boolean
  getWindowInfo?: () => NavigationWindow
  getSystemInfoSync?: () => NavigationWindow
  getMenuButtonBoundingClientRect?: () => NavigationRect
  getLeftButtonsBoundingClientRect?: () => {
    backButtonIcon?: NavigationRect | null
    backButtonInteractive?: NavigationRect | null
    homeButtonIcon?: NavigationRect | null
  }
}

// This is the minimum size of our own controls, independent of the system title bar.
export const navigationTouchTarget = 44
const systemButtonGap = 8

function validSize(value: number | undefined): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0
}

function positiveSize(value: number | undefined): value is number {
  return validSize(value) && value > 0
}

function validRect(rect: NavigationRect | null | undefined, windowWidth: number, windowHeight: number): rect is NavigationRect {
  if (!rect) return false
  const { top, bottom, left, right, width, height } = rect
  return [top, bottom, left, right, width, height].every(Number.isFinite) &&
    width > 0 && height > 0 && left >= 0 && top >= 0 && right > left && bottom > top &&
    Math.abs(right - left - width) <= 2 && Math.abs(bottom - top - height) <= 2 &&
    (windowWidth <= 0 || right <= windowWidth + 1) && (windowHeight <= 0 || bottom <= windowHeight + 1)
}

function read<T>(operation: (() => T) | undefined): T | undefined {
  try { return operation?.() } catch { return undefined }
}

export function measureNavigation(platform: 'wechat' | 'alipay' | 'web', api?: NavigationApi, transparentAlipay = false) {
  const native = platform === 'alipay' && !transparentAlipay
  const fallback = { native, top: 0, row: native ? 0 : navigationTouchTarget, left: 0, right: 0, retry: false }
  if (native || platform === 'web') return fallback

  const supported = (method: string) => platform === 'wechat' || !api?.canIUse || read(() => api.canIUse?.(method)) === true
  const modern = supported('getWindowInfo') ? read(() => api?.getWindowInfo?.()) : undefined
  const modernStatus = [modern?.statusBarHeight, modern?.safeArea?.top].find(positiveSize)
  const legacy = platform === 'alipay' || modernStatus === undefined || !positiveSize(modern?.windowWidth) || !positiveSize(modern?.windowHeight)
    ? read(() => api?.getSystemInfoSync?.()) : undefined
  const status = modernStatus ?? [legacy?.statusBarHeight, legacy?.safeArea?.top].find(positiveSize) ?? 0
  const width = [modern?.windowWidth, legacy?.windowWidth].find(positiveSize) ?? 0
  const height = [modern?.windowHeight, legacy?.windowHeight].find(positiveSize) ?? 0
  const title = validSize(legacy?.titleBarHeight) ? legacy.titleBarHeight : 0
  const safe = modern?.safeArea || legacy?.safeArea
  const safeLeft = validSize(safe?.left) ? safe.left : 0
  const safeRight = validSize(safe?.right) ? Math.max(0, width - safe.right) : 0
  const capsule = supported('getMenuButtonBoundingClientRect') ? read(() => api?.getMenuButtonBoundingClientRect?.()) : undefined
  const leftButtons = platform === 'alipay' && supported('getLeftButtonsBoundingClientRect')
    ? read(() => api?.getLeftButtonsBoundingClientRect?.()) : undefined
  const buttonKeys = ['backButtonInteractive', 'backButtonIcon', 'homeButtonIcon'] as const
  const leftRects = leftButtons && typeof leftButtons === 'object' && !Array.isArray(leftButtons)
    ? buttonKeys.filter(key => Object.prototype.hasOwnProperty.call(leftButtons, key)).map(key => leftButtons[key]) : []
  const invalidLeft = platform === 'alipay' && (leftRects.length === 0 || leftRects.some(rect => rect !== null && !validRect(rect, width, height)))
  const validCapsule = validRect(capsule, width, height) && capsule.height <= 88 && capsule.top >= status
  const validLeft = leftRects.filter(rect => validRect(rect, width, height))
  const controlsBottom = Math.max(validCapsule ? capsule.bottom : 0, ...validLeft.map(rect => rect.bottom))
  if (!validCapsule || invalidLeft || width <= 0) {
    return { ...fallback, top: Math.max(status + (title || navigationTouchTarget), controlsBottom), left: safeLeft, right: safeRight, retry: true }
  }

  const left = Math.max(safeLeft, ...validLeft.map(rect => rect.right + systemButtonGap))
  const right = Math.max(safeRight, width - capsule.left + systemButtonGap)
  if (width - left - right < navigationTouchTarget) {
    return { ...fallback, top: Math.max(status + title, controlsBottom), left: safeLeft, right: safeRight }
  }
  const row = (capsule.top - status) * 2 + capsule.height
  return { ...fallback, top: status, row, left, right }
}
