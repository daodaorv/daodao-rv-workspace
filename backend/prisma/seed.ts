import 'dotenv/config'
import bcrypt from 'bcryptjs'
import { Prisma, PrismaClient } from '@prisma/client'
import { roleDefinitions } from '../src/services/system-role-service.js'
import { assertTestDataMutationAllowed } from '../src/lib/test-data-mutation-guard.js'
import { richContentFromText } from '../src/lib/rich-content.js'

assertTestDataMutationAllowed()
const prisma = new PrismaClient()

async function seedServiceCatalog() {
  const items = [
    ['svc_cleaning', 'cleaning', '整备清洁', 'fulfillment', ['rental', 'cooperation', 'aftersale'], false],
    ['svc_repair', 'repair', '维修', 'fulfillment', ['rental', 'cooperation', 'aftersale'], false],
    ['svc_maintenance', 'maintenance', '维护', 'fulfillment', ['rental', 'cooperation', 'aftersale'], false],
    ['svc_inspection', 'inspection', '检查', 'fulfillment', ['rental', 'cooperation', 'aftersale'], false],
    ['svc_parking', 'parking', '停车', 'cooperation', ['cooperation'], true],
    ['svc_handover', 'handover', '取还车一组', 'cooperation', ['cooperation'], true],
    ['svc_rescue', 'rescue', '道路救援', 'aftersale', ['rental', 'aftersale'], false],
    ['svc_incident_followup', 'incident_followup', '异常跟进', 'aftersale', ['rental', 'aftersale'], false],
  ] as const
  for (const [id, serviceCode, name, category, businessLines, customerVisible] of items) {
    await prisma.serviceCatalogItem.upsert({ where: { serviceCode }, update: { name, category, businessLines: asJson(businessLines), customerVisible, status: 'active' }, create: { id, serviceCode, name, category, businessLines: asJson(businessLines), customerVisible, requiresExecutor: true, status: 'active', version: 1 } })
  }
}

function asJson(value: Prisma.InputJsonValue) {
  return value
}

async function resetPublicSchema() {
  const tables = await prisma.$queryRaw<Array<{ tablename: string }>>`
    SELECT tablename
    FROM pg_tables
    WHERE schemaname = 'public'
      AND tablename <> '_prisma_migrations'
    ORDER BY tablename ASC
  `

  if (tables.length === 0) {
    return
  }

  const quotedTables = tables
    .map(({ tablename }) => `"public"."${tablename.replaceAll('"', '""')}"`)
    .join(', ')

  await prisma.$executeRawUnsafe(`TRUNCATE TABLE ${quotedTables} RESTART IDENTITY CASCADE`)
}

async function seedSystemRolePermissions() {
  for (const role of roleDefinitions) {
    await prisma.adminRolePermission.upsert({
      where: { roleCode: role.code },
      update: {
        roleName: role.name,
        roleType: role.type,
        permissions: asJson(role.defaultPermissions)
      },
      create: {
        roleCode: role.code,
        roleName: role.name,
        roleType: role.type,
        permissions: asJson(role.defaultPermissions)
      }
    })
  }
}

async function upsertAccount(input: {
  phone: string
  password: string
  nickname: string
  userType: string
  roles: Array<{ id: number; code: string; name: string; type: string }>
  inviteCode?: string
}) {
  const passwordHash = await bcrypt.hash(input.password, 10)

  return prisma.account.upsert({
    where: { phone: input.phone },
    update: {
      passwordHash,
      nickname: input.nickname,
      userType: input.userType,
      roles: asJson(input.roles),
      inviteCode: input.inviteCode,
      balance: input.userType === 'customer' ? 500_000 : 0
    },
    create: {
      phone: input.phone,
      passwordHash,
      nickname: input.nickname,
      userType: input.userType,
      roles: asJson(input.roles),
      inviteCode: input.inviteCode,
      balance: input.userType === 'customer' ? 500_000 : 0
    }
  })
}

async function seedShareAchievements() {
  const definitions = [
    {
      id: 'share-achievement-starter',
      name: '分享新星',
      description: '累计完成 1 次分享',
      icon: 'sparkles',
      target: 1,
      sort: 1
    },
    {
      id: 'share-achievement-driver',
      name: '分享达人',
      description: '累计完成 10 次分享',
      icon: 'medal',
      target: 10,
      sort: 2
    },
    {
      id: 'share-achievement-converter',
      name: '邀请伯乐',
      description: '累计带来 3 次注册转化',
      icon: 'trophy',
      target: 3,
      sort: 3
    }
  ]

  for (const definition of definitions) {
    await prisma.shareAchievementDefinition.upsert({
      where: { id: definition.id },
      update: definition,
      create: definition
    })
  }
}

async function seedInviteRewardRules() {
  await prisma.inviteRewardRule.upsert({
    where: { id: 'invite-rule-register-default' },
    update: {
      name: 'Registration invite reward',
      triggerEvent: 'register',
      rewardType: 'cash',
      rewardAmount: 500,
      couponId: null,
      active: true,
      limitPerInviter: 1000,
      sort: 1
    },
    create: {
      id: 'invite-rule-register-default',
      name: 'Registration invite reward',
      triggerEvent: 'register',
      rewardType: 'cash',
      rewardAmount: 500,
      couponId: null,
      active: true,
      limitPerInviter: 1000,
      sort: 1
    }
  })
}

async function seedNotificationTemplates() {
  const templates = [
    {
      id: 'notification-template-order-created',
      code: 'order_created',
      name: '下单成功站内信',
      type: 'order_created',
      channel: 'in_app',
      title: '订单 {{orderNo}} 已创建',
      content: '用户 {{userName}} 已成功下单，取车门店 {{storeName}}。',
      active: true,
      sort: 1
    },
    {
      id: 'notification-template-order-payment-success',
      code: 'order_payment_success',
      name: '支付成功站内信',
      type: 'payment_success',
      channel: 'in_app',
      title: '订单 {{orderNo}} 支付成功',
      content: '订单 {{orderNo}} 已支付 {{amount}} 元，请按 {{pickupTime}} 取车。',
      active: true,
      sort: 2
    },
    {
      id: 'notification-template-order-cancelled',
      code: 'order_cancelled_sms',
      name: '订单取消短信',
      type: 'order_cancelled',
      channel: 'sms',
      title: '订单取消提醒',
      content: '订单 {{orderNo}} 已取消，原因：{{cancelReason}}。',
      active: true,
      sort: 3
    },
    {
      id: 'notification-template-refund-progress',
      code: 'refund_progress_subscribe',
      name: '退款进度订阅消息',
      type: 'refund_progress',
      channel: 'wechat_subscribe',
      title: '退款 {{refundNo}} 处理中',
      content: '退款单 {{refundNo}} 当前状态：{{refundStatus}}，预计到账 {{estimatedArrival}}。',
      active: true,
      sort: 4
    },
    {
      id: 'notification-template-pickup-reminder',
      code: 'pickup_reminder_service',
      name: '取车客服通知',
      type: 'pickup',
      channel: 'service',
      title: '取车提醒 {{orderNo}}',
      content: '用户 {{userName}} 将于 {{pickupTime}} 在 {{storeName}} 取车，请客服跟进。',
      active: true,
      sort: 5
    },
    {
      id: 'notification-template-return-reminder',
      code: 'return_reminder_service',
      name: '还车客服通知',
      type: 'return',
      channel: 'service',
      title: '还车提醒 {{orderNo}}',
      content: '订单 {{orderNo}} 预计 {{returnTime}} 还车，请确认验车与结算。',
      active: true,
      sort: 6
    },
    {
      id: 'notification-template-coupon-arrived',
      code: 'coupon_arrived_in_app',
      name: '优惠券到账站内信',
      type: 'coupon_arrived',
      channel: 'in_app',
      title: '优惠券 {{couponName}} 已到账',
      content: '优惠券 {{couponName}} 已发放至账号，有效期至 {{expireAt}}。',
      active: true,
      sort: 7
    },
    {
      id: 'notification-template-membership-changed',
      code: 'membership_entitlement_changed',
      name: '会员权益变更通知',
      type: 'membership_entitlement_changed',
      channel: 'in_app',
      title: '会员权益 {{entitlementName}} 已变更',
      content: '会员 {{memberLevel}} 的权益 {{entitlementName}} 已变更为 {{entitlementStatus}}。',
      active: true,
      sort: 8
    }
  ]

  for (const template of templates) {
    await prisma.notificationTemplate.upsert({
      where: { code: template.code },
      update: template,
      create: template
    })
  }
}

async function syncCommunityPostCounters(postId: string) {
  const [likeCount, favoriteCount, commentCount] = await Promise.all([
    prisma.communityPostLike.count({ where: { postId } }),
    prisma.communityPostFavorite.count({ where: { postId } }),
    prisma.communityComment.count({ where: { postId } })
  ])

  await prisma.communityPost.update({
    where: { id: postId },
    data: {
      likeCount,
      favoriteCount,
      commentCount
    }
  })
}

async function seedHomeContent() {
  await prisma.contentBanner.deleteMany()
  await prisma.contentNotice.deleteMany()

  await prisma.contentBanner.createMany({
    data: [
      {
        id: 'banner_home_spring',
        title: '春季房车出行',
        image: 'https://example.com/content/banner-spring.jpg',
        link: '/pages/business/special-offer/list',
        sort: 1,
        active: true
      }
    ]
  })

  await prisma.contentNotice.createMany({
    data: [
      {
        id: 'notice_home_pickup',
        content: '五一假期热门门店已开放预约，提前锁定更稳妥。',
        link: '/pages/business/booking/index',
        sort: 1,
        active: true
      }
    ]
  })
}

