import { ACCEPTANCE_CHECKS, type AcceptanceContent } from './vehicle-acceptance-content.js'

/** 仅渲染冻结快照；所有业务文本转义，打印不能变更订单状态。 */
export function renderAcceptancePrint(input: {
  format: 'a4' | 'thermal80'
  taskNo: string
  orderNo: string
  action: string
  licensePlate: string
  version: number
  contentHash: string
  content: AcceptanceContent
  photos: Record<string, string>
  signatures: Array<{ role: string; signedAt: string; mode?: string; paperId?: string | null; strokes: Array<Array<{ x: number; y: number }>> }>
}) {
  const escape = (value: unknown) => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!))
  const c = input.content, thermal = input.format === 'thermal80'
  const results: Record<string, string> = { normal: '正常', abnormal: '异常', not_applicable: '不适用', unchecked: '未检查' }
  const positions: Record<string, string> = { front: '车头', rear: '车尾', left: '左侧', right: '右侧', interior: '内饰', dashboard: '仪表', equipment: '设备', other: '其他' }
  const comparisons: Record<string, string> = { unverified: '待核实', existing: '已有损坏', new_or_worse: '新增或加重' }
  const actions: Record<string, string> = { pickup: '取车交付', return: '还车接收', hosting_verify: '托管接收', cooperation_intake: '合作停车入场接收', cooperation_exit: '合作停车离场交付', cooperation_pickup: '合作车辆取车交付', cooperation_return: '合作车辆还车接收' }
  const photo = (id: string | null) => {
    const src = id && input.photos[id]
    if (!src || !/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(src)) throw new Error('完整验收照片未加载，禁止输出不完整A4单据')
    return `<img alt="验收照片" src="${src}">`
  }
  const signatures = ['staff', 'customer'].map(role => {
    const signature = input.signatures.find(item => item.role === role)
    let drawing = ''
    if (signature?.mode === 'paper') {
      drawing = `<p>纸签已核验；签回原件记录：${escape(signature.paperId)}。本输出不替代已签纸质扫描件。</p><p>复核入账时间：${escape(signature.signedAt)}</p>`
    } else if (signature) {
      const lines = signature.strokes.map(stroke => {
        const points = stroke.map(p => {
          if (!Number.isFinite(p.x) || !Number.isFinite(p.y) || p.x < 0 || p.x > 1 || p.y < 0 || p.y > 1) throw new Error('签名数据无效')
          return `${p.x * 300},${p.y * 120}`
        }).join(' ')
        return `<polyline points="${points}" fill="none" stroke="#000" stroke-width="1.5"/>`
      }).join('')
      drawing = `<svg viewBox="0 0 300 120" aria-label="手写签名">${lines}</svg><p>${escape(signature.signedAt)}</p>`
    }
    return `<section class="signature"><strong>${role === 'staff' ? '工作人员' : '客户'}签字</strong>${drawing || '<div class="blank">签字：________________　日期：____________</div>'}</section>`
  }).join('')
  return `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline';"><title>车辆交接验收单</title><style>
    @page{size:${thermal ? '80mm auto' : 'A4'};margin:${thermal ? '4mm' : '15mm'}}
    *{box-sizing:border-box}body{margin:0 auto;max-width:${thermal ? '72mm' : '180mm'};font:14px/1.65 sans-serif;color:#000;background:#fff;overflow-wrap:anywhere}h1{font-size:${thermal ? '18px' : '23px'};text-align:center}h2{font-size:15px}table{border-collapse:collapse;width:100%}th,td{border:1px solid #555;padding:5px;text-align:left}tr,figure,.signature{break-inside:avoid}figure{margin:10px 0}img{max-width:100%;max-height:110mm;object-fit:contain}svg{display:block;width:70mm;max-width:100%;height:28mm}.blank{min-height:22mm;padding-top:8mm}p{margin:5px 0}.hash{font-size:11px}.notice{border:1px solid #333;padding:8px}
    </style></head><body><h1>车辆交接${thermal ? '清单（摘要）' : '验收单'}</h1>
    <p class="notice">${thermal ? '80mm热敏摘要，不含完整照片，不能替代完整纸质验收单或电子签署证据。' : '请核对本版本全部内容和附件。纸质签署后需回传完整签字页及附件并完成复核。'}打印不是必经步骤，打印本身不完成订单。</p>
    <p>任务：${escape(input.taskNo)}　订单：${escape(input.orderNo)}</p><p>车牌：${escape(input.licensePlate || '未登记')}　动作：${escape(actions[input.action] ?? '车辆交接')}　版本：${input.version}</p><p class="hash">快照校验：${escape(input.contentHash)}</p>
    <p>里程：${escape(c.mileage)}公里　油量：${escape(c.fuelPercent ?? '未记录')}　电量：${escape(c.batteryPercent ?? '未记录')}　水量：${escape(c.waterPercent ?? '未记录')}</p>
    <table><thead><tr><th>项目</th><th>结果与说明</th></tr></thead><tbody>${c.checks.map(item => `<tr><td>${escape(ACCEPTANCE_CHECKS.find(check => check.code === item.code)?.label)}</td><td>${escape(results[item.result])} ${escape(item.remark)}</td></tr>`).join('')}</tbody></table>
    <h2>局部损坏（${c.damages.length}项）</h2>${c.damages.map(d => `<section><p>${escape(d.position)}：${escape(d.description)}（${escape(comparisons[d.comparison])}）</p>${thermal ? '' : `<figure>${photo(d.overviewAssetId)}<figcaption>全景定位</figcaption></figure><figure>${photo(d.detailAssetId)}<figcaption>局部特写</figcaption></figure>`}</section>`).join('')}
    <h2>车况照片（${c.photos.length}张）</h2>${thermal ? '<p>请在本人订单中查阅完整车况照片。</p>' : c.photos.map((p, i) => `<figure>${photo(p.assetId)}<figcaption>${i + 1}. ${escape(positions[p.position])} ${escape(p.remark)}</figcaption></figure>`).join('')}
    <p>结论：${escape(({normal:'正常交接',exception:'异常待处理',pending:'待检查',refused:'拒绝确认'})[c.conclusion])}　${escape(c.remark)}</p>${thermal ? '' : signatures}</body></html>`
}
