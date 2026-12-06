import { createHash } from 'node:crypto'
import { z } from 'zod'

export const ACCEPTANCE_CHECKS = [
  { code: 'exterior', label: '车身外观与玻璃' },
  { code: 'tyres', label: '轮胎与仪表' },
  { code: 'interior', label: '内饰及清洁' },
  { code: 'equipment', label: '房车电器与水路' },
  { code: 'inventory', label: '钥匙证件及随车物品' }
] as const

const assetId = z.string().trim().min(1).max(100)
const legacySchema = z
  .object({
    templateVersion: z.literal('vehicle-acceptance-v1'),
    mileage: z.number().int().min(0).max(10000000).nullable(),
    fuelPercent: z.number().min(0).max(100).nullable(),
    batteryPercent: z.number().min(0).max(100).nullable(),
    waterPercent: z.number().min(0).max(100).nullable(),
    checks: z
      .array(
        z
          .object({
            code: z.enum(['exterior', 'tyres', 'interior', 'equipment', 'inventory']),
            result: z.enum(['unchecked', 'normal', 'abnormal', 'not_applicable']),
            remark: z.string().trim().max(1000)
          })
          .strict()
      )
      .length(5)
      .refine((items) => new Set(items.map((item) => item.code)).size === 5, '验收项目不能重复'),
    photos: z
      .array(
        z
          .object({
            assetId,
            position: z.enum([
              'front',
              'rear',
              'left',
              'right',
              'interior',
              'dashboard',
              'equipment',
              'other'
            ]),
            remark: z.string().trim().max(500)
          })
          .strict()
      )
      .max(100),
    damages: z
      .array(
        z
          .object({
            id: z.string().trim().min(1).max(100),
            position: z.string().trim().min(1).max(100),
            description: z.string().trim().min(1).max(1000),
            comparison: z.enum(['unverified', 'existing', 'new_or_worse']),
            overviewAssetId: assetId.nullable(),
            detailAssetId: assetId.nullable()
          })
          .strict()
      )
      .max(100)
      .refine((items) => new Set(items.map((item) => item.id)).size === items.length, '损坏编号不能重复'),
    conclusion: z.enum(['pending', 'normal', 'exception', 'refused']),
    remark: z.string().trim().max(2000)
  })
  .strict()

export function legacyAcceptanceContent(): z.infer<typeof legacySchema> {
  return {
    templateVersion: 'vehicle-acceptance-v1',
    mileage: null,
    fuelPercent: null,
    batteryPercent: null,
    waterPercent: null,
    checks: ACCEPTANCE_CHECKS.map((item) => ({ code: item.code, result: 'unchecked', remark: '' })),
    photos: [],
    damages: [],
    conclusion: 'pending',
    remark: ''
  }
}

const functionGroups = [
  [
    '驾驶、机械与车身',
    [
      ['engine', '发动机舱', '检查机油、冷却液、刹车油和变速箱油液位'],
      ['battery', '蓄电池', '核对电量及接线牢固度'],
      ['lights', '灯光系统', '检查大灯、转向灯、刹车灯和倒车灯'],
      ['wheels', '轮胎', '检查气压、胎纹及破损'],
      ['chassis', '底盘', '检查漏油和漏水痕迹'],
      ['instruments', '仪表', '检查仪表盘指示灯'],
      ['wipers', '雨刮', '检查雨刮及玻璃水'],
      ['cab_ac', '驾驶室空调', '检查驾驶室空调运行'],
      ['cab_nav', '驾驶室导航', '检查导航及倒车影像'],
      ['windshield', '玻璃', '检查挡风玻璃裂纹'],
      ['cab_windows', '驾驶室车窗', '检查主副驾车窗升降'],
      ['windows', '门窗', '检查开裂及启闭'],
      ['awning', '遮阳棚', '检查展开、收回和锁止'],
      ['vent', '换气扇', '检查伸缩和运转'],
      ['screen', '纱窗', '检查防蚊网完整性'],
      ['cupboards', '柜门', '检查拉手、启闭和锁扣']
    ]
  ],
  [
    '水路、电器与生活区',
    [
      ['fresh_tank', '清水箱', '检查显示及渗漏'],
      ['grey_tank', '灰水箱', '检查显示及渗漏'],
      ['black_tank', '黑水箱', '核对清洁及马桶密封'],
      ['pump', '水泵', '关龙头后检查有无间歇自启'],
      ['hot_water', '热水', '检查热水系统，禁止干烧'],
      ['taps', '水龙头', '检查厨卫水龙头及软管渗漏'],
      ['living_ac', '驻车空调', '检查生活区空调运行'],
      ['fridge', '冰箱', '检查清洁及制冷'],
      ['hob', '电磁炉', '检查带载加热'],
      ['microwave', '微波炉', '检查带载加热'],
      ['inverter', '逆变器', '检查 220V 输出'],
      ['heater', '暖风', '检查柴暖点火及出风'],
      ['cushions', '坐垫', '核对安装及清洁'],
      ['mattress', '床垫', '检查清洁及污渍'],
      ['curtains', '窗帘', '检查完整及污渍'],
      ['living_nav', '生活区导航', '清除前客导航隐私并核对就绪状态']
    ]
  ]
] as const

