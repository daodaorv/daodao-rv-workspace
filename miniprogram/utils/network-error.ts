export type NetworkUnavailableError = Error & {
  isNetworkUnavailable?: true
}

export function isNetworkUnavailableError(error: unknown): error is NetworkUnavailableError {
  return Boolean(
    error &&
      typeof error === 'object' &&
      'isNetworkUnavailable' in error &&
      (error as NetworkUnavailableError).isNetworkUnavailable
  )
}

export function isRequestNetworkFailure(message?: string) {
  return typeof message === 'string' && /request:fail|ERR_CONNECTION_REFUSED|timeout/i.test(message)
}
