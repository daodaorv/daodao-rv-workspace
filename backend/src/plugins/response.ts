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
        : 500
    const message =
      error.message
        ? error.message
        : 'internal server error'

    reply.status(statusCode).send({
      code: statusCode,
      message,
      data: null
    })
  })
})
