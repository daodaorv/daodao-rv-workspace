import type { Prisma, PrismaClient, Store } from '@prisma/client'
import { z } from 'zod'
import { createBusinessHttpError } from '../lib/http-error.js'
import { resolveRentalBaseFees } from './rental-base-fees.js'
import { getSystemSettingPayload } from './system-settings-service.js'
import { loadActiveRentalPriceRules, quoteRentalPickupRange, quoteVehicleRental } from './vehicle-rental-pricing-service.js'

const line = (max: number) => z.string().trim().min(1).max(max).refine(value =>
  !/[{}]/.test(value.replace(/\{(租期天数|取车门店|还车门店|套餐价)\}/g, '')), '包含未知模板变量')
export const templateSchema = z.object({
  version: z.number().int().positive(),
  announcement: line(500),
  packageIncludes: z.array(z.object({ name: line(60), description: line(300) })).min(1).max(20),
  bookingNotices: z.array(line(300)).min(1).max(20),
  turnaroundMinutes: z.number().int().min(1).max(10080).nullable()
}).strict()
export type OfferTemplate = z.infer<typeof templateSchema>
export async function currentTemplate(db: Prisma.TransactionClient): Promise<OfferTemplate> {
  const row = await db.specialOfferTemplate.findFirst({ orderBy: { version: 'desc' } })
  if (!row) throw createBusinessHttpError(409, '请先发布特惠套餐通用模板')
  return templateSchema.strip().parse(row)
}
export function renderTerms(template: OfferTemplate, offer: { rentalDays: number; packagePriceCents: number; pickupStore: { name: string }; returnStores: { store: { name: string } }[] }, selected?: string) {
  const values: Record<string, string> = {
    租期天数: String(offer.rentalDays), 套餐价: String(offer.packagePriceCents / 100),
    取车门店: offer.pickupStore.name, 还车门店: selected ?? offer.returnStores.map(row => row.store.name).join('、')
  }
  const render = (text: string) => text.replace(/\{([^{}]+)\}/g, (_, key: string) => values[key]!)
  return {
    templateVersion: template.version, announcement: render(template.announcement),
    packageIncludes: template.packageIncludes.map(item => ({ name: render(item.name), description: render(item.description) })),
    bookingNotices: template.bookingNotices.map(render)
  }
}

async function loadOrdinaryRentalPricingBasis(db: Prisma.TransactionClient, vehicleId: string, pickupStoreId: string) {
  const [vehicle, store] = await Promise.all([
    db.vehicle.findUnique({ where: { id: vehicleId }, include: { brandModelProfile: true } }),
    db.store.findUnique({ where: { id: pickupStoreId }, include: { city: true } })
  ])
  if (!vehicle) throw createBusinessHttpError(404, '车辆不存在')
  if (!store) throw createBusinessHttpError(404, '取车门店不存在')
  const profile = vehicle.brandModelProfile
  if (!profile || profile.status !== 'active' || !Array.isArray(vehicle.businessForms) || !vehicle.businessForms.includes('rental')) {
    throw createBusinessHttpError(409, '请先维护车辆租赁运营和品牌型号价格')
  }
  const rules = (await loadActiveRentalPriceRules(db)).filter(rule => rule.kind === 'time_factor' || rule.vehicleId === vehicleId || rule.cityId === store.cityId || rule.storeId === store.id)
  return { vehicleId, brandModelProfileId: profile.id, cityId: store.cityId, storeId: store.id, cityName: store.city.name, basePriceCents: profile.rentalBasePriceCents, rules }
}

export async function ordinaryRental(db: Prisma.TransactionClient, vehicleId: string, pickupStoreId: string, pickupTime: Date, returnTime: Date) {
  const ordinaryPricingBasis = await loadOrdinaryRentalPricingBasis(db, vehicleId, pickupStoreId)
  return { ordinaryPricingBasis, ordinaryQuote: quoteVehicleRental({ ...ordinaryPricingBasis, pickupTime, returnTime }) }
}

export async function estimateSpecialOfferOriginalPrice(db: Prisma.TransactionClient, input: {
  vehicleId: string; pickupStoreId: string; availableStartDate: string; availableEndDate: string; rentalDays: number
}) {
  const pricingBasis = await loadOrdinaryRentalPricingBasis(db, input.vehicleId, input.pickupStoreId)
  return quoteRentalPickupRange({ ...input, ...pricingBasis })
}

export async function specialOfferRouteBasis(db: Prisma.TransactionClient, pickupStore: Store, returnStore: Store) {
  const crossCity = pickupStore.cityId !== returnStore.cityId
  const setting = crossCity ? await getSystemSettingPayload(db, 'store_fee') : null
  const config = setting?.config as { perKmFeeCents?: number } | undefined
  return {
    pickup: [pickupStore.id, pickupStore.cityId, pickupStore.latitude, pickupStore.longitude, pickupStore.rentalServiceFeeCents],
    return: [returnStore.id, returnStore.cityId, returnStore.latitude, returnStore.longitude, returnStore.supportsCrossStoreReturn],
    perKmFeeCents: crossCity ? Math.max(0, Number(config?.perKmFeeCents || 0)) : 0
  }
}

export async function routeTerms(db: PrismaClient, pickupStore: Store, returnStore: Store) {
  try {
    const basis = await specialOfferRouteBasis(db, pickupStore, returnStore)
    const fees = await resolveRentalBaseFees(db, { pickupStore, returnStore, isDifferentLocation: pickupStore.id !== returnStore.id })
    if (fees.crossStoreReturnCharge && fees.crossStoreReturnCharge.perKmFeeCents !== basis.perKmFeeCents) {
      throw createBusinessHttpError(409, '异地还车计费配置已变化，请重新计算报价')
    }
    return { ...fees, basis }
  } catch (error) {
    const message = error instanceof Error && /^(目标门店|门店定位|系统未配置|异地还车计费)/.test(error.message) ? error.message : '无法取得路线距离，请检查门店定位和地图配置'
    throw createBusinessHttpError(409, returnStore.name + '：' + message)
  }
}
