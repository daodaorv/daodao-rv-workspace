import { loadVehicleRentalQuote } from '../../services/vehicle-rental-pricing-service.js'
import { snapshotVehicleCosts } from '../../services/vehicle-cost-service.js'
import { customAlphabet } from 'nanoid'
import type { Coupon, Prisma } from '@prisma/client'
import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { prisma } from '../../lib/prisma.js'
import { success } from '../../lib/response.js'
import { requireDriverLicenseOcr } from '../../services/driver-license-ocr.js'
import { getCouponAvailability } from '../../services/coupon-service.js'
import {
  addDays,
  buildSpecialOfferBreakdown,
  buildSpecialOfferRemark,
  calculateSpecialOfferPrice,
  findPublicSpecialOfferById,
  getDateString,
  getPublicSpecialOfferAvailability,
  getPublicSpecialOfferDetail,
  isSpecialOfferWithinRange,
  listPublicSpecialOffers,
  normalizeInsuranceType,
  parsePickupDateTime
} from '../../services/special-offer-service.js'
import { findActiveValueFeeByCode } from '../../services/value-fee-service.js'
import { buildRentalValueFeeCharge, type RentalValueFeeCharge } from '../../services/rental-value-fee-pricing.js'
import { createBusinessHttpError } from '../../lib/http-error.js'
import { centsToYuan } from '../../services/wallet-service.js'
import { resolveResourceAttribution } from '../../services/cooperation-attribution-service.js'
import { resolveDistributionChannel } from '../../services/distribution-channel-service.js'
import { listCustomerValueFeeOptions, quoteCustomerValueFees, type CustomerFeeSelection } from '../../services/customer-value-fee-service.js'
import { buildRentalGuaranteeSnapshot, resolveRentalGuaranteeConfig } from '../../services/rental-guarantee-service.js'

const orderNoAlphabet = customAlphabet('0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ', 6)

const listSpecialOffersQuerySchema = z.object({
  route: z.string().trim().optional(),
  priceRange: z.string().trim().optional(),
  sortBy: z.string().trim().optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20)
})

const availabilityQuerySchema = z.object({
  pickupDate: z.string().trim().min(1)
})

