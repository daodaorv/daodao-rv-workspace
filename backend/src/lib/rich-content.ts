import { originalUrlSchema } from './original-url.js'
import sanitizeHtml from 'sanitize-html'
import { z } from 'zod'

const assetSchema = z.object({ assetId: z.string().min(1), url: originalUrlSchema, version: z.string(), hash: z.string() }).strict()
const nodeSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('text'), text: z.string() }).strict(),
  z.object({ type: z.enum(['paragraph', 'heading', 'blockquote', 'list']), html: z.string() }).strict(),
  z.object({ type: z.literal('image'), assetId: z.string().min(1), alt: z.string().optional() }).strict(),
  z.object({ type: z.literal('video'), assetId: z.string().min(1), posterAssetId: z.string().optional() }).strict()
])

// Comparison only. Never render or persist this unsanitized value.
export const previousRichContentSchema = z.object({
  schema: z.literal('daodaorv.rich-content'),
  version: z.literal(1),
  nodes: z.array(nodeSchema).max(500),
  assets: z.array(assetSchema).max(200)
}).strict().superRefine((value, ctx) => {
  const ids = new Set<string>()
  value.assets.forEach((asset, index) => {
    if (ids.has(asset.assetId)) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['assets', index, 'assetId'], message: 'assetId 不能重复' })
    ids.add(asset.assetId)
  })
  value.nodes.forEach((node, index) => {
    if ((node.type === 'image' || node.type === 'video') && !ids.has(node.assetId)) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['nodes', index, 'assetId'], message: '媒体节点引用的资源不存在' })
    if (node.type === 'video' && node.posterAssetId && !ids.has(node.posterAssetId)) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['nodes', index, 'posterAssetId'], message: '视频封面资源不存在' })
  })
})

export function createRichContentSchema(rejectInlineMedia = false) {
  return previousRichContentSchema.transform((document, ctx) => {
    const nodes = document.nodes.map((node, index) => {
      if (!('html' in node)) return node
      const html = sanitizeHtml(node.html, {
        allowedTags: ['p', 'div', 'span', 'br', 'b', 'strong', 'i', 'em', 'u', 's', 'strike', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'ol', 'ul', 'li', 'blockquote', 'a', 'hr', 'font'],
        allowedAttributes: { '*': ['style'], a: ['href'], font: ['color'] },
        allowedSchemes: ['http', 'https'],
        allowProtocolRelative: false,
        transformTags: {
          font: (tagName, attribs) => ({ tagName, attribs: /^#[\da-f]{3,8}$/i.test(attribs.color ?? '') ? { color: attribs.color } : {} as Record<string, string> })
        },
        allowedStyles: { '*': {
          'text-align': [/^(left|center|right|justify)$/],
          'font-weight': [/^(bold|[1-9]00)$/],
          'font-style': [/^italic$/],
          'text-decoration': [/^(underline|line-through)$/],
          'color': [/^#[\da-f]{3,8}$/i, /^rgb\([\d, ]+\)$/]
        } },
        onOpenTag(tag) {
          if (rejectInlineMedia && ['img', 'video', 'source', 'picture', 'iframe', 'object', 'embed', 'audio', 'svg'].includes(tag)) {
            ctx.addIssue({ code: 'custom', path: ['nodes', index], message: '请通过费用说明编辑器上传图片或视频' })
          }
        }
      })
      return { ...node, html }
    })
    return { ...document, nodes }
  })
}

export const richContentSchema = createRichContentSchema()

export type RichContentDocument = z.infer<typeof richContentSchema>

export const emptyRichContent = (): RichContentDocument => ({ schema: 'daodaorv.rich-content', version: 1, nodes: [], assets: [] })

export function normalizeRichContent(value: unknown): RichContentDocument {
  const parsed = richContentSchema.safeParse(value)
  return parsed.success ? parsed.data : emptyRichContent()
}

export function parseRichContent(value: unknown): RichContentDocument {
  return richContentSchema.parse(value)
}

export function richContentPlainText(value: unknown): string {
  const parsed = richContentSchema.safeParse(value)
  if (!parsed.success) return ''
  return parsed.data.nodes.map((node) => node.type === 'text' ? node.text : 'html' in node ? node.html.replace(/<[^>]+>/g, ' ') : '').join(' ').replace(/\s+/g, ' ').trim()
}

export function richContentFromText(text: string): RichContentDocument {
  const value = text.trim()
  if (!value) return emptyRichContent()
  const html = value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
  return { ...emptyRichContent(), nodes: [{ type: 'paragraph', html }] }
}