const itemGroups = [
  [
    '随车钥匙',
    [
      ['ignition', '启动钥匙'],
      ['cabin', '起居室钥匙'],
      ['luggage', '行李箱钥匙'],
      ['black_key', '黑水箱钥匙'],
      ['fresh_key', '清水箱钥匙'],
      ['rail', '上车扶手钥匙']
    ]
  ],
  [
    '随车证件',
    [
      ['registration', '行驶证'],
      ['insurance', '保单副本']
    ]
  ],
  [
    '随车工具',
    [
      ['triangle', '三角警示牌'],
      ['vest', '反光背心'],
      ['extinguisher', '灭火器'],
      ['tools', '底盘工具包'],
      ['cable', '外接电源线'],
      ['hose', '水管及接头'],
      ['awning_handle', '遮阳棚摇杆'],
      ['ladder', '额头床爬梯'],
      ['tv_remote', '电视遥控器'],
      ['ac_remote', '空调遥控器']
    ]
  ]
] as const

export const acceptanceDefinitions = {
  checks: functionGroups.flatMap(([group, items]) =>
    items.map(([code, label, hint]) => ({ code, label, group, hint }))
  ),
  inventory: itemGroups.flatMap(([group, items]) => items.map(([code, label]) => ({ code, label, group })))
}
const quantity = z.number().int().nonnegative().max(10000)
const remark = z.string().trim().max(1000)
function matchesCodes(items: Array<{ code: string }>, definitions: Array<{ code: string }>) {
  const codes = new Set(items.map((item) => item.code))
  return items.length === definitions.length && definitions.every((item) => codes.has(item.code))
}

const paperSchema = legacySchema.extend({
  templateVersion: z.literal('vehicle-acceptance-v2'),
  handoverAt: z.string().datetime({ offset: true }).nullable(),
  nextMaintenanceMileage: legacySchema.shape.mileage,
  urea: z.enum(['full', 'refill', 'not_applicable']).nullable(),
  checks: z
    .array(
      z
        .object({
          code: z.string().max(40),
          result: z.enum(['unchecked', 'normal', 'abnormal', 'not_applicable']),
          remark
        })
        .strict()
    )
    .length(32)
    .refine((items) => matchesCodes(items, acceptanceDefinitions.checks), '功能检查清单不完整'),
  inventory: z
    .array(z.object({ code: z.string().max(40), quantity: quantity.nullable(), state: remark.optional(), remark }).strict())
    .length(18)
    .refine((items) => matchesCodes(items, acceptanceDefinitions.inventory), '钥匙、工具或证件清单不完整'),
  extras: z
    .array(z.object({ name: z.string().trim().min(1).max(100), quantity, state: remark }).strict())
    .max(100),
  photos: z
    .array(
      z
        .object({
          assetId,
          position: z.enum(['front', 'rear', 'left', 'right', 'interior', 'dashboard', 'equipment', 'other']),
          remark: z.string().trim().max(500),
          label: z.string().trim().max(100).optional()
        })
        .strict()
    )
    .max(100)
    .refine(
      (items) => new Set(items.map((item) => item.assetId)).size === items.length,
      '同一照片不能重复占用机位'
    ),
  damages: z
    .array(
      z
        .object({
          id: assetId,
          position: z.string().trim().max(100),
          description: z.string().trim().max(1000),
          comparison: z.enum(['unverified', 'existing', 'new_or_worse', 'new', 'worsened']),
          overviewAssetId: assetId.nullable(),
          detailAssetId: assetId.nullable(),
          disposition: z.literal('repair').optional(),
          side: z.enum(['front', 'rear', 'left', 'right']).nullable(),
          x: z.number().min(0).max(1).nullable(),
          y: z.number().min(0).max(1).nullable(),
          type: z.enum(['scratch', 'crack', 'dent', 'paint']).nullable(),
          baselineDamageId: assetId.nullable()
        })
        .strict()
    )
    .max(100)
    .refine((items) => new Set(items.map((item) => item.id)).size === items.length, '损伤编号不能重复'),
  decision: z.enum(['accepted', 'conditional', 'reinspect', 'rejected']).nullable(),
  custodyContact: z.string().trim().max(100).optional(),
  followupContact: z.string().trim().max(100).optional(),
  acknowledgements: z
    .object({
      inspection: z.boolean(),
      terms: z.boolean(),
      training: z.boolean(),
      trialDrive: z.boolean(),
      safety: z.boolean()
    })
    .strict()
})
export const acceptanceContentSchema = z.discriminatedUnion('templateVersion', [legacySchema, paperSchema])
export type AcceptanceContent = z.infer<typeof acceptanceContentSchema>
export function emptyAcceptanceContent(): z.infer<typeof paperSchema> {
  return {
    templateVersion: 'vehicle-acceptance-v2',
    mileage: null,
    fuelPercent: null,
    batteryPercent: null,
    waterPercent: null,
    handoverAt: null,
    nextMaintenanceMileage: null,
    urea: null,
    checks: acceptanceDefinitions.checks.map(({ code }) => ({ code, result: 'unchecked', remark: '' })),
    inventory: acceptanceDefinitions.inventory.map(({ code }) => ({ code, quantity: null, state: '', remark: '' })),
    extras: [],
    photos: [],
    damages: [],
    decision: null,
    custodyContact: '',
    followupContact: '',
    conclusion: 'pending',
    remark: '',
    acknowledgements: { inspection: false, terms: false, training: false, trialDrive: false, safety: false }
  }
}

