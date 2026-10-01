import type { ContentPageBlockRecord, ContentPageBlockType } from '@/api/types/content'

export type ManagedDecorationPage = {
  key: string
  title: string
  description: string
  channel: string
  defaultBlocks: Array<{
    type: ContentPageBlockType
    title: string
    config: Record<string, unknown>
  }>
}

export type EditableDecorationBlock = {
  id: string
  type: ContentPageBlockType
  title: string
  sort: number
  enabled: boolean
  config: Record<string, any>
}

export type DecorationPreviewSection =
  | {
      kind: 'banner_carousel'
      title: string
      items: Array<{
        id: string
        title: string
        image: string
        link: string
      }>
    }
  | {
      kind: 'notice_board'
      title: string
      items: Array<{
        id: string
        content: string
        link: string
      }>
    }
  | {
      kind: 'hero'
      title: string
      subtitle: string
      image: string
    }
  | {
      kind: 'feature_grid'
      title: string
      cards: Array<{
        id: string
        key: string
        title: string
        subtitle: string
        image: string
        link: string
      }>
    }
  | {
      kind: 'empty_state'
      title: string
      subtitle: string
      buttonText: string
      image: string
      link: string
    }
  | {
      kind: 'poster'
      title: string
      subtitle: string
      image: string
    }
  | {
      kind: 'generic'
      title: string
      summary: string
    }

export type DecorationPreviewModel = {
  key: string
  title: string
  description: string
  sections: DecorationPreviewSection[]
}

export const decorationBlockTypeOptions: Array<{ value: ContentPageBlockType; label: string }> = [
  { value: 'banner', label: 'Banner 轮播' },
  { value: 'notice', label: '公告条' },
  { value: 'visual_hero', label: '视觉主图' },
  { value: 'feature_card', label: '入口卡片' },
  { value: 'empty_state', label: '空状态图' },
  { value: 'poster_template', label: '海报底图' },
  { value: 'vehicle_recommendation', label: '车辆推荐' },
  { value: 'activity_entry', label: '活动入口' },
  { value: 'campsite_recommendation', label: '营地推荐' },
  { value: 'article_list', label: '文章列表' },
  { value: 'customer_service', label: '客服入口' }
]

export const managedDecorationPages: ManagedDecorationPage[] = [
  {
    key: 'home',
    title: '首页装修',
    description: '首页 Banner 与公告统一管理',
    channel: 'miniprogram',
    defaultBlocks: [
      {
        type: 'banner',
        title: '首页 Banner 1',
        config: {
          image: '/static/logo.png',
          link: '/pages/business/special-offer/list',
          title: '首页主视觉'
        }
      },
      {
        type: 'banner',
        title: '首页 Banner 2',
        config: {
          image: '/static/场景推荐2.jpg',
          link: '/pages/business/membership/index',
          title: 'PLUS 会员'
        }
      },
      {
        type: 'notice',
        title: '首页公告 1',
        config: {
          content: '新用户完成实名和驾照认证后，可领取首单优惠券。',
          link: '/pages/business/coupon-mall/index'
        }
      }
    ]
  },
  {
    key: 'coupon_mall',
    title: '优惠券商城装修',
    description: '优惠券商城顶部轮播统一管理',
    channel: 'miniprogram',
    defaultBlocks: [
      {
        type: 'banner',
        title: '优惠券商城 Banner 1',
        config: {
          image: '/static/c1.png',
          link: '/pages/business/coupon-mall/index',
          title: '优惠券商城轮播 1'
        }
      },
      {
        type: 'banner',
        title: '优惠券商城 Banner 2',
        config: {
          image: '/static/c2.png',
          link: '/pages/business/coupon-mall/index',
          title: '优惠券商城轮播 2'
        }
      },
      {
        type: 'banner',
        title: '优惠券商城 Banner 3',
        config: {
          image: '/static/c3.png',
          link: '/pages/business/coupon-mall/index',
          title: '优惠券商城轮播 3'
        }
      }
    ]
  },
  {
    key: 'membership',
    title: '会员视觉配置',
    description: '会员页背景图与视觉文案统一管理',
    channel: 'miniprogram',
    defaultBlocks: [
      {
        type: 'visual_hero',
        title: 'PLUS 会员背景',
        config: {
          image: '/static/images/member-plus-bg.png',
          title: 'PLUS 会员',
          subtitle: '房车出行专属权益'
        }
      }
    ]
  },
  {
    key: 'community',
    title: '社区业务入口配置',
    description: '社区页营地与旅游入口卡片背景统一管理',
    channel: 'miniprogram',
    defaultBlocks: [
      {
        type: 'feature_card',
        title: '营地预订入口',
        config: {
          key: 'campsite',
          title: '营地预订',
          subtitle: '精选全国 200+ 优质营地',
          image: '/static/images/campsite-1.jpg',
          link: '/pages/business/campsite/list'
        }
      },
      {
        type: 'feature_card',
        title: '房车旅游入口',
        config: {
          key: 'tour',
          title: '房车旅游',
          subtitle: '跟团自驾 · 深度体验',
          image: '/static/场景推荐2.jpg',
          link: '/pages/business/tour/list'
        }
      }
    ]
  },
  {
    key: 'hosting',
    title: '托管中心装修',
    description: '托管中心公告与空状态资源统一管理',
    channel: 'miniprogram',
    defaultBlocks: [
      {
        type: 'notice',
        title: '托管公告 1',
        config: {
          content: '托管车辆享受平台统保方案，降低运营期保险成本。'
        }
      },
      {
        type: 'notice',
        title: '托管公告 2',
        config: {
          content: '淡季补贴与收益活动会在这里第一时间同步。'
        }
      },
      {
        type: 'empty_state',
        title: '托管空状态',
        config: {
          image: '/static/images/empty-vehicle.png',
          title: '您还没有托管车辆',
          subtitle: '完成自有车托管审核后，这里会展示真实托管车辆',
          buttonText: '立即托管',
          link: '/pages/hosting-sub/old-car/index'
        }
      }
    ]
  },
  {
    key: 'promotion_center',
    title: '推广海报模板',
    description: '推广中心海报底图与文案统一管理',
    channel: 'miniprogram',
    defaultBlocks: [
      {
        type: 'poster_template',
        title: '推广海报底图',
        config: {
          image: '/static/share/invite-bg.jpg',
          title: '邀请好友，共享优惠',
          subtitle: '注册即送新人专享券'
        }
      }
    ]
  }
]

