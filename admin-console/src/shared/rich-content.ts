import createDOMPurify from 'dompurify'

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
export function richContentToEditorHtml(document: RichContentDocument | null | undefined): string {
  if (!document) return ''
  const html = richContentToHtml(document)
  return document.nodes.length === 1 && document.nodes[0].type === 'paragraph'
    ? html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()
    : html
}
export function richContentPlainText(value: unknown): string { return value && typeof value === 'object' && 'nodes' in value ? richContentToPlainText(value as RichContentDocument) : '' }
export function richContentFromPlainText(text: string): RichContentDocument { const value = text.trim(); return createRichContentDocument(value ? [{ type: 'paragraph', html: `<p>${value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/\n/g, '<br/>')}</p>` }] : []) }
function escapeHtml(value: string) {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;')
}

// Match the fee description HTML policy. Media is rendered only from asset nodes.
const allowedTags = [
  'p', 'div', 'span', 'br', 'b', 'strong', 'i', 'em', 'u', 's', 'strike',
  'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'ol', 'ul', 'li', 'blockquote', 'a', 'hr', 'font'
]
const hexColor = /^#[\da-f]{3,8}$/i
const allowedStyles = new Map([
  ['text-align', /^(left|center|right|justify)$/],
  ['font-weight', /^(bold|[1-9]00)$/],
  ['font-style', /^italic$/],
  ['text-decoration', /^(underline|line-through)$/],
  ['color', /^#[\da-fA-F]{3,8}$|^rgb\([\d, ]+\)$/]
])

function sanitizeStyle(style: string): string {
  return style.split(';').flatMap(declaration => {
    const separator = declaration.indexOf(':')
    if (separator === -1) return []
    const property = declaration.slice(0, separator).trim().toLowerCase()
    const value = declaration.slice(separator + 1).trim()
    return allowedStyles.get(property)?.test(value) ? [`${property}:${value}`] : []
  }).join(';')
}

function isAllowedHref(href: string): boolean {
  return !/[\s\p{Cc}\\]/u.test(href) && !href.startsWith('//') &&
    (/^https?:/i.test(href) || !/^[^/?#]*:/.test(href))
}

let richContentPurifier: ReturnType<typeof createDOMPurify> | undefined

function sanitizeRichContentHtml(html: string): string {
  if (!richContentPurifier) {
    const purifier = createDOMPurify(typeof window === 'undefined' ? undefined : window)
    if (!purifier.isSupported) throw new Error('当前环境无法安全渲染富文本')
    purifier.addHook('uponSanitizeAttribute', (element, attribute) => {
      const tag = element.localName
      switch (attribute.attrName) {
        case 'href':
          attribute.keepAttr = tag === 'a' && isAllowedHref(attribute.attrValue)
          break
        case 'color':
          attribute.keepAttr = tag === 'font' && hexColor.test(attribute.attrValue)
          break
        case 'style':
          attribute.attrValue = tag === 'font' ? '' : sanitizeStyle(attribute.attrValue)
          attribute.keepAttr = Boolean(attribute.attrValue)
          break
      }
    })
    richContentPurifier = purifier
  }
  return richContentPurifier.sanitize(html, {
    ALLOWED_TAGS: allowedTags,
    ALLOWED_ATTR: ['href', 'color', 'style'],
    ALLOW_DATA_ATTR: false,
    ALLOW_ARIA_ATTR: false,
    ALLOW_UNKNOWN_PROTOCOLS: false
  })
}

export function richContentToHtml(document: RichContentDocument): string {
  if (!document || !Array.isArray(document.nodes) || !Array.isArray(document.assets)) return ''
  const assets = new Map(document.assets.map(asset => [asset.assetId, asset]))
  return document.nodes.map(node => {
    if (node.type === 'text') return escapeHtml(node.text)
    if ('html' in node) return sanitizeRichContentHtml(node.html)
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
