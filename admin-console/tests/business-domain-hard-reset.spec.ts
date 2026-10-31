import { describe, expect, it } from 'vitest'
import { menuItems } from '../src/layouts/app-shell-navigation'
import { routes } from '../src/router/routes'

function routePaths(value: unknown): string[] {
  if (!Array.isArray(value)) return []
  return value.flatMap(item => {
    if (!item || typeof item !== 'object') return []
    const record = item as { path?: unknown; children?: unknown }
    return [
      ...(typeof record.path === 'string' ? [record.path] : []),
      ...routePaths(record.children)
    ]
  })
}

describe('business domain hard reset boundaries', () => {
  it('does not expose supplier, partner, commission, or crowdfunding admin entries', () => {
    const menuText = JSON.stringify(menuItems)
    const paths = routePaths(routes).join('|')

    expect(menuText).not.toMatch(/供应商|合作方|分润|众筹|partner|commission|crowdfunding/i)
    expect(paths).not.toMatch(/partner|commission|crowdfunding|cooperation/i)
  })
})
