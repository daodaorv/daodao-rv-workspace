import { fetchOfferOptions } from '@/api/special-offers'
import type { OfferOptionByKind, OfferOptionsFilter } from '@/api/types/special-offers'

export async function loadOfferOptions<T extends OfferOptionsFilter>(filter: T) {
  const items: OfferOptionByKind[T['kind']][] = []
  let page = 1
  let totalPages = 1
  do {
    const result = await fetchOfferOptions<T>({ ...filter, page, pageSize: 50 })
    items.push(...result.items)
    totalPages = result.pagination.pages
    page += 1
  } while (page <= totalPages)
  return items
}
