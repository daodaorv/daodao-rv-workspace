import test from 'node:test'
import assert from 'node:assert/strict'
import { describeElectronicContract } from '../../pages/order/electronic-contract-display.ts'

test('only a pending contract offers signing; signed and refused states remain distinct', () => {
  assert.deepEqual(describeElectronicContract({ status: 'pending' }), { status: '待签署', warning: '', canSign: true })
  assert.deepEqual(describeElectronicContract({ status: 'signed' }), { status: '已签署', warning: '', canSign: false })
  assert.deepEqual(describeElectronicContract({ status: 'refused' }), { status: '已拒签', warning: '', canSign: false })
})

test('archive failure does not misrepresent the signature or permit repeat signing', () => {
  assert.deepEqual(describeElectronicContract({ status: 'preserved', archiveStatus: 'failed' }), {
    status: '已保全', warning: '签署归档失败，请联系工作人员核实', canSign: false
  })
  assert.deepEqual(describeElectronicContract({ status: 'uncertain' }), { status: '签署发起结果待核实', warning: '', canSign: false })
  assert.equal(describeElectronicContract({ status: '__proto__' }).status, '待核实')
})
