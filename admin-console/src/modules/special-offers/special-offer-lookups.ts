import { fetchAdminStores } from '@/api/store'
import { fetchAdminVehicles } from '@/api/vehicles'
import type { PaginationPayload } from '@/api/types/shared'

async function loadAllPages<T, P extends { pagination: PaginationPayload }>(
  fetchPage: (query: { page: number; pageSize: number }) => Promise<P>,
  items: (payload: P) => T[]
): Promise<T[]> {
  const result: T[] = []
  let page = 1
  let pages = 1
  do {
    const payload = await fetchPage({ page, pageSize: 50 })
    result.push(...items(payload))
    pages = payload.pagination.pages
    page += 1
  } while (page <= pages)
  return result
}

export async function loadSpecialOfferLookups() {
  const [vehicles, stores] = await Promise.all([
    loadAllPages(fetchAdminVehicles, payload => payload.vehicles),
    loadAllPages(fetchAdminStores, payload => payload.stores)
  ])
  return { vehicles, stores }
}
