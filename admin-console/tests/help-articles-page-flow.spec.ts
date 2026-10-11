import { describe, expect, it } from 'vitest'
import {
  buildHelpArticleUpdatePlan,
  buildHelpCategoryUpdatePlan,
  createEditableHelpArticleDraft,
  createEditableHelpCategoryDraft,
  evaluateHelpArticlesLoad,
  normalizeHelpArticleListPayload,
  normalizeHelpArticlePayload,
  normalizeHelpCategoryListPayload,
  normalizeHelpCategoryPayload,
  normalizeHelpFilter
} from '@/modules/content/help-articles-page-logic'

const fallbackPagination = {
  current: 1,
  pageSize: 20,
  total: 0,
  pages: 0
}
const richText = (text: string) => ({ schema: 'daodaorv.rich-content' as const, version: 1 as const, nodes: [{ type: 'paragraph' as const, html: `<p>${text.trim()}</p>` }], assets: [] })

describe('help articles page flow', () => {
  it('guards duplicate loads and normalizes filters', () => {
    expect(evaluateHelpArticlesLoad({ loading: true })).toEqual({ status: 'busy' })
    expect(evaluateHelpArticlesLoad({ loading: false })).toEqual({ status: 'ready' })
    expect(normalizeHelpFilter(' published ')).toBe('published')
    expect(normalizeHelpFilter('   ')).toBeUndefined()
    expect(normalizeHelpFilter(null)).toBeUndefined()
  })

  it('normalizes categories and article list payloads', () => {
    expect(
      normalizeHelpCategoryListPayload({
        categories: [
          {
            id: ' category_001 ',
            name: ' 协议政策 ',
            icon: ' shield ',
            articleCount: 2,
            sort: 3,
            active: true,
            createdAt: ' 2026-05-05T00:00:00.000Z ',
            updatedAt: ' 2026-05-05T01:00:00.000Z '
          },
          { id: '   ' }
        ]
      })
    ).toEqual({
      categories: [
        {
          id: 'category_001',
          name: '协议政策',
          icon: 'shield',
          articleCount: 2,
          sort: 3,
          active: true,
          createdAt: '2026-05-05T00:00:00.000Z',
          updatedAt: '2026-05-05T01:00:00.000Z'
        }
      ]
    })

    expect(
      normalizeHelpArticleListPayload(
        {
          articles: [
            {
              id: ' article_001 ',
              categoryId: ' category_001 ',
              categoryName: ' 协议政策 ',
              title: ' 用户协议 ',
              summary: ' 协议摘要 ',
              richContent: richText('正文'),
              views: 4,
              helpful: 2,
              isHot: true,
              status: ' hidden ',
              sort: 1,
              createdAt: ' 2026-05-05T00:00:00.000Z ',
              updatedAt: ' 2026-05-05T01:00:00.000Z '
            },
            { id: '   ' }
          ],
          pagination: {
            current: 2,
            pageSize: 10,
            total: 11,
            pages: 2
          }
        },
        fallbackPagination
      )
    ).toEqual({
      articles: [
        {
          id: 'article_001',
          categoryId: 'category_001',
          categoryName: '协议政策',
          title: '用户协议',
          summary: '协议摘要',
          richContent: richText('正文'),
          views: 4,
          helpful: 2,
          isHot: true,
          status: 'hidden',
          sort: 1,
          createdAt: '2026-05-05T00:00:00.000Z',
          updatedAt: '2026-05-05T01:00:00.000Z'
        }
      ],
      pagination: {
        current: 2,
        pageSize: 10,
        total: 11,
        pages: 2
      }
    })
  })

  it('defaults malformed help payloads to safe values', () => {
    expect(normalizeHelpCategoryPayload({ id: 123, active: 'yes', articleCount: Number.NaN })).toMatchObject({
      id: '',
      active: false,
      articleCount: 0
    })

    expect(normalizeHelpArticlePayload({ id: 123, status: 'unknown', isHot: 'yes' })).toMatchObject({
      id: '',
      status: 'published',
      isHot: false
    })

    expect(
      normalizeHelpArticleListPayload(
        {
          articles: null,
          pagination: {}
        },
        fallbackPagination
      )
    ).toEqual({
      articles: [],
      pagination: fallbackPagination
    })
  })

  it('creates editable drafts from normalized help records', () => {
    expect(
      createEditableHelpArticleDraft({
        categoryId: ' category_001 ',
        title: ' 标题 ',
        summary: ' 摘要 ',
          richContent: richText('正文'),
        status: 'hidden',
        isHot: true,
        sort: 5
      })
    ).toEqual({
      categoryId: 'category_001',
      title: '标题',
      summary: '摘要',
      draftText: '正文',
      status: 'hidden',
      isHot: true,
      sort: 5
    })

    expect(
      createEditableHelpCategoryDraft({
        name: ' 分类 ',
        icon: ' icon ',
        active: true,
        sort: 3
      })
    ).toEqual({
      name: '分类',
      icon: 'icon',
      active: true,
      sort: 3
    })
  })

  it('builds guarded help article update plans', () => {
    expect(
      buildHelpArticleUpdatePlan({
        activeArticleId: 'article_001',
        articleId: 'article_001',
        categoryId: 'category_001',
        title: '标题',
        summary: '摘要',
        draftText: '正文',
        isHot: false,
        status: 'published',
        sort: 1
      })
    ).toEqual({ status: 'busy' })
    expect(
      buildHelpArticleUpdatePlan({
        activeArticleId: '',
        articleId: '',
        categoryId: 'category_001',
        title: '标题',
        summary: '摘要',
        draftText: '正文',
        isHot: false,
        status: 'published',
        sort: 1
      })
    ).toEqual({ status: 'invalid', message: 'missing article id' })
    expect(
      buildHelpArticleUpdatePlan({
        activeArticleId: '',
        allowCreate: true,
        articleId: '',
        categoryId: 'category_001',
        title: '标题',
        summary: '摘要',
        draftText: '正文',
        isHot: false,
        status: 'hidden',
        sort: 1
      })
    ).toEqual({
      status: 'ready',
      articleId: '',
      payload: {
        categoryId: 'category_001',
        title: '标题',
        summary: '摘要',
        richContent: richText('正文'),
        isHot: false,
        status: 'hidden',
        sort: 1
      }
    })
    expect(
      buildHelpArticleUpdatePlan({
        activeArticleId: '',
        articleId: 'article_001',
        categoryId: '',
        title: '标题',
        summary: '摘要',
        draftText: '正文',
        isHot: false,
        status: 'published',
        sort: 1
      })
    ).toEqual({ status: 'invalid', message: '请选择文章分类' })
    expect(
      buildHelpArticleUpdatePlan({
        activeArticleId: '',
        articleId: 'article_001',
        categoryId: ' category_001 ',
        title: ' 标题 ',
        summary: ' 摘要 ',
        draftText: ' 正文 ',
        isHot: true,
        status: ' hidden ',
        sort: 0
      })
    ).toEqual({
      status: 'ready',
      articleId: 'article_001',
      payload: {
        categoryId: 'category_001',
        title: '标题',
        summary: '摘要',
        richContent: richText('正文'),
        isHot: true,
        status: 'hidden',
        sort: 0
      }
    })
  })

  it('builds guarded help category update plans', () => {
    expect(
      buildHelpCategoryUpdatePlan({
        activeCategoryId: 'category_001',
        categoryId: 'category_001',
        name: '分类',
        icon: 'icon',
        active: true,
        sort: 1
      })
    ).toEqual({ status: 'busy' })
    expect(
      buildHelpCategoryUpdatePlan({
        activeCategoryId: '',
        categoryId: '',
        name: '分类',
        icon: 'icon',
        active: true,
        sort: 1
      })
    ).toEqual({ status: 'invalid', message: 'missing category id' })
    expect(
      buildHelpCategoryUpdatePlan({
        activeCategoryId: '',
        categoryId: 'category_001',
        name: '   ',
        icon: 'icon',
        active: true,
        sort: 1
      })
    ).toEqual({ status: 'invalid', message: '请填写分类名称' })
    expect(
      buildHelpCategoryUpdatePlan({
        activeCategoryId: '',
        categoryId: ' category_001 ',
        name: ' 协议 ',
        icon: ' shield ',
        active: false,
        sort: 0
      })
    ).toEqual({
      status: 'ready',
      categoryId: 'category_001',
      payload: {
        name: '协议',
        icon: 'shield',
        active: false,
        sort: 0
      }
    })
  })
})
