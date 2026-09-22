export function createCooperationRequestId(): string {
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, character => {
    const value = Math.floor(Math.random() * 16)
    return (character === 'x' ? value : (value & 3) | 8).toString(16)
  })
}

// Retain the identifier for identical retries; changed form data starts a new request.
export function createCooperationSubmission() {
  let fingerprint = ''
  let requestId = ''
  return (payload: Record<string, unknown>) => {
    const next = JSON.stringify(payload)
    if (next !== fingerprint) {
      fingerprint = next
      requestId = createCooperationRequestId()
    }
    return { ...payload, requestId }
  }
}
