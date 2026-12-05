import sanitizeHtml from 'sanitize-html'
import { richContentSchema } from './rich-content.js'

// Media must be represented by bound asset nodes, never by arbitrary URLs in HTML.
export const feeDescriptionSchema = richContentSchema.transform((document, ctx) => {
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
        if (['img', 'video', 'source', 'picture', 'iframe', 'object', 'embed', 'audio', 'svg'].includes(tag)) {
          ctx.addIssue({ code: 'custom', path: ['nodes', index], message: '请通过费用说明编辑器上传图片或视频' })
        }
      }
    })
    return { ...node, html }
  })
  return { ...document, nodes }
})
