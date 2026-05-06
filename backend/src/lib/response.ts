export function success<T>(data: T, message = 'success') {
  return {
    code: 0,
    message,
    data
  }
}
