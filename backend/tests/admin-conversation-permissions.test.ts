import { describe, expect, it } from 'vitest'
import { resolveAdminActionCode } from '../src/routes/admin-action-permissions.js'

describe('unified reception admin permission mapping', () => {
  it('uses the existing customer-service permission for all conversation endpoints', () => {
    for (const [method, url] of [
      ['GET', '/api/admin/v1/conversations'],
      ['GET', '/api/admin/v1/conversations/conversation-1'],
      ['GET', '/api/admin/v1/conversations/conversation-1/context'],
      ['POST', '/api/admin/v1/conversations/conversation-1/replies'],
      ['POST', '/api/admin/v1/conversations/conversation-1/close'],
      ['PATCH', '/api/admin/v1/conversations/conversation-1/inquiry']
    ]) {
      expect(resolveAdminActionCode(method, url)).toBe('content.customer_service.manage')
    }
  })
})
