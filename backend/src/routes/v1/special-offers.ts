import { freezeRentalShareReward } from '../../services/rental-share-reward.js'
import { resolveRentalCommissionAtBooking } from '../../services/rental-commission.js'
import { currentTemplate, renderTerms, ordinaryRental, routeTerms, specialOfferRouteBasis } from '../../services/special-offer-terms.js'
import { createHash } from 'node:crypto'
import { requireListedHostingForRental } from '../../services/hosting-rental-admission.js'
import { snapshotVehicleCosts } from '../../services/vehicle-cost-service.js'
import { customAlphabet } from 'nanoid'
import { Prisma, type Coupon } from '@prisma/client'
import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { prisma } from '../../lib/prisma.js'
import { success } from '../../lib/response.js'
import { requireDriverLicenseOcr } from '../../services/driver-license-ocr.js'
import { getCouponAvailability } from '../../services/coupon-service.js'
import {
  addDays,
  buildSpecialOfferBreakdown,
  calculateSpecialOfferPrice,
  findPublicSpecialOfferById,
  getPublicSpecialOfferAvailability,
  getPublicSpecialOfferDetail,
  isSpecialOfferWithinRange,
  listPublicSpecialOffers,
  normalizeInsuranceType,
  parsePickupDateTime,
  SPECIAL_OFFER_CANCELLATION_POLICY,
  SPECIAL_OFFER_RETURN_POLICY_NOTICE
} from '../../services/special-offer-service.js'
import { findActiveValueFeeByCode } from '../../services/value-fee-service.js'
import { buildRentalValueFeeCharge } from '../../services/rental-value-fee-pricing.js'
import { BusinessHttpError, createBusinessHttpError } from '../../lib/http-error.js'
import { centsToYuan } from '../../services/wallet-service.js'
import { resolveResourceAttribution } from '../../services/cooperation-attribution-service.js'
import { resolveDistributionChannel } from '../../services/distribution-channel-service.js'
import { isRentalInsuranceFee, listCustomerValueFeeOptions, quoteCustomerValueFees, type CustomerFeeSelection } from '../../services/customer-value-fee-service.js'
import { buildRentalGuaranteeSnapshot, resolveRentalGuaranteeConfig } from '../../services/rental-guarantee-service.js'

const orderNoAlphabet = customAlphabet('0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ', 6)

const listSpecialOffersQuerySchema = z.object({
  cityId: z.string().trim().optional(),
  priceRange: z.string().trim().optional(),
  sortBy: z.string().trim().optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20)
})

const availabilityQuerySchema = z.object({
  returnStoreId: z.string().trim().min(1).optional(),
  pickupDate: z.string().trim().min(1),
  pickupTime: z.string().trim().optional()
})

const calculatePriceSchema = z.object({
  offerId: z.string().trim().min(1),
  expectedVehicleId: z.string().trim().min(1).optional(),
  returnStoreId: z.string().trim().min(1),
  pickupDate: z.string().trim().min(1),
  pickupTime: z.string().trim().optional(),
  insuranceType: z.string().trim().optional(),
  selectedServices: z.array(z.string().trim().min(1)).max(10).optional(),
  feeSelections: z.array(z.object({ feeId: z.string().min(1), version: z.coerce.number().int().min(1), quantity: z.coerce.number().int().min(1).max(100).optional() })).max(50).optional(),
  quoteVersion: z.string().trim().length(64).optional(),
  couponCode: z.string().trim().optional(),
  contactInfo: z
    .object({
      name: z.string().trim().min(1),
      phone: z.string().trim().min(1),
      idCard: z.string().trim().optional(),
    })
    .optional()
})

