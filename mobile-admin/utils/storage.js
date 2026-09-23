// uni-app H5 does not expose synchronous storage methods in every runtime.
// Keep native clients on uni storage and use localStorage for browser H5.
function browserStorage() {
  return typeof globalThis !== 'undefined' && globalThis.localStorage ? globalThis.localStorage : null
}

export const storage = {
  getStorageSync(key) {
    if (typeof uni !== 'undefined' && typeof uni.getStorageSync === 'function') return uni.getStorageSync(key)
    return browserStorage()?.getItem(key) ?? null
  },
  setStorageSync(key, value) {
    if (typeof uni !== 'undefined' && typeof uni.setStorageSync === 'function') return uni.setStorageSync(key, value)
    browserStorage()?.setItem(key, typeof value === 'string' ? value : JSON.stringify(value))
  },
  removeStorageSync(key) {
    if (typeof uni !== 'undefined' && typeof uni.removeStorageSync === 'function') return uni.removeStorageSync(key)
    browserStorage()?.removeItem(key)
  }
}
