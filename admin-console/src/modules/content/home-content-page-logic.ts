import type { ContentBannerItem, ContentNoticeItem } from '@/api/types/content'

type UnsafeContentBannerItem = Partial<Record<keyof ContentBannerItem, unknown>>
type UnsafeContentNoticeItem = Partial<Record<keyof ContentNoticeItem, unknown>>
type UnsafeRecord = Record<string, unknown>

export type ContentEditorDisplay = {
  rowKey: string
  title: string
}

export function evaluateHomeContentLoad(state: { loading: boolean }) {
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

function normalizeEditableBanner(item?: UnsafeContentBannerItem): ContentBannerItem {
  return {
    id: normalizeOptionalString(item?.id) || undefined,
    title: normalizeOptionalString(item?.title),
    image: normalizeOptionalString(item?.image),
    link: normalizeOptionalString(item?.link),
    sort: typeof item?.sort === 'number' ? item.sort : undefined
  }
}

function normalizeEditableNotice(item?: UnsafeContentNoticeItem): ContentNoticeItem {
  return {
    id: normalizeOptionalString(item?.id) || undefined,
    content: normalizeOptionalString(item?.content),
    link: normalizeOptionalString(item?.link),
    sort: typeof item?.sort === 'number' ? item.sort : undefined
  }
}

function trimOptionalString(value: unknown) {
  return typeof value === 'string' ? value.trim() : ''
}

export function normalizeHomeContentPayload(payload: unknown) {
  const source = isPlainRecord(payload) ? payload : {}

  return {
    banners: Array.isArray(source.banners)
      ? source.banners
          .filter(isPlainRecord)
          .map((item) => normalizeEditableBanner(item as UnsafeContentBannerItem))
      : [],
    notices: Array.isArray(source.notices)
      ? source.notices
          .filter(isPlainRecord)
          .map((item) => normalizeEditableNotice(item as UnsafeContentNoticeItem))
      : []
  }
}

export function createEditableBanner(item?: UnsafeContentBannerItem) {
  return normalizeEditableBanner(item)
}

export function createEditableNotice(item?: UnsafeContentNoticeItem) {
  return normalizeEditableNotice(item)
}

export function createBannerEditorDisplay(item: UnsafeContentBannerItem, index: number): ContentEditorDisplay {
  const banner = normalizeEditableBanner(item)

  return {
    rowKey: banner.id || `banner-${index + 1}`,
    title: `轮播 ${index + 1}`
  }
}

export function createNoticeEditorDisplay(item: UnsafeContentNoticeItem, index: number): ContentEditorDisplay {
  const notice = normalizeEditableNotice(item)

  return {
    rowKey: notice.id || `notice-${index + 1}`,
    title: `公告 ${index + 1}`
  }
}

export function buildBannerSavePlan(state: { saving: boolean; banners: UnsafeContentBannerItem[] }) {
  if (state.saving) {
    return {
      status: 'busy'
    } as const
  }

  const payload = state.banners.map((item, index) => ({
    id: trimOptionalString(item.id) || undefined,
    title: trimOptionalString(item.title),
    image: trimOptionalString(item.image),
    link: trimOptionalString(item.link),
    sort: index
  }))
  const invalidIndex = payload.findIndex((item) => !item.image)

  if (invalidIndex >= 0) {
    return {
      status: 'invalid',
      reason: 'missing_banner_image',
      message: `第 ${invalidIndex + 1} 条轮播缺少图片地址`
    } as const
  }

  return {
    status: 'save',
    payload
  } as const
}

export function buildNoticeSavePlan(state: { saving: boolean; notices: UnsafeContentNoticeItem[] }) {
  if (state.saving) {
    return {
      status: 'busy'
    } as const
  }

  const payload = state.notices.map((item, index) => ({
    id: trimOptionalString(item.id) || undefined,
    content: trimOptionalString(item.content),
    link: trimOptionalString(item.link),
    sort: index
  }))
  const invalidIndex = payload.findIndex((item) => !item.content)

  if (invalidIndex >= 0) {
    return {
      status: 'invalid',
      reason: 'missing_notice_content',
      message: `第 ${invalidIndex + 1} 条公告缺少文案`
    } as const
  }

  return {
    status: 'save',
    payload
  } as const
}

export type EditableContentPageBlock = {
  id: string
  type: string
  title: string
  sort: number
  enabled: boolean
  configText: string
}

export type ContentPageEditorState = {
  saving: boolean
  blocks: EditableContentPageBlock[]
  remark?: string
}

export const contentBlockTypeOptions = [
  { value: 'banner', label: 'Banner 轮播' },
  { value: 'vehicle_recommendation', label: '车辆推荐' },
  { value: 'activity_entry', label: '活动入口' },
  { value: 'campsite_recommendation', label: '营地推荐' },
  { value: 'article_list', label: '文章列表' },
  { value: 'customer_service', label: '客服入口' }
]

export function normalizeContentPageBlockPayload(value: unknown): EditableContentPageBlock {
  const source = isPlainRecord(value) ? value : {}
  const id = trimOptionalString(source.id) || `block-${Date.now()}`
  const config = isPlainRecord(source.config) ? source.config : {}
  const sort = typeof source.sort === 'number' ? source.sort : Number(source.sort)

  return {
    id,
    type: trimOptionalString(source.type) || 'banner',
    title: trimOptionalString(source.title),
    sort: Number.isFinite(sort) ? sort : 0,
    enabled: source.enabled !== false,
    configText: JSON.stringify(config, null, 2)
  }
}

export function normalizeContentPagePayload(payload: unknown) {
  const source = isPlainRecord(payload) ? payload : {}
  return {
    key: trimOptionalString(source.key),
    title: trimOptionalString(source.title),
    channel: trimOptionalString(source.channel) || 'miniprogram',
    description: trimOptionalString(source.description),
    status: trimOptionalString(source.status) || 'draft',
    publishedVersionNo: typeof source.publishedVersionNo === 'number' ? source.publishedVersionNo : null,
    blocks: Array.isArray(source.blocks)
      ? source.blocks.filter(isPlainRecord).map(normalizeContentPageBlockPayload)
      : [],
    versions: Array.isArray(source.versions) ? source.versions.filter(isPlainRecord) : []
  }
}

export function createEditableContentBlock(type = 'banner', index = 0): EditableContentPageBlock {
  const normalizedType = trimOptionalString(type) || 'banner'
  const defaults: Record<string, Record<string, unknown>> = {
    banner: { image: '', link: '/pages/index/index' },
    vehicle_recommendation: { title: '热门车型', vehicleIds: [] },
    activity_entry: { activityId: '', activityStatus: 'active', link: '/pages/activity/index' },
    campsite_recommendation: { campsiteIds: [] },
    article_list: { categoryId: '', limit: 4 },
    customer_service: { phone: '400-000-0000', link: '/pages/support/contact' }
  }

  return {
    id: `${normalizedType}-${Date.now()}`,
    type: normalizedType,
    title: contentBlockTypeOptions.find((item) => item.value === normalizedType)?.label ?? '内容区块',
    sort: index,
    enabled: true,
    configText: JSON.stringify(defaults[normalizedType] ?? {}, null, 2)
  }
}

function parseBlockConfig(block: EditableContentPageBlock, index: number) {
  try {
    const parsed = JSON.parse(block.configText || '{}')
    if (!isPlainRecord(parsed)) {
      return {
        ok: false,
        message: `第 ${index + 1} 个区块配置必须是 JSON 对象`
      } as const
    }

    return {
      ok: true,
      config: parsed
    } as const
  } catch {
    return {
      ok: false,
      message: `第 ${index + 1} 个区块配置不是合法 JSON`
    } as const
  }
}

export function buildContentPageDraftPlan(state: ContentPageEditorState) {
  if (state.saving) {
    return { status: 'busy' } as const
  }

  const blocks = state.blocks.map((block, index) => {
    const parsed = parseBlockConfig(block, index)
    if (!parsed.ok) {
      return { parsed, block, index }
    }
    return { parsed, block, index }
  })
  const invalid = blocks.find((item) => !item.parsed.ok)
  if (invalid && !invalid.parsed.ok) {
    return {
      status: 'invalid',
      reason: 'invalid_block_config',
      message: invalid.parsed.message
    } as const
  }

  return {
    status: 'save',
    payload: {
      blocks: blocks.map((item, index) => ({
        id: trimOptionalString(item.block.id),
        type: trimOptionalString(item.block.type) || 'banner',
        title: trimOptionalString(item.block.title),
        sort: index,
        enabled: item.block.enabled !== false,
        config: item.parsed.ok ? item.parsed.config : {}
      })),
      remark: trimOptionalString(state.remark)
    }
  } as const
}

export function buildContentPagePublishPlan(state: ContentPageEditorState) {
  const draftPlan = buildContentPageDraftPlan(state)
  if (draftPlan.status !== 'save') {
    return draftPlan
  }

  return {
    status: 'publish',
    payload: {
      ...draftPlan.payload,
      action: 'publish' as const
    }
  } as const
}
