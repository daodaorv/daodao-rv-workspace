import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { runInNewContext } from 'node:vm'
import { describe, expect, it } from 'vitest'

const source = readFileSync(resolve(process.cwd(), 'scripts/real-api-smoke.mjs'), 'utf8')
const start = source.indexOf('async function fetchOwnerCarVerificationVehicle(')
const end = source.indexOf('\nasync function ', start + 1)

function loadSelector(requestJson: (url: string) => Promise<unknown>) {
  expect(start).toBeGreaterThanOrEqual(0)
  const body = source.slice(start, end < 0 ? undefined : end)
  return runInNewContext(`(${body})`, { requestJson, URLSearchParams }) as (
    baseUrl: string,
    headers: object,
    application: { storeId: string; applicant: { id: string } }
  ) => Promise<{ vehicleId: string; licensePlate: string }>
}

describe('PC 托管核验 smoke 车辆选择', () => {
  it('分页查找同门店托管车，跳过退役、无牌及其他车主已绑定车辆', async () => {
    const urls: string[] = []
    const selector = loadSelector(async (url) => {
      urls.push(url)
      const page = Number(new URL(url).searchParams.get('page'))
      return {
        data: page === 1
          ? { vehicles: [
            { id: 'retired', storeId: 'store-a', businessForms: ['hosting'], status: 'retired', licensePlate: '浙A1', hostingBindings: [] },
            { id: 'bound', storeId: 'store-a', businessForms: ['hosting'], status: 'available', licensePlate: '浙A2', hostingBindings: [{ status: 'active', accountId: 'another-owner' }] }
          ], pagination: { total: 100 } }
          : { vehicles: [
            { id: 'no-plate', storeId: 'store-a', businessForms: ['hosting'], status: 'available', licensePlate: null, hostingBindings: [] },
            { id: 'eligible', storeId: 'store-a', businessForms: ['hosting'], status: 'offline', licensePlate: '浙A4', hostingBindings: [{ status: 'active', accountId: 'owner-a' }] }
          ], pagination: { total: 100 } }
      }
    })

    expect(await selector('http://localhost/api', {}, { storeId: 'store-a', applicant: { id: 'owner-a' } })).toEqual({ vehicleId: 'eligible', licensePlate: '浙A4' })
    expect(urls).toHaveLength(2)
    expect(urls.every(url => url.includes('/admin/v1/vehicles?') && url.includes('storeId=store-a') && url.includes('businessForm=hosting'))).toBe(true)
  })
})
