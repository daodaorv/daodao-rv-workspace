import type { ContentBannerItem, ContentNoticeItem } from '@/api/types'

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
