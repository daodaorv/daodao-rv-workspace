import { z } from 'zod'

const assetSchema = z.object({ assetId: z.string().min(1), url: z.string().url(), version: z.string(), hash: z.string() }).strict()
const nodeSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('text'), text: z.string() }).strict(),
  z.object({ type: z.enum(['paragraph', 'heading', 'blockquote', 'list']), html: z.string() }).strict(),
  z.object({ type: z.literal('image'), assetId: z.string().min(1), alt: z.string().optional() }).strict(),
  z.object({ type: z.literal('video'), assetId: z.string().min(1), posterAssetId: z.string().optional() }).strict()
])

export const richContentSchema = z.object({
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

export function richContentFromText(text: string): RichContentDocument { const value=text.trim(); return value ? { ...emptyRichContent(), nodes: [{ type: 'paragraph', html: value }] } : emptyRichContent(); }
