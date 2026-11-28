import { expect, test } from '@playwright/test'

test('rental finance guarantee refund review fits four viewport widths and cancels by keyboard', async ({ page, request }) => {
  test.skip(process.env.ADMIN_CONSOLE_E2E_ISOLATED !== '1', 'Requires the isolated seeded backend')
  const login = await request.post(`${process.env.ADMIN_CONSOLE_E2E_API_BASE_URL}/v1/auth/login`, {
    data: { phone: '13900000000', password: 'Passw0rd!' }
  })
  expect(login.ok()).toBeTruthy()
  const { data } = await login.json()
  await page.addInitScript(session => localStorage.setItem('daodao-admin-auth', JSON.stringify(session)), {
    token: data.token, refreshToken: data.refreshToken, profile: data.user
  })
  const fee = { id: 'store_service_fee', feeType: 'basic_service', name: '门店服务费', amountCents: 50000, excludeFromCommission: true }
  const payment = { id: 'viewport-payment', paymentNo: 'P-VIEWPORT', orderNo: 'O-VIEWPORT', paymentMethod: 'wechat', status: 'success', amount: 500, order: { commissionFeeSnapshot: [fee] } }
  const refundRecord = { id: 'viewport-refund-list', refundNo: 'R-LIST-VIEWPORT', paymentNo: payment.paymentNo, orderNo: payment.orderNo, provider: 'wechat', status: 'processing', amount: 50, reason: 'inventory_refusal', feeItems: [{ ...fee, amountCents: 5000 }] }
  const pendingRefund = { ...refundRecord, id: 'viewport-refund-pending', refundNo: 'R-PENDING-VIEWPORT', status: 'pending' }
  const refundToReject = { ...pendingRefund, id: 'viewport-refund-reject', refundNo: 'R-REJECT-VIEWPORT' }
  const refundReviews: unknown[] = []
  for (const refund of [pendingRefund, refundToReject]) {
    await page.route(`**/api/admin/v1/finance/refunds/${refund.id}/review`, route => {
      expect(route.request().method()).toBe('PATCH')
      const body = route.request().postDataJSON()
      refundReviews.push({ id: refund.id, body })
      refund.status = body.action === 'approve' ? 'succeeded' : 'rejected'
      return route.fulfill({ json: { code: 0, data: refund } })
    })
  }
  let refundQueries = 0
  await page.route('**/api/admin/v1/finance/refunds/viewport-refund-list/query', route => {
    expect(route.request().method()).toBe('POST')
    refundQueries++
    refundRecord.status = 'succeeded'
    return route.fulfill({ json: { code: 0, data: refundRecord } })
  })
  await page.route('**/api/admin/v1/finance/payments?*', route => route.fulfill({ json: { code: 0, data: { payments: [payment], pagination: { page: 1, pageSize: 20, total: 1 } } } }))
  await page.route('**/api/admin/v1/finance/refunds?*', route => route.fulfill({ json: { code: 0, data: {
    refunds: [refundRecord, pendingRefund, refundToReject],
    pagination: { page: 1, pageSize: 20, total: 3 }
  } } }))
  await page.route('**/api/admin/v1/finance/payments/P-VIEWPORT', route => route.fulfill({ json: { code: 0, data: {
    payment,
    refunds: [{ id: 'payment-refund', refundNo: 'R-PAYMENT-VIEWPORT', status: 'processing', amount: 50, reason: 'inventory_refusal' }],
    walletTransactions: [
      { id: 'wallet-entry', source: 'ORDER_PAYMENT', status: 'new_wallet_status', amount: 500 },
      { id: 'incident-compensation', source: 'INCIDENT_COMPENSATION', status: 'success', amount: 100 },
      { id: 'unknown-source', source: 'future_wallet_source', status: 'success', amount: 50 }
    ]
  } } }))
  await page.route('**/api/admin/v1/finance/guarantees?*', async route => {
    await route.fulfill({ json: { code: 0, data: {
      guarantees: [{ id: 'viewport-guarantee', guaranteeNo: 'G-VIEWPORT', orderNo: 'O-VIEWPORT', guaranteeType: 'violation_deposit', status: 'frozen', amount: 500, frozenAmount: 500,
        refunds: [{ id: 'viewport-refund', refundNo: 'R-VIEWPORT', paymentNo: 'P-VIEWPORT', provider: 'wechat', status: 'PENDING_REVIEW', amount: 500, reason: 'unknown_guarantee_reason' }] }],
      pagination: { page: 1, pageSize: 20, total: 1 }
    } } })
  })
  let reviewRequests = 0
  await page.route('**/finance/guarantees/viewport-guarantee/refunds/R-VIEWPORT/review', async route => {
    reviewRequests++
    await route.fulfill({ json: { code: 0, data: {} } })
  })
  await page.goto('/finance')
  const verifyLedgerScroll = async (name: string, marker: string) => {
    const ledger = page.getByRole('tabpanel', { name, exact: true })
    const cell = page.getByRole('cell', { name: marker, exact: true })
    await expect(ledger.getByRole('row').filter({ has: cell })).toBeVisible()
    const scroller = ledger.locator('.el-table__body-wrapper .el-scrollbar__wrap').filter({ has: cell })
    for (const width of [320, 375, 768, 1280]) {
      await page.setViewportSize({ width, height: 900 })
      await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1)
      if (width <= 768) {
        const x = await page.evaluate(() => window.scrollX)
        await expect.poll(() => scroller.evaluate(el => el.scrollWidth - el.clientWidth)).toBeGreaterThan(0)
        await scroller.evaluate(el => { el.scrollLeft = 0 })
        await expect(scroller).toHaveAttribute('tabindex', '0')
        await scroller.focus()
        await expect(scroller).toBeFocused()
        await page.keyboard.press('ArrowRight')
        await expect.poll(() => scroller.evaluate(el => el.scrollLeft)).toBeGreaterThan(0)
        expect(await page.evaluate(() => window.scrollX)).toBe(x)
        await scroller.evaluate(el => { el.scrollLeft = 0 })
      }
    }
  }
  await verifyLedgerScroll('支付单', payment.paymentNo)
  const paymentRow = page.getByRole('row').filter({ hasText: 'P-VIEWPORT' })
  const paymentDetailTrigger = paymentRow.getByRole('button', { name: '详情', exact: true })
  await paymentDetailTrigger.press('Enter')
  const paymentDetail = page.getByRole('dialog', { name: '支付详情', exact: true })
  await expect(paymentDetail.getByText('库存确认未通过', { exact: true })).toBeVisible()
  await expect(paymentDetail.getByText('订单支付', { exact: true })).toBeVisible()
  await expect(paymentDetail.getByText('异常钱包赔付', { exact: true })).toBeVisible()
  await expect(paymentDetail.getByText('来源待核查', { exact: true })).toBeVisible()
  await expect(paymentDetail.getByText('状态待核查', { exact: true })).toBeVisible()
  await expect(paymentDetail).not.toContainText('new_wallet_status')
  await expect(paymentDetail.getByText('处理中', { exact: true })).toBeVisible()
  for (const width of [320, 375, 768, 1280]) {
    await page.setViewportSize({ width, height: 900 })
    await expect.poll(async () => {
      const bounds = await paymentDetail.boundingBox()
      return bounds ? Math.max(-bounds.x, bounds.x + bounds.width - width) : Infinity
    }).toBeLessThanOrEqual(1)
    await expect.poll(() => paymentDetail.locator('.el-drawer__body').evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1)
  }
  await page.keyboard.press('Escape')
  await expect(paymentDetail).toBeHidden()
  await expect(paymentDetailTrigger).toBeFocused()
  const refundTrigger = paymentRow.getByRole('button', { name: '退款', exact: true })
  let refundCreates = 0
  await page.route('**/api/admin/v1/finance/refunds', route => {
    if (route.request().method() !== 'POST') return route.fallback()
    refundCreates++
    return route.abort()
  })
  const cancelSecondaryAtFourWidths = async (trigger: typeof refundTrigger, title: string) => {
    for (const width of [320, 375, 768, 1280]) {
      await page.setViewportSize({ width, height: 900 })
      await trigger.press('Enter')
      const dialog = page.getByRole('dialog', { name: title, exact: true })
      await expect(dialog).toBeVisible()
      await expect.poll(async () => {
        const bounds = await dialog.boundingBox()
        return bounds ? Math.max(-bounds.x, bounds.x + bounds.width - width) : Infinity
      }).toBeLessThanOrEqual(1)
      await page.keyboard.press('Escape')
      await expect(dialog).toBeHidden()
      await expect(trigger).toBeFocused()
    }
  }
  await refundTrigger.press('Enter')
  const refundDialog = page.getByRole('dialog', { name: '发起退款', exact: true })
  await expect(refundDialog).toBeVisible()
  for (const width of [320, 375, 768, 1280]) {
    await page.setViewportSize({ width, height: 900 })
    await expect.poll(async () => {
      const bounds = await refundDialog.boundingBox()
      return bounds ? Math.max(-bounds.x, bounds.x + bounds.width - width) : Infinity
    }).toBeLessThanOrEqual(1)
  }
  await refundDialog.getByPlaceholder('退款原因').fill('隔离验收：取消创建退款')
  const refundFee = refundDialog.getByRole('spinbutton', { name: '门店服务费退款金额' })
  await refundFee.fill('500')
  await refundFee.press('Tab')
  await cancelSecondaryAtFourWidths(refundDialog.getByRole('button', { name: '提交', exact: true }), '创建退款单二次确认')
  expect(refundCreates).toBe(0)
  await page.keyboard.press('Escape')
  await expect(refundDialog).toBeHidden()
  await expect(refundTrigger).toBeFocused()
  await page.getByRole('tab', { name: '退款单', exact: true }).click()
  await verifyLedgerScroll('退款单', 'R-LIST-VIEWPORT')
  const refundRow = page.getByRole('tabpanel', { name: '退款单', exact: true }).getByRole('row').filter({ hasText: refundRecord.refundNo })
  await expect(refundRow).toContainText('门店服务费 ¥50.00 · 不参与分润')
  const queryRefund = refundRow.getByRole('button', { name: '查询渠道状态', exact: true })
  await queryRefund.press('Enter')
  await expect(refundRow.getByText('已成功', { exact: true })).toBeVisible()
  await expect(queryRefund).toHaveCount(0)
  expect(refundQueries).toBe(1)
  const pendingRow = page.getByRole('row').filter({ hasText: pendingRefund.refundNo })
  for (const [action, title] of [['通过', '同意退款二次确认'], ['驳回', '拒绝退款二次确认']]) {
    const trigger = pendingRow.getByRole('button', { name: action, exact: true })
    await trigger.press('Enter')
    const dialog = page.getByRole('dialog', { name: title, exact: true })
    await expect(dialog).toBeVisible()
    for (const width of [320, 375, 768, 1280]) {
      await page.setViewportSize({ width, height: 900 })
      await expect.poll(async () => {
        const bounds = await dialog.boundingBox()
        return bounds ? Math.max(-bounds.x, bounds.x + bounds.width - width) : Infinity
      }).toBeLessThanOrEqual(1)
    }
    await page.keyboard.press('Escape')
    await expect(dialog).toBeHidden()
    await expect(trigger).toBeFocused()
  }
  expect(refundReviews).toEqual([])
  await pendingRow.getByRole('button', { name: '通过', exact: true }).press('Enter')
  await page.getByRole('dialog', { name: '同意退款二次确认' }).getByRole('button', { name: '同意退款', exact: true }).press('Enter')
  await expect(pendingRow.getByRole('cell', { name: '已成功', exact: true })).toBeVisible()
  const rejectRow = page.getByRole('row').filter({ hasText: refundToReject.refundNo })
  await rejectRow.getByRole('button', { name: '驳回', exact: true }).press('Enter')
  await page.getByRole('dialog', { name: '拒绝退款二次确认' }).getByRole('button', { name: '拒绝退款', exact: true }).press('Enter')
  await expect(rejectRow.getByRole('cell', { name: '已拒绝', exact: true })).toBeVisible()
  expect(refundReviews).toEqual([
    { id: pendingRefund.id, body: { action: 'approve', remark: '财务审核通过', secondConfirmText: '确认通过退款审核' } },
    { id: refundToReject.id, body: { action: 'reject', remark: '财务审核驳回', secondConfirmText: '确认驳回退款审核' } }
  ])
  await page.getByRole('tab', { name: '退款单', exact: true }).press('ArrowRight')
  const tab = page.getByRole('tab', { name: '保证金台账', exact: true })
  await expect(tab).toHaveAttribute('aria-selected', 'true')
  await expect(tab).toBeFocused()
  const panel = page.getByRole('tabpanel', { name: '保证金台账', exact: true })
  await panel.getByRole('row').filter({ hasText: 'G-VIEWPORT' }).locator('.el-table__expand-icon').click()
  const trigger = panel.getByRole('button', { name: '同意原路退款', exact: true })
  await expect(panel.getByText('微信支付', { exact: true })).toBeVisible()
  await expect(panel.getByText('原因：退款原因待核查', { exact: true })).toBeVisible()
  const tableScroll = panel.locator('.el-table__body-wrapper .el-scrollbar__wrap')
  for (const width of [320, 375, 768]) {
    await page.setViewportSize({ width, height: 900 })
    const x = await page.evaluate(() => window.scrollX)
    await expect.poll(() => tableScroll.evaluate(el => el.scrollWidth - el.clientWidth), { message: `财务台账表格在 ${width}px 可独立横滚` }).toBeGreaterThan(0)
    await tableScroll.evaluate(el => { el.scrollLeft = 0 })
    await expect(tableScroll).toHaveAttribute('tabindex', '0')
    await tableScroll.focus()
    await expect(tableScroll).toBeFocused()
    await page.keyboard.press('ArrowRight')
    await expect.poll(() => tableScroll.evaluate(el => el.scrollLeft)).toBeGreaterThan(0)
    await expect.poll(() => panel.evaluate(el => (el.parentElement?.scrollWidth ?? 0) - (el.parentElement?.clientWidth ?? 0))).toBeLessThanOrEqual(1)
    expect(await page.evaluate(() => window.scrollX)).toBe(x)
    await tableScroll.evaluate(el => { el.scrollLeft = 0 })
  }
  await page.setViewportSize({ width: 1280, height: 900 })
  await trigger.press('Enter')
  const dialog = page.getByRole('dialog', { name: '同意原路退款', exact: true })
  await expect(dialog).toBeVisible()
  for (const width of [320, 375, 768, 1280]) {
    await page.setViewportSize({ width, height: 900 })
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1)
    for (const control of [dialog, dialog.getByRole('button', { name: '同意退款', exact: true }), dialog.getByRole('button', { name: '取消', exact: true })]) {
      await expect.poll(async () => {
        const bounds = await control.boundingBox()
        return bounds ? Math.max(-bounds.x, bounds.x + bounds.width - width) : Infinity
      }).toBeLessThanOrEqual(1)
    }
  }
  await page.keyboard.press('Escape')
  await expect(dialog).toBeHidden()
  await expect(trigger).toBeFocused()
  const rejectTrigger = panel.getByRole('button', { name: '拒绝并填写原因', exact: true })
  await rejectTrigger.press('Enter')
  const rejection = page.getByRole('dialog', { name: '拒绝保证金退款', exact: true })
  const reason = rejection.getByRole('textbox')
  await expect(reason).toBeVisible()
  await reason.fill('测试拒绝原因')
  for (const width of [320, 375, 768, 1280]) {
    await page.setViewportSize({ width, height: 900 })
    for (const control of [rejection, reason, rejection.getByRole('button', { name: '确认拒绝', exact: true })]) {
      await expect.poll(async () => {
        const bounds = await control.boundingBox()
        return bounds ? Math.max(-bounds.x, bounds.x + bounds.width - width) : Infinity
      }).toBeLessThanOrEqual(1)
    }
  }
  await reason.press('Escape')
  await expect(rejection).toBeHidden()
  await expect(rejectTrigger).toBeFocused()
  expect(reviewRequests).toBe(0)
  await rejectTrigger.press('Enter')
  await expect(reason).toBeVisible()
  await reason.fill('   ')
  await rejection.getByRole('button', { name: '确认拒绝', exact: true }).press('Enter')
  await expect(rejection.getByText('拒绝原因不能为空', { exact: true })).toBeVisible()
  expect(reviewRequests).toBe(0)
  await reason.fill('  本地验收拒绝原因  ')
  const submitted = page.waitForRequest(request => request.method() === 'PATCH' && new URL(request.url()).pathname.endsWith('/viewport-guarantee/refunds/R-VIEWPORT/review'))
  await reason.press('Enter')
  expect((await submitted).postDataJSON()).toEqual({ action: 'reject', remark: '本地验收拒绝原因' })
  await expect(rejection).toBeHidden()
  expect(reviewRequests).toBe(1)

  const csvText = 'category,paymentNo,source,status\npayment,P-CSV-VIEWPORT,wechat,success'
  await page.route('**/api/admin/v1/finance/reconciliation/export*', route => route.fulfill({ json: { code: 0, data: {
    summary: {}, csvText, file: { id: 'viewport-reconciliation-file', fileNo: 'REC-VIEWPORT', fileName: 'fixture.csv', rowCount: 4 },
    rows: [
      { category: 'payment', paymentNo: 'P-CSV-VIEWPORT', source: 'wechat', status: 'success', amount: 500 },
      { category: 'wallet_transaction', paymentNo: 'P-COMPENSATION', source: 'INCIDENT_COMPENSATION', status: 'success', amount: 100 },
      { category: 'refund', paymentNo: 'R-CSV-VIEWPORT', source: 'REFUND', status: 'processing', amount: 50 },
      { category: 'financial_posting', postingNo: 'FP-CSV-VIEWPORT', postingType: 'insurance_claim', source: 'insurance_channel', status: 'posted', amount: 500 },
      { category: 'new_category', paymentNo: 'U-CSV-VIEWPORT', source: 'new_channel', status: 'new_status', amount: 50 }
    ]
  } } }))
  await page.getByRole('tab', { name: '对账导出', exact: true }).click()
  const exportPanel = page.getByRole('tabpanel', { name: '对账导出', exact: true })
  await exportPanel.getByRole('button', { name: '生成', exact: true }).press('Enter')
  for (const [id, ...labels] of [
    ['P-CSV-VIEWPORT', '支付单', '微信支付', '成功'],
    ['P-COMPENSATION', '钱包流水', '异常钱包赔付', '成功'],
    ['R-CSV-VIEWPORT', '退款单', '退款', '处理中'],
    ['FP-CSV-VIEWPORT', '总账分录', '保险理赔', '保险渠道', '已入账'],
    ['U-CSV-VIEWPORT', '类别待核查', '渠道待核查', '状态待核查']
  ]) {
    const row = exportPanel.getByRole('row').filter({ has: page.getByRole('cell', { name: id, exact: true }) })
    for (const label of labels) await expect(row.getByRole('cell', { name: label, exact: true })).toBeVisible()
  }
  await expect(exportPanel.locator('textarea[readonly]')).toHaveValue(csvText)
  await verifyLedgerScroll('对账导出', 'P-CSV-VIEWPORT')
  await page.route('**/api/admin/v1/finance/reconciliation/channel-diffs', route => route.fulfill({ json: { code: 0, data: {
    batch: { id: 'viewport-diff', batchNo: 'DIFF-VIEWPORT' }, summary: {},
    differences: [
      { id: 'known-diff', transactionId: 'TX-KNOWN-DIFF', type: 'amount_mismatch', status: 'pending_review' },
      { id: 'resolved-diff', transactionId: 'TX-RESOLVED-DIFF', type: 'amount_mismatch', status: 'resolved' },
      { id: 'unknown-diff', transactionId: 'TX-UNKNOWN-DIFF', type: 'unrecognized_difference', status: 'unrecognized_status' }
    ]
  } } }))
  await exportPanel.getByPlaceholder('粘贴渠道账单 CSV，需包含交易号与金额列').fill('transactionId,amount\nTX-KNOWN-DIFF,50')
  await exportPanel.getByRole('button', { name: '差异入库', exact: true }).press('Enter')
  for (const [id, type, state] of [
    ['TX-KNOWN-DIFF', '金额不一致', '待审核'], ['TX-UNKNOWN-DIFF', '差异类型待核查', '状态待核查']
  ]) {
    const row = exportPanel.getByRole('row').filter({ has: page.getByRole('cell', { name: id, exact: true }) })
    await expect(row.getByRole('cell', { name: type, exact: true })).toBeVisible()
    await expect(row.getByRole('cell', { name: state, exact: true })).toBeVisible()
  }
  await verifyLedgerScroll('对账导出', 'TX-KNOWN-DIFF')
  let adjustmentCreates = 0
  await page.route('**/api/admin/v1/finance/reconciliation/channel-differences/resolved-diff/adjustment', route => {
    adjustmentCreates++
    return route.abort()
  })
  const resolvedRow = exportPanel.getByRole('row').filter({ has: page.getByRole('cell', { name: 'TX-RESOLVED-DIFF', exact: true }) })
  await cancelSecondaryAtFourWidths(resolvedRow.getByRole('button', { name: '生成调整凭证', exact: true }), '生成渠道对账调整凭证')
  expect(adjustmentCreates).toBe(0)

  await page.route('**/api/admin/v1/finance/operating-report?*', route => route.fulfill({ json: { code: 0, data: {
    incidentTypeRecords: ['breakdown', 'unknown', 'future_incident_type'].map(reportType => ({ reportType, incidentCount: 1, incidentOrderCount: 1 }))
  } } }))
  await page.getByRole('tab', { name: '经营报表', exact: true }).click()
  const report = page.getByRole('tabpanel', { name: '经营报表', exact: true })
  await report.getByRole('button', { name: '查询', exact: true }).press('Enter')
  for (const name of ['故障', '未分类', '待核查']) await expect(report.getByRole('cell', { name, exact: true })).toBeVisible()
  await expect(report.getByText('future_incident_type', { exact: true })).toHaveCount(0)
})
