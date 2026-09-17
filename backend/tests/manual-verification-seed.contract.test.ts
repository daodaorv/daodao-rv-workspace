import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const currentDir = dirname(fileURLToPath(import.meta.url))
const repoRoot = resolve(currentDir, '..', '..')
const seedSource = readFileSync(resolve(repoRoot, 'backend/prisma/manual-verification-seed.ts'), 'utf8')
const acceptanceDoc = readFileSync(resolve(repoRoot, 'docs/测试数据初始化与验收清单.md'), 'utf8')

function extractSection(source: string, sectionStart: string, sectionEnd: string) {
  const startIndex = source.indexOf(sectionStart)
  const endIndex = source.indexOf(sectionEnd, startIndex)
  expect(startIndex, `${sectionStart} should exist`).toBeGreaterThanOrEqual(0)
  expect(endIndex, `${sectionEnd} should exist`).toBeGreaterThan(startIndex)
  return source.slice(startIndex, endIndex)
}

const campsiteBookingSection = extractSection(seedSource, 'const campsiteBookings = [', 'const campsitePayments = [')
const tourBookingSection = extractSection(seedSource, 'const tourBookings = [', 'const tourPayments = [')
const rentalOrderSection = extractSection(seedSource, 'const orderRecords = [', 'for (const record of orderRecords)')

function extractStatusForOrderNo(source: string, orderNo: string) {
  const orderIndex = source.indexOf(`orderNo: '${orderNo}'`)
  expect(orderIndex, `${orderNo} should exist`).toBeGreaterThanOrEqual(0)
  const block = source.slice(orderIndex, source.indexOf('\n    },', orderIndex))
  const statusMatch = block.match(/status:\s*'([^']+)'/)
  expect(statusMatch?.[1], `${orderNo} should have an inline status`).toBeTruthy()
  return statusMatch?.[1] ?? ''
}

describe('manual verification seed contract', () => {
  it('uses current campsite lifecycle statuses for manual acceptance orders', () => {
    const expected = new Map([
      ['TEST-CAMP-ORDER-001', 'paid'],
      ['TEST-CAMP-ORDER-002', 'pending_payment'],
      ['TEST-CAMP-ORDER-003', 'confirmed'],
      ['TEST-CAMP-ORDER-004', 'checked_in'],
      ['TEST-CAMP-ORDER-005', 'checked_out'],
      ['TEST-CAMP-ORDER-006', 'completed']
    ])

    for (const [orderNo, status] of expected) {
      expect(extractStatusForOrderNo(campsiteBookingSection, orderNo)).toBe(status)
      expect(acceptanceDoc).toContain(`| \`${orderNo}\` | 营地订单 | \`${status}\` |`)
    }

    expect(acceptanceDoc).not.toContain('| `TEST-CAMP-ORDER-001` | 营地订单 | `success` |')
  })

  it('uses current tour lifecycle statuses for manual acceptance orders', () => {
    const expected = new Map([
      ['TEST-TOUR-ORDER-001', 'paid'],
      ['TEST-TOUR-ORDER-002', 'pending_payment'],
      ['TEST-TOUR-ORDER-003', 'cancelled'],
      ['TEST-TOUR-ORDER-004', 'confirmed'],
      ['TEST-TOUR-ORDER-005', 'departed'],
      ['TEST-TOUR-ORDER-006', 'completed']
    ])

    for (const [orderNo, status] of expected) {
      expect(extractStatusForOrderNo(tourBookingSection, orderNo)).toBe(status)
      expect(acceptanceDoc).toContain(`| \`${orderNo}\` | 旅游订单 | \`${status}\` |`)
    }

    expect(acceptanceDoc).not.toContain('| `TEST-TOUR-ORDER-001` | 旅游订单 | `success` |')
  })

  it('keeps campsite and tour acceptance extras displayable for admin verification', () => {
    expect(seedSource).toContain("insurancePlanId: 'test-campsite-basic'")
    expect(seedSource).toContain("insurancePlanName: '测试营地基础险'")
    expect(seedSource).toContain("id: 'bbq', name: '营地BBQ套餐'")
    expect(seedSource).toContain("insurancePlanId: 'test-tour-basic'")
    expect(seedSource).toContain("insurancePlanName: '测试旅游基础险'")
    expect(seedSource).toContain("id: 'equipment_pack', name: '随车装备包'")

    expect(seedSource).not.toContain("code: 'bbq'")
    expect(seedSource).not.toContain("code: 'airport_pickup'")
    expect(seedSource).not.toContain("id: 'airport_pickup'")
  })

  it('keeps rental acceptance extras displayable for order verification', () => {
    expect(rentalOrderSection).toContain("orderNo: 'TEST-ORDER-001'")
    expect(rentalOrderSection).toContain("insuranceType: 'basic'")
    expect(rentalOrderSection).toContain("insurancePlanName: '测试租赁基础险'")
    expect(rentalOrderSection).toContain("id: 'gps_navigation'")
    expect(rentalOrderSection).toContain("name: 'GPS导航'")
    expect(rentalOrderSection).toContain('serviceFee: 6_000')

    expect(acceptanceDoc).toContain(
      '`TEST-ORDER-001` 带 `basic / 测试租赁基础险` 和 `gps_navigation / GPS导航`'
    )
  })
})
