import {
  createRichContentDocument, htmlToRichContentDocument, richContentFromPlainText, richContentToHtml,
  type RichContentDocument
} from '@/shared/rich-content'

export function readFeeDescription(content?: RichContentDocument | null, summary?: string | null) {
  return richContentToHtml(content ?? richContentFromPlainText(summary || ''))
}

export function writeFeeDescription(html: string) {
  const body = new DOMParser().parseFromString(html, 'text/html').body
  const descriptionContent = createRichContentDocument()
  const range = body.ownerDocument.createRange()
  range.setStart(body, 0)

  function appendText() {
    const wrapper = body.ownerDocument.createElement('div')
    wrapper.append(range.cloneContents())
    // Range cloning can leave an empty ancestor at either media boundary.
    for (const edge of [wrapper.firstElementChild, wrapper.lastElementChild]) {
      if (edge && !edge.hasChildNodes() && edge.tagName !== 'HR') edge.remove()
    }
    if (!wrapper.textContent?.trim() && !wrapper.querySelector('hr')) return
    if (!wrapper.childElementCount) {
      descriptionContent.nodes.push({ type: 'text', text: wrapper.textContent || '' })
    } else {
      descriptionContent.nodes.push(...htmlToRichContentDocument(wrapper.innerHTML).nodes)
    }
  }

  // The editor inserts media inside paragraphs. Split at the actual media element
  // so that mobile clients receive ordered image/video nodes even inside formatted text.
  for (const media of body.querySelectorAll<HTMLImageElement | HTMLVideoElement>('img,video')) {
    const assetId = media.dataset.assetId
    const url = media.getAttribute('src')
    if (!assetId || !url || !/^https?:\/\//i.test(url)) throw new Error('请通过编辑器的图片或视频按钮上传素材')
    range.setEndBefore(media)
    appendText()
    const type = media.tagName === 'IMG' ? 'image' : 'video'
    descriptionContent.nodes.push(type === 'image'
      ? { type, assetId, alt: media.getAttribute('alt') || '' }
      : { type, assetId })
    if (!descriptionContent.assets.some(asset => asset.assetId === assetId)) {
      descriptionContent.assets.push({ assetId, url, version: media.dataset.version || '', hash: media.dataset.hash || '' })
    }
    range.setStartAfter(media)
  }
  range.setEnd(body, body.childNodes.length)
  appendText()

  const description = descriptionContent.nodes.map(node => {
    if (node.type === 'text') return node.text
    if ('html' in node) {
      const block = new DOMParser().parseFromString(node.html, 'text/html').body
      block.querySelectorAll('br').forEach(line => line.replaceWith(' '))
      return block.textContent
    }
    return ''
  }).join(' ').replace(/\s+/g, ' ').trim().slice(0, 1000)
  return { description, descriptionContent }
}
