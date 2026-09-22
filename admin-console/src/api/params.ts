export function normalizeRequiredStringParam(value: unknown, fieldName: string) {
  const normalized = typeof value === 'string' ? value.trim() : ''

  if (!normalized) {
    throw new TypeError(`${fieldName} is required`)
  }

  return normalized
}

export function normalizeOptionalStringParam(value: unknown) {
  const normalized = typeof value === 'string' ? value.trim() : ''
  return normalized || undefined
}

export function normalizeOptionalPositiveIntegerParam(value: unknown) {
  const normalized = typeof value === 'string' ? value.trim() : value

  if (typeof normalized === 'string' && !normalized) {
    return undefined
  }

  const parsed = typeof normalized === 'number' ? normalized : Number(normalized)
  return Number.isInteger(parsed) && parsed >= 1 ? parsed : undefined
}

export function appendOptionalStringParam(
  query: URLSearchParams,
  key: string,
  value: unknown,
  options: { omitValues?: string[] } = {}
) {
  const normalized = normalizeOptionalStringParam(value)
  const omitValues = options.omitValues ?? []

  if (!normalized || omitValues.includes(normalized.toLowerCase())) {
    return
  }

  query.set(key, normalized)
}

export function appendOptionalPositiveIntegerParam(query: URLSearchParams, key: string, value: unknown) {
  const normalized = normalizeOptionalPositiveIntegerParam(value)

  if (typeof normalized === 'number') {
    query.set(key, String(normalized))
  }
}

export function buildQueryString(query: URLSearchParams) {
  const queryString = query.toString()
  return queryString ? `?${queryString}` : ''
}

export function encodeOptionalQuery(params: Record<string, unknown>) {
  const query = new URLSearchParams()
  for (const [key, value] of Object.entries(params)) {
    appendOptionalStringParam(query, key, value)
  }
  return query.toString()
}

export function encodeRequiredPathParam(value: unknown, fieldName: string) {
  return encodeURIComponent(normalizeRequiredStringParam(value, fieldName))
}

export function normalizeReviewActionParam(value: unknown, fieldName = 'action') {
  const normalized = normalizeRequiredStringParam(value, fieldName)

  if (normalized !== 'approve' && normalized !== 'reject') {
    throw new TypeError(`${fieldName} must be approve or reject`)
  }

  return normalized
}
