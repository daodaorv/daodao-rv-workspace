import type { FastifyError } from 'fastify'
import fp from 'fastify-plugin'
import { ZodError } from 'zod'
import { BusinessHttpError, publicErrorMessage } from '../lib/http-error.js'

export default fp(async (app) => {
  app.addHook('onSend', async (request, reply, payload) => {
    reply.header('X-Request-Id', request.id)
    return payload
  })

  app.setErrorHandler((error: FastifyError, request, reply) => {
    const isValidationError = error instanceof ZodError || Boolean(error.validation)
    const statusCode =
      isValidationError ? 400 : typeof error === 'object' &&
      error !== null &&
      'statusCode' in error &&
      typeof error.statusCode === "number" &&
      Number.isInteger(error.statusCode) && error.statusCode >= 400 && error.statusCode <= 599
        ? error.statusCode
        : typeof error === 'object' && error !== null && 'code' in error && String(error.code) === '429'
          ? 429
        : 500
    // 异常message、stack、cause可能包含SQL、凭证或第三方响应，不进入日志。
    const diagnostic = {
      requestId: request.id,
      statusCode,
      category: isValidationError ? 'validation' : statusCode < 500 ? 'client' : 'internal',
      route: request.routeOptions.url
    }
    if (statusCode >= 500) request.log.error(diagnostic, '请求处理失败')
    else request.log.warn(diagnostic, '请求未通过校验或业务检查')

    const message = isValidationError ? '请求参数不符合要求' : statusCode === 429
      ? '请求过于频繁，请稍后再试'
      : error instanceof BusinessHttpError && statusCode < 500 && error.message
      ? error.message
      : publicErrorMessage(statusCode)

    if (statusCode === 429) reply.header('Retry-After', '60')
    reply.status(statusCode).send({
      code: statusCode,
      ...(error instanceof BusinessHttpError && statusCode < 500 && error.errorCode ? { errorCode: error.errorCode } : {}),
      message,
      data: null
    })
  })
})
