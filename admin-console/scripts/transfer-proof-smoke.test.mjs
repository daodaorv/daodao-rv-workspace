// @vitest-environment node
import assert from 'node:assert/strict'
import { it } from 'vitest'
import { submitTransferProof } from './transfer-proof-smoke.mjs'

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=', 'base64')

it('transfer proof smoke uploads an order-scoped PNG and submits its asset id', async () => {
  let calls = 0
  const fetchImpl = async (url, options) => {
    calls += 1
    if (calls === 1) {
      assert.equal(url, 'http://127.0.0.1:3119/api/v1/payments/transfer-proof/upload?orderNo=ORDER%2F1')
      assert.equal(options.method, 'POST')
      assert.equal(options.headers.Authorization, 'Bearer test-token')
      const file = options.body.get('file')
      assert.equal(file.name, 'proof.png')
      assert.equal(file.type, 'image/png')
      assert.deepEqual(Buffer.from(await file.arrayBuffer()), PNG)
      return new Response(JSON.stringify({ code: 0, data: { assetId: 'asset-1', url: '/private/payments/proof.png' } }), { status: 200 })
    }
    assert.equal(calls, 2)
    assert.equal(url, 'http://127.0.0.1:3119/api/v1/payments/transfer-proof')
    assert.equal(options.headers.Authorization, 'Bearer test-token')
    assert.deepEqual(JSON.parse(options.body), { orderNo: 'ORDER/1', assetIds: ['asset-1'], remark: '测试凭证' })
    return new Response(JSON.stringify({ code: 0, data: { status: 'submitted', paymentNo: 'PM-1' } }), { status: 200 })
  }

  const result = await submitTransferProof({ baseUrl: 'http://127.0.0.1:3119/api', authorization: 'Bearer test-token', orderNo: 'ORDER/1', remark: '测试凭证', filename: 'proof.png', pngBytes: PNG, fetchImpl })
  assert.equal(calls, 2)
  assert.equal(result.proofAssetId, 'asset-1')
  assert.equal(result.payload.data.paymentNo, 'PM-1')
})
