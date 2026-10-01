import type { FastifyError } from 'fastify'
import fp from 'fastify-plugin'

export default fp(async (app) => {
  app.setErrorHandler((error: FastifyError, request, reply) => {
    request.log.error(error)
    const statusCode =
      typeof error === 'object' &&
      error !== null &&
      'statusCode' in error &&
      typeof error.statusCode === "number"
        ? error.statusCode
        : typeof error === 'object' && error !== null && 'code' in error && String(error.code) === '429'
          ? 429
        : 500
    const isClientError = statusCode >= 400 && statusCode < 500
    const message = isClientError && error.message
      ? error.message
      : statusCode === 429
        ? '请求过于频繁，请稍后再试'
        : '服务器处理请求失败'

    reply.status(statusCode).send({
      code: statusCode,
      message,
      data: null
    })
  })
})