const attemptIdSchema = z.string().regex(/^[a-z0-9-]{16,64}$/)
const createSpecialOfferOrderSchema = z.object({
  attemptId: attemptIdSchema,
  rentalNoticeVersion: z.string().trim().min(1).max(40),
  rentalNoticeAccepted: z.literal(true),
  offerId: z.string().trim().min(1),
  returnStoreId: z.string().trim().min(1),
  pickupDate: z.string().trim().min(1),
  pickupTime: z.string().trim().optional(),
  insuranceType: z.string().trim().optional(),
  selectedServices: z.array(z.string().trim().min(1)).max(10).optional(),
  feeSelections: z.array(z.object({ feeId: z.string().min(1), version: z.coerce.number().int().min(1), quantity: z.coerce.number().int().min(1).max(100).optional() })).max(50).optional(),
  quoteVersion: z.string().trim().length(64),
  couponCode: z.string().trim().optional(),
  channelCode: z.string().trim().optional(),
  shareTicket: z.string().regex(/^[A-Za-z0-9_-]{24}$/).optional(),
  remarks: z.string().trim().optional(),
  contactInfo: z.object({
    name: z.string().trim().min(1),
    phone: z.string().trim().min(1),
    idCard: z.string().trim().optional(),
    ocrToken: z.string().trim().min(1)
  })
})

function generateOrderNo() {
  const now = new Date()
  const y = now.getFullYear()
  const m = `${now.getMonth() + 1}`.padStart(2, '0')
  const d = `${now.getDate()}`.padStart(2, '0')
  return `DD${y}${m}${d}${orderNoAlphabet()}`
}

type SpecialOfferCouponResolution =
  | {
      coupon: Coupon
      discountCents: number
    }
  | {
      error: string
    }
  | null

function toCouponPayload(coupon: Coupon, discountCents: number) {
  return {
    id: coupon.id,
    name: coupon.name,
    amount: centsToYuan(discountCents)
  }
}

function toAmountPayload(price: ReturnType<typeof calculateSpecialOfferPrice>) {
  return {
    packageFee: centsToYuan(price.packageFeeCents),
    insuranceFee: centsToYuan(price.insuranceFeeCents),
    serviceFee: centsToYuan(price.serviceFeeCents),
    discount: centsToYuan(price.discountCents),
    originalAmount: centsToYuan(price.originalAmountCents),
    totalAmount: centsToYuan(price.totalAmountCents)
  }
}

async function resolveSpecialOfferInsuranceRate(insuranceType: string | undefined, rentalDays: number, db: Prisma.TransactionClient | typeof prisma = prisma) {
  const normalized = normalizeInsuranceType(insuranceType)
  if (!normalized) return undefined
  const fee = await findActiveValueFeeByCode(db, `rental-insurance-${normalized}`, 'rental')
  if (!fee) throw new Error(`保险费用未在增值费用中心配置：${normalized}`)
  return buildRentalValueFeeCharge(fee, rentalDays)
}

async function resolveSpecialOfferCustomerFees(db: Prisma.TransactionClient | typeof prisma, selections: CustomerFeeSelection[], offer: { vehicleId: string; pickupStoreId: string; rentalDays: number }) {
  const fees = await listCustomerValueFeeOptions(db, { businessLine: 'rental', scene: 'special-offer', storeId: offer.pickupStoreId, resourceType: 'vehicle', resourceId: offer.vehicleId })
  return quoteCustomerValueFees({ businessLine: 'rental', scene: 'special-offer', storeId: offer.pickupStoreId, resourceType: 'vehicle', resourceId: offer.vehicleId, fees, measures: { days: offer.rentalDays }, selections })
}

type ActiveOffer = NonNullable<Awaited<ReturnType<typeof findPublicSpecialOfferById>>>

function selectReturnStore(offer: ActiveOffer, returnStoreId: string) {
  const selectedStore = offer.returnStores.find(entry => entry.storeId === returnStoreId)?.store
  if (!selectedStore || selectedStore.status !== 'active') throw createBusinessHttpError(400, '请选择套餐指定的可用还车门店')
  if (offer.pickupStore.status !== 'active' || offer.vehicle.status === 'retired') {
    throw createBusinessHttpError(409, '套餐车辆暂无法在指定门店交付')
  }
  return selectedStore
}

