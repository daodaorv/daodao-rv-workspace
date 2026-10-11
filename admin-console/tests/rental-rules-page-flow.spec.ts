import { describe, expect, it } from 'vitest'
import {
  buildRentalRulesSavePlan,
  createEditableRentalRuleItem,
  createEditableRentalRuleSection,
  createRentalRuleItemDisplay,
  createRentalRuleSectionDisplay,
  evaluateRentalRulesLoad,
  normalizeRentalRuleDocumentState
} from '@/modules/content/rental-rules-page-logic'

const richText = (text: string) => ({ schema: 'daodaorv.rich-content' as const, version: 1 as const, nodes: [{ type: 'paragraph' as const, html: `<p>${text.trim()}</p>` }], assets: [] })

describe('rental rules page flow guards', () => {
  it('returns busy before loading side effects when the page is already loading', () => {
    expect(evaluateRentalRulesLoad({ loading: true })).toEqual({
      status: 'busy'
    })
  })

  it('allows loading when the page is idle', () => {
    expect(evaluateRentalRulesLoad({ loading: false })).toEqual({
      status: 'ready'
    })
  })

  it('normalizes a rental rule document into editable page state', () => {
    expect(
      normalizeRentalRuleDocumentState({
        productType: 'vehicle',
        version: '2026.04.30',
        sections: [
          {
            id: 'pickup',
            title: '取还车流程',
            summary: null,
            highlight: undefined,
            items: [
              {
                title: '到店核验',
                description: '携带身份证与驾驶证'
              }
            ],
            richContent: richText('如需延时请先联系门店。')
          }
        ]
      } as any)
    ).toEqual({
      version: '2026.04.30',
      sections: [
        {
          id: 'pickup',
          title: '取还车流程',
          summary: '',
          highlight: '',
          items: [
            {
              title: '到店核验',
              description: '携带身份证与驾驶证'
            }
          ],
          draftText: '如需延时请先联系门店。'
        }
      ]
    })
  })

  it('defaults malformed document lists to empty editable arrays', () => {
    expect(
      normalizeRentalRuleDocumentState({
        productType: 'vehicle',
        version: null,
        sections: [
          {
            id: 'pickup',
            title: '取还车流程',
            items: 'not-items',
            richContent: richText('有效内容')
          }
        ]
      } as any)
    ).toEqual({
      version: '',
      sections: [
        {
          id: 'pickup',
          title: '取还车流程',
          summary: '',
          highlight: '',
          items: [],
          draftText: '有效内容'
        }
      ]
    })

    expect(
      normalizeRentalRuleDocumentState({
        productType: 'vehicle',
        version: 'v1',
        sections: 'not-sections'
      } as any)
    ).toEqual({
      version: 'v1',
      sections: []
    })
  })

  it('creates blank editable rental rule section and item records', () => {
    expect(createEditableRentalRuleSection()).toEqual({
      id: '',
      title: '',
      summary: '',
      highlight: '',
      items: [],
      draftText: ''
    })
    expect(createEditableRentalRuleItem()).toEqual({
      title: '',
      description: ''
    })
  })

  it('filters and trims dirty rental rule documents before writing editable state', () => {
    expect(
      normalizeRentalRuleDocumentState({
        productType: 'vehicle',
        version: ' v2 ',
        sections: [
          'not-a-section',
          {
            id: ' pickup ',
            title: ' Pickup Flow ',
            summary: ' Bring documents ',
            highlight: '  ',
            items: [
              null,
              'not-an-item',
              {
                title: ' Verify license ',
                description: ' Check identity and driving license '
              }
            ],
            richContent: richText('Contact store before delay')
          }
        ]
      } as any)
    ).toEqual({
      version: 'v2',
      sections: [
        {
          id: 'pickup',
          title: 'Pickup Flow',
          summary: 'Bring documents',
          highlight: '',
          items: [
            {
              title: 'Verify license',
              description: 'Check identity and driving license'
            }
          ],
          draftText: 'Contact store before delay'
        }
      ]
    })
  })

  it('creates safe display rows for rule sections and items', () => {
    expect(createRentalRuleSectionDisplay({ id: ' pickup ', title: ' Pickup Flow ' }, 2)).toEqual({
      rowKey: 'section-pickup',
      title: 'Pickup Flow'
    })

    expect(createRentalRuleSectionDisplay({ id: ' ', title: ' ' }, 0)).toEqual({
      rowKey: 'section-1',
      title: 'Section 1'
    })

    expect(
      createRentalRuleItemDisplay(
        {
          title: ' Verify license ',
          description: ' Check identity '
        },
        1,
        2
      )
    ).toEqual({
      rowKey: 'section-2-item-3',
      title: 'Verify license'
    })

    expect(createRentalRuleItemDisplay({}, 0, 0)).toEqual({
      rowKey: 'section-1-item-1',
      title: 'Step 1'
    })

  })

  it('returns busy before save side effects when a save is already active', () => {
    expect(
      buildRentalRulesSavePlan({
        saving: true,
        productType: 'vehicle',
        version: '2026.04.30',
        sections: []
      })
    ).toEqual({
      status: 'busy'
    })
  })

  it('rejects save when version is missing', () => {
    expect(
      buildRentalRulesSavePlan({
        saving: false,
        productType: 'vehicle',
        version: '   ',
        sections: []
      })
    ).toEqual({
      status: 'invalid',
      reason: 'missing_version',
      message: '请填写版本号'
    })
  })

  it('rejects save when a section id or title is missing', () => {
    expect(
      buildRentalRulesSavePlan({
        saving: false,
        productType: 'vehicle',
        version: '2026.04.30',
        sections: [
          {
            id: 'pickup',
            title: '   ',
            items: [],
            draftText: ''
          }
        ]
      })
    ).toEqual({
      status: 'invalid',
      reason: 'missing_section_identity',
      message: '第 1 个区块缺少 ID 或标题'
    })
  })

  it('rejects save when a section has incomplete items', () => {
    expect(
      buildRentalRulesSavePlan({
        saving: false,
        productType: 'vehicle',
        version: '2026.04.30',
        sections: [
          {
            id: 'pickup',
            title: '取还车流程',
            items: [
              {
                title: '到店核验',
                description: '   '
              }
            ],
            draftText: ''
          }
        ]
      })
    ).toEqual({
      status: 'invalid',
      reason: 'incomplete_section_items',
      message: '第 1 个区块存在未填写完整的步骤项'
    })
  })

  it('builds a trimmed rental rule document with single rich content', () => {
    expect(
      buildRentalRulesSavePlan({
        saving: false,
        productType: 'special-offer',
        version: ' 2026.04.30 ',
        sections: [
          {
            id: ' pickup ',
            title: ' 取还车流程 ',
            summary: ' 取还车前请确认门店时间 ',
            highlight: ' 请携带证件 ',
            items: [
              {
                title: ' 到店核验 ',
                description: ' 携带身份证与驾驶证 '
              }
            ],
            draftText: ' 如需延时请先联系门店。 '
          }
        ]
      })
    ).toEqual({
      status: 'save',
      payload: {
        productType: 'special-offer',
        version: '2026.04.30',
        sections: [
          {
            id: 'pickup',
            title: '取还车流程',
            summary: '取还车前请确认门店时间',
            highlight: '请携带证件',
            items: [
              {
                title: '到店核验',
                description: '携带身份证与驾驶证'
              }
            ],
            richContent: {
              schema: 'daodaorv.rich-content',
              version: 1,
              nodes: [{ type: 'paragraph', html: '<p>如需延时请先联系门店。</p>' }],
              assets: []
            }
          }
        ]
      }
    })
  })
})
