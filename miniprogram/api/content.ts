import { request } from '../utils/request.ts'
import { resolveImageUrl } from '../utils/image-url.ts'

export type ManagedContentPageKey =
  | 'home'
  | 'coupon_mall'
  | 'membership'
  | 'community'
  | 'hosting'
  | 'promotion_center'

export type ContentPageBlockType =
  | 'banner'
  | 'notice'
  | 'visual_hero'
  | 'feature_card'
  | 'empty_state'
  | 'poster_template'
  | 'vehicle_recommendation'
  | 'activity_entry'
  | 'campsite_recommendation'
  | 'article_list'
  | 'customer_service'
  | (string & {})

type UnsafeRecord = Record<string, unknown>

export interface ContentPageBlockRecord<TConfig extends Record<string, unknown> = Record<string, unknown>> {
  id: string
  type: ContentPageBlockType
  title: string
  sort: number
  enabled: boolean
  config: TConfig
}

export interface ContentPagePayload {
  pageKey: string
  title: string
  channel: string
  description: string
  status: string
  versionNo: number
  publishedAt: string | null
  blocks: ContentPageBlockRecord[]
}

export interface BannerItem {
  id: string
  title?: string
  image: string
  link?: string
  sort?: number
}

export interface NoticeItem {
  id: string
  content: string
  link?: string
  sort?: number
}

export interface VisualHeroItem {
  id: string
  title: string
  subtitle: string
  image: string
  link?: string
  sort?: number
}

export interface FeatureCardItem {
  id: string
  key: string
  title: string
  subtitle: string
  image: string
  link?: string
  sort?: number
}

export interface EmptyStateItem {
  id: string
  title: string
  subtitle: string
  image: string
  buttonText: string
  link?: string
  sort?: number
}

export interface PosterTemplateItem {
  id: string
  title: string
  subtitle: string
  image: string
  sort?: number
}

const PAGE_DECORATION_IMAGE_FALLBACKS: Record<string, string> = {
  banner: '/static/vehicles/vehicle-01.jpg',
  visual_hero: '/static/images/member-plus-bg.png',
  feature_card: '/static/vehicles/vehicle-01.jpg',
  empty_state: '/static/images/empty-vehicle.png',
  poster_template: '/static/invite-poster.jpg',
  'feature_card:campsite': '/static/images/campsite-1.jpg',
  'feature_card:tour': '/static/场景推荐2.jpg'
}

function isPlainRecord(value: unknown): value is UnsafeRecord {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value))
}

function trimString(value: unknown) {
  return typeof value === 'string' ? value.trim() : ''
}

function normalizeInteger(value: unknown, fallback = 0) {
  const parsed = typeof value === 'number' ? value : Number(value)
  return Number.isFinite(parsed) ? parsed : fallback
}

function isNotFoundError(error: unknown) {
  return Boolean(
    error &&
      typeof error === 'object' &&
      (
        (error as { statusCode?: unknown }).statusCode === 404 ||
        (error as { code?: unknown }).code === 404
      )
  )
}

function requirePageKey(pageKey: string) {
  const normalized = trimString(pageKey)
  if (!normalized) {
    throw new TypeError('pageKey is required')
  }
  return normalized
}

function normalizeBlock(block: unknown, index: number): ContentPageBlockRecord {
  const source = isPlainRecord(block) ? block : {}
  const config = isPlainRecord(source.config) ? source.config : {}
  const type = trimString(source.type) || 'banner'

  return {
    id: trimString(source.id) || `${type}-${index + 1}`,
    type: type as ContentPageBlockType,
    title: trimString(source.title),
    sort: normalizeInteger(source.sort, index),
    enabled: source.enabled !== false,
    config
  }
}

function normalizeContentPage(pageKey: string, payload: unknown): ContentPagePayload {
  const source = isPlainRecord(payload) ? payload : {}
  const blocks = Array.isArray(source.blocks)
    ? source.blocks.map((block, index) => normalizeBlock(block, index))
    : []

  return {
    pageKey: trimString(source.pageKey) || pageKey,
    title: trimString(source.title),
    channel: trimString(source.channel) || 'miniprogram',
    description: trimString(source.description),
    status: trimString(source.status) || 'draft',
    versionNo: normalizeInteger(source.versionNo, 0),
    publishedAt: trimString(source.publishedAt) || null,
    blocks
  }
}

function sortEnabledBlocks<TConfig extends Record<string, unknown> = Record<string, unknown>>(
  page: ContentPagePayload,
  type: ContentPageBlockType
) {
  return page.blocks
    .filter((block): block is ContentPageBlockRecord<TConfig> => block.enabled && block.type === type)
    .sort((left, right) => left.sort - right.sort || left.id.localeCompare(right.id))
}

function resolveDecorationImage(block: ContentPageBlockRecord, fallback: string) {
  const scopedFallback = PAGE_DECORATION_IMAGE_FALLBACKS[`${block.type}:${trimString(block.config.key)}`]
  const typedFallback = PAGE_DECORATION_IMAGE_FALLBACKS[block.type]
  return resolveImageUrl(trimString(block.config.image), scopedFallback || fallback || typedFallback || '/static/logo.png')
}