function cloneRecord<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T
}

function trimString(value: unknown) {
  return typeof value === 'string' ? value.trim() : ''
}

function readPreviewString(value: unknown, fallback = '') {
  const trimmed = trimString(value)
  return trimmed || fallback
}

function readPreviewImage(config: Record<string, any>, fallback = '') {
  return readPreviewString(config.image ?? config.cover ?? config.background ?? config.poster ?? config.bannerImage, fallback)
}

function buildPreviewTitle(block: EditableDecorationBlock, fallback: string) {
  return readPreviewString(block.config.title, readPreviewString(block.title, fallback))
}

function buildEditableBlock(
  type: ContentPageBlockType,
  index: number,
  title: string,
  config: Record<string, unknown>
): EditableDecorationBlock {
  return {
    id: `${type}-${Date.now()}-${index}`,
    type,
    title,
    sort: index,
    enabled: true,
    config: cloneRecord(config)
  }
}

export function getManagedDecorationPage(key: string) {
  return managedDecorationPages.find((page) => page.key === key) ?? managedDecorationPages[0]
}

export function createDecorationBlock(type: ContentPageBlockType, index = 0, pageKey = 'home'): EditableDecorationBlock {
  const page = getManagedDecorationPage(pageKey)
  const defaultBlock = page.defaultBlocks.find((block) => block.type === type)
  const defaultConfig = defaultBlock ? cloneRecord(defaultBlock.config) : {}
  const defaultTitle = defaultBlock?.title ?? decorationBlockTypeOptions.find((item) => item.value === type)?.label ?? '内容区块'
  return buildEditableBlock(type, index, defaultTitle, defaultConfig)
}

export function normalizeDecorationBlock(block: ContentPageBlockRecord, pageKey = 'home'): EditableDecorationBlock {
  const type = (trimString(block.type) || 'banner') as ContentPageBlockType
  return {
    id: trimString(block.id) || `${type}-${Date.now()}`,
    type,
    title: trimString(block.title) || decorationBlockTypeOptions.find((item) => item.value === type)?.label || '内容区块',
    sort: typeof block.sort === 'number' ? block.sort : Number(block.sort) || 0,
    enabled: block.enabled !== false,
    config:
      block.config && typeof block.config === 'object' && !Array.isArray(block.config)
        ? cloneRecord(block.config as Record<string, any>)
        : cloneRecord(createDecorationBlock(type, 0, pageKey).config)
  }
}

