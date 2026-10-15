import { createHttpError } from '../routes/admin-helpers.js'

export type FixedServicePackageSnapshot = {
  id: string
  version: number
  name: string
  fixedAmountCents: number
  items: Array<{ code: string; name: string; required?: boolean }>
}

export function validateFixedServicePackage(input: {
  serviceCode: string
  executorAmountCents: number
  packageSnapshot: FixedServicePackageSnapshot | null | undefined
}) {
  if (input.serviceCode !== 'cleaning') return input.packageSnapshot ?? null
  const snapshot = input.packageSnapshot
  if (!snapshot || !snapshot.id || !Number.isInteger(snapshot.version) || !snapshot.name || !Number.isInteger(snapshot.fixedAmountCents) || !Array.isArray(snapshot.items) || snapshot.items.length === 0) {
    throw createHttpError(400, '整备任务必须选择有效的固定整备套餐')
  }
  if (snapshot.fixedAmountCents !== input.executorAmountCents) {
    throw createHttpError(400, '整备任务必须使用套餐固定执行价')
  }
  return {
    id: snapshot.id,
    version: snapshot.version,
    name: snapshot.name,
    fixedAmountCents: snapshot.fixedAmountCents,
    items: snapshot.items.map(item => ({ code: item.code, name: item.name, required: item.required === true })),
  }
}
