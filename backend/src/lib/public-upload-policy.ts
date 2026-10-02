/** 财务凭证只允许通过鉴权接口读取，历史公开地址同样禁止访问。 */
export function isPublicUploadPath(pathname: string) {
  let decoded: string
  try { decoded = decodeURIComponent(pathname) } catch { return false }
  const segments = decoded.replaceAll('\\', '/').toLowerCase().split('/')
  return !segments.some(segment => segment.startsWith('supplier-settlement-') || segment.startsWith('supplier-recovery-') || segment.startsWith('mall-consignment-') || segment.startsWith('mall-transfer-'))
}

const ACTIVE_EXTENSIONS = new Set(['.html', '.htm', '.svg', '.svgz', '.js', '.mjs', '.cjs', '.xml', '.xhtml', '.php', '.phar', '.asp', '.aspx'])
const ACTIVE_MIME_TYPES = new Set([
  'text/html', 'application/xhtml+xml', 'image/svg+xml', 'image/svg', 'text/xml', 'application/xml',
  'application/javascript', 'text/javascript', 'application/x-javascript', 'application/x-httpd-php'
])

/** Reject active content before it can be stored under a public upload path. */
export function isActiveUpload(filename: string, mimetype: string, content?: Buffer) {
  const extension = filename.toLowerCase().split(/[\\/]/).pop()?.replace(/^.*?(\.[^.]+)$/, '$1') || ''
  if (ACTIVE_EXTENSIONS.has(extension) || ACTIVE_MIME_TYPES.has(mimetype.toLowerCase().split(';', 1)[0].trim())) return true
  if (content) {
    const prefix = content.subarray(0, 512).toString('utf8').replace(/^\uFEFF/, '').trimStart().toLowerCase()
    if (prefix.startsWith('<!doctype html') || prefix.startsWith('<html') || prefix.startsWith('<?xml') || prefix.startsWith('<svg')) return true
  }
  return false
}
