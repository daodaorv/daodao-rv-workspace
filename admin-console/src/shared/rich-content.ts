/** Shared four-end rich content contract. HTML is only an editor/rendering boundary. */
export type RichContentNode =
  | { type: 'text'; text: string }
  | { type: 'paragraph' | 'heading' | 'blockquote' | 'list'; html: string }
  | { type: 'image'; assetId: string; alt?: string }
  | { type: 'video'; assetId: string; posterAssetId?: string }
export interface RichContentAsset { assetId: string; url: string; version: string; hash: string }
export interface RichContentDocument { schema: 'daodaorv.rich-content'; version: 1; nodes: RichContentNode[]; assets: RichContentAsset[] }
export function htmlToRichContentDocument(html: string): RichContentDocument {
  const source = String(html || '').trim()
  if (source && !/<[a-z][^>]*>/i.test(source)) {
    return createRichContentDocument([{ type: 'paragraph', html: `<p>${source.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')}</p>` }])
  }
  const document = new DOMParser().parseFromString(source, 'text/html')
  document.querySelectorAll('script,style,iframe,object,embed').forEach(node => node.remove())
  const nodes: RichContentNode[] = [], assets: RichContentAsset[] = [], seen = new Set<string>()
  document.body.querySelectorAll('*').forEach(element => {
    Array.from(element.attributes).forEach(attribute => {
      if (/^on/i.test(attribute.name) || /^(href|src)$/i.test(attribute.name) && /^(javascript:|data:|vbscript:)/i.test(attribute.value.trim())) element.removeAttribute(attribute.name)
    })
    if (element.tagName === 'IMG' || element.tagName === 'VIDEO') {
      const url = element.getAttribute('src') || ''
      const assetId = element.getAttribute('data-asset-id') || url
      if (assetId && !seen.has(assetId)) {
        seen.add(assetId)
        assets.push({ assetId, url, version: element.getAttribute('data-version') || '', hash: element.getAttribute('data-hash') || '' })
      }
    }
  })
  Array.from(document.body.childNodes).forEach(node => {
    if (node.nodeType === 3) { if (node.textContent?.trim()) nodes.push({ type: 'text', text: node.textContent.trim() }); return }
    if (!(node instanceof Element)) return
    const tag = node.tagName.toLowerCase()
    if (tag === 'img' || tag === 'video') {
      const assetId = node.getAttribute('data-asset-id') || node.getAttribute('src') || ''
      if (assetId) nodes.push(tag === 'img' ? { type: 'image', assetId, alt: node.getAttribute('alt') || '' } : { type: 'video', assetId })
    } else {
      nodes.push({ type: /^h[1-6]$/.test(tag) ? 'heading' : tag === 'blockquote' ? 'blockquote' : tag === 'ol' || tag === 'ul' ? 'list' : 'paragraph', html: node.outerHTML })
    }
  })
  return { schema: 'daodaorv.rich-content', version: 1, nodes, assets }
}
export function richContentToPlainText(document: RichContentDocument): string { return document.nodes.map((n) => n.type === 'text' ? n.text : 'html' in n ? n.html.replace(/<[^>]+>/g, ' ') : '').join(' ').replace(/\s+/g, ' ').trim() }
export function richContentToEditorHtml(document: RichContentDocument | null | undefined): string { if (!document) return ''; const html = richContentToHtml(document); return document.nodes.length === 1 && document.nodes[0].type === 'paragraph' ? richContentToPlainText(document) : html }
export function richContentPlainText(value: unknown): string { return value && typeof value === 'object' && 'nodes' in value ? richContentToPlainText(value as RichContentDocument) : '' }
export function richContentFromPlainText(text: string): RichContentDocument { const value = text.trim(); return createRichContentDocument(value ? [{ type: 'paragraph', html: `<p>${value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/\n/g, '<br/>')}</p>` }] : []) }
function escapeHtml(value: string) {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;')
}

export function richContentToHtml(document: RichContentDocument): string {
  if (!document || !Array.isArray(document.nodes) || !Array.isArray(document.assets)) return ''
  const assets = new Map(document.assets.map(asset => [asset.assetId, asset]))
  return document.nodes.map(node => {
    if (node.type === 'text') return escapeHtml(node.text)
    if ('html' in node) return node.html
    const asset = assets.get(node.assetId)
    const id = escapeHtml(node.assetId)
    const src = asset?.url ? ` src="${escapeHtml(asset.url)}"` : ''
    const metadata = (asset?.version ? ` data-version="${escapeHtml(asset.version)}"` : '') +
      (asset?.hash ? ` data-hash="${escapeHtml(asset.hash)}"` : '')
    return node.type === 'image'
      ? `<p><img data-asset-id="${id}"${src}${metadata} alt="${escapeHtml(node.alt ?? '')}" /></p>`
      : `<p><video controls data-asset-id="${id}"${src}${metadata}></video></p>`
  }).join('')
}
export function createRichContentDocument(nodes: RichContentNode[] = []): RichContentDocument { return { schema: 'daodaorv.rich-content', version: 1, nodes, assets: [] } }
export function normalizeRichContentHtml(value: unknown): string { const s = typeof value === 'string' ? value.trim() : ''; if (!s) return ''; const t = s.replace(/<br\s*\/?>(?=\s*)/gi, '').replace(/&nbsp;/gi, '').replace(/<[^>]+>/g, '').trim(); return /<(img|video|audio|iframe)\b/i.test(s) || Boolean(t) ? s : '' }