const calculatePriceSchema = z.object({
  offerId: z.string().trim().min(1),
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

const createSpecialOfferOrderSchema = z.object({
  rentalNoticeVersion: z.string().trim().min(1).max(40),
  rentalNoticeAccepted: z.literal(true),
  offerId: z.string().trim().min(1),
  pickupDate: z.string().trim().min(1),
  pickupTime: z.string().trim().optional(),
  insuranceType: z.string().trim().optional(),
  selectedServices: z.array(z.string().trim().min(1)).max(10).optional(),
  feeSelections: z.array(z.object({ feeId: z.string().min(1), version: z.coerce.number().int().min(1), quantity: z.coerce.number().int().min(1).max(100).optional() })).max(50).optional(),
  quoteVersion: z.string().trim().length(64).optional(),
  couponCode: z.string().trim().optional(),
  channelCode: z.string().trim().optional(),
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
    const payload = await getPublicSpecialOfferAvailability(prisma, params.id, query.pickupDate)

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

    const pickupTime = parsePickupDateTime(body.pickupDate, body.pickupTime)
    if (!pickupTime) {
      return reply.status(400).send({ code: 400, message: '取车时间无效', data: null })
    }

    if (!isSpecialOfferWithinRange(offer, pickupTime)) {
      return reply.status(400).send({ code: 400, message: '取车日期不在套餐范围内', data: null })
    }

    const availability = await getPublicSpecialOfferAvailability(prisma, offer.id, getDateString(pickupTime))
    if (!availability?.available) {
      return reply.status(409).send({ code: 409, message: availability?.message ?? '该日期已无可用名额', data: null })
    }

    let dynamicFeeQuote: Awaited<ReturnType<typeof resolveSpecialOfferCustomerFees>> | undefined
    let insuranceCharge: RentalValueFeeCharge | undefined
    try {
      if (body.feeSelections) dynamicFeeQuote = await resolveSpecialOfferCustomerFees(prisma, body.feeSelections, offer)
      const selectedInsurance = dynamicFeeQuote?.items.find(item => item.feeType.toLowerCase().includes('insurance'))
      insuranceCharge = selectedInsurance ? { feeId: selectedInsurance.feeId, code: selectedInsurance.code, version: selectedInsurance.version, pricingUnit: selectedInsurance.pricingUnit, priceCents: selectedInsurance.priceCents, maxDays: selectedInsurance.maxDays, rentalDays: offer.rentalDays, billableDays: selectedInsurance.pricingUnit === 'per_day' ? Math.min(offer.rentalDays, selectedInsurance.maxDays ?? offer.rentalDays) : null, quantity: selectedInsurance.quantity, amountCents: selectedInsurance.amountCents } : await resolveSpecialOfferInsuranceRate(body.insuranceType, offer.rentalDays)
      if (body.quoteVersion && body.quoteVersion !== dynamicFeeQuote?.quoteVersion) return reply.status(409).send({ code: 409, message: '费用配置已变化，请重新确认报价', data: null })
    } catch (error) {
      return reply.status(400).send({ code: 400, message: error instanceof Error ? error.message : '保险费用未配置', data: null })
    }
    const basePrice = calculateSpecialOfferPrice(offer, dynamicFeeQuote ? (insuranceCharge ? 'basic' : undefined) : body.insuranceType, 0, insuranceCharge?.priceCents, insuranceCharge?.amountCents)
    const couponResolution = await resolveSpecialOfferCoupon(request.user.sub, body.couponCode, basePrice.originalAmountCents)
    if (couponResolution && 'error' in couponResolution) {
      return reply.status(400).send({ code: 400, message: couponResolution.error, data: null })
    }

    const price = calculateSpecialOfferPrice(offer, dynamicFeeQuote ? (insuranceCharge ? 'basic' : undefined) : body.insuranceType, couponResolution?.discountCents ?? 0, insuranceCharge?.priceCents, insuranceCharge?.amountCents)

    return success({
      ...toAmountPayload(price),
      breakdown: buildSpecialOfferBreakdown(offer, price.insuranceFeeCents, price.serviceFeeCents, price.discountCents),
      rentalDays: offer.rentalDays,
      returnTime: addDays(pickupTime, offer.rentalDays).toISOString(),
      ...(couponResolution ? { coupon: toCouponPayload(couponResolution.coupon, couponResolution.discountCents) } : {})
      ,valueFees: dynamicFeeQuote?.items ?? [], quoteVersion: dynamicFeeQuote?.quoteVersion ?? null,
      vehicleDepositAmount: centsToYuan(guaranteeConfig.vehicleDepositCents),
      violationDepositAmount: centsToYuan(guaranteeConfig.violationDepositCents)
    })
  })

  app.post('/v1/special-offers/orders', { preHandler: [app.authenticate] }, async (request, reply) => {
    const body = createSpecialOfferOrderSchema.parse(request.body)
    const notice = await prisma.rentalRuleDocument.findUnique({ where: { productType: 'special-offer' }, select: { version: true, sections: true } })
    if (!notice?.version.trim() || !Array.isArray(notice.sections) || notice.sections.length === 0) {
      return reply.status(409).send({ code: 409, message: '租车须知暂不可用，请稍后重试', data: null })
    }
    if (body.rentalNoticeVersion !== notice.version) {
      return reply.status(409).send({ code: 409, message: '租车须知版本已更新，请重新阅读并确认', data: null })
    }

    const offer = await findPublicSpecialOfferById(prisma, body.offerId)

    if (!offer) {
      return reply.status(404).send({ code: 404, message: '特惠套餐不存在', data: null })
    }

    const pickupTime = parsePickupDateTime(body.pickupDate, body.pickupTime)
    if (!pickupTime) {
      return reply.status(400).send({ code: 400, message: '取车时间无效', data: null })
    }

    if (!isSpecialOfferWithinRange(offer, pickupTime)) {
      return reply.status(400).send({ code: 400, message: '取车日期不在套餐范围内', data: null })
    }

    const availability = await getPublicSpecialOfferAvailability(prisma, offer.id, getDateString(pickupTime))
    if (!availability?.available) {
      return reply.status(409).send({ code: 409, message: availability?.message ?? '该日期已无可用名额', data: null })
    }

    const returnTime = addDays(pickupTime, offer.rentalDays)
    const vehicleForLicense = await prisma.vehicle.findUnique({ where: { id: offer.vehicleId }, include: { brandModelProfile: true } })
    if (!vehicleForLicense) return reply.status(404).send({ code: 404, message: '车辆不存在', data: null })
    const license = await requireDriverLicenseOcr(prisma, { accountId: request.user.sub, ocrToken: body.contactInfo.ocrToken, renterName: body.contactInfo.name, returnTime, parameters: vehicleForLicense.parameters ?? vehicleForLicense.brandModelProfile?.parameters })
    let dynamicFeeQuote: Awaited<ReturnType<typeof resolveSpecialOfferCustomerFees>> | undefined
    let insuranceCharge: RentalValueFeeCharge | undefined
    try {
      if (body.feeSelections) dynamicFeeQuote = await resolveSpecialOfferCustomerFees(prisma, body.feeSelections, offer)
      const selectedInsurance = dynamicFeeQuote?.items.find(item => item.feeType.toLowerCase().includes('insurance'))
      insuranceCharge = selectedInsurance ? { feeId: selectedInsurance.feeId, code: selectedInsurance.code, version: selectedInsurance.version, pricingUnit: selectedInsurance.pricingUnit, priceCents: selectedInsurance.priceCents, maxDays: selectedInsurance.maxDays, rentalDays: offer.rentalDays, billableDays: selectedInsurance.pricingUnit === 'per_day' ? Math.min(offer.rentalDays, selectedInsurance.maxDays ?? offer.rentalDays) : null, quantity: selectedInsurance.quantity, amountCents: selectedInsurance.amountCents } : await resolveSpecialOfferInsuranceRate(body.insuranceType, offer.rentalDays)
    } catch (error) {
      return reply.status(400).send({ code: 400, message: error instanceof Error ? error.message : '保险费用未配置', data: null })
    }
    const basePrice = calculateSpecialOfferPrice(offer, dynamicFeeQuote ? (insuranceCharge ? 'basic' : undefined) : body.insuranceType, 0, insuranceCharge?.priceCents, insuranceCharge?.amountCents)
    const couponResolution = await resolveSpecialOfferCoupon(request.user.sub, body.couponCode, basePrice.originalAmountCents)
    if (couponResolution && 'error' in couponResolution) {
      return reply.status(400).send({ code: 400, message: couponResolution.error, data: null })
    }

    const price = calculateSpecialOfferPrice(offer, dynamicFeeQuote ? (insuranceCharge ? 'basic' : undefined) : body.insuranceType, couponResolution?.discountCents ?? 0, insuranceCharge?.priceCents, insuranceCharge?.amountCents)
    const guaranteeConfig = await resolveRentalGuaranteeConfig(prisma)

    const createdOrder = await prisma.$transaction(async (tx) => {
      const frozenDynamic = body.feeSelections ? await resolveSpecialOfferCustomerFees(tx, body.feeSelections, offer) : undefined
      const frozenInsurance = frozenDynamic?.items.find(item => item.feeType.toLowerCase().includes('insurance')) ?? await resolveSpecialOfferInsuranceRate(body.insuranceType, offer.rentalDays, tx)
      if (body.feeSelections ? frozenDynamic?.quoteVersion !== dynamicFeeQuote?.quoteVersion : JSON.stringify(frozenInsurance) !== JSON.stringify(insuranceCharge)) throw createBusinessHttpError(409, '保险费用规则已变化，请重新确认报价')
      const rentalPricing = await loadVehicleRentalQuote(tx, { vehicleId: offer.vehicleId, pickupTime, returnTime })
      const frozenGuaranteeConfig = await resolveRentalGuaranteeConfig(tx)
      if (frozenGuaranteeConfig.vehicleDepositCents !== guaranteeConfig.vehicleDepositCents || frozenGuaranteeConfig.violationDepositCents !== guaranteeConfig.violationDepositCents) throw createBusinessHttpError(409, '保证金配置已变化，请重新确认报价')
      const pricingSnapshot = { ...rentalPricing, guarantees: buildRentalGuaranteeSnapshot(frozenGuaranteeConfig), valueFees: frozenDynamic?.items ?? { insurance: insuranceCharge ?? null }, quoteVersion: frozenDynamic?.quoteVersion ?? body.quoteVersion ?? null }
      const orderNo = generateOrderNo()
      const commissionFeeItems = [
        { id: 'special_offer_package', feeType: 'rental_fee', name: '特惠套餐费用', amountCents: price.packageFeeCents - price.discountCents },
        ...(price.insuranceFeeCents > 0 ? [{ id: 'special_offer_insurance', feeType: 'insurance_fee', name: '保险费用', amountCents: price.insuranceFeeCents }] : []),
        ...(price.serviceFeeCents > 0 ? [{ id: 'special_offer_service', feeType: 'service_fee', name: '附加服务', amountCents: price.serviceFeeCents }] : []),
      ]
      const attributionSnapshot = await resolveResourceAttribution(tx, 'vehicle', offer.vehicleId)
      const channel = await resolveDistributionChannel(tx, body.channelCode)
      if (channel) attributionSnapshot.partners.push({ partnerId: channel.partnerId, relationRole: 'distributor', basisPoints: channel.basisPoints, config: { channelCode: channel.code, channelId: channel.id } })
      const order = await tx.order.create({
        data: {
          orderNo,
          accountId: request.user.sub,
          rentalNoticeVersion: notice.version,
          rentalNoticeAcceptedAt: new Date(),
          rentalNoticeAcceptedById: request.user.sub,
          vehicleId: offer.vehicleId,
          pickupStoreId: offer.pickupStoreId,
          returnStoreId: offer.returnStoreId,
          pickupTime,
          returnTime,
          status: 'pending',
          totalAmount: price.originalAmountCents,
          pricingSnapshot,
          vehicleCostSnapshot: await snapshotVehicleCosts(tx, offer.vehicleId, new Date()),
          actualAmount: price.totalAmountCents,
          insuranceType: price.insuranceType ?? null,
          couponId: couponResolution?.coupon.id ?? null,
          remarks: buildSpecialOfferRemark(body.offerId, body.remarks),
          contactName: body.contactInfo.name,
          contactPhone: body.contactInfo.phone,
          contactIdCard: body.contactInfo.idCard || null,
          contactDriverLicense: license.licenseNo,
          driverLicenseSnapshot: { name: license.name, licenseNo: license.licenseNo, carClass: license.carClass, validTo: license.validTo.toISOString(), frontAssetId: license.frontAssetId, backAssetId: license.backAssetId, verifiedAt: license.createdAt.toISOString() },
          commissionFeeSnapshot: commissionFeeItems,
          attributionSnapshot: attributionSnapshot as unknown as Prisma.InputJsonValue
        }
      })
      const consumed = await tx.driverLicenseOcrSession.deleteMany({ where: { id: license.id, accountId: request.user.sub } })
      if (consumed.count !== 1) throw createBusinessHttpError(409, '驾驶证识别结果已用于其他订单，请重新识别')
      await tx.fileAssetReference.createMany({ data: [
        { assetId: license.frontAssetId, ownerType: 'order', ownerId: order.id, field: 'driverLicenseFront', purpose: 'driver-license', visibility: 'private' },
        { assetId: license.backAssetId, ownerType: 'order', ownerId: order.id, field: 'driverLicenseBack', purpose: 'driver-license', visibility: 'private' }
      ] })

      await tx.orderStatusLog.create({
        data: {
          orderId: order.id,
          status: 'pending',
          message: `特惠套餐订单已创建：${offer.routeFrom}→${offer.routeTo}`
        }
      })

      if (couponResolution) {
        const updatedCoupon = await tx.userCoupon.updateMany({
          where: {
            accountId: request.user.sub,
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
          throw new Error('优惠券不可用')
        }
      }

      await tx.vehicleLock.create({
        data: {
          vehicleId: offer.vehicleId,
          accountId: request.user.sub,
          orderNo,
          startDate: pickupTime,
          endDate: returnTime,
          expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000)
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
        returnStoreId: offer.returnStoreId,
        pickupTime: pickupTime.toISOString(),
        returnTime: returnTime.toISOString(),
        expireTime: new Date(Date.now() + 15 * 60 * 1000).toISOString()
      },
      '订单创建成功'
    )
  })
}
