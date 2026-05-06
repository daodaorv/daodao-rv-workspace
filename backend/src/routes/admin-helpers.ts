export function centsToYuan(value: number) {
  return Number((value / 100).toFixed(2))
}

export function createHttpError(statusCode: number, message: string) {
  const error = new Error(message) as Error & { statusCode: number }
  error.statusCode = statusCode
  return error
}

export function ensurePcAdminUser(request: { user: { userType: string } }) {
  if (request.user.userType !== 'pc_admin') {
    throw createHttpError(403, 'pc admin permission required')
  }
}

export function buildPagination(input: { page: number; pageSize: number; total: number }) {
  return {
    current: input.page,
    pageSize: input.pageSize,
    total: input.total,
    pages: input.total === 0 ? 0 : Math.ceil(input.total / input.pageSize)
  }
}

export function toIsoString(value?: Date | null) {
  return value ? value.toISOString() : null
}

