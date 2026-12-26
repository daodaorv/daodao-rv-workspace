import { expect, it } from 'vitest'
import { htmlToRichContentDocument, createRichContentDocument, richContentToEditorHtml, richContentToHtml } from '../src/shared/rich-content'

it('filters historical HTML nodes in preview and editor while retaining approved formatting', () => {
  const html = '<p class="note" style="color:#abc;position:fixed"><strong>说明</strong><img src="/inline"><a href="//example.org">链接</a><a href="/help">帮助</a></p>'
  const doc = createRichContentDocument([{ type: 'paragraph', html }, { type: 'blockquote', html }])
  for (const render of [richContentToHtml, richContentToEditorHtml]) {
    const body = new DOMParser().parseFromString(render(doc), 'text/html').body
    expect(body.querySelectorAll('strong')).toHaveLength(2)
    expect(body.querySelector('img, [class]')).toBeNull()
    expect(body.querySelector('p')?.style.position).toBe('')
    expect(body.querySelector('p')?.style.color).toBeTruthy()
    expect(body.querySelector('a')?.hasAttribute('href')).toBe(false)
    expect(body.querySelectorAll('a[href="/help"]')).toHaveLength(2)
  }
})

it('preserves asset references and presents a text node as text', () => {
  const doc = createRichContentDocument([{ type: 'text', text: '<b>原文</b>' }, { type: 'image', assetId: 'a' }])
  doc.assets.push({ assetId: 'a', url: 'https://example.org/a', version: '1', hash: 'fixture' })
  const body = new DOMParser().parseFromString(richContentToHtml(doc), 'text/html').body
  expect(body.textContent).toBe('<b>原文</b>')
  expect(body.querySelector('img')?.getAttribute('src')).toBe('https://example.org/a')
})

it('removes paragraph media without losing adjacent vehicle text', () => {
  const editor = '<p>车型介绍</p><p><img data-asset-id="photo" src="https://media.test/draft/vehicle/photo.png" alt="车内"></p>' +
    '<p><video controls data-asset-id="clip" src="https://media.test/draft/vehicle/clip.mp4"></video></p><p>使用说明</p>'
  const doc = htmlToRichContentDocument(editor)
  expect(doc.nodes.map(node => node.type)).toEqual(['paragraph', 'paragraph', 'paragraph', 'paragraph'])
  expect(doc.assets).toEqual([
    { assetId: 'photo', url: 'https://media.test/draft/vehicle/photo.png', version: '', hash: '' },
    { assetId: 'clip', url: 'https://media.test/draft/vehicle/clip.mp4', version: '', hash: '' }
  ])
  for (const asset of doc.assets) asset.url = asset.url.replace('/draft/', '/public/')
  const reopened = richContentToEditorHtml(doc)
  expect(reopened).not.toContain('/draft/')
  for (const rendered of [reopened, richContentToHtml(doc)]) {
    const body = new DOMParser().parseFromString(rendered, 'text/html').body
    expect(body.textContent).toBe('车型介绍使用说明')
    expect(body.querySelector('img,video,source,[src],[data-asset-id],[controls]')).toBeNull()
    expect(rendered).not.toContain('media.test')
    expect(htmlToRichContentDocument(rendered).assets).toEqual([])
  }
})

it('renders independent image and video nodes with IDs and metadata before re-import', () => {
  const doc = createRichContentDocument([{ type: 'image', assetId: 'photo', alt: '车内' }, { type: 'video', assetId: 'clip' }])
  doc.assets = [
    { assetId: 'photo', url: 'https://media.test/public/photo.png', version: 'v1', hash: 'photo-hash' },
    { assetId: 'clip', url: 'https://media.test/public/clip.mp4', version: 'v2', hash: 'clip-hash' }
  ]
  for (const render of [richContentToHtml, richContentToEditorHtml]) {
    const html = render(doc)
    const body = new DOMParser().parseFromString(html, 'text/html').body
    const media = Array.from(body.querySelectorAll('img,video'))
    expect(media.map(element => element.tagName)).toEqual(['IMG', 'VIDEO'])
    expect(media.map(element => ({
      assetId: element.getAttribute('data-asset-id'), url: element.getAttribute('src'),
      version: element.getAttribute('data-version'), hash: element.getAttribute('data-hash')
    }))).toEqual(doc.assets)
    expect(media[0].getAttribute('alt')).toBe('车内')
    expect(media[1].hasAttribute('controls')).toBe(true)
    const reimported = htmlToRichContentDocument(html)
    expect(reimported.assets).toEqual(doc.assets)
    expect(reimported.nodes.map(node => node.type)).toEqual(['paragraph', 'paragraph'])
    expect(richContentToHtml(reimported)).toBe('<p></p><p></p>')
  }
})

it('removes event attributes and disallowed link protocols in preview and editor', () => {
  const html = '<p onclick="unused"><a href="javascript:" onfocus="unused">说明</a><a href="data:,note">备注</a><a href="https://example.org/help">帮助</a></p>'
  const doc = createRichContentDocument([{ type: 'heading', html }])
  for (const render of [richContentToHtml, richContentToEditorHtml]) {
    const body = new DOMParser().parseFromString(render(doc), 'text/html').body
    expect(body.textContent).toBe('说明备注帮助')
    expect(body.querySelector('[onclick],[onfocus]')).toBeNull()
    expect(Array.from(body.querySelectorAll('a'), a => a.getAttribute('href'))).toEqual([null, null, 'https://example.org/help'])
  }
})