async function seedRentalRules() {
  await prisma.rentalRuleDocument.upsert({
    where: { productType: 'vehicle' },
    update: {
      version: '2026.04.17',
      sections: asJson([
        {
          id: 'pickup',
          title: '取还车流程',
          summary: '请至少提前 30 分钟到店完成核验与交接。',
          highlight: '到店前保持联系人电话畅通',
          items: [
            {
              title: '取车准备',
              description: '携带身份证、驾驶证原件与订单信息到店核验。'
            },
            {
              title: '还车检查',
              description: '按门店清单完成油量、污水箱和外观检查。'
            }
          ],
          content: '如需延时或异地还车，请先联系门店确认。'
        },
        {
          id: 'liability',
          title: '租车人责任',
          summary: '请妥善保管车辆、钥匙与随车设备。',
          items: [
            {
              title: '违章处理',
              description: '租赁期间产生的违章、通行费由实际用车人承担。'
            }
          ],
          content: '发生事故或突发情况时，请第一时间联系平台与门店。'
        }
      ])
    },
    create: {
      productType: 'vehicle',
      version: '2026.04.17',
      sections: asJson([
        {
          id: 'pickup',
          title: '取还车流程',
          summary: '请至少提前 30 分钟到店完成核验与交接。',
          highlight: '到店前保持联系人电话畅通',
          items: [
            {
              title: '取车准备',
              description: '携带身份证、驾驶证原件与订单信息到店核验。'
            },
            {
              title: '还车检查',
              description: '按门店清单完成油量、污水箱和外观检查。'
            }
          ],
          content: '如需延时或异地还车，请先联系门店确认。'
        },
        {
          id: 'liability',
          title: '租车人责任',
          summary: '请妥善保管车辆、钥匙与随车设备。',
          items: [
            {
              title: '违章处理',
              description: '租赁期间产生的违章、通行费由实际用车人承担。'
            }
          ],
          content: '发生事故或突发情况时，请第一时间联系平台与门店。'
        }
      ])
    }
  })

  await prisma.rentalRuleDocument.upsert({
    where: { productType: 'special-offer' },
    update: {
      version: '2026.04.17',
      sections: asJson([
        {
          id: 'booking',
          title: '套餐使用说明',
          summary: '特惠套餐按固定租期和指定门店执行。',
          highlight: '改期与退款需以套餐页说明为准',
          items: [
            {
              title: '核销范围',
              description: '套餐仅支持指定车型、日期和门店，不支持拆分使用。'
            }
          ],
          content: '套餐库存紧张时，以支付成功时间为准锁定名额。'
        }
      ])
    },
    create: {
      productType: 'special-offer',
      version: '2026.04.17',
      sections: asJson([
        {
          id: 'booking',
          title: '套餐使用说明',
          summary: '特惠套餐按固定租期和指定门店执行。',
          highlight: '改期与退款需以套餐页说明为准',
          items: [
            {
              title: '核销范围',
              description: '套餐仅支持指定车型、日期和门店，不支持拆分使用。'
            }
          ],
          content: '套餐库存紧张时，以支付成功时间为准锁定名额。'
        }
      ])
    }
  })
}

async function seedSpecialOffers() {
  const definitions = [
    {
      id: 'offer_hz_qdh_3d',
      routeKey: 'hangzhou',
      routeFrom: '杭州',
      routeTo: '千岛湖',
      vehicleId: 'vehicle_001',
      pickupStoreId: 'store_hz_001',
      returnStoreId: 'store_hz_002',
      packagePriceCents: 128_000,
      originalPriceCents: 168_000,
      rentalDays: 3,
      totalQuota: 10,
      availableStartDate: '2026-05-10',
      availableEndDate: '2026-06-30',
      announcement: '固定路线特惠套餐，适合周末轻松出游。',
      packageIncludes: [
        { name: '车辆租金', description: '3天2晚固定套餐' },
        { name: '基础清洁', description: '含交接前基础清洁与检查' }
      ],
      bookingNotices: [
        '套餐按固定租期执行，不支持拆分使用。',
        '请至少提前30分钟前往门店完成取车核验。'
      ],
      cancellationPolicy: [
        { condition: '出发前48小时以上取消', result: '支持全额退款' },
        { condition: '出发前48小时内取消', result: '按平台规则收取违约费用' }
      ],
      sort: 1
    },
    {
      id: 'offer_sh_hz_4d',
      routeKey: 'shanghai',
      routeFrom: '上海',
      routeTo: '杭州',
      vehicleId: 'vehicle_002',
      pickupStoreId: 'store_sh_001',
      returnStoreId: 'store_hz_001',
      packagePriceCents: 188_000,
      originalPriceCents: 236_000,
      rentalDays: 4,
      totalQuota: 8,
      availableStartDate: '2026-05-15',
      availableEndDate: '2026-07-15',
      announcement: '跨城热门线路特惠，覆盖沪杭往返核心场景。',
      packageIncludes: [
        { name: '车辆租金', description: '4天3晚固定套餐' },
        { name: '交付指引', description: '门店现场交付与使用说明' }
      ],
      bookingNotices: [
        '套餐名额有限，以订单创建成功并锁定库存为准。',
        '取还车门店为固定门店，不支持改为其他门店。'
      ],
      cancellationPolicy: [
        { condition: '出发前72小时以上取消', result: '支持全额退款' },
        { condition: '出发前72小时内取消', result: '按平台规则收取违约费用' }
      ],
      sort: 2
    }
  ]

  await prisma.specialOfferProduct.deleteMany({
    where: {
      id: {
        in: definitions.map((definition) => definition.id)
      }
    }
  })

  await Promise.all(
    definitions.map((definition) =>
      prisma.specialOfferProduct.create({
        data: {
          ...definition,
          packageIncludes: asJson(definition.packageIncludes),
          bookingNotices: asJson(definition.bookingNotices),
          cancellationPolicy: asJson(definition.cancellationPolicy),
          active: true
        }
      })
    )
  )
}

async function seedHelpContent() {
  const categories = [
    { id: 'order', name: '订单与支付', icon: 'file-text', sort: 1, active: true },
    { id: 'vehicle', name: '车辆与用车', icon: 'car', sort: 2, active: true },
    { id: 'membership', name: '会员与优惠', icon: 'star', sort: 3, active: true }
  ]

  for (const category of categories) {
    await prisma.helpCategory.upsert({
      where: { id: category.id },
      update: category,
      create: category
    })
  }

  const articles = [
    {
      id: 'help_order_refund',
      categoryId: 'order',
      title: '订单取消后何时退款？',
      summary: '了解订单取消后的退款路径和到账时效。',
      richContent: richContentFromText('# 订单取消后何时退款？\n\n- 余额支付：原路退回余额。\n- 转账支付：审核通过后按原路径退款。\n\n如遇节假日，以银行实际处理时间为准。'),
      views: 128,
      helpful: 18,
      isHot: true,
      status: 'published',
      sort: 1
    },
    {
      id: 'help_vehicle_accident',
      categoryId: 'vehicle',
      title: '发生事故后应该怎么处理？',
      summary: '用车途中发生事故时的标准处理流程。',
      richContent: richContentFromText('# 发生事故后应该怎么处理？\n\n1. 先确保人员安全。\n2. 立即提交车辆异常申报。\n3. 保留现场照片并等待客服联系。'),
      views: 92,
      helpful: 14,
      isHot: true,
      status: 'published',
      sort: 1
    },
    {
      id: 'help_member_plus',
      categoryId: 'membership',
      title: 'PLUS 会员有哪些权益？',
      summary: '快速了解 PLUS 会员权益与使用方式。',
      richContent: richContentFromText('# PLUS 会员有哪些权益？\n\n- 租车 95 折\n- 免费取消\n- 专属客服\n- 生日优惠'),
      views: 76,
      helpful: 11,
      isHot: false,
      status: 'published',
      sort: 1
    },
    {
      id: 'help_user_agreement',
      categoryId: 'membership',
      title: '用户协议',
      summary: '平台用户注册、使用与服务约束说明。',
      richContent: richContentFromText('# 用户协议\n\n1. 注册与账号使用需遵守平台规则。\n2. 下单、支付、评价等行为应基于真实信息。\n3. 平台可在必要时依据规则处理违规账号。'),
      views: 54,
      helpful: 7,
      isHot: false,
      status: 'published',
      sort: 2
    },
    {
      id: 'help_privacy_policy',
      categoryId: 'membership',
      title: '隐私政策',
      summary: '说明平台对用户信息的收集、使用和保护方式。',
      richContent: richContentFromText('# 隐私政策\n\n- 平台仅在提供服务所必需的范围内处理个人信息。\n- 登录、订单、支付和联系客服等场景会使用必要数据。\n- 用户可通过平台入口申请查询或更正个人资料。'),
      views: 49,
      helpful: 6,
      isHot: false,
      status: 'published',
      sort: 3
    }
  ]

  for (const article of articles) {
    await prisma.helpArticle.upsert({
      where: { id: article.id },
      update: article,
      create: article
    })
  }
}

