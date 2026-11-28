export function newOperationRequestId() {
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, character => {
    const digit = Math.floor(Math.random() * 16)
    return (character === 'x' ? digit : ((digit & 3) | 8)).toString(16)
  })
}
