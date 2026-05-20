import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { menuItems } from '@/layouts/app-shell-navigation'
import { routes } from '@/router/routes'

const appShellSource = fs.readFileSync(
  path.resolve(import.meta.dirname, '../src/layouts/AppShell.vue'),
  'utf8'
)

describe('admin share invite navigation', () => {
  it('registers the marketing share invite route with protected metadata', () => {
    const childRoutes = routes.flatMap((route) => route.children ?? [])

    expect(childRoutes).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          name: 'admin-share-invite',
          path: 'marketing/share-invite',
          meta: expect.objectContaining({
            requiresAuth: true,
            moduleCode: 'marketing',
            actionCode: 'marketing.share_invite.manage',
            dataScopeType: 'platform'
          })
        })
      ])
    )
  })

  it('exposes the marketing share invite route in the sidebar and title map', () => {
    expect(menuItems).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          to: '/marketing/share-invite'
        })
      ])
    )
    expect(appShellSource).toContain("'admin-share-invite'")
  })
})