async function seedMembershipContent() {
  const benefitIds = [
    'benefit_discount',
    'benefit_coupon',
    'benefit_free_service',
    'benefit_priority_booking',
    'benefit_deposit_waiver',
    'benefit_service'
  ]
  const packageIds = ['plus_monthly', 'plus_yearly']

  await prisma.membershipEntitlementEvent.deleteMany({
    where: {
      entitlement: {
        OR: [
          { benefitId: { in: benefitIds } },
          { packageId: { in: packageIds } }
        ]
      }
    }
  }).catch(() => undefined)

  await prisma.membershipEntitlement.deleteMany({
    where: {
      OR: [
        { benefitId: { in: benefitIds } },
        { packageId: { in: packageIds } }
      ]
    }
  }).catch(() => undefined)

  await prisma.membershipPackageBenefit.deleteMany({
    where: {
      packageId: {
        in: packageIds
      }
    }
  }).catch(() => undefined)

  await prisma.membershipPackage.deleteMany({
    where: {
      id: {
        in: packageIds
      }
    }
  }).catch(() => undefined)

  await prisma.membershipBenefit.deleteMany({
    where: {
      id: {
        in: benefitIds
      }
    }
  }).catch(() => undefined)

  await prisma.membershipBenefit.createMany({
    skipDuplicates: true,
    data: [
      {
        id: 'benefit_discount',
        name: '租车95折',
        description: '房车租赁享受95折优惠',
        icon: 'discount',
        type: 'DISCOUNT',
        value: '租车 95 折',
        grantQuantity: 1,
        validityDays: 180,
        active: true,
        sort: 1
      },
      {
        id: 'benefit_coupon',
        name: '会员专属优惠券',
        description: '开通会员后发放专属优惠券资格',
        icon: 'coupon',
        type: 'COUPON',
        value: '100 元优惠券',
        grantQuantity: 1,
        validityDays: 30,
        active: true,
        sort: 2
      },
      {
        id: 'benefit_free_service',
        name: '免费露营服务',
        description: '营地配套服务免费使用次数',
        icon: 'service',
        type: 'FREE_SERVICE',
        value: '2 次',
        grantQuantity: 2,
        validityDays: 30,
        active: true,
        sort: 3
      },
      {
        id: 'benefit_priority_booking',
        name: '优先预约',
        description: '热门车辆与营地资源优先预约',
        icon: 'priority',
        type: 'PRIORITY_BOOKING',
        value: '3 次',
        grantQuantity: 3,
        validityDays: 90,
        active: true,
        sort: 4
      },
      {
        id: 'benefit_deposit_waiver',
        name: '押金减免',
        description: '租车押金减免资格',
        icon: 'deposit',
        type: 'DEPOSIT_WAIVER',
        value: '1 次',
        grantQuantity: 1,
        validityDays: 180,
        active: true,
        sort: 5
      },
      {
        id: 'benefit_service',
        name: '专属客服',
        description: '专属客服优先响应',
        icon: 'support',
        type: 'DEDICATED_SUPPORT',
        value: '专属客服优先响应',
        grantQuantity: 1,
        validityDays: 180,
        active: true,
        sort: 6
      }
    ]
  })

  await prisma.membershipPackage.createMany({
    skipDuplicates: true,
    data: [
      {
        id: 'plus_monthly',
        name: 'PLUS 月卡',
        price: 29,
        originalPrice: 59,
        durationMonths: 1,
        autoRenewEnabled: true,
        autoRenewDescription: '月卡支持自动续费，随时可关闭。',
        isRecommended: false,
        active: true,
        sort: 1
      },
      {
        id: 'plus_yearly',
        name: 'PLUS 年卡',
        price: 99,
        originalPrice: 199,
        durationMonths: 12,
        autoRenewEnabled: true,
        autoRenewDescription: '年卡可按月自动续费，适合长期会员。',
        isRecommended: true,
        active: true,
        sort: 2
      }
    ]
  })

  await prisma.membershipPackageBenefit.createMany({
    skipDuplicates: true,
    data: [
      { packageId: 'plus_monthly', benefitId: 'benefit_discount', sort: 1 },
      { packageId: 'plus_monthly', benefitId: 'benefit_free_service', sort: 2 },
      { packageId: 'plus_monthly', benefitId: 'benefit_service', sort: 3 },
      { packageId: 'plus_yearly', benefitId: 'benefit_discount', sort: 1 },
      { packageId: 'plus_yearly', benefitId: 'benefit_coupon', sort: 2 },
      { packageId: 'plus_yearly', benefitId: 'benefit_free_service', sort: 3 },
      { packageId: 'plus_yearly', benefitId: 'benefit_priority_booking', sort: 4 },
      { packageId: 'plus_yearly', benefitId: 'benefit_deposit_waiver', sort: 5 },
      { packageId: 'plus_yearly', benefitId: 'benefit_service', sort: 6 }
    ]
  })
}
async function seedCommunityContent(accounts: {
  communityAuthorId: string
  adminId: string
  mobileAdminId: string
}) {
  const postIds = [
    'post_seed_hz_guide',
    'post_seed_sh_experience',
    'post_seed_qa_storage'
  ]
  const commentIds = ['comment_seed_hz_guide_1', 'comment_seed_hz_guide_reply_1']
  const likeIds = ['like_seed_post_guide_admin', 'like_seed_post_exp_mobile']
  const favoriteIds = ['favorite_seed_post_guide_mobile']
  const followIds = ['follow_seed_mobile_author']

  await prisma.communityFollow.deleteMany({
    where: {
      id: {
        in: followIds
      }
    }
  })
  await prisma.communityPostFavorite.deleteMany({
    where: {
      id: {
        in: favoriteIds
      }
    }
  })
  await prisma.communityPostLike.deleteMany({
    where: {
      id: {
        in: likeIds
      }
    }
  })
  await prisma.communityComment.deleteMany({
    where: {
      id: {
        in: commentIds
      }
    }
  })
  await prisma.communityPost.deleteMany({
    where: {
      id: {
        in: postIds
      }
    }
  })

  await prisma.communityPost.create({
    data: {
      id: postIds[0],
      authorId: accounts.communityAuthorId,
      type: 'GUIDE',
      status: 'PUBLISHED',
      title: '杭州周边两天一夜房车新手路线',
      richContent: { schema: 'daodaorv.rich-content', version: 1, nodes: [{ type: 'paragraph', html: '适合第一次租房车的轻松路线，重点覆盖门店取车、补给点、营地入住和返程时间安排。' }], assets: [] },
      images: asJson([
        'https://example.com/community/guide-hangzhou-cover.jpg',
        'https://example.com/community/guide-hangzhou-camp.jpg'
      ]),
      tags: asJson(['新手攻略', '杭州', '周末短途']),
      location: '杭州',
      relatedProduct: asJson({
        id: 'vehicle_001',
        type: 'rental',
        name: '依维柯欧胜 C 型房车'
      }),
      viewCount: 128,
      likeCount: 0,
      commentCount: 0,
      favoriteCount: 0,
      isFeatured: true
    }
  })

  await prisma.communityPost.create({
    data: {
      id: postIds[1],
      authorId: accounts.communityAuthorId,
      type: 'EXPERIENCE',
      status: 'PUBLISHED',
      title: '上海出发亲子房车体验避坑清单',
      richContent: { schema: 'daodaorv.rich-content', version: 1, nodes: [{ type: 'paragraph', html: '围绕座椅、补水、睡眠和停车四个环节整理了一份亲子出游体验清单，适合首次长线租车家庭参考。' }], assets: [] },
      images: asJson(['https://example.com/community/experience-shanghai-cover.jpg']),
      tags: asJson(['亲子', '上海', '体验分享']),
      location: '上海',
      relatedProduct: asJson({
        id: 'vehicle_002',
        type: 'rental',
        name: '上汽大通生活家 V90'
      }),
      viewCount: 96,
      likeCount: 0,
      commentCount: 0,
      favoriteCount: 0,
      isFeatured: false
    }
  })

  await prisma.communityPost.create({
    data: {
      id: postIds[2],
      authorId: accounts.communityAuthorId,
      type: 'QA',
      status: 'PUBLISHED',
      title: '房车返还前污水箱和油量一般怎么检查',
      richContent: { schema: 'daodaorv.rich-content', version: 1, nodes: [{ type: 'paragraph', html: '整理了返还前最容易遗漏的两个环节，附上常见门店检查口径，帮助减少现场沟通时间。' }], assets: [] },
      images: asJson([]),
      tags: asJson(['问答', '还车', '门店']),
      location: '杭州',
      relatedProduct: Prisma.JsonNull,
      viewCount: 54,
      likeCount: 0,
      commentCount: 0,
      favoriteCount: 0,
      isFeatured: false
    }
  })

  for (const recommendation of [
    {
      slot: 'home_top',
      postId: postIds[0],
      title: '首页攻略推荐',
      reason: '新手租车高频阅读内容',
      sort: 1,
      active: true,
      startsAt: new Date('2026-05-17T08:00:00.000Z'),
      endsAt: null
    },
    {
      slot: 'community_featured',
      postId: postIds[1],
      title: '社区精选体验',
      reason: '亲子出行体验内容推荐',
      sort: 2,
      active: true,
      startsAt: new Date('2026-05-17T08:10:00.000Z'),
      endsAt: null
    }
  ]) {
    await prisma.communityRecommendation.upsert({
      where: { slot_postId: { slot: recommendation.slot, postId: recommendation.postId } },
      update: recommendation,
      create: recommendation
    })
  }

  await prisma.communityComment.create({
    data: {
      id: commentIds[0],
      postId: postIds[0],
      authorId: accounts.mobileAdminId,
      content: '建议第一天傍晚就把补水和营位确认好，第二天会轻松很多。'
    }
  })

  await prisma.communityComment.create({
    data: {
      id: commentIds[1],
      postId: postIds[0],
      authorId: accounts.adminId,
      parentId: commentIds[0],
      content: '这条很关键，取车前把门店联系人也同步存一下更稳。'
    }
  })

  await prisma.communityPostLike.create({
    data: {
      id: likeIds[0],
      accountId: accounts.adminId,
      postId: postIds[0]
    }
  })

  await prisma.communityPostLike.create({
    data: {
      id: likeIds[1],
      accountId: accounts.mobileAdminId,
      postId: postIds[1]
    }
  })

  await prisma.communityPostFavorite.create({
    data: {
      id: favoriteIds[0],
      accountId: accounts.mobileAdminId,
      postId: postIds[0]
    }
  })

  await prisma.communityFollow.create({
    data: {
      id: followIds[0],
      followerId: accounts.mobileAdminId,
      followingId: accounts.communityAuthorId
    }
  })

  await Promise.all(postIds.map((postId) => syncCommunityPostCounters(postId)))
}

async function seedContacts(accountId: string) {
  await prisma.contact.deleteMany({
    where: {
      id: {
        in: ['contact_seed_customer_default']
      }
    }
  })

  await prisma.contact.create({
    data: {
      id: 'contact_seed_customer_default',
      accountId,
      name: '张三',
      phone: '13800000000',
      idCard: '330102199001011234',
      driverLicenseNo: 'DL-SEED-001',
      driverLicenseFront: 'https://example.com/uploads/contact-license-front.jpg',
      driverLicenseBack: 'https://example.com/uploads/contact-license-back.jpg',
      isDefault: true,
      status: 'active'
    }
  })
}

