type SanitizableRequestData = Record<string, unknown> | unknown[] | string | number | boolean | null

function omitUndefinedDeep(value: unknown): unknown {
  if (value === undefined) {
    return undefined
  }

  if (Array.isArray(value)) {
    return value.map((item) => omitUndefinedDeep(item)).filter((item) => item !== undefined)
  }

  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>)
        .map(([key, item]) => [key, omitUndefinedDeep(item)] as const)
        .filter(([, item]) => item !== undefined)
    )
  }

  return value
}

export function omitUndefinedFields(data: SanitizableRequestData | undefined): SanitizableRequestData | undefined {
  return omitUndefinedDeep(data) as SanitizableRequestData | undefined
}
