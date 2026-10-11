import { describe, it, expect } from 'vitest'
import { emptyRichContent, richContentSchema, richContentPlainText, richContentFromText } from '../src/lib/rich-content.js'

describe('结构化富文本契约', () => {
  it('拒绝旧 HTML 和错误版本', () => {
    expect(richContentSchema.safeParse('<p>正文</p>').success).toBe(false)
    expect(richContentSchema.safeParse({ ...emptyRichContent(), version: 2 }).success).toBe(false)
  })
  it('媒体必须引用唯一的已声明资源', () => {
    const asset = { assetId: 'a', url: 'https://example.com/a.jpg', version: '1', hash: 'abc' }
    expect(richContentSchema.safeParse({ ...emptyRichContent(), nodes: [{ type: 'image', assetId: 'a' }], assets: [asset] }).success).toBe(true)
    expect(richContentSchema.safeParse({ ...emptyRichContent(), nodes: [{ type: 'image', assetId: 'missing' }], assets: [asset] }).success).toBe(false)
    expect(richContentSchema.safeParse({ ...emptyRichContent(), assets: [asset, asset] }).success).toBe(false)
  })
  it('从文档派生检索文本', () => {
    expect(richContentPlainText(richContentFromText('车辆介绍'))).toBe('车辆介绍')
  })
})
