import test from 'node:test'
import assert from 'node:assert/strict'

import {
  buildStaffApplicationListQuery,
  normalizeStaffApplicationForm,
  validateStaffApplicationSubmit
} from '../../utils/staff-application.ts'

test('staff application API helpers sanitize list queries and submit payloads', () => {
  assert.equal(buildStaffApplicationListQuery({ status: ' pending ', page: '2', pageSize: 10 } as any), '?status=pending&page=2&pageSize=10')
  assert.equal(buildStaffApplicationListQuery({ status: ' all ', page: 0, pageSize: -1 } as any), '')

  const normalized = normalizeStaffApplicationForm({
    targetUserType: ' mobile_admin ',
    roleCode: ' mobile_admin ',
    applicantName: ' 张三 ',
    applicantPhone: ' 13855550101 ',
    storeId: ' ',
    identityDocumentNo: ' 330102199001011234 ',
    identityDocumentFront: ' https://example.com/id-front.jpg ',
    identityDocumentBack: undefined,
    businessLicenseImage: '',
    reason: ' 申请移动履约权限 '
  } as any)

  assert.deepEqual(normalized, {
    targetUserType: 'mobile_admin',
    roleCode: 'mobile_admin',
    applicantName: '张三',
    applicantPhone: '13855550101',
    identityDocumentNo: '330102199001011234',
    identityDocumentFront: 'https://example.com/id-front.jpg',
    reason: '申请移动履约权限'
  })
  assert.equal(validateStaffApplicationSubmit(normalized).valid, true)
  assert.deepEqual(
    validateStaffApplicationSubmit({
      targetUserType: 'pc_admin',
      roleCode: '',
      applicantName: ' ',
      applicantPhone: '13855550101',
      reason: ''
    } as any),
    { valid: false, reason: 'missing_role' }
  )
})
