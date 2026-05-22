import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const currentDir = dirname(fileURLToPath(import.meta.url))
const repoRoot = resolve(currentDir, '..', '..')
const seedSource = readFileSync(resolve(repoRoot, 'backend/prisma/manual-verification-seed.ts'), 'utf8')
const acceptanceDoc = readFileSync(resolve(repoRoot, 'docs/测试数据初始化与验收清单.md'), 'utf8')

function extractStatusForOrderNo(source: string, orderNo: string) {
  const orderIndex = source.indexOf(`orderNo: '${orderNo}'`)
  expect(orderIndex, `${orderNo} should exist`).toBeGreaterThanOrEqual(0)
  const block = source.slice(orderIndex, orderIndex + 900)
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
      expect(extractStatusForOrderNo(seedSource, orderNo)).toBe(status)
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
      expect(extractStatusForOrderNo(seedSource, orderNo)).toBe(status)
      expect(acceptanceDoc).toContain(`| \`${orderNo}\` | 旅游订单 | \`${status}\` |`)
    }

    expect(acceptanceDoc).not.toContain('| `TEST-TOUR-ORDER-001` | 旅游订单 | `success` |')
  })
})
