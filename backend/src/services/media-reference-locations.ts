import type { FileAsset, Prisma } from '@prisma/client'

export type ReferenceAsset = { id: string; url: string; objectKey: string | null }
export type MediaLocation = { ownerType: string; ownerId: string; field: string; location: string; referenceId?: string; purpose?: string; visibility?: string; sort?: number }
type Source = { model: Extract<keyof Prisma.TransactionClient, string>; label: string; key?: string; title?: string; fields: Record<string, string> }
const sources: Source[] = [
  { model: 'brandModelProfile', label: '车型', title: 'model', fields: { images: '车型相册', richContent: '正文' } },
  { model: 'vehicle', label: '车辆', title: 'name', fields: { image: '封面', images: '车辆相册', richContent: '正文' } },
  { model: 'helpArticle', label: '帮助文章', title: 'title', fields: { richContent: '正文' } },
  { model: 'valueFee', label: '增值费用', title: 'name', fields: { descriptionContent: '正文' } },
  { model: 'specialOfferProduct', label: '特惠租车', title: 'id', fields: {} },
  { model: 'store', label: '门店', title: 'name', fields: { images: '相册' } },
  { model: 'campsite', label: '营地', title: 'name', fields: { coverImage: '封面', images: '相册', richContent: '正文' } },
  { model: 'tour', label: '旅游产品', title: 'title', fields: { coverImage: '封面', images: '相册', itinerary: '行程' } },
  { model: 'hostingVehicleModel', label: '托管车型', title: 'name', fields: { image: '封面', images: '相册' } },
  { model: 'rentalRuleDocument', label: '租车须知', title: 'productType', fields: { sections: '章节' } },
  { model: 'communityPost', label: '社区文章', title: 'title', fields: { images: '相册', richContent: '正文' } },
  { model: 'ratingReview', label: '订单评价', title: 'targetName', fields: { images: '图片' } },
  { model: 'salesListing', label: '商城车源', title: 'title', fields: { media: '媒体', publicSnapshot: '展示内容' } },
  { model: 'salesListingRevision', label: '车源历史版本', title: 'title', fields: { media: '媒体', publicSnapshot: '展示内容' } },
  { model: 'contentPageVersion', label: '页面装修历史版本', title: 'pageKey', fields: { snapshot: '版本快照' } },
  { model: 'contentPageBlock', key: 'blockId', label: '页面装修', title: 'pageKey', fields: { config: '区块配置' } },
  { model: 'account', label: '用户', title: 'nickname', fields: { avatarAssetId: '头像' } },
  { model: 'userFeedbackTicket', label: '用户反馈', title: 'title', fields: { images: '图片' } },
  { model: 'orderIncidentReport', label: '售后报案', fields: { imageUrls: '报案图片' } },
  { model: 'supplierSettlementRecovery', label: '财务凭证引用', fields: { proofAssetId: '追偿凭证' } },
  { model: 'supplierSettlement', label: '供应商结算', fields: { proofAssetIds: '凭证', paymentProofAssetIds: '付款凭证' } },
  { model: 'settlementBatch', label: '供应商结算批次', fields: { paymentProofAssetIds: '付款凭证' } },
  { model: 'transferProof', label: '转账凭证', fields: { assetIds: '凭证' } },
  { model: 'commissionSettlementBatch', label: '分润结算批次', fields: { paymentProofAssetIds: '付款凭证' } },
  { model: 'cooperationBillRequest', label: '合作财务凭证', fields: { assetIds: '凭证' } },
  { model: 'cooperationSupplierProduct', label: '供应商产品', fields: { assetIds: '凭证' } },
  { model: 'orderIncidentResolutionLedger', label: '售后结算', fields: { attachments: '附件', agreementAssetIds: '协议' } },
  { model: 'orderIncidentExpenseReview', label: '售后费用', fields: { attachments: '凭证', taxValidationAttachments: '税务凭证' } },
  { model: 'orderIncidentVendorSettlementLedger', label: '供应商付款', fields: { attachments: '附件', paymentProofAttachments: '付款凭证' } },
  { model: 'driverLicenseOcrSession', label: '驾驶证识别', fields: { frontAssetId: '正面', backAssetId: '背面' } },
  { model: 'vehicleOperationRecord', label: '车辆作业', title: 'title', fields: { attachments: '附件' } },
  { model: 'hostingOwnerCarApplication', label: '托管申请', fields: { licenseAssetId: '证件', photoAssetIds: '车辆照片', assetSnapshot: '车辆资料' } },
  { model: 'fulfillmentTaskCompletionResult', label: '履约任务', fields: { attachments: '附件' } },
  { model: 'cooperationProcurementOrder', label: '合作采购', fields: { evidenceAssetIds: '凭证' } },
  { model: 'electronicContract', label: '电子合同', fields: { archiveAssetId: '归档件', evidenceAssetId: '凭证' } },
  { model: 'acceptancePhotoEvidence', key: 'assetId', title: 'vehicleLabel', label: '验收照片', fields: { assetId: '取证照片' } },
  { model: 'vehicleSaleApplication', label: '卖车申请', fields: { imageAssetIds: '申请图片' } },
  { model: 'salesTransactionFinancialEvent', label: '交易财务凭证', fields: { evidence: '凭证' } }
]

