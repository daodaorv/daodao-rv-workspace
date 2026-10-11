import { beforeEach, describe, expect, it, vi } from 'vitest'

const fetchMock = vi.fn<typeof fetch>()

vi.stubGlobal('fetch', fetchMock)

function createSuccessPayload<T>(data: T) {
  return {
    ok: true,
    status: 200,
    json: async () => ({ code: 0, message: 'success', data })
  } as Response
}

describe('admin aftersale api', () => {
  beforeEach(() => {
    fetchMock.mockReset()
    localStorage.clear()
    localStorage.setItem('daodao-admin-auth', JSON.stringify({ token: 'token-aftersale' }))
  })

  it('requests renewal and incident lists with sanitized query params', async () => {
    const { fetchAdminIncidentReports, fetchAdminRenewalRequests } = await import('@/api/aftersale')

    fetchMock
      .mockResolvedValueOnce(createSuccessPayload({ renewals: [], pagination: { current: 1, pageSize: 20, total: 0, pages: 0 } }))
      .mockResolvedValueOnce(createSuccessPayload({ incidents: [], pagination: { current: 2, pageSize: 10, total: 0, pages: 0 } }))
      .mockResolvedValueOnce(createSuccessPayload({ incidents: [], pagination: { current: 1, pageSize: 20, total: 0, pages: 0 } }))

    await fetchAdminRenewalRequests({ status: ' pending_payment ', page: 1, pageSize: 20 } as any)
    await fetchAdminIncidentReports({ status: ' reported ', reportType: ' breakdown ', page: 2, pageSize: 10 } as any)
    await fetchAdminIncidentReports({ incidentId: ' incident/1 ', reportNo: ' IR202605270001 ', page: 1, pageSize: 20 } as any)

    expect(fetchMock.mock.calls[0]?.[0]).toBe(
      'http://127.0.0.1:3001/api/admin/v1/orders/renewals?status=pending_payment&page=1&pageSize=20'
    )
    expect(fetchMock.mock.calls[1]?.[0]).toBe(
      'http://127.0.0.1:3001/api/admin/v1/orders/incidents?status=reported&reportType=breakdown&page=2&pageSize=10'
    )
    expect(fetchMock.mock.calls[2]?.[0]).toBe(
      'http://127.0.0.1:3001/api/admin/v1/orders/incidents?incidentId=incident%2F1&reportNo=IR202605270001&page=1&pageSize=20'
    )
  })

  it('creates admin incident reports with sanitized payloads', async () => {
    const { createAdminIncidentReport } = await import('@/api/aftersale')

    fetchMock.mockResolvedValueOnce(createSuccessPayload({ id: 'incident/1', status: 'reported' }))

    await createAdminIncidentReport({
      orderIdOrOrderNo: ' ADMIN_AFTERSALE_ORDER ',
      reportType: ' rescue ',
      description: ' 运营接到救援电话 ',
      imageAssetIds: [' asset-incident-1 ', '', 123 as any],
      contactPhone: ' 13800000000 ',
      location: {
        address: ' 杭州市滨江区 ',
        latitude: 30.2085,
        longitude: 120.2122
      },
      status: ' reported '
    } as any)

    expect(fetchMock.mock.calls[0]?.[0]).toBe('http://127.0.0.1:3001/api/admin/v1/orders/incidents')
    expect(fetchMock.mock.calls[0]?.[1]?.method).toBe('POST')
    expect(fetchMock.mock.calls[0]?.[1]?.body).toBe(
      JSON.stringify({
        orderIdOrOrderNo: 'ADMIN_AFTERSALE_ORDER',
        reportType: 'rescue',
        description: '运营接到救援电话',
        imageAssetIds: ['asset-incident-1'],
        contactPhone: '13800000000',
        location: {
          address: '杭州市滨江区',
          latitude: 30.2085,
          longitude: 120.2122
        },
        status: 'reported'
      })
    )
  })

  it('uploads aftersale media as multipart and reads private media through the authenticated content endpoint', async () => {
    const { readAdminAftersaleAsset, uploadAdminIncidentAsset } = await import('@/api/aftersale')
    const file = new File([new Uint8Array([1, 2, 3])], 'evidence.png', { type: 'image/png' })

    fetchMock
      .mockResolvedValueOnce(createSuccessPayload({ id: 'asset-incident-1', mimeType: 'image/png', url: '' }))
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        blob: async () => new Blob(['private-media'], { type: 'image/png' })
      } as Response)

    await uploadAdminIncidentAsset('incident/1', file, 'evidence')
    const preview = await readAdminAftersaleAsset('asset/incident-1')

    expect(fetchMock.mock.calls[0]?.[0]).toBe(
      'http://127.0.0.1:3001/api/admin/v1/orders/incidents/incident%2F1/assets/upload?purpose=evidence'
    )
    expect(fetchMock.mock.calls[0]?.[1]?.method).toBe('POST')
    expect(fetchMock.mock.calls[0]?.[1]?.body).toBeInstanceOf(FormData)
    expect((fetchMock.mock.calls[0]?.[1]?.body as FormData).get('file')).toBe(file)
    expect(fetchMock.mock.calls[1]?.[0]).toBe(
      'http://127.0.0.1:3001/api/v1/media-assets/asset%2Fincident-1/content'
    )
    expect(preview).toBeInstanceOf(Blob)
  })

  it('reviews renewals and updates incident status with json bodies', async () => {
    const { reviewAdminRenewalRequest, updateAdminIncidentStatus } = await import('@/api/aftersale')

    fetchMock
      .mockResolvedValueOnce(createSuccessPayload({ id: 'renewal/1', status: 'approved' }))
      .mockResolvedValueOnce(createSuccessPayload({ id: 'incident/1', status: 'processing' }))

    await reviewAdminRenewalRequest({
      renewalId: ' renewal/1 ',
      action: ' approve ' as any,
      remark: ' ok '
    })
    await updateAdminIncidentStatus({
      incidentId: ' incident/1 ',
      status: ' processing ' as any,
      remark: ' dispatch ',
      createTask: true,
      assigneeId: ' mobile-1 ',
      dueAt: ' 2026-05-11T09:00:00.000Z '
    })

    expect(fetchMock.mock.calls[0]?.[0]).toBe(
      'http://127.0.0.1:3001/api/admin/v1/orders/renewals/renewal%2F1/review'
    )
    expect(fetchMock.mock.calls[0]?.[1]?.method).toBe('POST')
    expect(fetchMock.mock.calls[0]?.[1]?.body).toBe(JSON.stringify({ action: 'approve', remark: 'ok' }))
    expect(fetchMock.mock.calls[1]?.[0]).toBe(
      'http://127.0.0.1:3001/api/admin/v1/orders/incidents/incident%2F1/status'
    )
    expect(fetchMock.mock.calls[1]?.[1]?.method).toBe('PATCH')
    expect(fetchMock.mock.calls[1]?.[1]?.body).toBe(
      JSON.stringify({
        status: 'processing',
        remark: 'dispatch',
        createTask: true,
        assigneeId: 'mobile-1',
        dueAt: '2026-05-11T09:00:00.000Z'
      })
    )
  })

  it('sends typed incident work-order and operation-record payloads', async () => {
    const { updateAdminIncidentStatus } = await import('@/api/aftersale')

    fetchMock.mockResolvedValueOnce(createSuccessPayload({ id: 'incident/2', status: 'processing' }))

    await updateAdminIncidentStatus({
      incidentId: ' incident/2 ',
      status: ' processing ' as any,
      remark: ' repair follow-up ',
      createTask: true,
      taskType: ' repair ' as any,
      assigneeId: ' mobile-1 ',
      dueAt: ' 2026-05-11T09:00:00.000Z ',
      vehicleStatus: ' maintenance ' as any,
      operationRecord: {
        recordType: ' maintenance ' as any,
        title: ' AC repair quote ',
        status: ' pending ',
        occurredAt: ' 2026-05-11T08:00:00.000Z ',
        cost: 860,
        mileage: 32000,
        handlerName: ' Repair vendor A ',
        description: ' compressor repair ',
        attachments: [' https://example.com/quote.jpg ', '', 123 as any]
      }
    })

    expect(fetchMock.mock.calls[0]?.[0]).toBe(
      'http://127.0.0.1:3001/api/admin/v1/orders/incidents/incident%2F2/status'
    )
    expect(fetchMock.mock.calls[0]?.[1]?.method).toBe('PATCH')
    expect(fetchMock.mock.calls[0]?.[1]?.body).toBe(
      JSON.stringify({
        status: 'processing',
        remark: 'repair follow-up',
        createTask: true,
        taskType: 'repair',
        assigneeId: 'mobile-1',
        dueAt: '2026-05-11T09:00:00.000Z',
        vehicleStatus: 'maintenance',
        operationRecord: {
          recordType: 'maintenance',
          title: 'AC repair quote',
          status: 'pending',
          occurredAt: '2026-05-11T08:00:00.000Z',
          cost: 860,
          mileage: 32000,
          handlerName: 'Repair vendor A',
          description: 'compressor repair',
          attachments: ['https://example.com/quote.jpg']
        }
      })
    )
  })

  it('requests incident resolution ledgers with sanitized query params', async () => {
    const { fetchAdminIncidentResolutionLedgers } = await import('@/api/aftersale')

    fetchMock.mockResolvedValueOnce(createSuccessPayload({
      resolutions: [],
      pagination: { current: 1, pageSize: 10, total: 0, pages: 0 }
    }))

    await fetchAdminIncidentResolutionLedgers({
      incidentId: ' incident/1 ',
      status: ' confirmed ',
      responsibility: ' customer ',
      claimStatus: ' submitted ',
      orderNo: ' DD20260506001 ',
      accountId: ' account-1 ',
      page: 1,
      pageSize: 10
    } as any)

    expect(fetchMock.mock.calls[0]?.[0]).toBe(
      'http://127.0.0.1:3001/api/admin/v1/orders/incidents/resolutions?incidentId=incident%2F1&status=confirmed&responsibility=customer&claimStatus=submitted&orderNo=DD20260506001&accountId=account-1&page=1&pageSize=10'
    )
  })

  it('creates and updates incident resolution ledgers with json bodies', async () => {
    const { createAdminIncidentResolutionLedger, updateAdminIncidentResolutionStatus } = await import('@/api/aftersale')

    fetchMock
      .mockResolvedValueOnce(createSuccessPayload({ id: 'resolution/1', status: 'confirmed' }))
      .mockResolvedValueOnce(createSuccessPayload({ id: 'resolution/1', status: 'settled' }))

    await createAdminIncidentResolutionLedger({
      incidentId: ' incident/1 ',
      responsibility: ' customer ' as any,
      claimStatus: ' submitted ' as any,
      claimAmount: 1500,
      approvedClaimAmount: 1200,
      compensationType: ' wallet_credit ' as any,
      compensationAmount: 300,
      deductGuaranteeAmount: 200,
      resolution: ' customer covers repair gap ',
      negotiationSummary: ' agreed by phone ',
      assetIds: [' https://example.com/claim.jpg ', '', 42 as any],
      status: ' confirmed ' as any
    })
    await updateAdminIncidentResolutionStatus({
      resolutionId: ' resolution/1 ',
      status: ' settled ' as any,
      remark: ' offline settled '
    })

    expect(fetchMock.mock.calls[0]?.[0]).toBe(
      'http://127.0.0.1:3001/api/admin/v1/orders/incidents/incident%2F1/resolution'
    )
    expect(fetchMock.mock.calls[0]?.[1]?.method).toBe('POST')
    expect(fetchMock.mock.calls[0]?.[1]?.body).toBe(
      JSON.stringify({
        responsibility: 'customer',
        claimStatus: 'submitted',
        claimAmount: 1500,
        approvedClaimAmount: 1200,
        compensationType: 'wallet_credit',
        compensationAmount: 300,
        deductGuaranteeAmount: 200,
        resolution: 'customer covers repair gap',
        negotiationSummary: 'agreed by phone',
        assetIds: ['https://example.com/claim.jpg'],
        status: 'confirmed'
      })
    )
    expect(fetchMock.mock.calls[1]?.[0]).toBe(
      'http://127.0.0.1:3001/api/admin/v1/orders/incidents/resolutions/resolution%2F1/status'
    )
    expect(fetchMock.mock.calls[1]?.[1]?.method).toBe('PATCH')
    expect(fetchMock.mock.calls[1]?.[1]?.body).toBe(JSON.stringify({ status: 'settled', remark: 'offline settled' }))
  })

  it('requests, creates, and reviews incident expense invoices with sanitized payloads', async () => {
    const {
      createAdminIncidentExpenseReview,
      fetchAdminIncidentExpenseReviews,
      reviewAdminIncidentExpense
    } = await import('@/api/aftersale')

    fetchMock
      .mockResolvedValueOnce(createSuccessPayload({ expenses: [], pagination: { current: 1, pageSize: 10, total: 0, pages: 0 } }))
      .mockResolvedValueOnce(createSuccessPayload({ id: 'expense/1', status: 'pending' }))
      .mockResolvedValueOnce(createSuccessPayload({ id: 'expense/1', status: 'approved' }))

    await fetchAdminIncidentExpenseReviews({
      incidentId: ' incident/1 ',
      status: ' pending ',
      expenseType: ' repair_invoice ',
      orderNo: ' DD20260506001 ',
      vendorName: ' Repair vendor B ',
      accountId: ' account-1 ',
      page: 1,
      pageSize: 10
    } as any)
    await createAdminIncidentExpenseReview({
      incidentId: ' incident/1 ',
      operationRecordId: ' operation/1 ',
      expenseType: ' repair_invoice ' as any,
      vendorName: ' Repair vendor B ',
      invoiceNo: ' INV-ADMIN-001 ',
      amount: 980,
      taxAmount: 58.8,
      description: ' Air conditioner repair invoice ',
      assetIds: [' https://example.com/invoice.jpg ', '', 42 as any]
    })
    await reviewAdminIncidentExpense({
      expenseId: ' expense/1 ',
      action: ' approve ' as any,
      remark: ' verified '
    })

    expect(fetchMock.mock.calls[0]?.[0]).toBe(
      'http://127.0.0.1:3001/api/admin/v1/orders/incidents/expenses?incidentId=incident%2F1&status=pending&expenseType=repair_invoice&orderNo=DD20260506001&vendorName=Repair+vendor+B&accountId=account-1&page=1&pageSize=10'
    )
    expect(fetchMock.mock.calls[1]?.[0]).toBe(
      'http://127.0.0.1:3001/api/admin/v1/orders/incidents/incident%2F1/expenses'
    )
    expect(fetchMock.mock.calls[1]?.[1]?.method).toBe('POST')
    expect(fetchMock.mock.calls[1]?.[1]?.body).toBe(
      JSON.stringify({
        operationRecordId: 'operation/1',
        expenseType: 'repair_invoice',
        vendorName: 'Repair vendor B',
        invoiceNo: 'INV-ADMIN-001',
        amount: 980,
        taxAmount: 58.8,
        description: 'Air conditioner repair invoice',
        assetIds: ['https://example.com/invoice.jpg']
      })
    )
    expect(fetchMock.mock.calls[2]?.[0]).toBe(
      'http://127.0.0.1:3001/api/admin/v1/orders/incidents/expenses/expense%2F1/review'
    )
    expect(fetchMock.mock.calls[2]?.[1]?.method).toBe('PATCH')
    expect(fetchMock.mock.calls[2]?.[1]?.body).toBe(JSON.stringify({ action: 'approve', remark: 'verified' }))
  })

  it('updates incident expense tax invoice validation with sanitized payloads', async () => {
    const { updateAdminIncidentExpenseTaxValidation } = await import('@/api/aftersale')

    fetchMock.mockResolvedValueOnce(createSuccessPayload({ id: 'expense/1', taxValidationStatus: 'valid' }))

    await updateAdminIncidentExpenseTaxValidation({
      expenseId: ' expense/1 ',
      status: ' valid ' as any,
      remark: ' invoice verified ',
      assetIds: [' https://example.com/tax.pdf ', '', 42 as any]
    })

    expect(fetchMock.mock.calls[0]?.[0]).toBe(
      'http://127.0.0.1:3001/api/admin/v1/orders/incidents/expenses/expense%2F1/tax-validation'
    )
    expect(fetchMock.mock.calls[0]?.[1]?.method).toBe('PATCH')
    expect(fetchMock.mock.calls[0]?.[1]?.body).toBe(
      JSON.stringify({
        status: 'valid',
        remark: 'invoice verified',
        assetIds: ['https://example.com/tax.pdf']
      })
    )
  })

  it('requests, creates, and updates incident vendor settlements with sanitized payloads', async () => {
    const {
      createAdminIncidentVendorSettlement,
      fetchAdminIncidentVendorSettlements,
      updateAdminIncidentVendorSettlementStatus
    } = await import('@/api/aftersale')

    fetchMock
      .mockResolvedValueOnce(createSuccessPayload({ settlements: [], pagination: { current: 1, pageSize: 10, total: 0, pages: 0 } }))
      .mockResolvedValueOnce(createSuccessPayload({ id: 'settlement/1', status: 'pending' }))
      .mockResolvedValueOnce(createSuccessPayload({ id: 'settlement/1', status: 'confirmed' }))

    await fetchAdminIncidentVendorSettlements({
      expenseId: ' expense/1 ',
      status: ' pending ',
      vendorName: ' Repair vendor B ',
      orderNo: ' DD20260506001 ',
      page: 1,
      pageSize: 10
    } as any)
    await createAdminIncidentVendorSettlement({
      expenseId: ' expense/1 ',
      payableAmount: 1280,
      taxAmount: 76.8,
      payeeAccountName: ' Repair vendor B Co. ',
      payeeAccountNo: ' 6222000011112222 ',
      payeeBankName: ' Hangzhou Bank ',
      plannedPayAt: ' 2026-05-20T10:00:00.000Z ',
      settlementRemark: ' Pay after finance confirmation ',
      assetIds: [' https://example.com/vendor-invoice.jpg ', '', 42 as any],
      status: ' pending ' as any
    })
    await updateAdminIncidentVendorSettlementStatus({
      settlementId: ' settlement/1 ',
      status: ' confirmed ' as any,
      remark: ' finance confirmed '
    })

    expect(fetchMock.mock.calls[0]?.[0]).toBe(
      'http://127.0.0.1:3001/api/admin/v1/orders/incidents/vendor-settlements?expenseId=expense%2F1&status=pending&orderNo=DD20260506001&vendorName=Repair+vendor+B&page=1&pageSize=10'
    )
    expect(fetchMock.mock.calls[1]?.[0]).toBe(
      'http://127.0.0.1:3001/api/admin/v1/orders/incidents/expenses/expense%2F1/vendor-settlement'
    )
    expect(fetchMock.mock.calls[1]?.[1]?.method).toBe('POST')
    expect(fetchMock.mock.calls[1]?.[1]?.body).toBe(
      JSON.stringify({
        payableAmount: 1280,
        taxAmount: 76.8,
        payeeAccountName: 'Repair vendor B Co.',
        payeeAccountNo: '6222000011112222',
        payeeBankName: 'Hangzhou Bank',
        plannedPayAt: '2026-05-20T10:00:00.000Z',
        settlementRemark: 'Pay after finance confirmation',
        assetIds: ['https://example.com/vendor-invoice.jpg'],
        status: 'pending'
      })
    )
    expect(fetchMock.mock.calls[2]?.[0]).toBe(
      'http://127.0.0.1:3001/api/admin/v1/orders/incidents/vendor-settlements/settlement%2F1/status'
    )
    expect(fetchMock.mock.calls[2]?.[1]?.method).toBe('PATCH')
    expect(fetchMock.mock.calls[2]?.[1]?.body).toBe(JSON.stringify({ status: 'confirmed', remark: 'finance confirmed' }))
  })

  it('updates incident vendor settlement payment proof with sanitized payloads', async () => {
    const { updateAdminIncidentVendorSettlementPaymentProof } = await import('@/api/aftersale')

    fetchMock.mockResolvedValueOnce(createSuccessPayload({
      id: 'settlement/1',
      status: 'paid',
      paidAmount: 1280,
      paymentMethod: 'bank_transfer',
      paymentReferenceNo: 'PAY-20260506001'
    }))

    await updateAdminIncidentVendorSettlementPaymentProof({
      settlementId: ' settlement/1 ',
      paidAmount: 1280,
      paymentMethod: ' bank_transfer ',
      paymentReferenceNo: ' PAY-20260506001 ',
      paymentProofAssetIds: [' https://example.com/payment-proof.jpg ', '', 42 as any],
      paymentRemark: ' offline bank payment '
    })

    expect(fetchMock.mock.calls[0]?.[0]).toBe(
      'http://127.0.0.1:3001/api/admin/v1/orders/incidents/vendor-settlements/settlement%2F1/payment-proof'
    )
    expect(fetchMock.mock.calls[0]?.[1]?.method).toBe('PATCH')
    expect(fetchMock.mock.calls[0]?.[1]?.body).toBe(
      JSON.stringify({
        paidAmount: 1280,
        paymentMethod: 'bank_transfer',
        paymentReferenceNo: 'PAY-20260506001',
        paymentProofAssetIds: ['https://example.com/payment-proof.jpg'],
        paymentRemark: 'offline bank payment'
      })
    )
  })

  it('submits insurance claim and vendor payment callbacks with sanitized payloads', async () => {
    const {
      retryAdminIncidentVendorPaymentCallback,
      submitAdminIncidentProductionResolutionClaimCallback,
      submitAdminIncidentProductionVendorSettlementPaymentCallback,
      submitAdminIncidentResolutionClaimCallback,
      submitAdminIncidentVendorSettlementPaymentCallback
    } = await import('@/api/aftersale')

    fetchMock
      .mockResolvedValueOnce(createSuccessPayload({ id: 'resolution/1', claimStatus: 'approved', approvedClaimAmount: 860 }))
      .mockResolvedValueOnce(createSuccessPayload({ id: 'settlement/1', status: 'paid', paidAmount: 1280 }))
      .mockResolvedValueOnce(createSuccessPayload({ id: 'resolution/1', channelCallback: { signatureStatus: 'verified' } }))
      .mockResolvedValueOnce(createSuccessPayload({ id: 'settlement/1', channelCallback: { processingStatus: 'processed' } }))
      .mockResolvedValueOnce(createSuccessPayload({ id: 'settlement/1', channelCallback: { processingStatus: 'processed' } }))

    await submitAdminIncidentResolutionClaimCallback({
      resolutionId: ' resolution/1 ',
      channel: ' mock_insurer ',
      channelTransactionNo: ' CLAIM-CB-20260509001 ',
      providerClaimNo: ' INS-20260509001 ',
      claimStatus: ' approved ' as any,
      approvedClaimAmount: 860,
      remark: ' insurer approved ',
      callbackPayload: { event: 'claim_approved' }
    })
    await submitAdminIncidentVendorSettlementPaymentCallback({
      settlementId: ' settlement/1 ',
      paidAmount: 1280,
      paymentMethod: ' bank_transfer ',
      paymentReferenceNo: ' PAY-20260509001 ',
      paymentProofAssetIds: [' https://example.com/payment-callback.jpg ', '', 42 as any],
      paymentRemark: ' bank callback paid ',
      channel: ' mock_bank ',
      channelTransactionNo: ' BANK-CB-20260509001 ',
      callbackPayload: { event: 'payment_success' }
    })
    await submitAdminIncidentProductionResolutionClaimCallback({
      resolutionId: ' resolution/1 ',
      channel: ' insurance_channel ',
      channelTransactionNo: ' CLAIM-PROD-20260509001 ',
      providerClaimNo: ' INS-PROD-20260509001 ',
      claimStatus: ' approved ' as any,
      approvedClaimAmount: 860,
      remark: ' insurer production approved ',
      timestamp: ' 2026-05-09T12:00:00+08:00 ',
      nonce: ' nonce-claim-prod ',
      signature: ' signature-claim-prod ',
      callbackPayload: { event: 'claim_approved' }
    })
    await submitAdminIncidentProductionVendorSettlementPaymentCallback({
      settlementId: ' settlement/1 ',
      paidAmount: 1280,
      paymentMethod: ' bank_transfer ',
      paymentReferenceNo: ' PAY-PROD-20260509001 ',
      paymentProofAssetIds: [' https://example.com/payment-prod.jpg ', '', 42 as any],
      paymentRemark: ' bank production paid ',
      channel: ' bank_channel ',
      channelTransactionNo: ' BANK-PROD-20260509001 ',
      timestamp: ' 2026-05-09T12:05:00+08:00 ',
      nonce: ' nonce-bank-prod ',
      signature: ' signature-bank-prod ',
      callbackPayload: { event: 'payment_success' }
    })
    await retryAdminIncidentVendorPaymentCallback(' cb-job/1 ')

    expect(fetchMock.mock.calls[0]?.[0]).toBe(
      'http://127.0.0.1:3001/api/admin/v1/orders/incidents/resolutions/resolution%2F1/claim-callback'
    )
    expect(fetchMock.mock.calls[0]?.[1]?.method).toBe('POST')
    expect(fetchMock.mock.calls[0]?.[1]?.body).toBe(
      JSON.stringify({
        channel: 'mock_insurer',
        channelTransactionNo: 'CLAIM-CB-20260509001',
        providerClaimNo: 'INS-20260509001',
        claimStatus: 'approved',
        approvedClaimAmount: 860,
        remark: 'insurer approved',
        callbackPayload: { event: 'claim_approved' }
      })
    )
    expect(fetchMock.mock.calls[1]?.[0]).toBe(
      'http://127.0.0.1:3001/api/admin/v1/orders/incidents/vendor-settlements/settlement%2F1/payment-callback'
    )
    expect(fetchMock.mock.calls[1]?.[1]?.method).toBe('POST')
    expect(fetchMock.mock.calls[1]?.[1]?.body).toBe(
      JSON.stringify({
        paidAmount: 1280,
        paymentMethod: 'bank_transfer',
        paymentReferenceNo: 'PAY-20260509001',
        paymentProofAssetIds: ['https://example.com/payment-callback.jpg'],
        paymentRemark: 'bank callback paid',
        channel: 'mock_bank',
        channelTransactionNo: 'BANK-CB-20260509001',
        callbackPayload: { event: 'payment_success' }
      })
    )
    expect(fetchMock.mock.calls[2]?.[0]).toBe(
      'http://127.0.0.1:3001/api/admin/v1/orders/incidents/resolutions/resolution%2F1/production-claim-callback'
    )
    expect(fetchMock.mock.calls[2]?.[1]?.body).toBe(
      JSON.stringify({
        channel: 'insurance_channel',
        channelTransactionNo: 'CLAIM-PROD-20260509001',
        providerClaimNo: 'INS-PROD-20260509001',
        claimStatus: 'approved',
        approvedClaimAmount: 860,
        remark: 'insurer production approved',
        timestamp: '2026-05-09T12:00:00+08:00',
        nonce: 'nonce-claim-prod',
        signature: 'signature-claim-prod',
        callbackPayload: { event: 'claim_approved' }
      })
    )
    expect(fetchMock.mock.calls[3]?.[0]).toBe(
      'http://127.0.0.1:3001/api/admin/v1/orders/incidents/vendor-settlements/settlement%2F1/production-payment-callback'
    )
    expect(fetchMock.mock.calls[3]?.[1]?.body).toBe(
      JSON.stringify({
        paidAmount: 1280,
        paymentMethod: 'bank_transfer',
        paymentReferenceNo: 'PAY-PROD-20260509001',
        paymentProofAssetIds: ['https://example.com/payment-prod.jpg'],
        paymentRemark: 'bank production paid',
        channel: 'bank_channel',
        channelTransactionNo: 'BANK-PROD-20260509001',
        timestamp: '2026-05-09T12:05:00+08:00',
        nonce: 'nonce-bank-prod',
        signature: 'signature-bank-prod',
        callbackPayload: { event: 'payment_success' }
      })
    )
    expect(fetchMock.mock.calls[4]?.[0]).toBe(
      'http://127.0.0.1:3001/api/admin/v1/finance/channel-callback-jobs/cb-job%2F1/retry'
    )
    expect(fetchMock.mock.calls[4]?.[1]?.method).toBe('POST')
  })

  it('exports incident reconciliation rows with sanitized query params', async () => {
    const { exportAdminIncidentReconciliation } = await import('@/api/aftersale')

    fetchMock.mockResolvedValueOnce(createSuccessPayload({
      exportBatchNo: 'ASX202605060001',
      rows: [],
      summary: {},
      csvText: ''
    }))

    await exportAdminIncidentReconciliation({
      from: ' 2026-01-01 ',
      to: ' 2026-12-31 ',
      status: ' confirmed ',
      expenseType: ' repair_invoice ',
      orderNo: ' DD20260506001 ',
      vendorName: ' Repair vendor C '
    } as any)

    expect(fetchMock.mock.calls[0]?.[0]).toBe(
      'http://127.0.0.1:3001/api/admin/v1/orders/incidents/reconciliation/export?from=2026-01-01&to=2026-12-31&status=confirmed&expenseType=repair_invoice&orderNo=DD20260506001&vendorName=Repair+vendor+C'
    )
  })
})