async function seedCoupons(customerAccountId: string, isolatedCustomerAccountId: string) {
  const couponIds = ['coupon_vehicle_discount_50', 'coupon_vehicle_daily_80', 'coupon_vehicle_service_30', 'coupon_vehicle_special_new']

  await prisma.userCoupon.deleteMany({
    where: {
      couponId: {
        in: couponIds
      }
    }
  }).catch(() => undefined)

  await prisma.userCoupon.deleteMany({
    where: {
      accountId: {
        in: [customerAccountId, isolatedCustomerAccountId]
      },
      couponId: {
        notIn: couponIds
      }
    }
  }).catch(() => undefined)

  await prisma.coupon.deleteMany({
    where: {
      id: {
        in: couponIds
      }
    }
  }).catch(() => undefined)

  await prisma.coupon.createMany({
    data: [
      {
        id: 'coupon_vehicle_discount_50',
        name: '房车租赁满500减50券',
        type: 'discount',
        amount: 50_00,
        minAmount: 500_00,
        scope: '适用于房车租赁订单',
        description: '适用于房车租赁订单，满500元可减50元。',
        stackRule: '不可与其他满减券叠加使用',
        specialLimit: '',
        price: 0,
        stock: 200,
        limitPerUser: 1,
        claimedCount: 1,
        validFrom: new Date('2026-05-01T00:00:00.000Z'),
        validTo: new Date('2026-12-31T23:59:59.000Z'),
        badge: '热门',
        isNew: true,
        isVip: false,
        isHot: true,
        categoryCode: 'discount',
        categoryName: '满减券',
        applicableProducts: asJson(['vehicle']),
        status: 'active'
      },
      {
        id: 'coupon_vehicle_daily_80',
        name: '房车日租抵扣80元',
        type: 'daily',
        amount: 80_00,
        minAmount: 800_00,
        scope: '适用于指定房车日租订单',
        description: '适用于指定房车日租订单，满800元可抵扣80元。',
        stackRule: '不可与服务费减免券叠加使用',
        specialLimit: '节假日不可用',
        price: 0,
        stock: 120,
        limitPerUser: 1,
        claimedCount: 1,
        validFrom: new Date('2026-05-01T00:00:00.000Z'),
        validTo: new Date('2026-11-30T23:59:59.000Z'),
        badge: '日租',
        isNew: false,
        isVip: false,
        isHot: false,
        categoryCode: 'daily',
        categoryName: '日租抵扣',
        applicableProducts: asJson(['vehicle']),
        status: 'active'
      },
      {
        id: 'coupon_vehicle_service_30',
        name: '服务费减免30元券',
        type: 'service',
        amount: 30_00,
        minAmount: 300_00,
        scope: '适用于房车租赁订单服务费',
        description: '适用于房车租赁订单服务费抵扣。',
        stackRule: '以券面说明为准',
        specialLimit: '',
        price: 0,
        stock: 80,
        limitPerUser: 1,
        claimedCount: 0,
        validFrom: new Date('2026-05-01T00:00:00.000Z'),
        validTo: new Date('2026-10-31T23:59:59.000Z'),
        badge: '',
        isNew: false,
        isVip: true,
        isHot: false,
        categoryCode: 'service',
        categoryName: '服务费减免',
        applicableProducts: asJson(['vehicle']),
        status: 'active'
      },
      {
        id: 'coupon_vehicle_special_new',
        name: '新客首单专享100元券',
        type: 'special',
        amount: 100_00,
        minAmount: 1000_00,
        scope: '适用于房车租赁首单',
        description: '仅限新用户首单使用。',
        stackRule: '不可叠加',
        specialLimit: '仅限新用户首单',
        price: 0,
        stock: 50,
        limitPerUser: 1,
        claimedCount: 0,
        validFrom: new Date('2026-05-01T00:00:00.000Z'),
        validTo: new Date('2026-09-30T23:59:59.000Z'),
        badge: '新客',
        isNew: true,
        isVip: false,
        isHot: true,
        categoryCode: 'special',
        categoryName: '特殊券种',
        applicableProducts: asJson(['vehicle']),
        status: 'active'
      }
    ]
  })

  await prisma.userCoupon.createMany({
    data: [
      {
        accountId: customerAccountId,
        couponId: 'coupon_vehicle_discount_50',
        status: 'available',
        claimedAt: new Date('2026-05-02T09:00:00.000Z')
      },
      {
        accountId: isolatedCustomerAccountId,
        couponId: 'coupon_vehicle_daily_80',
        status: 'used',
        claimedAt: new Date('2026-05-01T08:00:00.000Z'),
        usedAt: new Date('2026-05-02T10:00:00.000Z'),
        orderId: 'seed-tour-order-id',
        orderNo: 'ORDSEEDCOUPONUSED'
      }
    ]
  })
}

async function syncWalletSeed(accountId: string) {
  await prisma.walletWithdrawal.deleteMany({
    where: { accountId }
  }).catch(() => undefined)

  await prisma.walletTransaction.deleteMany({
    where: { accountId }
  }).catch(() => undefined)

  const account = await prisma.account.findUnique({
    where: { id: accountId },
    select: {
      balance: true
    }
  })

  if (!account || account.balance <= 0) {
    return
  }

  await prisma.walletTransaction.create({
    data: {
      accountId,
      type: 'INCOME',
      source: 'RECHARGE',
      status: 'success',
      amount: account.balance,
      balanceAfter: account.balance,
      description: '系统初始化余额'
    }
  })
}

async function seedUnifiedReceptionDemo(customerId: string, pcAdminId: string) {
  const runtime = process.env.NODE_ENV ?? 'development'
  if (!['development', 'test'].includes(runtime)) return

  await prisma.order.upsert({
    where: { orderNo: 'DDRECEPTIONDEMO001' },
    update: { status: 'pending_payment', actualAmount: 0 },
    create: {
      id: 'order_unified_reception_demo', orderNo: 'DDRECEPTIONDEMO001', accountId: customerId,
      vehicleId: 'vehicle_001', pickupStoreId: 'store_hz_001', returnStoreId: 'store_hz_002',
      pickupTime: new Date('2026-10-01T02:00:00.000Z'), returnTime: new Date('2026-10-06T02:00:00.000Z'),
      status: 'pending_payment', totalAmount: 340000, actualAmount: 0,
      contactName: '演示客户', contactPhone: '13800000000', remarks: '[TEST] 统一接待关联订单'
    }
  })

  const identityDefinitions = [
    { id: 'reception_identity_manual', channel: 'manual', externalId: 'manual-demo-001', displayName: '陈先生' },
    { id: 'reception_identity_wechat', channel: 'wechat_demo', externalId: 'wechat-demo-001', displayName: '林女士' },
    { id: 'reception_identity_alipay', channel: 'alipay_demo', externalId: 'alipay-demo-001', displayName: '周先生' }
  ]
  for (const identity of identityDefinitions) {
    await prisma.customerIdentity.upsert({
      where: { id: identity.id },
      update: { ...identity, accountId: customerId, phone: '13800000000', metadata: asJson({ simulated: true, seed: 'unified-reception-v0.2' }) },
      create: { ...identity, accountId: customerId, phone: '13800000000', metadata: asJson({ simulated: true, seed: 'unified-reception-v0.2' }) }
    })
  }

  const conversations = [
    { id: 'reception_conversation_rental', customerIdentityId: 'reception_identity_manual', linkedOrderId: 'order_unified_reception_demo', subject: '国庆杭州到千岛湖租车', at: new Date('2026-09-25T02:10:00.000Z') },
    { id: 'reception_conversation_wechat_demo', customerIdentityId: 'reception_identity_wechat', linkedOrderId: null, subject: '亲子出游车型咨询', at: new Date('2026-09-25T03:20:00.000Z') },
    { id: 'reception_conversation_alipay_demo', customerIdentityId: 'reception_identity_alipay', linkedOrderId: null, subject: '上海门店取车咨询', at: new Date('2026-09-25T04:30:00.000Z') }
  ]
  for (const item of conversations) {
    await prisma.conversation.upsert({
      where: { id: item.id },
      update: { customerIdentityId: item.customerIdentityId, linkedOrderId: item.linkedOrderId, subject: item.subject, status: 'open', lastMessageAt: item.at, closedAt: null, closedById: null },
      create: {
        id: item.id,
        customerIdentityId: item.customerIdentityId,
        linkedOrderId: item.linkedOrderId,
        subject: item.subject,
        status: 'open',
        lastMessageAt: item.at
      }
    })
  }

  const messages = [
    { id: 'reception_message_rental_1', conversationId: 'reception_conversation_rental', direction: 'inbound', authorType: 'customer', authorAccountId: customerId, content: '国庆想从杭州开到千岛湖，一家四口，需要能做饭的车型。', createdAt: new Date('2026-09-25T02:00:00.000Z') },
    { id: 'reception_message_rental_2', conversationId: 'reception_conversation_rental', direction: 'outbound', authorType: 'admin', authorAccountId: pcAdminId, content: '您好，已经看到您的需求，请问计划使用几天？', createdAt: new Date('2026-09-25T02:05:00.000Z') },
    { id: 'reception_message_rental_3', conversationId: 'reception_conversation_rental', direction: 'inbound', authorType: 'customer', authorAccountId: customerId, content: '计划 10 月 1 日到 6 日，共 5 天。', createdAt: new Date('2026-09-25T02:10:00.000Z') },
    { id: 'reception_message_wechat_1', conversationId: 'reception_conversation_wechat_demo', direction: 'inbound', authorType: 'customer', authorAccountId: customerId, content: '两个大人带两个孩子，哪种车型比较合适？', createdAt: new Date('2026-09-25T03:20:00.000Z') },
    { id: 'reception_message_alipay_1', conversationId: 'reception_conversation_alipay_demo', direction: 'inbound', authorType: 'customer', authorAccountId: customerId, content: '上海虹桥门店最早几点可以取车？', createdAt: new Date('2026-09-25T04:30:00.000Z') }
  ]
  for (const message of messages) {
    await prisma.conversationMessage.upsert({ where: { id: message.id }, update: message, create: { ...message, metadata: asJson({ simulated: true }) } })
  }

  await prisma.inquiry.upsert({
    where: { conversationId: 'reception_conversation_rental' },
    update: { type: 'rental', status: 'collecting', summary: '杭州至千岛湖，一家四口国庆租车 5 天', details: asJson({ city: '杭州', startDate: '2026-10-01', endDate: '2026-10-06', travelers: '4', vehiclePreference: '可做饭、适合亲子' }), updatedById: pcAdminId },
    create: { conversationId: 'reception_conversation_rental', type: 'rental', status: 'collecting', summary: '杭州至千岛湖，一家四口国庆租车 5 天', details: asJson({ city: '杭州', startDate: '2026-10-01', endDate: '2026-10-06', travelers: '4', vehiclePreference: '可做饭、适合亲子' }), updatedById: pcAdminId }
  })
}

async function seedHostingModels() {
  const models = [
    {
      id: 'hosting_model_v90',
      name: '上汽大通生活家 V90',
      brand: '上汽大通',
      image: 'https://example.com/hosting/model-v90-cover.jpg',
      images: asJson([
        'https://example.com/hosting/model-v90-cover.jpg',
        'https://example.com/hosting/model-v90-gallery-1.jpg'
      ]),
      price: 329_800_00,
      seats: 6,
      beds: 4,
      transmission: 'automatic',
      length: 5990,
      width: 2450,
      height: 3190,
      weight: 3800,
      fuelType: '柴油',
      displacement: '2.0T',
      minMonthlyIncome: 3500_00,
      profitShare: 70,
      estimatedYearlyIncome: 98_000_00,
      subsidyPolicy: '首年淡季平台补贴，淡季收益更稳定',
      insurance: '平台统保与基础维保覆盖',
      description:
        '<p>适合家庭出游和轻度商务接待，支持平台保底收益与超额分成。</p>',
      detailedFeatures: asJson(['6座4卧', '自动挡', '独立卫浴', '车载冰箱', '燃油暖风']),
      isPopular: true,
      sort: 1,
      status: 'active'
    },
    {
      id: 'hosting_model_euro_c',
      name: '依维柯欧胜 C 型房车',
      brand: '依维柯',
      image: 'https://example.com/hosting/model-euroc-cover.jpg',
      images: asJson([
        'https://example.com/hosting/model-euroc-cover.jpg',
        'https://example.com/hosting/model-euroc-gallery-1.jpg'
      ]),
      price: 368_000_00,
      seats: 6,
      beds: 4,
      transmission: 'automatic',
      length: 5995,
      width: 2450,
      height: 3150,
      weight: 3950,
      fuelType: '柴油',
      displacement: '3.0T',
      minMonthlyIncome: 3800_00,
      profitShare: 70,
      estimatedYearlyIncome: 112_000_00,
      subsidyPolicy: '首月加成 10%，节假日优先排班',
      insurance: '平台统保，支持车辆入库质检',
      description:
        '<p>面向中高端家庭出行场景，配备更完整的生活舱和稳定收益模板。</p>',
      detailedFeatures: asJson(['大额头床', '800Ah 锂电', '驻车空调', '独立淋浴', '太阳能面板']),
      isPopular: true,
      sort: 2,
      status: 'active'
    }
  ]

  for (const model of models) {
    await prisma.hostingVehicleModel.upsert({
      where: { id: model.id },
      update: model,
      create: model
    })
  }
}