function aliases(value: string) {
  const candidates = [value]
  if (/^(?:https?:\/\/|\/)/i.test(value)) {
    try {
      const url = new URL(value.replaceAll('&amp;', '&'), 'https://media.invalid')
      candidates.push(url.pathname, decodeURIComponent(url.pathname))
    } catch { /* Keep the exact legacy value. */ }
  }
  return candidates
}

function visitMedia(value: unknown, position: string, visit: (token: string, position: string) => void) {
  if (typeof value === 'string') {
    visit(value, position)
    if (value.includes('<')) {
      let index = 0
      for (const tag of value.matchAll(/<(?:img|video|source)\b[^>]*>/gi)) {
        index++
        for (const attr of tag[0].matchAll(/\b(src|poster|data-asset-id)\s*=\s*(?:"([^"]+)"|'([^']+)'|([^\s>]+))/gi)) {
          visit(attr[2] ?? attr[3] ?? attr[4], `${position}第 ${index} 个媒体${attr[1] === 'poster' ? '封面' : ''}`)
        }
      }
    }
  } else if (Array.isArray(value)) {
    value.forEach((item, index) => visitMedia(item, `${position}第 ${index + 1} ${position === '正文' ? '段' : position.endsWith('相册') ? '张' : '项'}`, visit))
  } else if (value && typeof value === 'object') {
    const record = value as Record<string, unknown>
    // A rich document carries a redundant asset manifest. Prefer editable node locations.
    if (Array.isArray(record.nodes)) {
      visitMedia(record.nodes, position, visit)
      if (Array.isArray(record.assets)) visitMedia(record.assets, position + '素材清单', visit)
    }
    else {
      for (const [key, item] of Object.entries(record)) {
        const labels: Record<string,string> = { poster: '视频封面', posterUrl: '视频封面', posterAssetId: '视频封面', backgroundImage: '背景图', coverImage: '封面', icon: '图标', slides: '轮播', banners: '横幅' }
        visitMedia(item, labels[key] ? `${position}·${labels[key]}` : position, visit)
      }
    }
  }
}