async function resolveOfferFees(db: Prisma.TransactionClient, offer: ActiveOffer, body: z.infer<typeof calculatePriceSchema>) {
  const dynamic = body.feeSelections ? await resolveSpecialOfferCustomerFees(db, body.feeSelections, offer) : undefined
  const selectedInsurance = dynamic?.items.filter(isRentalInsuranceFee) ?? []
  if (selectedInsurance.length > 1) throw createBusinessHttpError(400, '请选择一项保险方案')
  const insurance = selectedInsurance[0] ?? (dynamic ? undefined : await resolveSpecialOfferInsuranceRate(body.insuranceType, offer.rentalDays, db))
  const insuranceType = selectedInsurance[0]?.code.replace(/^rental-insurance-/, '') ?? (dynamic ? undefined : body.insuranceType)
  const services = dynamic?.items.filter(item => !isRentalInsuranceFee(item)) ?? []
  const rentalServices = services.map(item => ({ id: item.feeId, name: item.name, quantity: item.quantity, perDay: item.pricingUnit === 'per_day', price: centsToYuan(item.priceCents), totalPrice: centsToYuan(item.amountCents), maxDays: item.maxDays }))
  const storeFee = Math.max(0, offer.pickupStore.rentalServiceFeeCents)
  const additionalServicesFee = services.reduce((sum, item) => sum + item.amountCents, 0)
  return { dynamic, insurance, insuranceType, services, rentalServices, storeFee, additionalServicesFee, serviceFee: additionalServicesFee + storeFee }
}

function versionForOffer(offer: ActiveOffer, params: { terms: unknown; returnStoreId: string; pickupTime: Date; fees: Awaited<ReturnType<typeof resolveOfferFees>>; price: ReturnType<typeof calculateSpecialOfferPrice>; guarantees: Awaited<ReturnType<typeof resolveRentalGuaranteeConfig>> }) {
  return createHash('sha256').update(JSON.stringify([offer.id, offer.updatedAt, offer.vehicleId, params.terms, offer.pickupStoreId, params.returnStoreId, params.pickupTime, params.fees, params.price, params.guarantees])).digest('hex')
}

function assertPositiveOfferPrice(price: ReturnType<typeof calculateSpecialOfferPrice>) {
  if (price.totalAmountCents <= 0) throw createBusinessHttpError(400, '特惠套餐应付金额须大于零，请调整优惠选择')
}

async function resolveSpecialOfferCoupon(
  accountId: string,
  couponCode: string | undefined,
  orderAmountCents: number
): Promise<SpecialOfferCouponResolution> {
  const couponId = couponCode?.trim()
  if (!couponId) {
    return null
  }

  const availability = await getCouponAvailability(prisma, {
    accountId,
    couponId,
    orderAmount: centsToYuan(orderAmountCents),
    productType: 'special-offer'
  })

  if (!availability.available) {
    return { error: availability.reason || '优惠券不可用' }
  }

  const coupon = await prisma.coupon.findUnique({ where: { id: couponId } })
  if (!coupon) {
    return { error: '优惠券不存在' }
  }
  if (coupon.couponKind === 'daily_rental_day') {
    return { error: '特惠套餐不适用免租天数券' }
  }

  return {
    coupon,
    discountCents: Math.min(Math.max(coupon.amount, 0), orderAmountCents)
  }
}

