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
export const acceptanceContentSchema = z.object({
  templateVersion: z.literal('vehicle-acceptance-v1'),
  mileage: z.number().int().min(0).max(10000000).nullable(),
  fuelPercent: z.number().min(0).max(100).nullable(),
  batteryPercent: z.number().min(0).max(100).nullable(),
  waterPercent: z.number().min(0).max(100).nullable(),
  checks: z.array(z.object({
    code: z.enum(['exterior', 'tyres', 'interior', 'equipment', 'inventory']),
    result: z.enum(['unchecked', 'normal', 'abnormal', 'not_applicable']),
    remark: z.string().trim().max(1000)
  }).strict()).length(5).refine(items => new Set(items.map(item => item.code)).size === 5, '验收项目不能重复'),
  photos: z.array(z.object({
    assetId,
    position: z.enum(['front', 'rear', 'left', 'right', 'interior', 'dashboard', 'equipment', 'other']),
    remark: z.string().trim().max(500)
  }).strict()).max(100),
  damages: z.array(z.object({
    id: z.string().trim().min(1).max(100),
    position: z.string().trim().min(1).max(100),
    description: z.string().trim().min(1).max(1000),
    comparison: z.enum(['unverified', 'existing', 'new_or_worse']),
    overviewAssetId: assetId.nullable(),
    detailAssetId: assetId.nullable()
  }).strict()).max(100).refine(items => new Set(items.map(item => item.id)).size === items.length, '损坏编号不能重复'),
  conclusion: z.enum(['pending', 'normal', 'exception', 'refused']),
  remark: z.string().trim().max(2000)
}).strict()

export type AcceptanceContent = z.infer<typeof acceptanceContentSchema>

export function emptyAcceptanceContent(): AcceptanceContent {
  return { templateVersion: 'vehicle-acceptance-v1', mileage: null, fuelPercent: null, batteryPercent: null, waterPercent: null,
    checks: ACCEPTANCE_CHECKS.map(item => ({ code: item.code, result: 'unchecked', remark: '' })),
    photos: [], damages: [], conclusion: 'pending', remark: '' }
}

export function acceptanceAssetIds(content: AcceptanceContent) {
  return [...new Set([...content.photos.map(item => item.assetId), ...content.damages.flatMap(item => [item.overviewAssetId, item.detailAssetId]).filter((id): id is string => Boolean(id))])]
}

export function acceptanceContentHash(content: AcceptanceContent) {
  // Zod以固定字段顺序规范化，拒绝客户端夹带订单、车辆、签署或费用字段。
  return createHash('sha256').update(JSON.stringify(acceptanceContentSchema.parse(content))).digest('hex')
}

export function acceptanceReadiness(content: AcceptanceContent): string[] {
  const issues: string[] = []
  if (content.mileage === null) issues.push('请填写实际里程')
  for (const definition of ACCEPTANCE_CHECKS) {
    const item = content.checks.find(item => item.code === definition.code)
    if (!item || item.result === 'unchecked') issues.push(`请检查${definition.label}`)
    else if (item.result !== 'normal' && !item.remark) issues.push(`请说明${definition.label}的异常或不适用原因`)
  }
  for (const [position, label] of [['front', '车头'], ['rear', '车尾'], ['left', '左侧'], ['right', '右侧'], ['interior', '内饰'], ['dashboard', '仪表']]) {
    if (!content.photos.some(photo => photo.position === position)) issues.push(`缺少车况照片：${label}`)
  }
  for (const damage of content.damages) {
    if (!damage.overviewAssetId || !damage.detailAssetId) issues.push(`损坏${damage.id}缺少全景或特写照片`)
  }
  if (content.conclusion === 'pending') issues.push('请填写验收结论')
  if (content.conclusion === 'refused') issues.push('存在拒签，需进入异常处理')
  if (content.conclusion === 'exception') issues.push('存在待处理异常，不能按正常交接完成订单；请先完成异常核实')
  if (content.conclusion === 'normal' && (content.damages.some(item => item.comparison !== 'existing') || content.checks.some(item => item.result === 'abnormal'))) issues.push('存在未处理异常，不能选择正常交接')
  return issues
}
