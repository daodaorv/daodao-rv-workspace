import { asRichContent, renderRichContent } from './rich-content.ts'

export interface FeeDescription {
  name: string
  description?: string | null
  descriptionContent?: unknown
}

export type FeeDescriptionBlock =
  | { type: 'text' | 'html'; content: string }
  | { type: 'image' | 'video'; url: string; poster?: string }

export function feeDescriptionBlocks(fee: FeeDescription): FeeDescriptionBlock[] {
  const doc = asRichContent(fee.descriptionContent)
  const blocks: FeeDescriptionBlock[] = []
  if (doc) {
    const urls = new Map<string, string>()
    for (const asset of doc.assets) {
      if (asset && typeof asset.url === 'string' && /^https?:\/\//i.test(asset.url)) {
        urls.set(asset.assetId, asset.url)
      }
    }
    for (const node of doc.nodes) {
      if (!node) continue
      if (node.type === 'image' || node.type === 'video') {
        const url = urls.get(String(node.assetId))
        if (url) blocks.push({ type: node.type, url, poster: urls.get(String(node.posterAssetId)) })
      } else if (node.type === 'text') {
        if (typeof node.text === 'string' && node.text.trim()) blocks.push({ type: 'text', content: node.text })
      } else {
        const html = renderRichContent({ ...doc, nodes: [node], assets: [] })
        if (html.replace(/<[^>]*>|&nbsp;/gi, '').trim()) blocks.push({ type: 'html', content: html })
      }
    }
  }
  if (!blocks.length && fee.description?.trim()) blocks.push({ type: 'text', content: fee.description })
  return blocks
}
