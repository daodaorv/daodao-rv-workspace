export const licenseTypes = ['C1', 'C2', 'C6', 'A1', 'A2', 'B1', 'B2']
export const equipmentTypes = [
  { key: 'toiletType', label: '坐便器', options: ['未设置', '直排式坐便器', '黑水箱坐便器', '便携式坐便器'] },
  { key: 'airConditionerType', label: '空调类型', options: ['未设置', '家用空调', '行车专用空调', '房车专用顶置空调'] },
]
export const dimensions = [{ key: 'lengthMm', label: '车长' }, { key: 'widthMm', label: '车宽' }, { key: 'heightMm', label: '车高' }]
export const numericParameters = [
  { key: 'freshWaterL', label: '净水箱（升）' }, { key: 'greyWaterL', label: '灰水箱（升）' },
  { key: 'batteryKWh', label: '电池容量（千瓦时）' }, { key: 'solarW', label: '太阳能功率（瓦）' },
  { key: 'inverterW', label: '逆变器功率（瓦）' }, { key: 'refrigeratorL', label: '冰箱容量（升）' },
  { key: 'washingMachineKg', label: '洗衣机容量（千克）' }, { key: 'televisionInch', label: '电视尺寸（英寸）' },
  { key: 'displacementL', label: '排量（升）' },
]
function numericFields(values, fields, positiveInteger) {
  const result = { ...values }
  for (const { key, label } of fields) {
    const text = String(values[key] ?? '').trim()
    if (!text) { delete result[key]; continue }
    const value = Number(text)
    if (!Number.isFinite(value) || value < 0 || (positiveInteger && (!Number.isSafeInteger(value) || value < 1))) throw new Error(`${label}须为${positiveInteger ? '正整数' : '非负数字'}`)
    result[key] = value
  }
  return result
}

export function specificationDraft(source) {
  const row = JSON.parse(JSON.stringify(source))
  const parameters = row.parameters || {}
  return { dimensions: row.dimensions || {}, parameters, equipment: (parameters.equipment || []).join('\n'), layouts: (parameters.layouts || []).join('\n'), berths: parameters.berths || [] }
}

export function specificationPayload(item) {
  const data = { dimensions: numericFields(item.dimensions, dimensions, true) }
  data.parameters = numericFields(item.parameters, numericParameters, false)
  for (const key of ['layouts', 'equipment']) data.parameters[key] = [...new Set(item[key].split('\n').map(line => line.trim()).filter(Boolean))]
  for (const { key } of equipmentTypes) if (data.parameters[key] === '未设置') delete data.parameters[key]
  data.parameters.berths = item.berths.map(berth => {
    if (!berth.name.trim() || [berth.lengthMm, berth.widthMm].some(value => String(value).trim() === '' || !Number.isFinite(Number(value)) || Number(value) < 0)) throw new Error('请填写铺位名称和有效的长宽尺寸')
    return { name: berth.name.trim(), lengthMm: Number(berth.lengthMm), widthMm: Number(berth.widthMm) }
  })
  return data
}