async function seedHostingVehicleBindings(accountId: string) {
  await prisma.hostingVehicleBinding.upsert({
    where: {
      accountId_vehicleId: {
        accountId,
        vehicleId: 'vehicle_001'
      }
    },
    update: {
      accountId,
      vehicleId: 'vehicle_001',
      status: 'active',
      sourceType: 'seed',
      plateNumber: '浙A-RV001',
      location: '杭州西湖门店',
      insuranceStatus: '有效至 2026-12-31',
      nextMaintenanceAt: new Date('2026-06-30T00:00:00.000Z')
    },
    create: {
      id: 'hosting_binding_customer_vehicle_001',
      accountId,
      vehicleId: 'vehicle_001',
      status: 'active',
      sourceType: 'seed',
      plateNumber: '浙A-RV001',
      location: '杭州西湖门店',
      insuranceStatus: '有效至 2026-12-31',
      nextMaintenanceAt: new Date('2026-06-30T00:00:00.000Z')
    }
  })
}

async function seedOwnerCarVerificationFixtures(accounts: {
  customerId: string
  pcAdminId: string
  mobileAdminId: string
}) {
  const applicationIds = [
    'owner_car_seed_pending',
    'owner_car_seed_verify_pending',
    'owner_car_seed_verified'
  ]
  const taskIds = [
    'task_seed_hosting_verify_pending',
    'task_seed_hosting_verify_completed'
  ]

  await prisma.fulfillmentTaskLog.deleteMany({
    where: {
      taskId: {
        in: taskIds
      }
    }
  })

  await prisma.fulfillmentTask.deleteMany({
    where: {
      id: {
        in: taskIds
      }
    }
  })

  await prisma.hostingOwnerCarApplication.deleteMany({
    where: {
      id: {
        in: applicationIds
      }
    }
  })

  await prisma.hostingOwnerCarApplication.create({
    data: {
      id: 'owner_car_seed_pending',
      applicationNo: 'HOCSEEDPENDING',
      accountId: accounts.customerId,
      ownerName: 'Seed pending owner-car applicant',
      phone: '13800009991',
      cityId: '330100',
      storeId: 'store_hz_001',
      licenseAssetId: 'seed-owner-car-pending-license',
      photoAssetIds: asJson([
        'seed-owner-car-pending-photo-1',
        'seed-owner-car-pending-photo-2'
      ]),
      status: 'pending'
    }
  })

  await prisma.hostingOwnerCarApplication.create({
    data: {
      id: 'owner_car_seed_verify_pending',
      applicationNo: 'HOCSEEDVERIFY',
      accountId: accounts.customerId,
      ownerName: 'Seed verify-pending owner-car applicant',
      phone: '13800009992',
      cityId: '330100',
      storeId: 'store_hz_001',
      licenseAssetId: 'seed-owner-car-verify-license',
      photoAssetIds: asJson([
        'seed-owner-car-verify-photo-1',
        'seed-owner-car-verify-photo-2'
      ]),
      status: 'verify_pending',
      reviewRemark: 'seeded owner-car verification task',
      reviewedAt: new Date('2026-04-23T09:00:00.000Z'),
      reviewedById: accounts.pcAdminId
    }
  })

  await prisma.fulfillmentTask.create({
    data: {
      id: 'task_seed_hosting_verify_pending',
      taskNo: 'TKSEEDVERIFY1',
      hostingOwnerCarApplicationId: 'owner_car_seed_verify_pending',
      taskType: 'hosting_verify',
      status: 'pending',
      assigneeId: accounts.mobileAdminId,
      createdById: accounts.pcAdminId,
      dueAt: new Date('2026-04-24T10:00:00.000Z')
    }
  })

  await prisma.fulfillmentTaskLog.create({
    data: {
      taskId: 'task_seed_hosting_verify_pending',
      action: 'created',
      status: 'pending',
      note: 'seeded owner-car verification task',
      operatorId: accounts.pcAdminId
    }
  })

  await prisma.hostingOwnerCarApplication.create({
    data: {
      id: 'owner_car_seed_verified',
      applicationNo: 'HOCSEEDVERIFIED',
      accountId: accounts.customerId,
      ownerName: 'Seed verified owner-car applicant',
      phone: '13800009993',
      cityId: '330100',
      storeId: 'store_hz_001',
      licenseAssetId: 'seed-owner-car-verified-license',
      photoAssetIds: asJson([
        'seed-owner-car-verified-photo-1',
        'seed-owner-car-verified-photo-2'
      ]),
      status: 'verified',
      reviewRemark: 'seeded owner-car verification completed',
      reviewedAt: new Date('2026-04-22T09:00:00.000Z'),
      reviewedById: accounts.pcAdminId
    }
  })

  await prisma.fulfillmentTask.create({
    data: {
      id: 'task_seed_hosting_verify_completed',
      taskNo: 'TKSEEDVERIFIED',
      hostingOwnerCarApplicationId: 'owner_car_seed_verified',
      taskType: 'hosting_verify',
      status: 'completed',
      assigneeId: accounts.mobileAdminId,
      createdById: accounts.pcAdminId,
      acceptedAt: new Date('2026-04-22T10:00:00.000Z'),
      startedAt: new Date('2026-04-22T10:10:00.000Z'),
      completedAt: new Date('2026-04-22T10:30:00.000Z'),
      lastNote: 'seeded owner-car verification completed'
    }
  })

  await prisma.fulfillmentTaskLog.create({
    data: {
      taskId: 'task_seed_hosting_verify_completed',
      action: 'status_changed',
      status: 'completed',
      note: 'seeded owner-car verification completed',
      operatorId: accounts.mobileAdminId
    }
  })
}

async function seedCrowdfundingModels() {
  const models = [
    {
      id: 'crowd_model_v90_family',
      name: '上汽大通生活家 V90',
      brand: '上汽大通',
      thumbnail: 'https://example.com/crowdfunding/model-v90-cover.jpg',
      images: asJson([
        'https://example.com/crowdfunding/model-v90-cover.jpg',
        'https://example.com/crowdfunding/model-v90-gallery-1.jpg'
      ]),
      purchasePrice: 329_800_00,
      suggestedShares: 10,
      suggestedPricePerShare: 3298_00,
      estimatedMonthlyIncome: 6800_00,
      estimatedAnnualReturn: 12.8,
      description: '适合家庭周末与长线轻奢出行场景的热门众筹车型。',
      specifications: asJson({
        seats: 6,
        length: 5990,
        width: 2450,
        height: 3190,
        capacity: 6,
        fuelType: '柴油',
        transmission: '自动挡'
      }),
      isRecommended: true,
      sort: 1,
      status: 'active'
    },
    {
      id: 'crowd_model_euroc_tour',
      name: '依维柯欧胜 C 型房车',
      brand: '依维柯',
      thumbnail: 'https://example.com/crowdfunding/model-euroc-cover.jpg',
      images: asJson([
        'https://example.com/crowdfunding/model-euroc-cover.jpg',
        'https://example.com/crowdfunding/model-euroc-gallery-1.jpg'
      ]),
      purchasePrice: 368_000_00,
      suggestedShares: 12,
      suggestedPricePerShare: 3067_00,
      estimatedMonthlyIncome: 7600_00,
      estimatedAnnualReturn: 13.6,
      description: '适合营地联营和节假日高频出游路线的众筹车型。',
      specifications: asJson({
        seats: 6,
        length: 5995,
        width: 2450,
        height: 3150,
        capacity: 6,
        fuelType: '柴油',
        transmission: '自动挡'
      }),
      isRecommended: true,
      sort: 2,
      status: 'active'
    }
  ]

  for (const model of models) {
    await prisma.crowdfundingModel.upsert({
      where: { id: model.id },
      update: model,
      create: model
    })
  }
}

