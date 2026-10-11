import { describe, expect, it } from 'vitest'
import { matchesMallApplicationAttachmentKey } from '../src/routes/v1/mall.js'
import { matchesCommissionSettlementProofKey } from '../src/routes/admin-commission.js'
import { matchesSupplierSettlementProofKey } from '../src/routes/admin-supplier-settlements.js'
import { matchesStaticParkingMediaKey } from '../src/routes/static-parking-custody.js'
import { matchesContractTemplateKey } from '../src/routes/contract-template-management.js'
import { matchesContractArchiveKey, matchesContractTemplateAssetKey } from '../src/services/electronic-contract-service.js'

describe('private media route key hardening', () => {
  it('accepts only the exact mall attachment descriptor and namespace', () => {
    const valid = 'media/private/mall/application-1/attachment/photo.png'
    expect(matchesMallApplicationAttachmentKey(valid, 'application-1', 'media')).toBe(true)
    for (const key of [
      'other/private/mall/application-1/attachment/photo.png',
      'media/private/mall/application-2/attachment/photo.png',
      'media/private/mall/application-1/settlement/photo.png',
      'media/private/mall/application-1/attachment/nested/photo.png',
      'media/private/mall/application-1/attachment/../secret.png'
    ]) expect(matchesMallApplicationAttachmentKey(key, 'application-1', 'media')).toBe(false)
  })

  it('binds finance proof readers to their own entity and purpose', () => {
    expect(matchesCommissionSettlementProofKey('private/finance/batch-1/transfer-proof/proof.png', 'batch-1')).toBe(true)
    expect(matchesCommissionSettlementProofKey('dev/private/finance/batch-1/transfer-proof/proof.png', 'batch-1', 'dev')).toBe(true)
    expect(matchesCommissionSettlementProofKey('dev/private/finance/batch-2/transfer-proof/proof.png', 'batch-1', 'dev')).toBe(false)
    expect(matchesSupplierSettlementProofKey('private/finance/batch-1/settlement/proof.png', 'batch-1')).toBe(true)
    expect(matchesSupplierSettlementProofKey('private/finance/batch-1/transfer-proof/proof.png', 'batch-1')).toBe(false)
    expect(matchesSupplierSettlementProofKey('private/finance/batch-1/settlement/nested/proof.png', 'batch-1')).toBe(false)
  })

  it('allows only known static parking media purposes for the application', () => {
    expect(matchesStaticParkingMediaKey('media/private/static-parking/application-1/check-in/car.png', 'application-1', 'media')).toBe(true)
    expect(matchesStaticParkingMediaKey('media/private/static-parking/application-1/video/car.mp4', 'application-1', 'media')).toBe(true)
    expect(matchesStaticParkingMediaKey('media/private/static-parking/application-2/check-in/car.png', 'application-1', 'media')).toBe(false)
    expect(matchesStaticParkingMediaKey('media/private/static-parking/application-1/attachment/car.png', 'application-1', 'media')).toBe(false)
  })

  it('uses stable contract template and archive descriptors', () => {
    expect(matchesContractTemplateKey('media/private/contracts/template-rental-pdf-v1-3/template/template.pdf', 'rental-pdf-v1', 3, 'media')).toBe(true)
    expect(matchesContractTemplateKey('media/private/contracts/template-rental-pdf-v1-3/template/other/template.pdf', 'rental-pdf-v1', 3, 'media')).toBe(false)
    expect(matchesContractTemplateAssetKey('media/private/contracts/template-rental-pdf-v1-3/template/template.pdf', 'rental-pdf-v1', 3, 'media')).toBe(true)
    expect(matchesContractTemplateAssetKey('media/private/contracts/template-rental-pdf-v1-2/template/template.pdf', 'rental-pdf-v1', 3, 'media')).toBe(false)
    expect(matchesContractArchiveKey('media/private/contracts/contract-1/signed/archive.pdf', 'contract-1', 'media')).toBe(true)
    expect(matchesContractArchiveKey('media/private/contracts/contract-1/evidence/archive.zip', 'contract-1', 'media')).toBe(false)
  })
})
