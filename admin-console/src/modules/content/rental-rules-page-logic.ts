import type {
  RentalRuleDocument,
  RentalRuleProductType,
  RentalRuleSection,
  RentalRuleSectionItem
} from '@/api/types'

type UnsafeRentalRuleSection = Partial<Record<keyof RentalRuleSection, unknown>>
type UnsafeRentalRuleSectionItem = Partial<Record<keyof RentalRuleSectionItem, unknown>>
type UnsafeRecord = Record<string, unknown>

export type RentalRuleEditorDisplay = {
  rowKey: string
  title: string
}

export function evaluateRentalRulesLoad(state: { loading: boolean }) {
  return {
    status: state.loading ? 'busy' : 'ready'
  } as const
}

function isPlainRecord(value: unknown): value is UnsafeRecord {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value))
}

function normalizeOptionalString(value: unknown) {
  return typeof value === 'string' ? value.trim() : ''
}

function trimOptionalString(value: unknown) {
  return typeof value === 'string' ? value.trim() : ''
}

export function createEditableRentalRuleItem(item?: UnsafeRentalRuleSectionItem): RentalRuleSectionItem {
  return {
    title: normalizeOptionalString(item?.title),
    description: normalizeOptionalString(item?.description)
  }
}

export function createEditableRentalRuleSection(section?: UnsafeRentalRuleSection): RentalRuleSection {
  return {
    id: normalizeOptionalString(section?.id),
    title: normalizeOptionalString(section?.title),
    summary: normalizeOptionalString(section?.summary),
    highlight: normalizeOptionalString(section?.highlight),
    items: Array.isArray(section?.items)
      ? section.items
          .filter(isPlainRecord)
          .map((item) => createEditableRentalRuleItem(item as UnsafeRentalRuleSectionItem))
      : [],
    paragraphs: Array.isArray(section?.paragraphs)
      ? section.paragraphs.map((paragraph) => normalizeOptionalString(paragraph)).filter(Boolean)
      : [],
    ...(Array.isArray(section?.images) && section.images.map(normalizeOptionalString).filter(Boolean).length > 0
      ? { images: section.images.map(normalizeOptionalString).filter(Boolean) }
      : {})
  }
}

export function normalizeRentalRuleDocumentState(document: Partial<RentalRuleDocument>) {
  return {
    version: normalizeOptionalString(document.version),
    sections: Array.isArray(document.sections)
      ? document.sections
          .filter(isPlainRecord)
          .map((section) => createEditableRentalRuleSection(section as UnsafeRentalRuleSection))
      : []
  }
}

export function createRentalRuleSectionDisplay(
  section: UnsafeRentalRuleSection,
  sectionIndex: number
): RentalRuleEditorDisplay {
  const editableSection = createEditableRentalRuleSection(section)

  return {
    rowKey: editableSection.id ? `section-${editableSection.id}` : `section-${sectionIndex + 1}`,
    title: editableSection.title || `Section ${sectionIndex + 1}`
  }
}

export function createRentalRuleItemDisplay(
  item: UnsafeRentalRuleSectionItem,
  sectionIndex: number,
  itemIndex: number
): RentalRuleEditorDisplay {
  const editableItem = createEditableRentalRuleItem(item)

  return {
    rowKey: `section-${sectionIndex + 1}-item-${itemIndex + 1}`,
    title: editableItem.title || `Step ${itemIndex + 1}`
  }
}

export function createRentalRuleParagraphDisplay(
  _paragraph: unknown,
  sectionIndex: number,
  paragraphIndex: number
): RentalRuleEditorDisplay {
  return {
    rowKey: `section-${sectionIndex + 1}-paragraph-${paragraphIndex + 1}`,
    title: `Paragraph ${paragraphIndex + 1}`
  }
}

export function buildRentalRulesSavePlan(state: {
  saving: boolean
  productType: RentalRuleProductType
  version: unknown
  sections: UnsafeRentalRuleSection[]
}) {
  if (state.saving) {
    return {
      status: 'busy'
    } as const
  }

  const version = trimOptionalString(state.version)

  if (!version) {
    return {
      status: 'invalid',
      reason: 'missing_version',
      message: '请填写版本号'
    } as const
  }

  const sections = state.sections.map((section) => ({
    id: trimOptionalString(section.id),
    title: trimOptionalString(section.title),
    summary: trimOptionalString(section.summary),
    highlight: trimOptionalString(section.highlight),
    items: Array.isArray(section.items)
      ? section.items.map((item) => ({
          title: trimOptionalString((item as UnsafeRentalRuleSectionItem).title),
          description: trimOptionalString((item as UnsafeRentalRuleSectionItem).description)
        }))
      : [],
    paragraphs: Array.isArray(section.paragraphs)
      ? section.paragraphs.map((paragraph) => trimOptionalString(paragraph)).filter(Boolean)
      : [],
    ...(Array.isArray(section.images) && section.images.map((image) => trimOptionalString(image)).filter(Boolean).length > 0
      ? { images: section.images.map((image) => trimOptionalString(image)).filter(Boolean) }
      : {})
  }))

  const invalidSectionIndex = sections.findIndex((section) => !section.id || !section.title)
  if (invalidSectionIndex >= 0) {
    return {
      status: 'invalid',
      reason: 'missing_section_identity',
      message: `第 ${invalidSectionIndex + 1} 个区块缺少 ID 或标题`
    } as const
  }

  const invalidItemSectionIndex = sections.findIndex((section) =>
    section.items.some((item) => !item.title || !item.description)
  )
  if (invalidItemSectionIndex >= 0) {
    return {
      status: 'invalid',
      reason: 'incomplete_section_items',
      message: `第 ${invalidItemSectionIndex + 1} 个区块存在未填写完整的步骤项`
    } as const
  }

  return {
    status: 'save',
    payload: {
      productType: state.productType,
      version,
      sections: sections.map((section) => ({
        id: section.id,
        title: section.title,
        summary: section.summary || undefined,
        highlight: section.highlight || undefined,
        items: section.items,
        paragraphs: section.paragraphs
      }))
    }
  } as const
}
