import {
  ACCEPTANCE_CHECKS,
  acceptanceDefinitions,
  type AcceptanceContent
} from './vehicle-acceptance-content.js'

export function acceptanceActionLabel(action: string) {
  const actions: Record<string, string> = {
    partner_supply: '合作方供车接收',
    cooperation_service: '合作服务到场验收',
    showroom: '样车接收',
    hosting_owner: '托管接收',
    consignment: '寄售实车接收',
    vehicle_intake: '车辆入场接收',
    pickup: '取车交付',
    return: '还车接收',
    hosting_verify: '托管接收',
    cooperation_intake: '合作停车入场接收',
    cooperation_exit: '合作停车离场交付',
    cooperation_pickup: '合作车辆取车交付',
    cooperation_return: '合作车辆还车接收'
  }
  return actions[action] ?? '车辆现场交接'
}

/** 仅渲染冻结快照；所有业务文本转义，打印不能变更订单状态。 */
export function renderAcceptancePrint(input: {
  format: 'a4' | 'thermal80'
  taskNo: string
  orderNo: string
  action: string
  licensePlate: string
  superseded?: boolean
  disputed?: boolean
  version: number
  contentHash: string
  content: AcceptanceContent
  definitions?: { checks: Array<{ code: string; label: string }>; inventory: Array<{ code: string; label: string }> }
  baseline?: AcceptanceContent | null
  details?: { vehicleName?: string; vin?: string; storeName?: string; contractNo?: string }
  photos: Record<string, string>
  intakeDetails?: Array<{ label:string; value:string }>
  fees?: Array<{ reason: string; amount: number }>
  signatures: Array<{ role: string; signedAt: string; strokes: Array<Array<{ x: number; y: number }>> }>
}) {
  const escape = (value: unknown) =>
    String(value ?? '').replace(
      /[&<>"']/g,
      (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!
    )
  const c = input.content,
    thermal = input.format === 'thermal80'
  const results: Record<string, string> = {
    normal: '正常',
    abnormal: '异常',
    not_applicable: '不适用',
    unchecked: '未检查'
  }
  const positions: Record<string, string> = {
    front: '车头',
    rear: '车尾',
    left: '左侧',
    right: '右侧',
    interior: '内饰',
    dashboard: '仪表',
    equipment: '设备',
    other: '其他'
  }
  const comparisons: Record<string, string> = {
    unverified: '待核实',
    existing: '已有损坏',
    new_or_worse: '新增或加重',
    new: '新增损伤',
    worsened: '旧伤加重'
  }
  const details = input.details
  const definitions = input.definitions ?? acceptanceDefinitions
  const baseline = input.baseline
  const checkLabel = (code: string) =>
    (c.templateVersion === 'vehicle-acceptance-v2' ? definitions.checks : ACCEPTANCE_CHECKS).find(
      (i) => i.code === code
    )?.label ?? code
  const verdict =
    c.templateVersion === 'vehicle-acceptance-v2' && c.decision
      ? { accepted: '确认接收', conditional: '附问题接收', reinspect: '整改复验', rejected: '拒绝接收' }[
          c.decision
        ]
      : null
  const photo = (id: string | null) => {
    const src = id && input.photos[id]
    if (!src || !/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(src))
      throw new Error('完整验收照片未加载，禁止输出不完整A4单据')
    return `<img alt="验收照片" src="${src}">`
  }
  const intakeSigners: Record<string, string> = {
    partner_supply: '合作方授权移交人',
    cooperation_service: '合作方授权移交人',
    hosting_owner: '托管车主或授权移交人',
    showroom: '供方授权移交人',
    consignment: '寄售委托人或授权移交人'
  }
  const externalSigner = intakeSigners[input.action]
  const damageKinds = { scratch: '划痕', crack: '裂痕', dent: '凹痕', paint: '油漆脱落' }
  const signatures = ['staff', 'customer']
    .map((role) => {
      const signature = input.signatures.find((item) => item.role === role)
      let drawing = ''
      if (signature) {
        const lines = signature.strokes
          .map((stroke) => {
            const points = stroke
              .map((p) => {
                if (
                  !Number.isFinite(p.x) ||
                  !Number.isFinite(p.y) ||
                  p.x < 0 ||
                  p.x > 1 ||
                  p.y < 0 ||
                  p.y > 1
                )
                  throw new Error('签名数据无效')
                return `${p.x * 300},${p.y * 120}`
              })
              .join(' ')
            return `<polyline points="${points}" fill="none" stroke="#000" stroke-width="1.5"/>`
          })
          .join('')
        drawing = `<svg viewBox="0 0 300 120" aria-label="手写签名">${lines}</svg><p>${escape(signature.signedAt)}</p>`
      }
      return `<section class="signature"><strong>${role === 'staff' ? (externalSigner ? '门店接收人' : '工作人员') : (externalSigner ?? '客户')}签字</strong>${drawing || '<p>待在线签署</p>'}</section>`
    })
    .join('')
  return `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline';"><title>车辆交接验收单</title><style>
    @page{size:${thermal ? 'auto' : 'A4'};margin:${thermal ? '4mm' : '15mm'}}
    *{box-sizing:border-box}body{margin:0 auto;max-width:${thermal ? '72mm' : '180mm'};font:14px/1.65 sans-serif;color:#000;background:#fff;overflow-wrap:anywhere}h1{font-size:${thermal ? '18px' : '23px'};text-align:center}h2{font-size:15px}table{border-collapse:collapse;width:100%}th,td{border:1px solid #555;padding:5px;text-align:left}tr,figure,.signature{break-inside:avoid}figure{margin:10px 0}img{max-width:100%;max-height:110mm;object-fit:contain}svg{display:block;width:70mm;max-width:100%;height:28mm}.blank{min-height:22mm;padding-top:8mm}p{margin:5px 0}.hash{font-size:11px}.notice{border:1px solid #333;padding:8px}
    </style></head><body><h1>车辆交接${thermal ? '清单（摘要）' : '验收单'}</h1>
    ${input.superseded ? '<p>历史冻结版本，已由后续版本更正。</p>' : input.disputed ? '<p>本版本存在验收异议，待处理。</p>' : ''}<p class="notice">${thermal ? '80mm热敏摘要，不含完整照片，请在本次交接单中查阅完整电子验收资料。' : '请核对本版本全部内容和附件。打印仅用于查阅，不改变电子签署状态。'}</p>
    <p>任务：${escape(input.taskNo)}　${externalSigner ? '来源单' : '订单'}：${escape(input.orderNo)}</p><p>车牌：${escape(input.licensePlate || '未登记')}　动作：${escape(acceptanceActionLabel(input.action))}　版本：${input.version}</p><p class="hash">快照校验：${escape(input.contentHash)}</p>
    ${details ? `<p>车型：${escape(details.vehicleName)}　车辆识别号：${escape(details.vin)}　门店：${escape(details.storeName)}　合同：${escape(details.contractNo)}</p>` : ''}
    ${(input.intakeDetails ?? []).map(i => `<p>${escape(i.label)}：${escape(i.value)}</p>`).join('')}
    ${baseline ? `<h2>交车对照</h2><p>交车里程 ${escape(baseline.mileage)} 公里　交车油量 ${escape(baseline.fuelPercent)}%</p>` : ''}
    <p>里程：${escape(c.mileage)}公里　油量：${escape(c.fuelPercent ?? '未记录')}　电量：${escape(c.batteryPercent ?? '未记录')}　水量：${escape(c.waterPercent ?? '未记录')}</p>
    ${c.templateVersion === 'vehicle-acceptance-v2' ? `<h2>车辆读数、钥匙与随车物品</h2><p>交接时间：${escape(c.handoverAt)}　下次保养里程：${escape(c.nextMaintenanceMileage)}　尿素：${escape(c.urea && { full: '已加满', refill: '需补充', not_applicable: '不适用' }[c.urea])}</p><table><tbody>${c.inventory.map((i) => `<tr><td>${escape(definitions.inventory.find((d) => d.code === i.code)?.label)}</td><td>${baseline?.templateVersion === 'vehicle-acceptance-v2' ? `交出 ${escape(baseline.inventory.find((prev) => prev.code === i.code)?.quantity)} ／ 收回 ` : ''}${escape(i.quantity)}</td><td>${escape(i.state)}</td><td>${escape(i.remark)}</td></tr>`).join('')}${c.extras.map((i) => `<tr><td>${escape(i.name)}</td><td>${i.quantity}</td><td>${escape(i.state)}</td></tr>`).join('')}</tbody></table><p>功能核验：${c.acknowledgements.inspection ? '已确认' : '未确认'}　交接条款：${c.acknowledgements.terms ? '已确认' : '未确认'}</p>${input.action === 'pickup' ? `<p>使用培训：${c.acknowledgements.training ? '已完成' : '未完成'}　试驾：${c.acknowledgements.trialDrive ? '已完成' : '未完成'}　安全告知：${c.acknowledgements.safety ? '已完成' : '未完成'}</p>` : ''}<h2>车辆功能检查（32项）</h2>` : ''}
    <table><thead><tr><th>项目</th><th>结果与说明</th></tr></thead><tbody>${c.checks.map((item) => `<tr><td>${escape(checkLabel(item.code))}</td><td>${baseline ? `交车 ${escape(results[baseline.checks.find((prev) => prev.code === item.code)?.result ?? 'unchecked'])} ／ 还车 ` : ''}${escape(results[item.result])} ${escape(item.remark)}</td></tr>`).join('')}</tbody></table>
    <h2>局部损坏（${c.damages.length}项）</h2>${c.damages.map((d) => `<section><p>${'side' in d && d.side && d.type ? `${escape(positions[d.side])} ${escape(damageKinds[d.type])} ` : ''}${escape(d.position)}：${escape(d.description)}（${escape(comparisons[d.comparison])}）${'disposition' in d && d.disposition === 'repair' ? ' · 转维修处理' : ''}</p>${thermal ? '' : `<figure>${photo(d.overviewAssetId)}<figcaption>全景定位</figcaption></figure><figure>${photo(d.detailAssetId)}<figcaption>局部特写</figcaption></figure>`}</section>`).join('')}
    <h2>车况照片（${c.photos.length}张）</h2>${thermal ? '<p>请在本次交接单中查阅完整车况照片。</p>' : c.photos.map((p, i) => `<figure>${photo(p.assetId)}<figcaption>${i + 1}. ${escape(('label' in p && p.label) || positions[p.position])} ${escape(p.remark)}</figcaption></figure>`).join('')}
    ${input.fees?.length ? `<h2>本次费用依据</h2>${input.fees.map((f) => `<p>${escape(f.reason)}　¥${(f.amount / 100).toFixed(2)}</p>`).join('')}` : ''}
    ${c.templateVersion === 'vehicle-acceptance-v2' && c.decision === 'conditional' ? [
      c.custodyContact && `<p>车辆保管人：${escape(c.custodyContact)}</p>`,
      c.followupContact && `<p>整改跟进人：${escape(c.followupContact)}</p>`
    ].filter(Boolean).join('') : ''}
    <p>结论：${escape(verdict ?? { normal: '正常交接', exception: '异常待处理', pending: '待检查', refused: '拒绝确认' }[c.conclusion])}　${escape(c.remark)}</p>${thermal ? '' : signatures}</body></html>`
}