export function describeLegacyReview(content: z.infer<typeof legacySchema>, version: number) {
  return {
    version,
    checks: content.checks.map(item => ({ ...item, label: ACCEPTANCE_CHECKS.find(definition => definition.code === item.code)!.label })),
    damages: content.damages,
    photos: content.photos,
    conclusion: content.conclusion,
    remark: content.remark
  }
}

export function convertLegacyDraft(content: z.infer<typeof legacySchema>): z.infer<typeof paperSchema> {
  const proposal = emptyAcceptanceContent()
  proposal.mileage = content.mileage
  proposal.fuelPercent = content.fuelPercent
  proposal.batteryPercent = content.batteryPercent
  proposal.waterPercent = content.waterPercent
  proposal.conclusion = content.conclusion
  proposal.remark = content.remark
  const seen = new Set<string>()
  for (const photo of content.photos) {
    if (!seen.has(photo.assetId)) proposal.photos.push(photo)
    seen.add(photo.assetId)
  }
  for (const damage of content.damages) {
    proposal.damages.push({ ...damage, side: null, x: null, y: null, type: null, baselineDamageId: null })
    for (const assetId of [damage.overviewAssetId, damage.detailAssetId]) {
      if (!assetId || seen.has(assetId) || proposal.photos.length >= 100) continue
      proposal.photos.push({ assetId, position: 'other', remark: '' })
      seen.add(assetId)
    }
  }
  return proposal
}

export function acceptanceAssetIds(content: AcceptanceContent) {
  return [
    ...new Set([
      ...content.photos.map((item) => item.assetId),
      ...content.damages
        .flatMap((item) => [item.overviewAssetId, item.detailAssetId])
        .filter((id): id is string => Boolean(id))
    ])
  ]
}

export function acceptanceContentHash(content: AcceptanceContent) {
  // Zod以固定字段顺序规范化，拒绝客户端夹带订单、车辆、签署或费用字段。
  return createHash('sha256')
    .update(JSON.stringify(acceptanceContentSchema.parse(content)))
    .digest('hex')
}

