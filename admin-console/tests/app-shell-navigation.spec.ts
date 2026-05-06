import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

const appShellSource = fs.readFileSync(
  path.resolve(import.meta.dirname, '../src/layouts/AppShell.vue'),
  'utf8'
)

describe('app shell navigation', () => {
  it('exposes the crowdfunding project review entry in the sidebar', () => {
    expect(appShellSource).toContain("to: '/crowdfunding/projects'")
  })

  it('exposes the campsite bookings entry in the sidebar', () => {
    expect(appShellSource).toContain("to: '/campsite/bookings'")
  })

  it('exposes the campsite resources entry in the sidebar', () => {
    expect(appShellSource).toContain("to: '/campsite/resources'")
  })

  it('exposes the tour resources entry in the sidebar', () => {
    expect(appShellSource).toContain("to: '/tour/resources'")
  })

  it('maps the crowdfunding route to a page title', () => {
    expect(appShellSource).toContain("'crowdfunding-projects'")
  })

  it('maps the campsite bookings route to a page title', () => {
    expect(appShellSource).toContain("'campsite-bookings'")
  })

  it('maps the campsite resources route to a page title', () => {
    expect(appShellSource).toContain("'campsite-resources'")
  })

  it('maps the tour resources route to a page title', () => {
    expect(appShellSource).toContain("'tour-resources'")
  })

  it('exposes the owner-car hosting review entry in the sidebar', () => {
    expect(appShellSource).toContain("to: '/hosting/owner-car-applications'")
  })

  it('maps the owner-car hosting route to a page title', () => {
    expect(appShellSource).toContain("'hosting-owner-car-applications'")
  })

  it('exposes the hosting operations entry in the sidebar', () => {
    expect(appShellSource).toContain("to: '/hosting/operations'")
  })

  it('maps the hosting operations route to a page title', () => {
    expect(appShellSource).toContain("'hosting-operations'")
  })

  it('exposes the newly closed admin gap entries in the sidebar', () => {
    expect(appShellSource).toContain("to: '/users'")
    expect(appShellSource).toContain("to: '/vehicles'")
    expect(appShellSource).toContain("to: '/orders/aftersale'")
    expect(appShellSource).toContain("to: '/finance'")
  })

  it('exposes the community moderation entry in the sidebar', () => {
    expect(appShellSource).toContain("to: '/community/posts'")
  })

  it('exposes the community comment report entry in the sidebar', () => {
    expect(appShellSource).toContain("to: '/community/reports'")
  })

  it('exposes the membership package management entry in the sidebar', () => {
    expect(appShellSource).toContain("to: '/membership/packages'")
  })

  it('exposes the special-offer management entry in the sidebar', () => {
    expect(appShellSource).toContain("to: '/special-offers'")
  })

  it('exposes the share invite management entry in the sidebar', () => {
    expect(appShellSource).toContain("to: '/marketing/share-invite'")
  })

  it('exposes the notification management entry in the sidebar', () => {
    expect(appShellSource).toContain("to: '/notifications'")
  })

  it('maps the newly closed admin gap routes to page titles', () => {
    expect(appShellSource).toContain("'admin-users'")
    expect(appShellSource).toContain("'admin-vehicles'")
    expect(appShellSource).toContain("'admin-aftersale'")
    expect(appShellSource).toContain("'admin-finance'")
  })

  it('maps the community moderation route to a page title', () => {
    expect(appShellSource).toContain("'community-posts'")
  })

  it('maps the community comment report route to a page title', () => {
    expect(appShellSource).toContain("'community-reports'")
  })

  it('maps the membership package management route to a page title', () => {
    expect(appShellSource).toContain("'membership-packages'")
  })

  it('maps the special-offer management route to a page title', () => {
    expect(appShellSource).toContain("'special-offers'")
  })

  it('maps the share invite management route to a page title', () => {
    expect(appShellSource).toContain("'admin-share-invite'")
  })

  it('maps the notification management route to a page title', () => {
    expect(appShellSource).toContain("'admin-notifications'")
  })

  it('exposes the help article management entry in the sidebar', () => {
    expect(appShellSource).toContain("to: '/content/help'")
  })

  it('maps the help article management route to a page title', () => {
    expect(appShellSource).toContain("'content-help'")
  })

  it('exposes the system management entries in the sidebar', () => {
    expect(appShellSource).toContain("to: '/system/accounts'")
    expect(appShellSource).toContain("to: '/system/roles'")
    expect(appShellSource).toContain("to: '/system/audit-logs'")
  })

  it('maps the system management routes to page titles', () => {
    expect(appShellSource).toContain("'system-accounts'")
    expect(appShellSource).toContain("'system-roles'")
    expect(appShellSource).toContain("'system-audit-logs'")
  })
})