function toBannerItem(block: ContentPageBlockRecord, index: number): BannerItem | null {
  const image = resolveDecorationImage(block, PAGE_DECORATION_IMAGE_FALLBACKS.banner)
  if (!image) {
    return null
  }

  return {
    id: block.id || `banner-${index + 1}`,
    title: trimString(block.config.title) || block.title || undefined,
    image,
    link: trimString(block.config.link) || undefined,
    sort: block.sort
  }
}

function toNoticeItem(block: ContentPageBlockRecord, index: number): NoticeItem | null {
  const content = trimString(block.config.content)
  if (!content) {
    return null
  }

  return {
    id: block.id || `notice-${index + 1}`,
    content,
    link: trimString(block.config.link) || undefined,
    sort: block.sort
  }
}

function toVisualHeroItem(block: ContentPageBlockRecord): VisualHeroItem | null {
  const image = resolveDecorationImage(block, PAGE_DECORATION_IMAGE_FALLBACKS.visual_hero)
  if (!image) {
    return null
  }

  return {
    id: block.id,
    title: trimString(block.config.title) || block.title,
    subtitle: trimString(block.config.subtitle),
    image,
    link: trimString(block.config.link) || undefined,
    sort: block.sort
  }
}

function toFeatureCardItem(block: ContentPageBlockRecord, index: number): FeatureCardItem | null {
  const title = trimString(block.config.title) || block.title
  const key = trimString(block.config.key) || `feature-${index + 1}`
  if (!title) {
    return null
  }

  return {
    id: block.id || key,
    key,
    title,
    subtitle: trimString(block.config.subtitle),
    image: resolveDecorationImage(block, PAGE_DECORATION_IMAGE_FALLBACKS.feature_card),
    link: trimString(block.config.link) || undefined,
    sort: block.sort
  }
}

function toEmptyStateItem(block: ContentPageBlockRecord): EmptyStateItem | null {
  const image = resolveDecorationImage(block, PAGE_DECORATION_IMAGE_FALLBACKS.empty_state)
  const title = trimString(block.config.title) || block.title
  if (!image || !title) {
    return null
  }

  return {
    id: block.id,
    title,
    subtitle: trimString(block.config.subtitle),
    image,
    buttonText: trimString(block.config.buttonText),
    link: trimString(block.config.link) || undefined,
    sort: block.sort
  }
}

function toPosterTemplateItem(block: ContentPageBlockRecord): PosterTemplateItem | null {
  const image = resolveDecorationImage(block, PAGE_DECORATION_IMAGE_FALLBACKS.poster_template)
  if (!image) {
    return null
  }

  return {
    id: block.id,
    title: trimString(block.config.title) || block.title,
    subtitle: trimString(block.config.subtitle),
    image,
    sort: block.sort
  }
}

export function getContentPage(pageKey: ManagedContentPageKey | string) {
  return Promise.resolve().then(() => {
    const normalizedPageKey = requirePageKey(pageKey)
    return request<unknown>({
      url: `/v1/content/pages/${encodeURIComponent(normalizedPageKey)}`,
      method: 'GET'
    }).then((response) => normalizeContentPage(normalizedPageKey, response.data))
  })
}

async function getOptionalContentPage(pageKey: ManagedContentPageKey | string) {
  try {
    return await getContentPage(pageKey)
  } catch (error) {
    if (isNotFoundError(error)) {
      return normalizeContentPage(requirePageKey(pageKey), null)
    }
    throw error
  }
}

export async function getBanners(pageKey: ManagedContentPageKey | string = 'home') {
  const page = await getContentPage(pageKey)
  return sortEnabledBlocks(page, 'banner')
    .map((block, index) => toBannerItem(block, index))
    .filter((item): item is BannerItem => item !== null)
}

export async function getNotices(pageKey: ManagedContentPageKey | string = 'home') {
  const page = await getContentPage(pageKey)
  return sortEnabledBlocks(page, 'notice')
    .map((block, index) => toNoticeItem(block, index))
    .filter((item): item is NoticeItem => item !== null)
}

export async function getCouponMallBanners() {
  return getBanners('coupon_mall')
}

export async function getMembershipVisualHero() {
  const page = await getContentPage('membership')
  const block = sortEnabledBlocks(page, 'visual_hero')[0]
  return block ? toVisualHeroItem(block) : null
}

export async function getCommunityFeatureCards() {
  const page = await getContentPage('community')
  return sortEnabledBlocks(page, 'feature_card')
    .map((block, index) => toFeatureCardItem(block, index))
    .filter((item): item is FeatureCardItem => item !== null)
}

export async function getHostingDecoration() {
  const page = await getOptionalContentPage('hosting')
  const notices = sortEnabledBlocks(page, 'notice')
    .map((block, index) => toNoticeItem(block, index))
    .filter((item): item is NoticeItem => item !== null)
  const emptyStateBlock = sortEnabledBlocks(page, 'empty_state')[0]

  return {
    notices,
    emptyState: emptyStateBlock ? toEmptyStateItem(emptyStateBlock) : null
  }
}

export async function getPromotionPosterTemplate() {
  const page = await getContentPage('promotion_center')
  const block = sortEnabledBlocks(page, 'poster_template')[0]
  return block ? toPosterTemplateItem(block) : null
}
