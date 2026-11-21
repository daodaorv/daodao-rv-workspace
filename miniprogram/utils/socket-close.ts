export type SocketCloseOptions = {
  code?: number
  reason?: string
  success?: (...args: any[]) => void
  fail?: (...args: any[]) => void
  complete?: (...args: any[]) => void
  [key: string]: any
}

const NORMAL_CLOSE_CODE = 1000
const MIN_APP_CLOSE_CODE = 3000
const MAX_APP_CLOSE_CODE = 4999

export function isValidSocketCloseCode(code: unknown): code is number {
  return code === NORMAL_CLOSE_CODE || (
    typeof code === 'number' &&
    Number.isInteger(code) &&
    code >= MIN_APP_CLOSE_CODE &&
    code <= MAX_APP_CLOSE_CODE
  )
}

export function normalizeSocketCloseCode(code: unknown): number | undefined {
  if (code == null) {
    return undefined
  }
  return isValidSocketCloseCode(code) ? code : NORMAL_CLOSE_CODE
}

export function normalizeSocketCloseOptions<T extends SocketCloseOptions | undefined>(options?: T): T {
  if (!options || typeof options !== 'object') {
    return options as T
  }

  const normalizedCode = normalizeSocketCloseCode(options.code)
  if (normalizedCode === options.code) {
    return options
  }

  return {
    ...options,
    code: normalizedCode
  } as T
}

type SocketTaskLike = {
  close?(options?: SocketCloseOptions): unknown
  __daodaoCloseWrapped__?: boolean
  [key: string]: any
}

type UniLike = {
  connectSocket?: (...args: any[]) => SocketTaskLike
  closeSocket?(options?: SocketCloseOptions): unknown
  __daodaoSocketClosePatched__?: boolean
}

function wrapSocketTaskClose(socketTask: SocketTaskLike) {
  if (!socketTask || typeof socketTask.close !== 'function' || socketTask.__daodaoCloseWrapped__) {
    return socketTask
  }

  const originalClose = socketTask.close.bind(socketTask)
  socketTask.close = (options?: SocketCloseOptions) => originalClose(normalizeSocketCloseOptions(options))
  socketTask.__daodaoCloseWrapped__ = true
  return socketTask
}

export function patchSocketCloseForMiniProgram(runtimeUni: UniLike | undefined = typeof uni === 'undefined' ? undefined : uni) {
  if (!runtimeUni || runtimeUni.__daodaoSocketClosePatched__) {
    return
  }

  if (typeof runtimeUni.closeSocket === 'function') {
    const originalCloseSocket = runtimeUni.closeSocket.bind(runtimeUni)
    runtimeUni.closeSocket = (options?: SocketCloseOptions) => originalCloseSocket(normalizeSocketCloseOptions(options))
  }

  if (typeof runtimeUni.connectSocket === 'function') {
    const originalConnectSocket = runtimeUni.connectSocket.bind(runtimeUni)
    runtimeUni.connectSocket = (...args: any[]) => wrapSocketTaskClose(originalConnectSocket(...args))
  }

  runtimeUni.__daodaoSocketClosePatched__ = true
}
