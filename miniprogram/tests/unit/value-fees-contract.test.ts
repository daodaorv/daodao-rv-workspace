import test from 'node:test'
import { feeDescriptionBlocks } from '../../utils/fee-description.ts'
import assert from 'node:assert/strict'
import { normalizeValueFeeOptions, buildFeeSelections } from '../../utils/value-fee-contract.ts'
import { getRentalFeeGroup, rentalFeeGroupsForDisplay } from '../../pages/order/rental-fee-display.ts'

test('maps rental fee types into visible Chinese groups without dropping unknown fees', () => {
  const feeTypes = ['basic_service', '保障服务', 'value_added_service', 'future_fee_type', '__proto__', undefined]
  assert.deepEqual(feeTypes.map(getRentalFeeGroup), [
    ...rentalFeeGroupsForDisplay, '其他服务', '其他服务'
  ])
})

test('normalizes customer fee catalog without using a client price as authority', () => {
  const options = normalizeValueFeeOptions([
    { id: 12, code: 'gps', name: '车载导航', feeType: 'service', pricingUnit: 'per_day', price: 20, version: 3, required: false, defaultSelected: true }
  ])

  assert.deepEqual(options[0], {
    feeId: '12', code: 'gps', name: '车载导航', feeType: 'service', pricingUnit: 'per_day',
    version: 3, required: false, defaultSelected: true, price: 20
  })
})

test('builds order fee selections using fee identity and quantity only', () => {
  const selections = buildFeeSelections([
    { feeId: '12', version: 3, quantity: 2, selected: true },
    { feeId: '13', version: 1, quantity: 1, selected: false }
  ])

  assert.deepEqual(selections, [{ feeId: '12', version: 3, quantity: 2 }])
})

test('normalizes the old backend options envelope and integer cents', () => {
  const options = normalizeValueFeeOptions([
    { id: 'fee_daily', code: 'daily', name: '每日服务', feeType: 'service', pricingUnit: 'per_day', priceCents: 5000, version: 2 }
  ])
  assert.equal(options[0].price, 50)
})

test('费用说明保留图文顺序，纯媒体可打开，旧文字和空说明分别处理', () => {
  const content = {
    schema: 'daodaorv.rich-content', version: 1,
    nodes: [
      { type: 'paragraph', html: '<strong>可折叠</strong>' },
      { type: 'image', assetId: 'i' }, { type: 'video', assetId: 'v', posterAssetId: 'i' }
    ],
    assets: [{ assetId: 'i', url: 'https://cdn.example/chair.jpg' }, { assetId: 'v', url: 'https://cdn.example/chair.mp4' }]
  }
  const [option] = normalizeValueFeeOptions([{ id: 'chair', name: '露营桌椅', descriptionContent: content }])
  const [paragraph, image, video] = feeDescriptionBlocks(option)
  assert.equal(paragraph.type, 'html')
  assert.match(paragraph.type === 'html' ? paragraph.content : '', /<strong>可折叠<\/strong>/)
  assert.equal(image.type, 'image')
  assert.deepEqual(video, { type: 'video', url: 'https://cdn.example/chair.mp4', poster: 'https://cdn.example/chair.jpg' })
  assert.equal(feeDescriptionBlocks({ name: '椅子', descriptionContent: { ...content, nodes: [content.nodes[1]] } }).length, 1)
  assert.deepEqual(feeDescriptionBlocks({ name: '旧说明', description: '<桌面>可折叠' }), [{ type: 'text', content: '<桌面>可折叠' }])
  assert.deepEqual(feeDescriptionBlocks({ name: '空白', description: ' ', descriptionContent: { ...content, nodes: [{ type: 'image', assetId: '不存在' }] } }), [])
})