export function createDecorationPageBlocks(pageKey: string) {
  const page = getManagedDecorationPage(pageKey)
  return page.defaultBlocks.map((block, index) =>
    buildEditableBlock(
      block.type,
      index,
      block.title || decorationBlockTypeOptions.find((item) => item.value === block.type)?.label || '内容区块',
      block.config
    )
  )
}

export function buildDecorationBlockPayload(block: EditableDecorationBlock, sort: number): ContentPageBlockRecord {
  return {
    id: trimString(block.id),
    type: block.type,
    title: trimString(block.title),
    sort,
    enabled: block.enabled !== false,
    config: cloneRecord(block.config)
  }
}

export function buildDecorationPreviewModel(pageKey: string, blocks: EditableDecorationBlock[]): DecorationPreviewModel {
  const page = getManagedDecorationPage(pageKey)
  const sourceBlocks = (Array.isArray(blocks) && blocks.length > 0 ? blocks : createDecorationPageBlocks(pageKey))
    .filter((block) => block.enabled !== false)
    .sort((left, right) => left.sort - right.sort || left.title.localeCompare(right.title))

  const bannerItems = sourceBlocks
    .filter((block) => block.type === 'banner')
    .map((block, index) => ({
      id: block.id || `banner-${index + 1}`,
      title: buildPreviewTitle(block, `Banner ${index + 1}`),
      image: readPreviewImage(block.config),
      link: readPreviewString(block.config.link, '/pages/index/index')
    }))

  const noticeItems = sourceBlocks
    .filter((block) => block.type === 'notice')
    .map((block, index) => ({
      id: block.id || `notice-${index + 1}`,
      content: readPreviewString(block.config.content, buildPreviewTitle(block, `公告 ${index + 1}`)),
      link: readPreviewString(block.config.link)
    }))

  const heroBlocks = sourceBlocks.filter((block) => block.type === 'visual_hero')
  const featureBlocks = sourceBlocks.filter((block) => block.type === 'feature_card')
  const emptyBlocks = sourceBlocks.filter((block) => block.type === 'empty_state')
  const posterBlocks = sourceBlocks.filter((block) => block.type === 'poster_template')

  const sections: DecorationPreviewSection[] = []

  if (bannerItems.length > 0) {
    sections.push({
      kind: 'banner_carousel',
      title: pageKey === 'coupon_mall' ? '优惠券商城轮播' : '轮播 Banner',
      items: bannerItems
    })
  }

  if (noticeItems.length > 0) {
    sections.push({
      kind: 'notice_board',
      title: pageKey === 'home' ? '首页公告' : '运营公告',
      items: noticeItems
    })
  }

  if (heroBlocks.length > 0) {
    const hero = heroBlocks[0]
    sections.push({
      kind: 'hero',
      title: buildPreviewTitle(hero, '视觉主图'),
      subtitle: readPreviewString(hero.config.subtitle, page.description),
      image: readPreviewImage(hero.config)
    })
  }

  if (featureBlocks.length > 0) {
    sections.push({
      kind: 'feature_grid',
      title: pageKey === 'community' ? '业务入口卡片' : '功能入口',
      cards: featureBlocks.map((block, index) => ({
        id: block.id || `feature-${index + 1}`,
        key: readPreviewString(block.config.key, `feature-${index + 1}`),
        title: buildPreviewTitle(block, `入口 ${index + 1}`),
        subtitle: readPreviewString(block.config.subtitle, page.description),
        image: readPreviewImage(block.config),
        link: readPreviewString(block.config.link)
      }))
    })
  }

  if (emptyBlocks.length > 0) {
    const empty = emptyBlocks[0]
    sections.push({
      kind: 'empty_state',
      title: buildPreviewTitle(empty, '空状态'),
      subtitle: readPreviewString(empty.config.subtitle, page.description),
      buttonText: readPreviewString(empty.config.buttonText, '立即使用'),
      image: readPreviewImage(empty.config),
      link: readPreviewString(empty.config.link)
    })
  }

  if (posterBlocks.length > 0) {
    const poster = posterBlocks[0]
    sections.push({
      kind: 'poster',
      title: buildPreviewTitle(poster, '海报模板'),
      subtitle: readPreviewString(poster.config.subtitle, page.description),
      image: readPreviewImage(poster.config)
    })
  }

  if (sections.length === 0) {
    sections.push({
      kind: 'generic',
      title: page.title,
      summary: page.description
    })
  }

  return {
    key: page.key,
    title: page.title,
    description: page.description,
    sections
  }
}