export async function findMediaLocations(db: Prisma.TransactionClient, assets: ReferenceAsset[]) {
  const result = new Map(assets.map(asset => [asset.id, [] as MediaLocation[]]))
  if (!assets.length) return result
  const byToken = new Map<string, Set<string>>()
  for (const asset of assets) {
    for (const value of [asset.id, asset.url, asset.objectKey, asset.objectKey && '/' + asset.objectKey, `/api/v1/media-assets/${asset.id}/content`]) {
      if (!value) continue
      for (const key of aliases(value)) {
        const bucket = byToken.get(key) ?? new Set<string>()
        bucket.add(asset.id)
        byToken.set(key, bucket)
      }
    }
  }
  const refs = await db.fileAssetReference.findMany({ where: { assetId: { in: assets.map(asset => asset.id) } }, orderBy: [{ ownerType: 'asc' }, { ownerId: 'asc' }, { sort: 'asc' }] })
  const refOwnerIds = new Set(refs.map(ref => ref.ownerId))
  const ownerNames = new Map<string, string>()
  const known = new Set<string>()
  const matchedOwners = new Set<string>()
  function add(assetId: string, location: MediaLocation) {
    const key = JSON.stringify([assetId, location.ownerType, location.ownerId, location.field, location.location])
    if (known.has(key)) return
    known.add(key)
    result.get(assetId)!.push(location)
    matchedOwners.add(JSON.stringify([assetId, location.ownerType, location.ownerId, location.field]))
  }
  const pendingUploads = await db.fileAsset.findMany({
    where: { id: { in: assets.map(asset => asset.id) }, uploadSession: { OR: [{ status: 'promoting' }, { status: 'draft', expiresAt: { gt: new Date() } }] } },
    select: { id: true, uploadSessionId: true }
  })
  for (const asset of pendingUploads) add(asset.id, { ownerType: 'uploadSession', ownerId: asset.uploadSessionId!, field: 'draft', location: `上传草稿 → ${asset.uploadSessionId} → 正在编辑或归档` })
  for (const source of sources) {
    const key = source.key ?? 'id'
    const select = Object.fromEntries([key, source.title, ...Object.keys(source.fields)].filter(Boolean).map(name => [name, true]))
    const pageDetails = source.model === 'contentPageBlock' ? { title: true, page: { select: { title: true } } }
      : source.model === 'contentPageVersion' ? { versionNo: true, page: { select: { title: true } } } : {}
    const model = db[source.model] as unknown as { findMany(args: object): Promise<Record<string, unknown>[]> }
    const orderBy = source.model === 'contentPageBlock' ? [{ pageKey: 'asc' }, { blockId: 'asc' }] : { [key]: 'asc' }
    let skip = 0
    while (true) {
      const rows = await model.findMany({ select: { ...select, ...pageDetails }, orderBy, skip, take: 250 })
      for (const row of rows) {
        const ownerId = String(row[key])
        const pageTitle = (row.page as { title: string } | undefined)?.title
        let title = source.title && row[source.title] ? String(row[source.title]) : ownerId
        if (source.model === 'contentPageBlock') title = `${pageTitle || row.pageKey} → ${row.title || ownerId}`
        if (source.model === 'contentPageVersion') title = `${pageTitle || row.pageKey} → 第 ${row.versionNo} 版`
        if (refOwnerIds.has(ownerId)) ownerNames.set(`${source.model}/${ownerId}`, `${source.label} → ${title}`)
        for (const [field, label] of Object.entries(source.fields)) {
          visitMedia(row[field], label, (value, position) => {
            for (const token of aliases(value)) for (const assetId of byToken.get(token) ?? []) {
              if (position.includes('素材清单') && matchedOwners.has(JSON.stringify([assetId, source.model, ownerId, field]))) continue
              add(assetId, { ownerType: source.model, ownerId, field, location: `${source.label} → ${title} → ${position}` })
            }
          })
        }
      }
      if (rows.length < 250) break
      skip += rows.length
    }
  }
  const models: Record<string, string> = { vehicle_model: 'brandModelProfile', brand_model_profile: 'brandModelProfile', help_article: 'helpArticle', value_fee: 'valueFee', community_post: 'communityPost', rating: 'ratingReview', users: 'account', special_offer: 'specialOfferProduct', order_incident_report: 'orderIncidentReport', vehicle_operation_record: 'vehicleOperationRecord', vehicle_sale_application: 'vehicleSaleApplication', cooperation_procurement_order: 'cooperationProcurementOrder', hosting_owner_car_application: 'hostingOwnerCarApplication', 'electronic-contract': 'electronicContract' }
  const ownerLabels: Record<string, string> = { consignment_mandate: '寄售委托', fulfillment_task: '履约任务', order: '订单', sales_transaction_order: '销售订单', service_work_order: '服务工单', mall_delivery_task: '商城交付', 'vehicle-acceptance-task': '验车任务', contract_template: '合同模板', 'cooperation-bill-request': '合作付款申请', 'cooperation-bill': '合作账单', contact: '联系人' }
  const fieldLabels: Record<string, string> = { images: '相册', media: '图片与视频', richContent: '正文', descriptionContent: '费用说明', coverImage: '封面', avatarAssetId: '头像', evidence: '凭证', proofs: '凭证', attachments: '附件', assetIds: '附件', file: '文件', authorization: '授权书', imageAssets: '图片', archive: '归档件', transferEvidence: '过户凭证' }
  for (const ref of refs) {
    const model = models[ref.ownerType] ?? ref.ownerType
    const stored = result.get(ref.assetId)!.find(location => location.ownerType === model && location.ownerId === ref.ownerId && location.field === ref.field && !location.referenceId)
    if (stored) {
      Object.assign(stored, { referenceId: ref.id, purpose: ref.purpose, visibility: ref.visibility, sort: ref.sort })
      continue
    }
    const owner = ownerNames.get(`${model}/${ref.ownerId}`) ?? `${ownerLabels[ref.ownerType] ?? '业务记录'} → ${ref.ownerId}`
    const field = fieldLabels[ref.field] ?? `附件字段 ${ref.field}`
    add(ref.assetId, { ownerType: ref.ownerType, ownerId: ref.ownerId, field: ref.field, referenceId: ref.id, purpose: ref.purpose, visibility: ref.visibility, sort: ref.sort, location: `${owner} → ${field}（第 ${ref.sort + 1} 项）` })
  }
  return result
}

export async function findSharedMediaFiles(tx: Prisma.TransactionClient, assets: Array<Pick<FileAsset, 'id' | 'objectKey' | 'storageProvider' | 'path'>>) {
  const selectedIds = assets.map(asset => asset.id)
  const keys = assets.flatMap(asset => asset.objectKey ? [asset.objectKey] : [])
  const paths = assets.filter(asset => !asset.objectKey && asset.storageProvider === 'local').map(asset => asset.path)
  if (keys.length || paths.length) {
    return tx.fileAsset.findMany({ where: { id: { notIn: selectedIds }, OR: [{ objectKey: { in: keys } }, { objectKey: null, path: { in: paths } }] }, select: { id: true, objectKey: true, path: true, filename: true } })
  }
  return []
}
