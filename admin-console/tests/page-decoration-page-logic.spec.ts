import { describe, expect, it } from 'vitest'
import {
  buildDecorationPreviewModel,
  createDecorationPageBlocks,
  normalizeDecorationBlock
} from '@/modules/content/page-decoration-page-logic'

describe('page decoration preview model', () => {
  it('groups home page banner and notice blocks into a visual preview model', () => {
    const preview = buildDecorationPreviewModel('home', createDecorationPageBlocks('home'))

    expect(preview).toMatchObject({
      key: 'home',
      title: expect.any(String),
      sections: [
        {
          kind: 'banner_carousel',
          items: expect.arrayContaining([
            expect.objectContaining({
              title: expect.any(String),
              image: expect.any(String)
            })
          ])
        },
        {
          kind: 'notice_board',
          items: expect.arrayContaining([
            expect.objectContaining({
              content: expect.any(String)
            })
          ])
        }
      ]
    })
  })

  it('builds feature-card preview sections for the community page', () => {
    const preview = buildDecorationPreviewModel('community', createDecorationPageBlocks('community'))

    expect(preview.sections).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          kind: 'feature_grid',
          cards: expect.arrayContaining([
            expect.objectContaining({ key: 'campsite' }),
            expect.objectContaining({ key: 'tour' })
          ])
        })
      ])
    )
  })

  it('omits disabled blocks and keeps page-specific preview sections', () => {
    const blocks = createDecorationPageBlocks('hosting').map((block, index) =>
      index === 0
        ? normalizeDecorationBlock({ ...block, enabled: false }, 'hosting')
        : block
    )

    const preview = buildDecorationPreviewModel('hosting', blocks)

    expect(preview.sections).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ kind: 'notice_board' }),
        expect.objectContaining({ kind: 'empty_state' })
      ])
    )

    const noticeSection = preview.sections.find((section) => section.kind === 'notice_board')
    expect(noticeSection && 'items' in noticeSection ? noticeSection.items.length : 0).toBe(1)
  })

  it('falls back to a generic section when no visual block can be rendered', () => {
    const preview = buildDecorationPreviewModel('promotion_center', [
      {
        id: 'custom-service',
        type: 'customer_service',
        title: '客服入口',
        sort: 0,
        enabled: true,
        config: {
          phone: '400-000-0000'
        }
      }
    ])

    expect(preview.sections).toEqual([
      expect.objectContaining({
        kind: 'generic'
      })
    ])
  })
})
