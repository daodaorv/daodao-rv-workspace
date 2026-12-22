/** 仅由业务代码构造；message不得传入外部服务响应或原始异常。 */
export class BusinessHttpError extends Error {
  constructor(public readonly statusCode: number, message: string, public readonly errorCode?: string) {
    super(message)
    this.name = 'BusinessHttpError'
  }
}

export function createBusinessHttpError(statusCode: number, message: string) {
  return new BusinessHttpError(statusCode, message)
}

export function publicErrorMessage(statusCode: number) {
  const messages: Record<number, string> = {
    400: '请求参数不符合要求', 401: '登录状态已失效，请重新登录',
    403: '无权执行此操作', 404: '请求的资源不存在',
    409: '当前状态不支持此操作，请刷新后重试',
    413: '上传内容超过允许大小', 415: '不支持此内容格式',
    429: '请求过于频繁，请稍后再试', 503: '服务暂不可用，请稍后再试'
  }
  return messages[statusCode] ?? (statusCode < 500 ? '请求无法处理，请检查后重试' : '服务器处理请求失败')
}
