import { expect, it } from 'vitest'
import { createApp } from '../src/app.js'

it('does not register retired service catalog management routes', async () => {
  const app = await createApp()
  try {
    await app.ready()
    const catalog = '/api/admin/v1/service-catalog'
    const item = `${catalog}/:id`
    expect(app.hasRoute({ method: 'GET', url: catalog })).toBe(false)
    expect(app.hasRoute({ method: 'POST', url: catalog })).toBe(false)
    expect(app.hasRoute({ method: 'PATCH', url: item })).toBe(false)
    expect(app.hasRoute({ method: 'DELETE', url: item })).toBe(false)
  } finally {
    await app.close()
  }
})
