/** 自动请求日志只记录方法和路由模板，不记录原始URL、查询、请求体或头。 */
export function serializeRequestForLog(request: {
  method?: string
  routeOptions?: { url?: string }
}) {
  return {
    method: request.method,
    route: request.routeOptions?.url ?? '[未匹配路由]'
  }
}

export const safeLoggerOptions = {
  serializers: { req: serializeRequestForLog },
  redact: {
    paths: [
      'authorization', 'cookie', 'password', 'token', 'accessToken', 'refreshToken',
      'phone', 'identityNumber', 'licenseNumber',
      '*.authorization', '*.cookie', '*.password', '*.token', '*.accessToken',
      '*.refreshToken', '*.phone', '*.identityNumber', '*.licenseNumber',
      'req.headers.authorization', 'req.headers.cookie', 'req.body', 'req.query'
    ],
    censor: '[已脱敏]'
  }
}
