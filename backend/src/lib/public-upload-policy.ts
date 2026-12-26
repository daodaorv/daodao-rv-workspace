/** 财务凭证只允许通过鉴权接口读取，历史公开地址同样禁止访问。 */
export function isPublicUploadPath(pathname: string) {
  let decoded: string
  try { decoded = decodeURIComponent(pathname) } catch { return false }
  const segments = decoded.replaceAll('\\', '/').toLowerCase().split('/')
  return !segments.some(segment => segment.startsWith('supplier-settlement-') || segment.startsWith('supplier-recovery-') || segment.startsWith('mall-consignment-') || segment.startsWith('mall-transfer-'))
}

const ACTIVE_EXTENSIONS = new Set(['.shtml', '.shtm', '.exe', '.html', '.htm', '.svg', '.svgz', '.js', '.mjs', '.cjs', '.xml', '.xhtml', '.php', '.phar', '.asp', '.aspx'])
const ACTIVE_MIME_TYPES = new Set([
  'text/html', 'application/xhtml+xml', 'image/svg+xml', 'image/svg', 'text/xml', 'application/xml',
  'application/javascript', 'text/javascript', 'application/x-javascript', 'application/x-httpd-php'
])

/** Reject active content before it can be stored under a public upload path. */
export function isActiveUpload(filename: string, mimetype: string, content?: Buffer) {
  const extension = filename.replace(/[.\s]+$/u, '').toLowerCase().split(/[\\/]/).pop()?.replace(/^.*?(\.[^.]+)$/, '$1') || ''
  if (ACTIVE_EXTENSIONS.has(extension) || ACTIVE_MIME_TYPES.has(mimetype.toLowerCase().split(';', 1)[0].trim())) return true
  if (content) {
    const prefix = content.subarray(0, 8192).toString('latin1')
    if (/<(?:!doctype\s+html|html|head|body|script|iframe|svg)\b/i.test(prefix) || /^\s*<\?xml\b/i.test(content.subarray(0, 512).toString('utf8'))) return true
  }
  return false
}
