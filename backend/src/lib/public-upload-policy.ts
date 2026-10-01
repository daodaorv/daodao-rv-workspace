/** 财务凭证只允许通过鉴权接口读取，历史公开地址同样禁止访问。 */
export function isPublicUploadPath(pathname: string) {
  let decoded: string
  try { decoded = decodeURIComponent(pathname) } catch { return false }
  const segments = decoded.replaceAll('\\', '/').toLowerCase().split('/')
  return !segments.some(segment => segment.startsWith('supplier-settlement-') || segment.startsWith('supplier-recovery-') || segment.startsWith('mall-consignment-') || segment.startsWith('mall-transfer-'))
}
