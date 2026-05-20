import { describe, expect, it } from 'vitest'
import {
  buildCommunityRecommendationDeletePlan,
  buildCommunityRecommendationSavePlan,
  buildCommunityTopicSavePlan,
  createEditableCommunityRecommendationDraft,
  createEditableCommunityTopicDraft,
  evaluateCommunityOperationsLoad,
  normalizeCommunityOperationsFilter,
  normalizeCommunityRecommendationListPayload,
  normalizeCommunityRecommendationPayload,
  normalizeCommunityTopicListPayload,
  normalizeCommunityTopicPayload
} from '@/modules/community/community-operations-page-logic'

const fallbackPagination = {
  current: 1,
  pageSize: 20,
  total: 0,
  pages: 0
}

describe('community operations page flow', () => {
  it('guards duplicate loads and normalizes filters', () => {
    expect(evaluateCommunityOperationsLoad({ loading: true })).toEqual({ status: 'busy' })
    expect(evaluateCommunityOperationsLoad({ loading: false })).toEqual({ status: 'ready' })
    expect(normalizeCommunityOperationsFilter(' active ')).toBe('active')
    expect(normalizeCommunityOperationsFilter('   ')).toBeUndefined()
  })

  it('normalizes community topic and recommendation payloads', () => {
    expect(
      normalizeCommunityTopicPayload({
        id: ' topic_001 ',
        name: ' 自驾 ',
        description: ' 线路 ',
        sort: 2,
        active: true,
        postCount: 5,
        createdAt: '2026-05-10T00:00:00.000Z',
        updatedAt: '2026-05-10T01:00:00.000Z'
      })
    ).toEqual({
      id: 'topic_001',
      name: '自驾',
      description: '线路',
      sort: 2,
      active: true,
      postCount: 5,
      createdAt: '2026-05-10T00:00:00.000Z',
      updatedAt: '2026-05-10T01:00:00.000Z'
    })

    expect(normalizeCommunityTopicListPayload({ topics: [{ id: 'topic_001' }, { id: '' }, null] })).toEqual({
      topics: [expect.objectContaining({ id: 'topic_001' })]
    })

    expect(
      normalizeCommunityRecommendationPayload({
        id: ' rec_001 ',
        slot: ' home_top ',
        postId: ' post_001 ',
        title: ' 精选 ',
        reason: ' 优质 ',
        sort: 1,
        active: true,
        startsAt: '2026-05-10T00:00:00.000Z',
        endsAt: '',
        post: {
          id: ' post_001 ',
          title: ' 攻略 ',
          type: 'GUIDE',
          status: 'PUBLISHED',
          images: [' https://example.com/a.png ', 123],
          tags: [' 自驾 ', ''],
          isFeatured: true
        }
      })
    ).toMatchObject({
      id: 'rec_001',
      slot: 'home_top',
      postId: 'post_001',
      title: '精选',
      reason: '优质',
      sort: 1,
      active: true,
      startsAt: '2026-05-10T00:00:00.000Z',
      endsAt: null,
      post: {
        id: 'post_001',
        images: ['https://example.com/a.png'],
        tags: ['自驾']
      }
    })

    expect(
      normalizeCommunityRecommendationListPayload(
        {
          recommendations: [{ id: 'rec_001' }],
          pagination: { current: 2, pageSize: 10, total: 11, pages: 2 }
        },
        fallbackPagination
      )
    ).toEqual({
      recommendations: [expect.objectContaining({ id: 'rec_001' })],
      pagination: { current: 2, pageSize: 10, total: 11, pages: 2 }
    })
  })

  it('creates editable drafts from normalized records', () => {
    expect(createEditableCommunityTopicDraft({ name: ' 自驾 ', description: ' 描述 ', active: false, sort: '2' })).toEqual({
      name: '自驾',
      description: '描述',
      active: false,
      sort: 2
    })
    expect(createEditableCommunityRecommendationDraft({ slot: ' home ', postId: ' post_001 ', active: false, sort: '3' })).toMatchObject({
      slot: 'home',
      postId: 'post_001',
      active: false,
      sort: 3
    })
  })

  it('builds guarded topic save plans', () => {
    expect(buildCommunityTopicSavePlan({ activeTopicId: 'topic_001', draft: createEditableCommunityTopicDraft({}) })).toEqual({ status: 'busy' })
    expect(buildCommunityTopicSavePlan({ activeTopicId: '', draft: createEditableCommunityTopicDraft({ name: '' }) })).toEqual({
      status: 'invalid',
      message: '请填写话题名称'
    })
    expect(
      buildCommunityTopicSavePlan({
        activeTopicId: '',
        topicId: ' topic_001 ',
        draft: createEditableCommunityTopicDraft({ name: ' 自驾 ', description: ' 描述 ', active: true, sort: '0' })
      })
    ).toEqual({
      status: 'ready',
      mode: 'update',
      topicId: 'topic_001',
      payload: {
        name: '自驾',
        description: '描述',
        active: true,
        sort: 0
      }
    })
  })

  it('builds guarded recommendation save and delete plans', () => {
    expect(buildCommunityRecommendationSavePlan({ activeRecommendationId: 'rec_001', draft: createEditableCommunityRecommendationDraft({}) })).toEqual({ status: 'busy' })
    expect(buildCommunityRecommendationSavePlan({ activeRecommendationId: '', draft: createEditableCommunityRecommendationDraft({ slot: '' }) })).toEqual({
      status: 'invalid',
      message: '请填写推荐位编码'
    })
    expect(
      buildCommunityRecommendationSavePlan({
        activeRecommendationId: '',
        draft: createEditableCommunityRecommendationDraft({ slot: ' home ', postId: ' post_001 ', title: ' 标题 ', sort: '1' })
      })
    ).toEqual({
      status: 'ready',
      mode: 'create',
      payload: {
        slot: 'home',
        postId: 'post_001',
        title: '标题',
        active: true,
        sort: 1
      }
    })
    expect(buildCommunityRecommendationDeletePlan({ activeRecommendationId: '', recommendationId: ' rec_001 ' })).toEqual({
      status: 'ready',
      recommendationId: 'rec_001'
    })
  })
})
