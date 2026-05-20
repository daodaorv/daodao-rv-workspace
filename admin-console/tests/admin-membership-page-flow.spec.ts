import { describe, expect, it } from 'vitest'
import {
  buildAdminMembershipBenefitUpdatePlan,
  buildAdminMembershipPackageUpdatePlan,
  createEditableAdminMembershipBenefitDraft,
  createEditableAdminMembershipPackageDraft,
  evaluateAdminMembershipLoad,
  normalizeAdminMembershipBenefitListPayload,
  normalizeAdminMembershipBenefitPayload,
  normalizeAdminMembershipBenefitTypeFilter,
  normalizeAdminMembershipPackageListPayload,
  normalizeAdminMembershipPackagePayload,
  normalizeAdminMembershipStatusFilter
} from '@/modules/membership/membership-page-logic'

describe('admin membership page flow', () => {
  it('guards duplicate loads and normalizes filters', () => {
    expect(evaluateAdminMembershipLoad({ loading: true })).toEqual({ status: 'busy' })
    expect(evaluateAdminMembershipLoad({ loading: false })).toEqual({ status: 'ready' })
    expect(normalizeAdminMembershipStatusFilter(' all ')).toBeUndefined()
    expect(normalizeAdminMembershipStatusFilter(' active ')).toBe('active')
    expect(normalizeAdminMembershipBenefitTypeFilter(' all ')).toBeUndefined()
    expect(normalizeAdminMembershipBenefitTypeFilter(' DISCOUNT ')).toBe('DISCOUNT')
  })

  it('normalizes membership package and benefit payloads', () => {
    expect(
      normalizeAdminMembershipBenefitListPayload({
        benefits: [
          {
            id: ' benefit_001 ',
            name: ' 租车95折 ',
            description: ' 房车租赁95折 ',
            icon: ' discount ',
            type: ' DISCOUNT ',
            value: ' 95折 ',
            active: true,
            sort: 2,
            packageCount: 1,
            createdAt: ' 2026-05-05T00:00:00.000Z ',
            updatedAt: ' 2026-05-05T01:00:00.000Z '
          },
          { id: '   ' }
        ]
      })
    ).toEqual({
      benefits: [
        {
          id: 'benefit_001',
          name: '租车95折',
          description: '房车租赁95折',
          icon: 'discount',
          type: 'DISCOUNT',
          value: '95折',
          grantQuantity: 1,
          validityDays: undefined,
          active: true,
          sort: 2,
          packageCount: 1,
          createdAt: '2026-05-05T00:00:00.000Z',
          updatedAt: '2026-05-05T01:00:00.000Z'
        }
      ]
    })

    expect(
      normalizeAdminMembershipPackageListPayload({
        packages: [
          {
            id: ' plus_yearly ',
            name: ' PLUS 年卡 ',
            price: 99,
            originalPrice: 199,
            durationMonths: 12,
            isRecommended: true,
            active: true,
            autoRenewEnabled: true,
            autoRenewDescription: ' 自动续费说明 ',
            sort: 1,
            benefitCount: 1,
            benefits: [
              {
                id: ' benefit_001 ',
                name: ' 租车95折 ',
                description: ' desc ',
                icon: ' discount ',
                type: ' DISCOUNT ',
                value: ' 95折 '
              }
            ],
            createdAt: ' 2026-05-05T00:00:00.000Z ',
            updatedAt: ' 2026-05-05T01:00:00.000Z '
          },
          { id: '   ' }
        ]
      })
    ).toEqual({
      packages: [
        {
          id: 'plus_yearly',
          name: 'PLUS 年卡',
          price: 99,
          originalPrice: 199,
          durationMonths: 12,
          isRecommended: true,
          active: true,
          autoRenewEnabled: true,
          autoRenewDescription: '自动续费说明',
          sort: 1,
          benefitCount: 1,
          benefits: [
            {
              id: 'benefit_001',
              name: '租车95折',
              description: 'desc',
              icon: 'discount',
              type: 'DISCOUNT',
              value: '95折',
              grantQuantity: 1,
              validityDays: undefined,
              active: false,
              sort: 0,
              packageCount: 0,
              createdAt: '',
              updatedAt: ''
            }
          ],
          createdAt: '2026-05-05T00:00:00.000Z',
          updatedAt: '2026-05-05T01:00:00.000Z'
        }
      ]
    })
  })

  it('defaults malformed membership payloads to safe values', () => {
    expect(normalizeAdminMembershipBenefitPayload({ id: 123, type: 'unknown', active: 'yes' })).toMatchObject({
      id: '',
      type: 'DISCOUNT',
      active: false
    })

    expect(normalizeAdminMembershipPackagePayload({ id: 123, durationMonths: 0, benefits: null })).toMatchObject({
      id: '',
      durationMonths: 1,
      benefits: []
    })
  })

  it('creates editable drafts from normalized membership records', () => {
    expect(
      createEditableAdminMembershipPackageDraft({
        id: 'plus_yearly',
        name: ' PLUS 年卡 ',
        price: 99,
        originalPrice: 199,
        durationMonths: 12,
        isRecommended: true,
        active: true,
        autoRenewEnabled: true,
        autoRenewDescription: ' 自动续费 ',
        sort: 1,
        benefits: [{ id: ' benefit_001 ', name: '权益' }]
      })
    ).toMatchObject({
      name: 'PLUS 年卡',
      price: 99,
      originalPrice: 199,
      durationMonths: 12,
      isRecommended: true,
      active: true,
      autoRenewEnabled: true,
      autoRenewDescription: '自动续费',
      sort: 1,
      benefitIds: ['benefit_001']
    })

    expect(
      createEditableAdminMembershipBenefitDraft({
        name: ' 租车95折 ',
        description: ' 说明 ',
        icon: ' discount ',
        type: 'DEDICATED_SUPPORT',
        value: ' 95折 ',
        active: true,
        sort: 2
      })
    ).toEqual({
      name: '租车95折',
      description: '说明',
      icon: 'discount',
      type: 'DEDICATED_SUPPORT',
      value: '95折',
      grantQuantity: 1,
      validityDays: 0,
      active: true,
      sort: 2
    })
  })

  it('builds guarded membership package update plans', () => {
    const readyOptions = {
      activePackageId: '',
      packageId: ' plus_yearly ',
      name: ' PLUS 年卡 ',
      price: 99,
      originalPrice: 199,
      durationMonths: 12,
      isRecommended: true,
      active: false,
      autoRenewEnabled: true,
      autoRenewDescription: ' 自动续费说明 ',
      sort: 0,
      benefitIds: [' benefit_001 ']
    }

    expect(buildAdminMembershipPackageUpdatePlan({ ...readyOptions, activePackageId: 'plus_yearly' })).toEqual({
      status: 'busy'
    })
    expect(buildAdminMembershipPackageUpdatePlan({ ...readyOptions, packageId: '' })).toEqual({
      status: 'invalid',
      message: 'missing package id'
    })
    expect(buildAdminMembershipPackageUpdatePlan({ ...readyOptions, name: '   ' })).toEqual({
      status: 'invalid',
      message: '请填写套餐名称'
    })
    expect(buildAdminMembershipPackageUpdatePlan({ ...readyOptions, benefitIds: [] })).toEqual({
      status: 'invalid',
      message: '请选择至少一个权益'
    })
    expect(buildAdminMembershipPackageUpdatePlan(readyOptions)).toEqual({
      status: 'ready',
      packageId: 'plus_yearly',
      payload: {
        name: 'PLUS 年卡',
        price: 99,
        originalPrice: 199,
        durationMonths: 12,
        isRecommended: true,
        active: false,
        autoRenewEnabled: true,
        autoRenewDescription: '自动续费说明',
        sort: 0,
        benefitIds: ['benefit_001']
      }
    })
  })

  it('builds guarded membership benefit update plans', () => {
    const readyOptions = {
      activeBenefitId: '',
      benefitId: ' benefit_001 ',
      name: ' 租车95折 ',
      description: ' 权益说明 ',
      icon: ' discount ',
      type: ' DEDICATED_SUPPORT ',
      value: ' 95折 ',
      active: true,
      sort: 0
    }

    expect(buildAdminMembershipBenefitUpdatePlan({ ...readyOptions, activeBenefitId: 'benefit_001' })).toEqual({
      status: 'busy'
    })
    expect(buildAdminMembershipBenefitUpdatePlan({ ...readyOptions, benefitId: '' })).toEqual({
      status: 'invalid',
      message: 'missing benefit id'
    })
    expect(buildAdminMembershipBenefitUpdatePlan({ ...readyOptions, name: '   ' })).toEqual({
      status: 'invalid',
      message: '请填写权益名称'
    })
    expect(buildAdminMembershipBenefitUpdatePlan({ ...readyOptions, type: 'unknown' })).toEqual({
      status: 'invalid',
      message: '请选择权益类型'
    })
    expect(buildAdminMembershipBenefitUpdatePlan(readyOptions)).toEqual({
      status: 'ready',
      benefitId: 'benefit_001',
      payload: {
        name: '租车95折',
        description: '权益说明',
        icon: 'discount',
        type: 'DEDICATED_SUPPORT',
        value: '95折',
        grantQuantity: 1,
        validityDays: undefined,
        active: true,
        sort: 0
      }
    })
  })
})
