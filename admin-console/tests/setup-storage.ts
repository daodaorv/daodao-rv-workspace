/// <reference types="vitest/jsdom" />
if (typeof jsdom !== 'undefined') {
  Object.defineProperties(globalThis, {
    localStorage: { configurable: true, writable: true, value: jsdom.window.localStorage },
    sessionStorage: { configurable: true, writable: true, value: jsdom.window.sessionStorage }
  })
}
