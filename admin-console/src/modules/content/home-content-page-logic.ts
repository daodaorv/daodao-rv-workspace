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

type HomeContentDraftState = {
  banners: UnsafeContentBannerItem[]
  notices: UnsafeContentNoticeItem[]
}

type HomeContentDraftPayload = {
  banners: Array<{ id: string | undefined; title: string; image: string; link: string; sort: number }>
  notices: Array<{ id: string | undefined; content: string; link: string; sort: number }>
}

type HomeContentPlanResult =
  | { status: 'busy' }
  | { status: 'forbidden'; message: string }
  | { status: 'invalid'; message: string; reason?: string }
  | { status: 'ready'; payload: HomeContentDraftPayload }

type HomeContentPublishPlanResult =
  | Exclude<HomeContentPlanResult, { status: 'ready' }>
  | { status: 'ready'; payload: HomeContentDraftPayload & { reason: string } }

type HomeContentRollbackPlanResult =
  | { status: 'busy' }
  | { status: 'forbidden'; message: string }
  | { status: 'invalid'; message: string }
  | { status: 'ready'; payload: { snapshotId: string; reason: string } }
type HomeContentPreviewLike = {
  status?: string
  validationIssues?: Array<{ message?: string }>
  diffSummary?: Record<string, unknown>
  impactScope?: {
    affectedUserLabel?: string
    estimatedAffectedUsers?: number
  }
}

function buildHomeContentDraftPayload(state: HomeContentDraftState): HomeContentPlanResult {
  const bannerPlan = buildBannerSavePlan({ saving: false, banners: state.banners })
  if (bannerPlan.status !== 'save') {
    return bannerPlan
  }

  const noticePlan = buildNoticeSavePlan({ saving: false, notices: state.notices })
  if (noticePlan.status !== 'save') {
    return noticePlan
  }

  return {
    status: 'ready',
    payload: {
      banners: bannerPlan.payload,
      notices: noticePlan.payload
    }
  } as const
}

function ensureContentPermission(canPublish: boolean) {
  if (!canPublish) {
    return {
      status: 'forbidden',
      message: '缺少内容发布权限'
    } as const
  }
  return null
}

export function buildHomeContentPreviewPlan(state: HomeContentDraftState & { previewing: boolean; canPublish: boolean }): HomeContentPlanResult {
  if (state.previewing) {
    return { status: 'busy' } as const
  }

  const forbidden = ensureContentPermission(state.canPublish)
  if (forbidden) return forbidden

  return buildHomeContentDraftPayload(state)
}

export function buildHomeContentPublishPlan(state: HomeContentDraftState & { publishing: boolean; canPublish: boolean; reason: unknown }): HomeContentPublishPlanResult {
  if (state.publishing) {
    return { status: 'busy' } as const
  }

  const forbidden = ensureContentPermission(state.canPublish)
  if (forbidden) return forbidden

  const draft = buildHomeContentDraftPayload(state)
  if (draft.status !== 'ready') {
    return draft
  }

  const reason = trimOptionalString(state.reason)
  if (!reason) {
    return {
      status: 'invalid',
      message: '请填写发布原因'
    } as const
  }

  return {
    status: 'ready',
    payload: {
      ...draft.payload,
      reason
    }
  } as const
}

export function buildHomeContentRollbackPlan(state: {
  rollingBack: boolean
  canPublish: boolean
  snapshotId: unknown
  reason: unknown
}): HomeContentRollbackPlanResult {
  if (state.rollingBack) {
    return { status: 'busy' } as const
  }

  const forbidden = ensureContentPermission(state.canPublish)
  if (forbidden) return forbidden

  const snapshotId = trimOptionalString(state.snapshotId)
  if (!snapshotId) {
    return {
      status: 'invalid',
      message: '请选择可回滚版本'
    } as const
  }

  const reason = trimOptionalString(state.reason)
  if (!reason) {
    return {
      status: 'invalid',
      message: '请填写回滚原因'
    } as const
  }

  return {
    status: 'ready',
    payload: {
      snapshotId,
      reason
    }
  } as const
}

function readDiffValue(summary: Record<string, unknown> | undefined, key: string) {
  const value = summary?.[key]
  return typeof value === 'number' && value > 0 ? value : 0
}

export function summarizeHomeContentPreview(preview: HomeContentPreviewLike) {
  const validationIssues = Array.isArray(preview.validationIssues) ? preview.validationIssues : []
  const diffParts = [
    ['新增轮播', readDiffValue(preview.diffSummary, 'bannerAdded')],
    ['更新轮播', readDiffValue(preview.diffSummary, 'bannerUpdated')],
    ['移除轮播', readDiffValue(preview.diffSummary, 'bannerRemoved')],
    ['新增公告', readDiffValue(preview.diffSummary, 'noticeAdded')],
    ['更新公告', readDiffValue(preview.diffSummary, 'noticeUpdated')],
    ['移除公告', readDiffValue(preview.diffSummary, 'noticeRemoved')]
  ]
    .filter(([, count]) => Number(count) > 0)
    .map(([label, count]) => `${label} ${count}`)

  const affectedUserLabel = preview.impactScope?.affectedUserLabel || '小程序首页访问用户'
  const estimatedAffectedUsers = preview.impactScope?.estimatedAffectedUsers

  return {
    statusText: validationIssues.length > 0 ? `存在 ${validationIssues.length} 个发布前问题` : '发布前校验通过',
    diffText: diffParts.length > 0 ? diffParts.join('，') : '暂无内容差异',
    impactText: typeof estimatedAffectedUsers === 'number'
      ? `影响${affectedUserLabel}，预计 ${estimatedAffectedUsers} 人`
      : `影响${affectedUserLabel}`,
    issueMessages: validationIssues.map((issue) => trimOptionalString(issue.message)).filter(Boolean)
  }
}