export async function registerSpecialOfferRoutes(app: FastifyInstance) {
  app.get('/v1/special-offers', async (request) => {
    const query = listSpecialOffersQuerySchema.parse(request.query)
    const payload = await listPublicSpecialOffers(prisma, query)
    return success(payload)
  })

  app.get('/v1/special-offers/:id', async (request, reply) => {
    const params = request.params as { id: string }
    const detail = await getPublicSpecialOfferDetail(prisma, params.id)

    if (!detail) {
      return reply.status(404).send({ code: 404, message: '特惠套餐不存在', data: null })
    }

    return success(detail)
  })

  app.get('/v1/special-offers/:id/availability', async (request, reply) => {
    const params = request.params as { id: string }
    const query = availabilityQuerySchema.parse(request.query)
    const payload = await getPublicSpecialOfferAvailability(prisma, params.id, query.pickupDate, query.pickupTime, query.returnStoreId)

    if (!payload) {
      return reply.status(404).send({ code: 404, message: '特惠套餐不存在', data: null })
    }

    return success(payload)
  })

  app.post('/v1/special-offers/calculate-price', { preHandler: [app.authenticate] }, async (request, reply) => {
    const body = calculatePriceSchema.parse(request.body)
    const guaranteeConfig = await resolveRentalGuaranteeConfig(prisma)
    const offer = await findPublicSpecialOfferById(prisma, body.offerId)

    if (!offer) {
      return reply.status(404).send({ code: 404, message: '特惠套餐不存在', data: null })
    }

    const vehicleChanged = () => reply.status(409).send({ code: 409, message: '套餐车辆已变化，请重新确认', data: { reason: 'vehicle_changed' } })
    if (body.expectedVehicleId && body.expectedVehicleId !== offer.vehicleId) return vehicleChanged()

    const returnStore = selectReturnStore(offer, body.returnStoreId)
    const pickupTime = parsePickupDateTime(body.pickupDate, body.pickupTime)
    if (!pickupTime) {
      return reply.status(400).send({ code: 400, message: '取车时间无效', data: null })
    }

    if (!isSpecialOfferWithinRange(offer, pickupTime)) {
      return reply.status(400).send({ code: 400, message: '取车日期不在套餐范围内', data: null })
    }

    const availability = await getPublicSpecialOfferAvailability(prisma, offer.id, body.pickupDate, body.pickupTime, returnStore.id)
    if (availability && availability.vehicleId !== offer.vehicleId) return vehicleChanged()
    if (!availability?.available) {
      return reply.status(409).send({ code: 409, message: availability?.message ?? '该日期已无可用名额', data: null })
    }

    const fees = await resolveOfferFees(prisma, offer, body)
    const basePrice = calculateSpecialOfferPrice(offer, fees.insuranceType, 0, fees.insurance?.priceCents, fees.insurance?.amountCents, fees.serviceFee)
    const couponResolution = await resolveSpecialOfferCoupon(request.user.sub, body.couponCode, basePrice.originalAmountCents)
    if (couponResolution && 'error' in couponResolution) {
      return reply.status(400).send({ code: 400, message: couponResolution.error, data: null })
    }
    const price = calculateSpecialOfferPrice(offer, fees.insuranceType, couponResolution?.discountCents ?? 0, fees.insurance?.priceCents, fees.insurance?.amountCents, fees.serviceFee)
    assertPositiveOfferPrice(price)

    const [template, reference, routeFees, notice] = await Promise.all([
      currentTemplate(prisma), ordinaryRental(prisma, offer.vehicleId, offer.pickupStoreId, pickupTime, addDays(pickupTime, offer.rentalDays)),
      routeTerms(prisma, offer.pickupStore, returnStore),
      prisma.rentalRuleDocument.findUnique({ where: { productType: 'special-offer' }, select: { version: true, sections: true } })
    ])
    const terms = { template: template.version, reference, routeFees, notice }
    return success({
      ...toAmountPayload(price),
      ordinaryReferencePrice: centsToYuan(reference.ordinaryQuote.rentalFeeCents + routeFees.crossStoreReturnFeeCents),
      ...renderTerms(template, offer, returnStore.name),
      breakdown: buildSpecialOfferBreakdown(offer, price.insuranceFeeCents, price.serviceFeeCents, price.discountCents),
      rentalDays: offer.rentalDays,
      returnTime: addDays(pickupTime, offer.rentalDays).toISOString(),
      ...(couponResolution ? { coupon: toCouponPayload(couponResolution.coupon, couponResolution.discountCents) } : {}),
      returnStoreId: returnStore.id,
      storeServiceFee: centsToYuan(fees.storeFee),
      valueFees: fees.dynamic?.items ?? [],
      vehicleId: offer.vehicleId,
      quoteVersion: versionForOffer(offer, { terms, returnStoreId: returnStore.id, pickupTime, fees, price, guarantees: guaranteeConfig }),
      vehicleDepositAmount: centsToYuan(guaranteeConfig.vehicleDepositCents),
      violationDepositAmount: centsToYuan(guaranteeConfig.violationDepositCents)
    })
  })

  app.get('/v1/special-offers/orders/attempts/:attemptId', { preHandler: [app.authenticate] }, async request => {
    const { attemptId } = z.object({ attemptId: attemptIdSchema }).parse(request.params)
    const order = await prisma.order.findUnique({
      where: { accountId_specialOfferAttemptId: { accountId: request.user.sub, specialOfferAttemptId: attemptId } },
      select: { id: true }
    })
    return success({ orderId: order?.id ?? null })
  })

  type Attempt = { accountId: string; specialOfferAttemptId: string }
  function findAttempt(db: Prisma.TransactionClient, attempt: Attempt) {
    return db.order.findUnique({ where: { accountId_specialOfferAttemptId: attempt }, select: { id: true, specialOfferId: true } })
  }

  app.post('/v1/special-offers/orders', { preHandler: [app.authenticate] }, async request => {
    const body = createSpecialOfferOrderSchema.parse(request.body)
    const attempt = { accountId: request.user.sub, specialOfferAttemptId: body.attemptId }
    let original = await findAttempt(prisma, attempt)
    if (!original) {
      try {
        return await submitOrder(body, attempt)
      } catch (error) {
        // 原请求可能在首次查空后才提交，库存、须知、识别凭证等前置校验也可能先于事务拒绝重试。
        if (!(error instanceof BusinessHttpError || (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002'))) throw error
        original = await findAttempt(prisma, attempt)
        if (!original) throw error
      }
    }
    if (original.specialOfferId !== body.offerId) throw createBusinessHttpError(409, '本次提交已生成订单，请查验订单')
    return success({ orderId: original.id, recovered: true })
  })

  async function submitOrder(body: z.infer<typeof createSpecialOfferOrderSchema>, attempt: Attempt) {
    const notice = await prisma.rentalRuleDocument.findUnique({ where: { productType: 'special-offer' }, select: { version: true, sections: true } })
    if (!notice?.version.trim() || !Array.isArray(notice.sections) || notice.sections.length === 0) {
      throw createBusinessHttpError(409, '租车须知暂不可用，请稍后重试')
    }
    if (body.rentalNoticeVersion !== notice.version) {
      throw createBusinessHttpError(409, '租车须知版本已更新，请重新阅读并确认')
    }

    const offer = await findPublicSpecialOfferById(prisma, body.offerId)

    if (!offer) {
      throw createBusinessHttpError(404, '特惠套餐不存在')
    }

    const returnStore = selectReturnStore(offer, body.returnStoreId)
    const pickupTime = parsePickupDateTime(body.pickupDate, body.pickupTime)
    if (!pickupTime) {
      throw createBusinessHttpError(400, '取车时间无效')
    }

    if (!isSpecialOfferWithinRange(offer, pickupTime)) {
      throw createBusinessHttpError(400, '取车日期不在套餐范围内')
    }

    const availability = await getPublicSpecialOfferAvailability(prisma, offer.id, body.pickupDate, body.pickupTime, returnStore.id)
    if (!availability?.available) {
      throw createBusinessHttpError(409, availability?.message ?? '该日期已无可用名额')
    }

    const returnTime = addDays(pickupTime, offer.rentalDays)
    const vehicleForLicense = await prisma.vehicle.findUnique({ where: { id: offer.vehicleId }, include: { brandModelProfile: true } })
    if (!vehicleForLicense) throw createBusinessHttpError(404, '车辆不存在')
    const license = await requireDriverLicenseOcr(prisma, { accountId: attempt.accountId, ocrToken: body.contactInfo.ocrToken, renterName: body.contactInfo.name, returnTime, parameters: vehicleForLicense.parameters ?? vehicleForLicense.brandModelProfile?.parameters })
    const fees = await resolveOfferFees(prisma, offer, body)
    const basePrice = calculateSpecialOfferPrice(offer, fees.insuranceType, 0, fees.insurance?.priceCents, fees.insurance?.amountCents, fees.serviceFee)
    const couponResolution = await resolveSpecialOfferCoupon(attempt.accountId, body.couponCode, basePrice.originalAmountCents)
    if (couponResolution && 'error' in couponResolution) {
      throw createBusinessHttpError(400, couponResolution.error)
    }
    const price = calculateSpecialOfferPrice(offer, fees.insuranceType, couponResolution?.discountCents ?? 0, fees.insurance?.priceCents, fees.insurance?.amountCents, fees.serviceFee)
    assertPositiveOfferPrice(price)
    const guaranteeConfig = await resolveRentalGuaranteeConfig(prisma)
    const [template, reference, routeFees] = await Promise.all([
      currentTemplate(prisma), ordinaryRental(prisma, offer.vehicleId, offer.pickupStoreId, pickupTime, returnTime),
      routeTerms(prisma, offer.pickupStore, returnStore)
    ])
    const terms = { template: template.version, reference, routeFees, notice }
    const quoteVersion = versionForOffer(offer, { terms, returnStoreId: returnStore.id, pickupTime, fees, price, guarantees: guaranteeConfig })
    if (body.quoteVersion !== quoteVersion) throw createBusinessHttpError(409, '套餐报价已变化，请重新确认')

    const createdOrder = await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM \`SpecialOfferProduct\` WHERE id = ${offer.id} FOR UPDATE`
      await tx.$queryRaw`SELECT id FROM Vehicle WHERE id = ${offer.vehicleId} FOR UPDATE`
      await tx.$queryRaw`SELECT id FROM Store WHERE id IN (${offer.pickupStoreId}, ${returnStore.id}) ORDER BY id FOR SHARE`
      await tx.$queryRaw`SELECT category FROM SystemConfig WHERE category = 'store_fee' FOR SHARE`
      if (await findAttempt(tx, attempt)) throw createBusinessHttpError(409, '本次提交已生成订单，请查验订单')
      await requireListedHostingForRental(tx, offer.vehicleId)
      const frozenOffer = await findPublicSpecialOfferById(tx, offer.id)
      if (!frozenOffer || frozenOffer.updatedAt.getTime() !== offer.updatedAt.getTime() || frozenOffer.vehicleId !== offer.vehicleId || !isSpecialOfferWithinRange(frozenOffer, pickupTime)) throw createBusinessHttpError(409, '套餐已更新，请重新确认')
      const frozenReturnStore = selectReturnStore(frozenOffer, returnStore.id)
      const basis = await specialOfferRouteBasis(tx, frozenOffer.pickupStore, frozenReturnStore)
      const currentNotice = await tx.rentalRuleDocument.findUnique({ where: { productType: 'special-offer' }, select: { version: true, sections: true } })
      if (currentNotice?.version !== notice.version || JSON.stringify(currentNotice.sections) !== JSON.stringify(notice.sections)) throw createBusinessHttpError(409, '租车须知已变化，请重新确认')
      const currentAvailability = await getPublicSpecialOfferAvailability(tx, offer.id, body.pickupDate, body.pickupTime, returnStore.id)
      if (!currentAvailability?.available) throw createBusinessHttpError(409, currentAvailability?.message ?? '套餐已下架，请重新选择')
      const frozenFees = await resolveOfferFees(tx, frozenOffer, body)
      const frozenGuaranteeConfig = await resolveRentalGuaranteeConfig(tx)
      const frozenTemplate = await currentTemplate(tx)
      const frozenReference = await ordinaryRental(tx, offer.vehicleId, offer.pickupStoreId, pickupTime, returnTime)
      const frozenTerms = { template: frozenTemplate.version, reference: frozenReference, routeFees: { ...routeFees, basis }, notice: currentNotice }
      if (versionForOffer(frozenOffer, { terms: frozenTerms, returnStoreId: returnStore.id, pickupTime, fees: frozenFees, price, guarantees: frozenGuaranteeConfig }) !== quoteVersion) throw createBusinessHttpError(409, '套餐报价已变化，请重新确认')
      const { ordinaryPricingBasis, ordinaryQuote } = frozenReference
      const pricingSnapshot = {
        ...ordinaryQuote,
        rentalFeeCents: price.packageFeeCents,
        couponDiscountCents: price.discountCents,
        guarantees: buildRentalGuaranteeSnapshot(frozenGuaranteeConfig),
        valueFees: frozenFees.dynamic?.items ?? { insurance: frozenFees.insurance ?? null, services: frozenFees.rentalServices },
        quoteVersion,
        baseFees: { storeServiceFee: routeFees.baseFees.storeServiceFee, crossStoreReturn: null },
        specialOffer: {
          offerId: offer.id, offerVersion: offer.updatedAt.toISOString(), packageFeeCents: price.packageFeeCents,
          packagePaidCents: Math.max(price.packageFeeCents - price.discountCents, 0), pickupStoreId: offer.pickupStoreId,
          returnStoreId: returnStore.id, routeFrom: offer.pickupStore.city.name, selectedReturnStoreName: returnStore.name,
          originalRouteFeeCents: routeFees.crossStoreReturnFeeCents, originalRouteFee: routeFees.crossStoreReturnCharge,
          originalPriceCents: frozenOffer.originalPriceCents,
          ordinaryPricingBasis, ...renderTerms(frozenTemplate, frozenOffer, returnStore.name),
          returnPolicyNotice: SPECIAL_OFFER_RETURN_POLICY_NOTICE,
          cancellationPolicy: SPECIAL_OFFER_CANCELLATION_POLICY, noticeVersion: notice.version, noticeSections: notice.sections,
          feeItems: { insuranceCents: price.insuranceFeeCents, additionalServicesCents: frozenFees.additionalServicesFee, storeServiceFeeCents: frozenFees.storeFee, discountCents: price.discountCents }
        }
      } as unknown as Prisma.InputJsonValue
      const paymentDeadline = new Date(Date.now() + 30 * 60 * 1000)
      const orderNo = generateOrderNo()
      const packagePaid = Math.max(price.packageFeeCents - price.discountCents, 0)
      const includedRoute = Math.min(packagePaid, routeFees.crossStoreReturnFeeCents)
      const commissionFeeItems = [
        { id: 'special_offer_package', feeType: 'rental_fee', name: '特惠套餐租赁费', amountCents: packagePaid - includedRoute },
        ...(includedRoute > 0 ? [{ id: 'cross_store_return_fee', feeType: 'cross_store_return_fee', name: '异地还车费', amountCents: includedRoute, excludeFromCommission: true }] : []),
        ...(price.insuranceFeeCents > 0 ? [{ id: 'special_offer_insurance', feeType: 'insurance_fee', name: '保险费用', amountCents: price.insuranceFeeCents, excludeFromCommission: true }] : []),
        ...frozenFees.services.map(item => ({ id: item.feeId, feeType: 'service_fee', name: item.name, amountCents: item.amountCents, excludeFromCommission: item.excludeFromCommission === true })),
        ...(frozenFees.storeFee > 0 ? [{ id: 'store_service_fee', feeType: 'store_service_fee', name: '门店服务费', amountCents: frozenFees.storeFee, excludeFromCommission: true }] : []),
      ]
      const attributionSnapshot = await resolveResourceAttribution(tx, 'vehicle', offer.vehicleId)
      const share = body.shareTicket ? await tx.shareRecord.findFirst({
        where: { id: body.shareTicket, scene: 'special_offer', businessId: offer.id, accountId: { not: attempt.accountId },
          shareTime: { gt: new Date(Date.now() - 30 * 86400_000) } },
        select: { id: true, accountId: true }
      }) : null
      if (share) await tx.shareRecord.update({ where: { id: share.id }, data: { conversionCount: { increment: 1 } } })
      const channel = share ? null : await resolveDistributionChannel(tx, body.channelCode)
      if (channel) attributionSnapshot.partners.push({ partnerId: channel.partnerId, relationRole: 'distributor', basisPoints: channel.basisPoints, config: { channelCode: channel.code, channelId: channel.id } })
      const { rentalSource, feeItems: rentalCommissionFeeItems, ...rentalCommission } = await resolveRentalCommissionAtBooking(tx, offer.vehicleId, pickupTime, commissionFeeItems)
      const order = await tx.order.create({
        data: {
          orderNo,
          ...rentalCommission,
          accountId: attempt.accountId,
          rentalNoticeVersion: notice.version,
          rentalNoticeAcceptedAt: new Date(),
          rentalNoticeAcceptedById: attempt.accountId,
          vehicleId: offer.vehicleId,
          pickupStoreId: offer.pickupStoreId,
          returnStoreId: returnStore.id,
          pickupTime,
          returnTime,
          status: 'pending',
          specialOfferId: offer.id,
          specialOfferAttemptId: body.attemptId,
          paymentDeadline,
          totalAmount: price.originalAmountCents,
          pricingSnapshot,
          vehicleCostSnapshot: await snapshotVehicleCosts(tx, offer.vehicleId, new Date()),
          actualAmount: price.totalAmountCents,
          insuranceType: price.insuranceType ?? null,
          insurancePlanName: frozenFees.dynamic?.items.find(isRentalInsuranceFee)?.name ?? null,
          additionalServices: frozenFees.rentalServices,
          serviceFee: frozenFees.additionalServicesFee,
          couponId: couponResolution?.coupon.id ?? null,
          remarks: body.remarks,
          contactName: body.contactInfo.name,
          contactPhone: body.contactInfo.phone,
          contactIdCard: body.contactInfo.idCard || null,
          contactDriverLicense: license.licenseNo,
          driverLicenseSnapshot: { name: license.name, licenseNo: license.licenseNo, carClass: license.carClass, validTo: license.validTo.toISOString(), frontAssetId: license.frontAssetId, backAssetId: license.backAssetId, verifiedAt: license.createdAt.toISOString() },
          commissionFeeSnapshot: rentalCommissionFeeItems,
          attributionSnapshot: { ...attributionSnapshot, ...(rentalSource ? { rentalSource } : {}),  ...(share ? { shareTicket: share.id, sharerAccountId: share.accountId, ...(rentalSource ? { rentalShareReward: await freezeRentalShareReward(tx, share.accountId) } : {}) } : {}) } as unknown as Prisma.InputJsonValue
        }
      })
      const consumed = await tx.driverLicenseOcrSession.deleteMany({ where: { id: license.id, accountId: attempt.accountId } })
      if (consumed.count !== 1) throw createBusinessHttpError(409, '驾驶证识别结果已用于其他订单，请重新识别')
      await tx.fileAssetReference.createMany({ data: [
        { assetId: license.frontAssetId, ownerType: 'order', ownerId: order.id, field: 'driverLicenseFront', purpose: 'driver-license', visibility: 'private' },
        { assetId: license.backAssetId, ownerType: 'order', ownerId: order.id, field: 'driverLicenseBack', purpose: 'driver-license', visibility: 'private' }
      ] })

      await tx.orderStatusLog.create({
        data: {
          orderId: order.id,
          status: 'pending',
          message: `特惠套餐订单已创建：${offer.pickupStore.city.name}→${returnStore.name}`
        }
      })

      if (couponResolution) {
        const updatedCoupon = await tx.userCoupon.updateMany({
          where: {
            accountId: attempt.accountId,
            couponId: couponResolution.coupon.id,
            status: 'available'
          },
          data: {
            status: 'used',
            usedAt: new Date(),
            orderId: order.id,
            orderNo
          }
        })

        if (updatedCoupon.count !== 1) {
          throw createBusinessHttpError(409, '优惠券不可用')
        }
      }

      await tx.vehicleLock.create({
        data: {
          vehicleId: offer.vehicleId,
          accountId: attempt.accountId,
          orderNo,
          startDate: pickupTime,
          endDate: returnTime,
          expiresAt: paymentDeadline
        }
      })

      return order
    })

    return success(
      {
        orderId: createdOrder.id,
        orderNo: createdOrder.orderNo,
        status: 'pending',
        amount: toAmountPayload(price),
        ...(couponResolution ? { coupon: toCouponPayload(couponResolution.coupon, couponResolution.discountCents) } : {}),
        pickupStoreId: offer.pickupStoreId,
        returnStoreId: returnStore.id,
        pickupTime: pickupTime.toISOString(),
        returnTime: returnTime.toISOString(),
        expireTime: createdOrder.paymentDeadline!.toISOString(),
        paymentDeadline: createdOrder.paymentDeadline!.toISOString()
      },
      '订单创建成功'
    )
  }
}