async function seedCampsites() {
  const campsites = [
    {
      id: 'campsite_001',
      cityId: '330100',
      name: '千岛湖房车营地',
      type: 'lake',
      coverImage: 'https://example.com/campsite/qiandaohu-cover.jpg',
      images: asJson([
        'https://example.com/campsite/qiandaohu-cover.jpg',
        'https://example.com/campsite/qiandaohu-gallery-1.jpg',
        'https://example.com/campsite/qiandaohu-gallery-2.jpg'
      ]),
      tags: asJson(['湖景', '烧烤', 'WiFi']),
      address: '浙江省杭州市淳安县千岛湖镇环湖路 88 号',
      latitude: 29.6041,
      longitude: 119.0497,
      rating: 4.8,
      reviewCount: 156,
      distance: 5.2,
      minPrice: 280_00,
      isHot: true,
      announcement: '周末与节假日车位紧张，请至少提前 2 天完成预订。',
      description: '湖畔营位支持房车驻扎与轻露营休闲，适合家庭周末和两天一夜短途出游。',
      richContent: asJson({ schema: 'daodaorv.rich-content', version: 1, nodes: [{ type: 'paragraph', html: '<p>营地坐落于千岛湖环湖路线旁，提供湖景房车营位、公共卫浴与夜间照明。</p>' }, { type: 'paragraph', html: '<p>适合家庭、情侣和好友小团体短住露营。</p>' }], assets: [] }),
      features: asJson(['湖景', '烧烤区', 'WiFi覆盖', '24小时热水']),
      facilities: asJson([
        { name: '淋浴间', icon: 'home' },
        { name: '公共卫浴', icon: 'map-fill' },
        { name: '烧烤台', icon: 'grid-fill' },
        { name: '停车位', icon: 'car' }
      ]),
      checkInNotices: asJson([
        '入住时间 14:00 后，离店时间 12:00 前。',
        '请携带有效身份证件办理入住。',
        '营地内严禁明火，烧烤请在指定区域进行。'
      ]),
      cancellationPolicy: asJson([
        {
          condition: '入住前 3 天以上取消',
          result: '全额退款'
        },
        {
          condition: '入住前 48 小时内取消',
          result: '扣除首晚营位费'
        }
      ]),
      reviews: asJson([
        {
          id: 'campsite_review_001',
          userName: '房车旅行家',
          userAvatar: 'https://example.com/avatar/reviewer-1.jpg',
          rating: 5,
          content: '营地靠湖，晚上很安静，周末短住体验很好。',
          images: ['https://example.com/campsite/review-1.jpg'],
          createdAt: '2026-04-16T09:00:00.000Z'
        }
      ]),
      status: 'active'
    },
    {
      id: 'campsite_002',
      cityId: '310000',
      name: '崇明森林营地',
      type: 'forest',
      coverImage: 'https://example.com/campsite/chongming-cover.jpg',
      images: asJson([
        'https://example.com/campsite/chongming-cover.jpg',
        'https://example.com/campsite/chongming-gallery-1.jpg'
      ]),
      tags: asJson(['森林', '亲子', '宠物友好']),
      address: '上海市崇明区森林公园营地路 18 号',
      latitude: 31.6242,
      longitude: 121.4203,
      rating: 4.7,
      reviewCount: 89,
      distance: 12.5,
      minPrice: 320_00,
      isHot: false,
      announcement: '营地支持宠物入住，请提前告知服务台。',
      description: '适合周末亲子露营和森林徒步，营地配套完善。',
      richContent: asJson({ schema: 'daodaorv.rich-content', version: 1, nodes: [{ type: 'paragraph', html: '<p>森林系营位拥有更强私密性，适合亲子和宠物同行露营。</p>' }], assets: [] }),
      features: asJson(['森林景观', '儿童活动', '宠物友好']),
      facilities: asJson([
        { name: '儿童活动区', icon: 'star-fill' },
        { name: '营地商店', icon: 'grid-fill' },
        { name: '热水', icon: 'home' }
      ]),
      checkInNotices: asJson([
        '入住时间 14:00 后，离店时间 12:00 前。',
        '宠物请佩戴牵引绳。'
      ]),
      cancellationPolicy: asJson([
        {
          condition: '入住前 72 小时取消',
          result: '全额退款'
        }
      ]),
      reviews: asJson([
        {
          id: 'campsite_review_002',
          userName: '周末露营客',
          userAvatar: 'https://example.com/avatar/reviewer-2.jpg',
          rating: 5,
          content: '带孩子来很合适，设施干净，夜间也比较安静。',
          images: [],
          createdAt: '2026-04-18T12:00:00.000Z'
        }
      ]),
      status: 'active'
    }
  ]

  for (const campsite of campsites) {
    await prisma.campsite.upsert({
      where: { id: campsite.id },
      update: campsite,
      create: campsite
    })
  }

  const siteTypes = [
    {
      id: 'campsite_site_001',
      campsiteId: 'campsite_001',
      name: '湖景标准营位',
      description: '适合小型房车或帐篷，配备基础水电。',
      area: 50,
      capacity: 4,
      price: 280_00,
      totalStock: 8,
      sort: 1,
      status: 'active'
    },
    {
      id: 'campsite_site_002',
      campsiteId: 'campsite_001',
      name: '湖景家庭营位',
      description: '面积更大，适合家庭房车与亲子露营。',
      area: 80,
      capacity: 6,
      price: 420_00,
      totalStock: 4,
      sort: 2,
      status: 'active'
    },
    {
      id: 'campsite_site_003',
      campsiteId: 'campsite_002',
      name: '森林静谧营位',
      description: '适合双人或三人短住露营，步行可达林间步道。',
      area: 60,
      capacity: 4,
      price: 320_00,
      totalStock: 6,
      sort: 1,
      status: 'active'
    }
  ]

  for (const siteType of siteTypes) {
    await prisma.campsiteSiteType.upsert({
      where: { id: siteType.id },
      update: siteType,
      create: siteType
    })
  }

  const campsiteCalendarItems = [
    {
      siteTypeId: 'campsite_site_001',
      date: new Date('2026-06-01T00:00:00.000Z'),
      price: 399_00,
      stock: 5,
      status: 'available',
      remark: 'DDR-37 运营日历价样例'
    },
    {
      siteTypeId: 'campsite_site_001',
      date: new Date('2026-06-02T00:00:00.000Z'),
      price: 429_00,
      stock: 0,
      status: 'closed',
      remark: '包场维护'
    }
  ]

  for (const item of campsiteCalendarItems) {
    await prisma.campsiteSiteCalendar.upsert({
      where: {
        siteTypeId_date: {
          siteTypeId: item.siteTypeId,
          date: item.date
        }
      },
      update: item,
      create: item
    })
  }
}

async function seedTours() {
  await prisma.tourBookingRefund.deleteMany().catch(() => undefined)
  await prisma.tourBookingPayment.deleteMany().catch(() => undefined)
  await prisma.tourBooking.deleteMany().catch(() => undefined)

  const tours = [
    {
      id: 'tour_001',
      title: 'Daocheng Yading RV Deep Tour',
      coverImage: 'https://example.com/tour/daocheng-cover.jpg',
      images: asJson([
        'https://example.com/tour/daocheng-cover.jpg',
        'https://example.com/tour/daocheng-gallery-1.jpg',
        'https://example.com/tour/daocheng-gallery-2.jpg'
      ]),
      tags: asJson(['highland-view', 'photography', 'tibetan-culture']),
      days: 7,
      minPeople: 5,
      maxPeople: 12,
      destination: 'Sichuan / Daocheng Yading',
      pricePerPerson: 4980_00,
      childPrice: 2490_00,
      isHot: true,
      announcement: 'Peak season from June to August. Prepare warm layers and altitude medicine in advance.',
      itinerary: asJson([
        {
          title: 'Chengdu Assembly',
          content: 'Meet in Chengdu, collect the trip kit, and join the route briefing before hotel check-in.',
          highlights: ['team-briefing', 'equipment-check']
        },
        {
          title: 'West Sichuan Scenic Drive',
          content: 'Drive through the classic West Sichuan route and stay near the highland gateway town.',
          highlights: ['mountain-pass', 'sunset-view']
        },
        {
          title: 'Yading Full Day Exploration',
          content: 'Spend a full day in Yading National Park with optional light hiking and scenic stops.',
          highlights: ['milk-lake', 'five-color-lake']
        }
      ]),
      priceIncludes: asJson(['rv-usage', '6-night-stay', 'tour-leader', 'first-ticket']),
      priceExcludes: asJson(['round-trip-flight', 'lunch-and-dinner', 'personal-expense']),
      bookingNotices: asJson([
        'This route departs after the minimum group size is reached.',
        'Highland travel requires self-assessment and basic altitude preparation.',
        'Carry a valid ID card and personal medicine.'
      ]),
      cancellationPolicy: asJson([
        {
          condition: 'Cancel 7+ days before departure',
          result: 'Full refund'
        },
        {
          condition: 'Cancel within 72 hours',
          result: '30 percent charge'
        }
      ]),
      sort: 1,
      status: 'active'
    },
    {
      id: 'tour_002',
      title: 'Shangri-La Meili Snow Mountain Trip',
      coverImage: 'https://example.com/tour/shangri-la-cover.jpg',
      images: asJson([
        'https://example.com/tour/shangri-la-cover.jpg',
        'https://example.com/tour/shangri-la-gallery-1.jpg',
        'https://example.com/tour/shangri-la-gallery-2.jpg'
      ]),
      tags: asJson(['snow-mountain', 'tibetan-culture', 'old-town']),
      days: 6,
      minPeople: 4,
      maxPeople: 10,
      destination: 'Yunnan / Shangri-La / Meili Snow Mountain',
      pricePerPerson: 4280_00,
      childPrice: 2180_00,
      isHot: false,
      announcement: 'Large day-night temperature difference. Bring quick-dry and warm layers.',
      itinerary: asJson([
        {
          title: 'Lijiang Assembly',
          content: 'Meet in Lijiang and head to Tiger Leaping Gorge before the first overnight stay.',
          highlights: ['tiger-leaping-gorge']
        },
        {
          title: 'Dukezong Old Town',
          content: 'Explore the old town and local Tibetan market area at a relaxed pace.',
          highlights: ['moonlight-square', 'old-town-night']
        },
        {
          title: 'Meili Sunrise',
          content: 'Wait for the sunrise over the snow mountain ridge and continue to Feilai Temple.',
          highlights: ['golden-mountain', 'feilai-temple']
        }
      ]),
      priceIncludes: asJson(['rv-usage', '5-night-stay', 'tour-leader']),
      priceExcludes: asJson(['round-trip-flight', 'partial-meals', 'optional-items']),
      bookingNotices: asJson([
        'The route departs after at least four guests confirm.',
        'Rest well before entering the high-altitude section.'
      ]),
      cancellationPolicy: asJson([
        {
          condition: 'Cancel 5+ days before departure',
          result: 'Full refund'
        },
        {
          condition: 'Cancel within 48 hours',
          result: '25 percent charge'
        }
      ]),
      sort: 2,
      status: 'active'
    }
  ]

  for (const tour of tours) {
    await prisma.tour.upsert({
      where: { id: tour.id },
      update: tour,
      create: tour
    })
  }

  const batches = [
    {
      id: 'tour_batch_001',
      tourId: 'tour_001',
      departureDate: new Date('2026-06-18T09:00:00.000Z'),
      status: 'recruiting',
      currentPeople: 6,
      maxPeople: 12
    },
    {
      id: 'tour_batch_002',
      tourId: 'tour_001',
      departureDate: new Date('2026-07-02T09:00:00.000Z'),
      status: 'confirmed',
      currentPeople: 9,
      maxPeople: 12
    },
    {
      id: 'tour_batch_003',
      tourId: 'tour_002',
      departureDate: new Date('2026-06-25T09:00:00.000Z'),
      status: 'recruiting',
      currentPeople: 4,
      maxPeople: 10
    },
    {
      id: 'tour_batch_004',
      tourId: 'tour_002',
      departureDate: new Date('2026-07-10T09:00:00.000Z'),
      status: 'recruiting',
      currentPeople: 2,
      maxPeople: 10
    }
  ]

  for (const batch of batches) {
    await prisma.tourBatch.upsert({
      where: { id: batch.id },
      update: batch,
      create: batch
    })
  }

  const tourCalendarItems = [
    {
      batchId: 'tour_batch_001',
      date: new Date('2026-06-18T00:00:00.000Z'),
      adultPrice: 5299_00,
      childPrice: 2699_00,
      stock: 8,
      status: 'available',
      remark: 'DDR-37 运营日历价样例'
    },
    {
      batchId: 'tour_batch_001',
      date: new Date('2026-06-19T00:00:00.000Z'),
      adultPrice: 5399_00,
      childPrice: 2799_00,
      stock: 6,
      status: 'closed',
      remark: '当地活动管制'
    }
  ]

  for (const item of tourCalendarItems) {
    await prisma.tourBatchCalendar.upsert({
      where: {
        batchId_date: {
          batchId: item.batchId,
          date: item.date
        }
      },
      update: item,
      create: item
    })
  }
}

