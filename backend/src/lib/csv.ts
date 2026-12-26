/** 保持普通字段原有引号格式。电子表格会忽略公式前的空白。 */
export function csvEscape(value: unknown, quoteAll = false) {
  const text = String(value ?? '')
  const unsafe = /^\s*[=+@-]|^[\t\r\n]/.test(text)
  if (!unsafe && !quoteAll && !/[",\r\n]/.test(text)) return text
  return `"${unsafe ? "'" : ''}${text.replaceAll('"', '""')}"`
}

export const csvCell = (value: unknown) => csvEscape(value, true)

export const quotedCsvRow = (values: readonly unknown[]) => values.map(csvCell).join(',')
