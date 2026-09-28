import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

const read = (file: string) => fs.readFileSync(path.resolve(import.meta.dirname, '..', file), 'utf8')

describe('统一增值费用中心入口治理', () => {
  it('removes dispersed customer-fee editors and keeps migration links', () => {
    const system = read('src/modules/system/pages/SystemSettingsPage.vue')
    const tour = read('src/modules/tour/pages/TourResourcesPage.vue')
    const store = read('src/modules/stores/pages/StoreListPage.vue')
    const campsite = read('src/modules/campsite/pages/CampsiteResourcesPage.vue')
    const specialOffers = read('src/modules/special-offers/pages/AdminSpecialOffersPage.vue')
    const hosting = read('src/modules/hosting/pages/HostingSelfUseReviewPage.vue')

    expect(system).not.toContain('label="门店费用"')
    expect(system).not.toContain('appendServiceFeeRule')
    expect(tour).toContain("router.push('/value-fees')")
    expect(tour).not.toContain('addFeeItem')
    expect(store).toContain("/value-fees")
    expect(campsite).toContain("router.push('/value-fees')")
    expect(specialOffers).toContain("router.push('/value-fees')")
    expect(hosting).toContain("router.push('/value-fees')")
  })
})