const storeConfigurationPresets = {
  hangzhouCore: {
    serviceCapabilities: asJson([
      {
        code: 'pickup',
        name: '取车交付',
        enabled: true,
        description: '支持到店取车与现场讲解'
      },
      {
        code: 'return',
        name: '还车验收',
        enabled: true,
        description: '支持还车检查与结算确认'
      },
      {
        code: 'maintenance',
        name: '维保整备',
        enabled: true,
        description: '支持基础维保与整备'
      },
      {
        code: 'rescue',
        name: '道路救援',
        enabled: true,
        description: '支持杭州周边救援协同'
      }
    ]),
    serviceFeeRules: asJson([
      {
        code: 'basic_service',
        name: '基础服务费',
        amount: 99,
        unit: 'per_order',
        enabled: true,
        description: '覆盖取还车交付和基础讲解'
      },
      {
        code: 'night_delivery',
        name: '夜间交付费',
        amount: 120,
        unit: 'per_order',
        enabled: false,
        description: '20:00 后交付加收'
      }
    ]),
    crossStoreReturnRules: asJson({
      enabled: true,
      pricingMode: 'distance',
      baseFee: 200,
      perKmFee: 3,
      freeDistanceKm: 30,
      description: '\u5f02\u5e97\u8fd8\u8f66\u6309\u91cc\u7a0b\u89c4\u5219\u8ba1\u8d39'
    }),
    notificationReceivers: asJson([
      {
        name: '西湖门店值班',
        phone: '0571-12345678',
        role: 'store_manager',
        channels: ['sms', 'in_app']
      }
    ]),
    defaultAssignees: asJson([
      {
        taskType: 'pickup',
        assigneeId: 'mobile-admin-seed',
        assigneeName: '现场执行员',
        assigneePhone: '13700000000'
      }
    ])
  },
  hangzhouScenic: {
    serviceCapabilities: asJson([
      {
        code: 'return',
        name: '还车验收',
        enabled: true,
        description: '支持景区还车检查'
      },
      {
        code: 'maintenance',
        name: '维保整备',
        enabled: true,
        description: '支持基础整备'
      }
    ]),
    serviceFeeRules: asJson([
      {
        code: 'scenic_return',
        name: '景区还车服务费',
        amount: 80,
        unit: 'per_order',
        enabled: true,
        description: '景区门店还车服务'
      }
    ]),
    crossStoreReturnRules: asJson({
      enabled: true,
      pricingMode: 'fixed',
      baseFee: 180,
      perKmFee: 0,
      freeDistanceKm: 20,
      description: '\u5f02\u5e97\u8fd8\u8f66\u6309\u56fa\u5b9a\u89c4\u5219\u8ba1\u8d39'
    }),
    notificationReceivers: asJson([
      {
        name: '千岛湖门店值班',
        phone: '0571-87654321',
        role: 'store_manager',
        channels: ['sms']
      }
    ]),
    defaultAssignees: asJson([
      {
        taskType: 'return',
        assigneeId: 'mobile-admin-seed',
        assigneeName: '现场执行员',
        assigneePhone: '13700000000'
      }
    ])
  },
  shanghaiCore: {
    serviceCapabilities: asJson([
      {
        code: 'pickup',
        name: '取车交付',
        enabled: true,
        description: '支持上海门店取车交付'
      },
      {
        code: 'return',
        name: '还车验收',
        enabled: true,
        description: '支持上海门店还车验收'
      },
      {
        code: 'maintenance',
        name: '维保整备',
        enabled: true,
        description: '支持基础维保'
      }
    ]),
    serviceFeeRules: asJson([
      {
        code: 'basic_service',
        name: '基础服务费',
        amount: 109,
        unit: 'per_order',
        enabled: true,
        description: '覆盖门店交付和车辆讲解'
      }
    ]),
    crossStoreReturnRules: asJson({
      enabled: true,
      pricingMode: 'distance',
      baseFee: 260,
      perKmFee: 4,
      freeDistanceKm: 30,
      description: '\u5f02\u5e97\u8fd8\u8f66\u6309\u91cc\u7a0b\u89c4\u5219\u8ba1\u8d39'
    }),
    notificationReceivers: asJson([
      {
        name: '虹桥门店值班',
        phone: '021-88888888',
        role: 'store_manager',
        channels: ['sms', 'in_app']
      }
    ]),
    defaultAssignees: asJson([
      {
        taskType: 'pickup',
        assigneeId: 'mobile-admin-seed',
        assigneeName: '现场执行员',
        assigneePhone: '13700000000'
      }
    ])
  }
}