export function acceptanceReadiness(
  content: AcceptanceContent,
  action = 'pickup',
  baseline?: AcceptanceContent | null
): string[] {
  const issues: string[] = []
  if (content.mileage === null) issues.push('请填写实际里程')
  for (const definition of content.templateVersion === 'vehicle-acceptance-v1'
    ? ACCEPTANCE_CHECKS
    : acceptanceDefinitions.checks) {
    const item = content.checks.find((item) => item.code === definition.code)
    if (!item || item.result === 'unchecked') issues.push(`请检查${definition.label}`)
    else if (item.result !== 'normal' && !item.remark)
      issues.push(`请说明${definition.label}的异常或不适用原因`)
  }
  for (const [position, label] of [
    ['front', '车头'],
    ['rear', '车尾'],
    ['left', '左侧'],
    ['right', '右侧'],
    ['interior', '内饰'],
    ['dashboard', '仪表']
  ]) {
    if (!content.photos.some((photo) => photo.position === position)) issues.push(`缺少车况照片：${label}`)
  }
  for (const damage of content.damages) {
    if (!damage.overviewAssetId || !damage.detailAssetId) issues.push(`损坏${damage.id}缺少全景或特写照片`)
  }
  if (content.templateVersion === 'vehicle-acceptance-v2') {
    if (!content.handoverAt) issues.push('请填写实际交接时间')
    if (content.fuelPercent === null) issues.push('请记录油量')
    if (!content.urea) issues.push('请核对车辆尿素')
    for (const definition of acceptanceDefinitions.inventory) {
      const item = content.inventory.find((entry) => entry.code === definition.code)
      if (item?.quantity == null) issues.push(`请清点${definition.label}`)
      if (!item?.state?.trim()) issues.push(`请填写${definition.label}状态`)
    }
    if (!content.acknowledgements.inspection || !content.acknowledgements.terms)
      issues.push('请确认车辆功能核验与交接条款')
    if (
      action === 'pickup' &&
      (!content.acknowledgements.training ||
        !content.acknowledgements.trialDrive ||
        !content.acknowledgements.safety)
    )
      issues.push('请完成使用培训、试驾和安全告知')
    const photoIds = new Set(content.photos.map((p) => p.assetId))
    for (const damage of content.damages) {
      if (!damage.side || damage.x == null || damage.y == null || !damage.type) issues.push(`请核对损伤${damage.id}的车身标点及类型`)
      if (damage.disposition && (action !== 'return' || damage.comparison === 'existing'))
        issues.push('仅还车时发现的新增、加重或待核实损伤可转维修')
      if (!damage.position || !damage.description) issues.push(`请记录损伤${damage.id}的位置与程度`)
      if (
        damage.overviewAssetId === damage.detailAssetId ||
        !photoIds.has(damage.overviewAssetId ?? '') ||
        !photoIds.has(damage.detailAssetId ?? '')
      )
        issues.push(`请为损伤${damage.id}分别选择本单全景与特写`)
    }
    if (
      action === 'return' &&
      !baseline &&
      content.damages.some((item) => ['existing', 'worsened'].includes(item.comparison))
    )
      issues.push('缺少本车交车证据，不能确认已有损伤')
    if (action === 'return' && baseline) {
      if (baseline.mileage != null && content.mileage != null && content.mileage < baseline.mileage)
        issues.push('还车里程不能小于交车里程')
      for (const previous of baseline.damages) {
        if (content.damages.filter((item) => item.baselineDamageId === previous.id).length !== 1)
          issues.push(`请逐处核对交车旧伤：${previous.position}`)
      }
      for (const item of content.damages) {
        if (item.comparison === 'new' && item.baselineDamageId) issues.push('新增损伤不能同时关联交车旧伤')
        if (
          ['existing', 'worsened'].includes(item.comparison) &&
          !baseline.damages.some((prev) => prev.id === item.baselineDamageId)
        )
          issues.push('旧伤须关联本车交车损伤')
      }
    }
    if (!['pickup', 'return'].includes(action)) {
      if (!content.decision) issues.push('请选择现场接收结论')
      if (['vehicle_intake', 'hosting_verify'].includes(action) && content.decision === 'conditional') {
        if (!content.custodyContact?.trim()) issues.push('请填写车辆保管人')
        if (!content.followupContact?.trim()) issues.push('请填写整改跟进人')
      }
      if (content.decision && content.decision !== 'accepted' && !content.remark)
        issues.push('请填写待处理事项和接收安排')
      return issues
    }
    if (action === 'return' && content.conclusion === 'exception' && content.remark) return issues
  }
  if (content.conclusion === 'pending') issues.push('请填写验收结论')
  if (content.conclusion === 'refused') issues.push('存在拒签，需进入异常处理')
  if (content.conclusion === 'exception')
    issues.push('存在待处理异常，不能按正常交接完成订单；请先完成异常核实')
  if (
    content.conclusion === 'normal' &&
    (content.damages.some((item) => item.comparison !== 'existing') ||
      content.checks.some((item) => item.result === 'abnormal'))
  )
    issues.push('存在未处理异常，不能选择正常交接')
  return issues
}