async function main() {
  // 前置检查：确保数据库可达
  try {
    await prisma.$queryRaw`SELECT 1`
  } catch (error: unknown) {
    const msg = error instanceof Error ? error.message : String(error)
    if (msg.includes('ECONNREFUSED') || msg.includes('connect')) {
      console.error(
        '\n❌ 数据库连接失败：无法连接到 PostgreSQL。\n' +
        '请确认 Docker 容器已启动：docker compose ps\n' +
        '如果 postgres 容器未运行，请先执行：npm run docker:up\n' +
        `当前 DATABASE_URL：${process.env.DATABASE_URL?.replace(/:[^:@]+@/, ':***@') ?? '(未设置)'}\n`
      )
    }
    throw error
  }

  await resetPublicSchema()
  await prisma.valueFee.createMany({
    data: [
      ['basic', '基础险', 5000],
      ['standard', '标准险', 8000],
      ['full', '全险', 12000],
      ['comprehensive', '全险', 12000],
      ['premium', '高级险', 12000]
    ].map(([code, name, priceCents]) => ({
      id: `fee_rental_insurance_${code}`,
      code: `rental-insurance-${code}`,
      name: String(name),
      description: '测试环境默认租车保险目录项',
      businessLine: 'rental',
      feeType: 'insurance',
      pricingUnit: 'per_day',
      priceCents: Number(priceCents),
      scopeType: 'platform',
      scope: {},
      sourceType: 'seed',
      sourceId: `rental.insurance.${code}`
    })).concat([
      {
        id: 'fee_hosting_service', code: 'hosting-service-fee', name: '托管服务费', description: '测试环境默认托管服务费', businessLine: 'hosting', feeType: 'service', pricingUnit: 'per_order', priceCents: 30000, scopeType: 'platform', scope: {}, sourceType: 'seed', sourceId: 'hosting.service'
      },
      {
        id: 'fee_hosting_cross_city', code: 'hosting-cross-city-fee', name: '托管异地还车费', description: '测试环境默认托管异地还车费', businessLine: 'hosting', feeType: 'cross_city_return', pricingUnit: 'fixed', priceCents: 0, scopeType: 'platform', scope: {}, sourceType: 'seed', sourceId: 'hosting.cross_city'
      },
      {
        id: 'fee_rental_service_gps_navigation', code: 'rental-service-gps-navigation', name: 'GPS导航', description: '测试环境默认租车附加服务', businessLine: 'rental', feeType: 'service', pricingUnit: 'per_day', priceCents: 2000, scopeType: 'platform', scope: {}, sourceType: 'seed', sourceId: 'rental.service.gps_navigation'
      }
    ])
  })

  const [customer, communityAuthor, pcAdmin, mobileAdmin] = await Promise.all([
    upsertAccount({
      phone: '13800000000',
      password: 'Passw0rd!',
      nickname: '测试用户',
      userType: 'customer',
      inviteCode: 'DDTEST01',
      roles: [{ id: 1, code: 'normal', name: '普通用户', type: 'customer' }]
    }),
    upsertAccount({
      phone: '13600000000',
      password: 'Passw0rd!',
      nickname: '房车达人阿舟',
      userType: 'customer',
      inviteCode: 'DDCOMM01',
      roles: [{ id: 4, code: 'normal', name: '普通用户', type: 'customer' }]
    }),
    upsertAccount({
      phone: '13900000000',
      password: 'Passw0rd!',
      nickname: '平台管理员',
      userType: 'pc_admin',
      roles: [{ id: 2, code: 'pc_admin', name: 'PC管理员', type: 'admin' }]
    }),
    upsertAccount({
      phone: '13700000000',
      password: 'Passw0rd!',
      nickname: '现场执行员',
      userType: 'mobile_admin',
      roles: [{ id: 3, code: 'mobile_admin', name: '移动管理员', type: 'admin' }]
    })
  ])

  await prisma.city.upsert({
    where: { id: '310000' },
    update: { name: '上海' },
    create: { id: '310000', name: '上海' }
  })

  await prisma.city.upsert({
    where: { id: '330100' },
    update: { name: '杭州' },
    create: { id: '330100', name: '杭州' }
  })

  await prisma.store.upsert({
    where: { id: 'store_sh_001' },
    update: {
      cityId: '310000',
      name: '上海虹桥门店',
      address: '上海市闵行区虹桥路 100 号',
      phone: '021-88888888',
      latitude: 31.1974,
      longitude: 121.3284,
      businessHours: '09:00-18:00',
      openingDate: '2021-05-01',
      images: asJson(['https://example.com/store/shanghai-1.jpg']),
      facilities: asJson(['休息区', '停车位']),
      services: asJson(['pickup', 'return', 'maintenance']),
      vehicleCount: 1,
      status: 'active',
      serviceArea: asJson({
        radiusKm: 40,
        description: '\u4e0a\u6d77\u95e8\u5e97\u8d1f\u8d23\u672c\u5730\u4ea4\u4ed8\u3001\u8c03\u5ea6\u4e0e\u54a8\u8be2\u652f\u6301'
      }),
      ...storeConfigurationPresets.shanghaiCore
    },
    create: {
      id: 'store_sh_001',
      cityId: '310000',
      name: '上海虹桥门店',
      address: '上海市闵行区虹桥路 100 号',
      phone: '021-88888888',
      latitude: 31.1974,
      longitude: 121.3284,
      businessHours: '09:00-18:00',
      openingDate: '2021-05-01',
      images: asJson(['https://example.com/store/shanghai-1.jpg']),
      facilities: asJson(['休息区', '停车位']),
      services: asJson(['pickup', 'return', 'maintenance']),
      vehicleCount: 1,
      status: 'active',
      serviceArea: asJson({
        radiusKm: 40,
        description: '\u4e0a\u6d77\u95e8\u5e97\u8d1f\u8d23\u672c\u5730\u4ea4\u4ed8\u3001\u8c03\u5ea6\u4e0e\u54a8\u8be2\u652f\u6301'
      }),
      ...storeConfigurationPresets.shanghaiCore
    }
  })

  await prisma.store.upsert({
    where: { id: 'store_hz_002' },
    update: {
      cityId: '330100',
      name: '千岛湖景区门店',
      address: '浙江省杭州市淳安县千岛湖镇环湖路 88 号',
      phone: '0571-87654321',
      latitude: 29.6088,
      longitude: 119.0402,
      businessHours: '09:00-18:00',
      openingDate: '2023-06-01',
      images: asJson(['https://example.com/store/qiandaohu-1.jpg']),
      facilities: asJson(['游客接待区', '停车位']),
      services: asJson(['return', 'maintenance']),
      vehicleCount: 0,
      status: 'active',
      serviceArea: asJson({
        radiusKm: 50,
        description: '\u5343\u5c9b\u6e56\u95e8\u5e97\u8d1f\u8d23\u666f\u533a\u4ea4\u4ed8\u3001\u6574\u5907\u4e0e\u8fd4\u8fd8\u652f\u6301'
      }),
      ...storeConfigurationPresets.hangzhouScenic
    },
    create: {
      id: 'store_hz_002',
      cityId: '330100',
      name: '千岛湖景区门店',
      address: '浙江省杭州市淳安县千岛湖镇环湖路 88 号',
      phone: '0571-87654321',
      latitude: 29.6088,
      longitude: 119.0402,
      businessHours: '09:00-18:00',
      openingDate: '2023-06-01',
      images: asJson(['https://example.com/store/qiandaohu-1.jpg']),
      facilities: asJson(['游客接待区', '停车位']),
      services: asJson(['return', 'maintenance']),
      vehicleCount: 0,
      status: 'active',
      serviceArea: asJson({
        radiusKm: 50,
        description: '\u5343\u5c9b\u6e56\u95e8\u5e97\u8d1f\u8d23\u666f\u533a\u4ea4\u4ed8\u3001\u6574\u5907\u4e0e\u8fd4\u8fd8\u652f\u6301'
      }),
      ...storeConfigurationPresets.hangzhouScenic
    }
  })

  await prisma.store.upsert({
    where: { id: 'store_hz_001' },
    update: {
      cityId: '330100',
      name: '杭州西湖门店',
      address: '浙江省杭州市西湖区文三路 123 号',
      phone: '0571-12345678',
      latitude: 30.2741,
      longitude: 120.1551,
      businessHours: '08:00-20:00',
      openingDate: '2022-03-18',
      images: asJson(['https://example.com/store/hangzhou-1.jpg']),
      facilities: asJson(['充电桩', '停车位']),
      services: asJson(['pickup', 'return', 'maintenance']),
      vehicleCount: 1,
      status: 'active',
      serviceArea: asJson({
        radiusKm: 35,
        description: '\u676d\u5dde\u95e8\u5e97\u8d1f\u8d23\u4e3b\u57ce\u533a\u4ea4\u4ed8\u3001\u8c03\u5ea6\u4e0e\u54a8\u8be2\u652f\u6301'
      }),
      ...storeConfigurationPresets.hangzhouCore
    },
    create: {
      id: 'store_hz_001',
      cityId: '330100',
      name: '杭州西湖门店',
      address: '浙江省杭州市西湖区文三路 123 号',
      phone: '0571-12345678',
      latitude: 30.2741,
      longitude: 120.1551,
      businessHours: '08:00-20:00',
      openingDate: '2022-03-18',
      images: asJson(['https://example.com/store/hangzhou-1.jpg']),
      facilities: asJson(['充电桩', '停车位']),
      services: asJson(['pickup', 'return', 'maintenance']),
      vehicleCount: 1,
      status: 'active',
      serviceArea: asJson({
        radiusKm: 35,
        description: '\u676d\u5dde\u95e8\u5e97\u8d1f\u8d23\u4e3b\u57ce\u533a\u4ea4\u4ed8\u3001\u8c03\u5ea6\u4e0e\u54a8\u8be2\u652f\u6301'
      }),
      ...storeConfigurationPresets.hangzhouCore
    }
  })

  await prisma.vehicle.upsert({
    where: { id: 'vehicle_001' },
    update: {
      storeId: 'store_hz_001',
      name: '依维柯欧胜 C 型房车',
      brand: '依维柯',
      model: '欧胜 C 型',
      vehicleType: 'motorhome_c',
      status: 'available',
      rentalBasePriceCents: 68_000,
      seats: 6,
      beds: 4,
      transmission: 'automatic',
      fuelType: 'diesel',
      image: 'https://example.com/vehicle/1-cover.jpg',
      images: asJson([
        'https://example.com/vehicle/1-cover.jpg',
        'https://example.com/vehicle/1-gallery.jpg'
      ]),
      features: asJson(['独立卫浴', '冷暖空调', '车载冰箱']),
      tags: asJson(['热门', '新车']),
      licensePlate: '浙A-RV001',
      vin: 'LDDRVSEED20260001',
      sourceType: 'self_operated',
      operationCertificateNo: '浙交运管字RV001',
      insuranceStatus: 'valid',
      insuranceExpireAt: new Date('2026-12-31T00:00:00.000Z'),
      inspectionExpireAt: new Date('2027-05-31T00:00:00.000Z'),
      nextMaintenanceAt: new Date('2026-09-01T00:00:00.000Z'),
      assetOwner: '叨叨房车自营',
      adminNotes: '种子车辆资产资料'
    },
    create: {
      id: 'vehicle_001',
      storeId: 'store_hz_001',
      name: '依维柯欧胜 C 型房车',
      brand: '依维柯',
      model: '欧胜 C 型',
      vehicleType: 'motorhome_c',
      status: 'available',
      rentalBasePriceCents: 68_000,
      seats: 6,
      beds: 4,
      transmission: 'automatic',
      fuelType: 'diesel',
      image: 'https://example.com/vehicle/1-cover.jpg',
      images: asJson([
        'https://example.com/vehicle/1-cover.jpg',
        'https://example.com/vehicle/1-gallery.jpg'
      ]),
      features: asJson(['独立卫浴', '冷暖空调', '车载冰箱']),
      tags: asJson(['热门', '新车']),
      licensePlate: '浙A-RV001',
      vin: 'LDDRVSEED20260001',
      sourceType: 'self_operated',
      operationCertificateNo: '浙交运管字RV001',
      insuranceStatus: 'valid',
      insuranceExpireAt: new Date('2026-12-31T00:00:00.000Z'),
      inspectionExpireAt: new Date('2027-05-31T00:00:00.000Z'),
      nextMaintenanceAt: new Date('2026-09-01T00:00:00.000Z'),
      assetOwner: '叨叨房车自营',
      adminNotes: '种子车辆资产资料'
    }
  })

  await prisma.vehicle.upsert({
    where: { id: 'vehicle_002' },
    update: {
      storeId: 'store_sh_001',
      name: '上汽大通生活家 V90',
      brand: '上汽大通',
      model: '生活家 V90',
      vehicleType: '',
      status: 'available',
      rentalBasePriceCents: 72_000,
      seats: 6,
      beds: 4,
      transmission: 'automatic',
      fuelType: 'diesel',
      image: 'https://example.com/vehicle/2-cover.jpg',
      images: asJson([
        'https://example.com/vehicle/2-cover.jpg',
        'https://example.com/vehicle/2-gallery.jpg'
      ]),
      features: asJson(['倒车影像', '车载逆变器', '太阳能面板']),
      tags: asJson(['高配', '长租推荐']),
      licensePlate: '沪A-RV002',
      vin: 'LDDRVSEED20260002',
      sourceType: 'self_operated',
      operationCertificateNo: '沪交运管字RV002',
      insuranceStatus: 'valid',
      insuranceExpireAt: new Date('2026-11-30T00:00:00.000Z'),
      inspectionExpireAt: new Date('2027-04-30T00:00:00.000Z'),
      nextMaintenanceAt: new Date('2026-08-15T00:00:00.000Z'),
      assetOwner: '叨叨房车自营',
      adminNotes: '种子车辆资产资料'
    },
    create: {
      id: 'vehicle_002',
      storeId: 'store_sh_001',
      name: '上汽大通生活家 V90',
      brand: '上汽大通',
      model: '生活家 V90',
      vehicleType: '',
      status: 'available',
      rentalBasePriceCents: 72_000,
      seats: 6,
      beds: 4,
      transmission: 'automatic',
      fuelType: 'diesel',
      image: 'https://example.com/vehicle/2-cover.jpg',
      images: asJson([
        'https://example.com/vehicle/2-cover.jpg',
        'https://example.com/vehicle/2-gallery.jpg'
      ]),
      features: asJson(['倒车影像', '车载逆变器', '太阳能面板']),
      tags: asJson(['高配', '长租推荐']),
      licensePlate: '沪A-RV002',
      vin: 'LDDRVSEED20260002',
      sourceType: 'self_operated',
      operationCertificateNo: '沪交运管字RV002',
      insuranceStatus: 'valid',
      insuranceExpireAt: new Date('2026-11-30T00:00:00.000Z'),
      inspectionExpireAt: new Date('2027-04-30T00:00:00.000Z'),
      nextMaintenanceAt: new Date('2026-08-15T00:00:00.000Z'),
      assetOwner: '叨叨房车自营',
      adminNotes: '种子车辆资产资料'
    }
  })

  await seedHomeContent()
  await seedCampsites()
  await seedTours()
  await seedHostingModels()
  await seedHostingVehicleBindings(customer.id)
  await seedOwnerCarVerificationFixtures({
    customerId: customer.id,
    pcAdminId: pcAdmin.id,
    mobileAdminId: mobileAdmin.id
  })
  await seedCrowdfundingModels()
  await seedRentalRules()
  await seedSpecialOffers()
  await seedMembershipContent()
  await seedHelpContent()
  await seedContacts(customer.id)
  await seedCoupons(customer.id, communityAuthor.id)
  await seedShareAchievements()
  await seedInviteRewardRules()
  await seedNotificationTemplates()
  await seedSystemRolePermissions()
  await seedServiceCatalog()
  await syncWalletSeed(customer.id)
  await syncWalletSeed(communityAuthor.id)
  await seedCommunityContent({
    communityAuthorId: communityAuthor.id,
    adminId: pcAdmin.id,
    mobileAdminId: mobileAdmin.id
  })
  await seedUnifiedReceptionDemo(customer.id, pcAdmin.id)

  void customer
}

main()
  .then(async () => {
    await prisma.$disconnect()
  })
  .catch(async (error) => {
    const msg = error instanceof Error ? error.message : String(error)
    if (msg.includes('P3009') || msg.includes('failed migrations')) {
      console.error(
        '\n❌ Prisma 迁移异常：数据库中存在失败的迁移记录，种子数据无法写入。\n' +
        '请先修复迁移状态：npx prisma migrate resolve --applied <migration_name>\n' +
        '然后重新运行：npx tsx prisma/seed.ts\n'
      )
    }
    console.error(error)
    await prisma.$disconnect()
    process.exit(1)
  })
