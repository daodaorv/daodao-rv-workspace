<template>
  <section class="v2-editor">
    <nav aria-label="验收项目">
      <button
        v-for="(name, index) in sections"
        :key="name"
        type="button"
        :aria-current="step === index ? 'step' : undefined"
        @click="step = index"
      >
        {{ name }}
      </button>
    </nav>
    <article>
      <h3>{{ sections[step] }}</h3>
      <p v-if="baseline" class="secondary">对照已签交车单 · 第 {{ payload.baseline?.version }} 版</p>
      <div v-if="step === 0">
        <img v-if="payload.context?.vehicleImage" :src="payload.context.vehicleImage" alt="本次交接车辆" class="vehicle-photo" />
        <p v-if="payload.context?.contractNo">合同编号：{{ payload.context.contractNo }}</p>
        <p>实际车辆 {{ payload.context?.vehicleName }} {{ payload.context?.licensePlate || '未登记车牌' }} {{ payload.context?.vin || '' }}</p>
        <p v-if="payload.context?.storeName">办理门店：{{ payload.context.storeName }}</p>
        <p v-if="payload.context?.businessNo || payload.context?.sourceId">来源单号：{{ payload.context.businessNo || payload.context.sourceId }}</p>
        <p v-for="item in payload.context?.intakeDetails" :key="item.label">{{ item.label }}：{{ item.value }}</p>
        <el-form-item label="实际交接时间"
          ><el-date-picker
            type="datetime"
            :model-value="content.handoverAt"
            :disabled="disabled"
            @update:model-value="
              (value: Date | string | null) =>
                (content.handoverAt = value ? new Date(value).toISOString() : null)
            "
        /></el-form-item>
        <div v-for="field in readings" :key="field.key" class="line">
          <label
            >{{ field.label
            }}<small v-if="baseline">交车：{{ baseline[field.key] ?? '未记录' }}</small></label
          >
          <el-input-number
            v-model="content[field.key]"
            :aria-label="field.label"
            :min="0"
            :max="field.max"
            :precision="0"
            :disabled="disabled"
          />
        </div>
        <div class="line">
          <span>尿素状态<small v-if="baseline">交车：{{ ureaLabels[baseline.urea as keyof typeof ureaLabels] || '未记录' }}</small></span
          ><el-select v-model="content.urea" :disabled="disabled"
            ><el-option v-for="(name, key) in ureaLabels" :key="key" :value="key" :label="name"
          /></el-select>
        </div>
      </div>
      <div v-if="step === 1">
        <section v-for="group in inventoryGroups" :key="group.name">
          <h4>{{ group.name }}</h4>
          <div v-for="item in group.items" :key="item.code" class="line">
          <label
            >{{ stockLabel(item.code)
            }}<small v-if="baseline"
              >交出 {{ stockBefore(item.code) ?? '未记录' }} · 收回 {{ item.quantity ?? '未清点' }}</small
            ></label
          >
          <el-input-number
            v-model="item.quantity"
            :min="0"
            :precision="0"
            :aria-label="stockLabel(item.code)"
            :disabled="disabled"
          />
          <el-input v-model="item.state" :disabled="disabled" placeholder="实物状态" maxlength="100" />
          <el-input v-model="item.remark" :disabled="disabled" placeholder="清点说明" maxlength="500" />
        </div>
        </section>
        <h4>其他随车附件</h4>
        <div v-for="(extra, i) in content.extras" :key="i" class="line">
          <el-input v-model="extra.name" :disabled="disabled" placeholder="附件名称" /><el-input-number
            v-model="extra.quantity"
            :min="0"
            :precision="0"
            :disabled="disabled"
          /><el-input v-model="extra.state" :disabled="disabled" placeholder="附件状态" /><el-button
            v-if="!disabled"
            @click="content.extras?.splice(i, 1)"
            >移除</el-button
          >
        </div>
        <el-button v-if="!disabled" @click="content.extras?.push({ name: '', quantity: 1, state: '' })"
          >添加附件</el-button
        >
      </div>
      <div v-if="step === 2">
        <p>
          {{ content.checks.filter((c) => c.result !== 'unchecked').length }} /
          {{ content.checks.length }} 项已检查
        </p>
        <p v-if="content.checks.some(item => item.result === 'unchecked')" class="secondary">未检查：{{ content.checks.filter(item => item.result === 'unchecked').map(item => definition(item.code)?.label || '检查项').join('、') }}</p>
        <div v-for="(item, index) in content.checks" :key="item.code">
          <h4 v-if="index === 0 || index === 16">
            {{ index === 0 ? '驾驶、机械与车身' : '水路、电器与生活区' }}
          </h4>
          <div class="line">
            <label
              >{{ definition(item.code)?.label }}<small>{{ definition(item.code)?.hint }}</small
              ><small v-if="baseline"
                >交车：{{ resultLabel(baseline.checks.find((c) => c.code === item.code)?.result) }}</small
              ></label
            >
            <el-select v-model="item.result" :disabled="disabled"
              ><el-option v-for="(name, key) in results" :key="key" :label="name" :value="key"
            /></el-select>
            <el-input
              v-model="item.remark"
              :disabled="disabled"
              placeholder="异常或不适用原因"
              maxlength="1000"
            />
          </div>
        </div>
      </div>
      <div v-if="step === 3">
        <p class="secondary">点选车身位置添加标记，也可使用“添加损伤”填写。</p>
        <p v-if="locatingDamage" role="status">请点击示意图，定位所选损伤。<el-button link @click="locatingDamage = null">取消定位</el-button></p>
        <div ref="vehicleMap" class="vehicle-map" @click="markPoint">
          <img :src="outline" alt="房车前后左右四面示意图" /><button
            v-for="(damage, i) in content.damages"
            :key="damage.id"
            type="button"
            v-show="damage.x != null && damage.y != null"
            class="pin"
            :style="{ left: (damage.x ?? 0.5) * 100 + '%', top: (damage.y ?? 0.5) * 100 + '%' }"
            :aria-label="'定位损伤' + (i + 1)"
            @click.stop="focusDamage(damage.id)"
          >
            {{ i + 1 }}
          </button>
        </div>
        <div v-if="baseline?.damages.length">
          <h4>交车原有损伤</h4>
          <div v-for="old in baseline.damages" :key="old.id" class="issue">
            <b>{{ old.position }}</b> {{ old.description }}
            <div class="gallery">
              <button
                v-for="id in [old.overviewAssetId, old.detailAssetId].filter(Boolean)"
                :key="String(id)"
                class="thumb"
                @click="showImage(String(id), true)"
              >
                <img v-if="images['base:' + id]" :src="images['base:' + id]" alt="交车原始照片" /><span
                  >交车照片</span
                >
              </button>
            </div>
            <el-button
              v-if="!disabled && !content.damages.some((d) => d.baselineDamageId === old.id)"
              @click="addDamage(old.x, old.y, old)"
              >记录复核结果</el-button
            >
          </div>
        </div>
        <el-button v-if="!disabled" @click="addDamage()">添加损伤</el-button>
        <section
          v-for="(damage, i) in content.damages"
          :id="'damage-' + damage.id"
          :key="damage.id"
          class="issue"
        >
          <h4>损伤 {{ i + 1 }}</h4><el-button v-if="!disabled" @click="startLocation(damage.id)">{{ damage.x == null || damage.y == null ? '补录标点' : '修改标点' }}</el-button>
          <div class="line">
            <el-select v-model="damage.side" :disabled="disabled"
              ><el-option v-for="(name, key) in sides" :key="key" :label="name" :value="key"
            /></el-select>
            <el-select v-model="damage.type" :disabled="disabled"
              ><el-option v-for="(name, key) in kinds" :key="key" :label="name" :value="key"
            /></el-select>
            <el-select v-model="damage.comparison" :disabled="disabled" @change="damage.disposition = undefined"
              ><el-option v-for="(name, key) in comparisons" :key="key" :label="name" :value="key"
            /></el-select>
          </div>
          <div class="line">
            <el-checkbox v-if="payload.action === 'return' && damage.comparison !== 'existing'" :model-value="damage.disposition === 'repair'" :disabled="disabled" @change="(checked: boolean | string | number) => damage.disposition = checked ? 'repair' : undefined">转维修处理</el-checkbox>
            <el-input v-model="damage.position" :disabled="disabled" placeholder="损伤部位" /><el-input
              v-model="damage.description"
              :disabled="disabled"
              placeholder="程度与说明"
            />
          </div>
          <div class="gallery">
            <div v-for="item in damageViews" :key="item.key" class="tile">
              <button v-if="damage[item.key]" class="thumb" @click="showImage(damage[item.key]!)">
                <img
                  v-if="images[damage[item.key]!]"
                  :src="images[damage[item.key]!]"
                  :alt="item.label"
                /><span>{{ item.label }} · 放大</span>
              </button>
              <label v-if="!disabled" class="file"
                >{{ item.label }} · 电脑选图<input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  @change="pickFiles($event, 'other', item.label, damage, item.key)"
              /></label>
            </div>
          </div>
          <el-button v-if="!disabled" link @click="removeDamage(i)">移除此损伤</el-button>
        </section>
        <h4>六个固定机位</h4>
        <div class="gallery">
          <div v-for="slot in fixed" :key="slot.key" class="tile">
            <b>{{ slot.label }}</b>
            <button v-for="photo in baseline?.photos.filter(p => p.position === slot.key)" :key="'base:' + photo.assetId" class="thumb" @click="showImage(photo.assetId, true)">
              <img v-if="images['base:' + photo.assetId]" :src="images['base:' + photo.assetId]" :alt="'交车时的' + slot.label" /><span>交车照片</span>
            </button>
            <button
              v-for="photo in content.photos.filter((p) => p.position === slot.key)"
              :key="photo.assetId"
              class="thumb"
              @click="showImage(photo.assetId)"
            >
              <img v-if="images[photo.assetId]" :src="images[photo.assetId]" :alt="slot.label" /><span
                >{{ baseline ? '还车照片' : '放大查看' }}</span
              >
            </button>
            <label v-if="!disabled" class="file"
              >选图／更换<input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                @change="pickFiles($event, slot.key, slot.label)"
            /></label>
          </div>
        </div>
        <h4>附加车况照片</h4>
        <el-input v-if="!disabled" v-model="extraLabel" maxlength="100" placeholder="本次拍摄部位，例如底盘" />
        <div class="gallery">
          <div v-for="photo in extraPhotos" :key="photo.assetId" class="tile">
            <button class="thumb" @click="showImage(photo.assetId)">
              <img
                v-if="images[photo.assetId]"
                :src="images[photo.assetId]"
                :alt="photo.label || '附加照片'"
              /><span>放大查看</span></button
            ><el-input v-model="photo.label" :disabled="disabled" placeholder="部位，例如车顶" /><el-button
              v-if="!disabled"
              link
              @click="removePhoto(photo.assetId)"
              >移除</el-button
            >
            <label v-if="!disabled" class="file">更换照片<input type="file" accept="image/jpeg,image/png,image/webp" @change="pickFiles($event, 'other', photo.label || '附加照片', undefined, undefined, photo.assetId)" /></label>
          </div>
        </div>
        <label v-if="!disabled" class="file"
          >添加附加照片（可多选）<input
            type="file"
            multiple
            accept="image/jpeg,image/png,image/webp"
            @change="pickFiles($event, 'other', extraLabel.trim() || '附加照片')"
        /></label>
        <div v-for="job in jobs" :key="job.id" class="line">
          <span>{{ job.file.name }} · {{ job.error || '上传中' }}</span
          ><el-button v-if="job.error" :disabled="disabled" @click="upload(job)">重试</el-button
          ><el-button v-if="job.error" @click="dropJob(job.id)">移除</el-button>
        </div>
      </div>
      <div v-if="step === 4">
        <p v-if="!differences.length">当前未记录差异</p>
        <p v-for="line in differences" :key="line">{{ line }}</p>
        <template v-if="payload.fees?.length"><h4>{{ payload.editable ? '本次费用' : '冻结时的费用' }}</h4><p v-for="fee in payload.fees" :key="fee.id">{{ fee.reason }} · ¥{{ (fee.amount / 100).toFixed(2) }} · {{ getAdditionalChargeStatusName(fee.status) }}</p></template>
        <p v-if="['pickup', 'return'].includes(payload.action)">本次待客户确认：¥{{ pendingFeeTotal }}</p>
        <slot name="fees" />
      </div>
      <div v-if="step === 5">
        <h4>本版验收摘要</h4>
        <dl class="review-summary">
          <dt>实际里程</dt><dd>{{ content.mileage == null ? '未记录' : `${content.mileage} 公里` }}</dd>
          <dt>功能核验</dt><dd>{{ content.checks.filter(item => item.result !== 'unchecked').length }} / {{ content.checks.length }} 项</dd>
          <dt>外观损伤</dt><dd>{{ content.damages.length }} 处</dd>
          <dt>物品及车况差异</dt><dd>{{ differences.length }} 项</dd>
          <dt>待客户确认费用</dt><dd>¥{{ pendingFeeTotal }}</dd>
          <dt>验收版本</dt><dd>第 {{ version || 1 }} 版</dd>
        </dl>
        <p v-if="payload.record && !payload.editable">外部签署人：{{ payload.record.customerSigned ? '已签署' : '待签署' }} · 门店经办人：{{ payload.record.staffSigned ? '已签署' : '待签署' }}</p>
        <div v-for="item in applicableAcks" :key="item.key">
          <el-checkbox
            v-if="content.acknowledgements"
            v-model="content.acknowledgements[item.key]"
            :disabled="disabled"
            >{{ item.label }}</el-checkbox
          >
        </div>
        <el-form-item v-if="!['pickup', 'return'].includes(payload.action)" label="接收结论"
          ><el-select v-model="content.decision" :disabled="disabled"
            ><el-option
              v-for="(name, key) in decisions"
              :key="key"
              :label="name"
              :value="key" /></el-select></el-form-item
        ><template v-if="content.decision === 'conditional'"><el-form-item label="车辆保管人"><el-input v-model="content.custodyContact" maxlength="100" :disabled="disabled" /></el-form-item><el-form-item label="整改跟进人"><el-input v-model="content.followupContact" maxlength="100" :disabled="disabled" /></el-form-item></template><el-form-item label="交接结论"
          ><el-select v-model="content.conclusion" :disabled="disabled"
            ><el-option v-for="(name, key) in conclusions" :key="key" :label="name" :value="key" /></el-select
        ></el-form-item>
        <el-input
          v-model="content.remark"
          type="textarea"
          :disabled="disabled"
          maxlength="2000"
          placeholder="现场备注与处理安排"
        />
      </div>
      <div class="pager">
        <el-button v-if="step" @click="step--">上一步</el-button
        ><el-button v-if="step < sections.length - 1" @click="step++">下一步</el-button>
      </div>
    </article>
  </section>
  <el-dialog v-model="previewOpen" append-to-body title="验收照片" width="min(920px,94vw)"
    ><img :src="previewUrl" alt="车辆验收照片" style="max-width: 100%"
  /></el-dialog>
</template>
<script setup lang="ts">
import { getAdditionalChargeStatusName } from '../orders/rental-refund-display'
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { ElMessage } from 'element-plus'
import { request, requestText } from '../../api/http'
import type { AcceptanceContent, AcceptancePayload, Damage } from './acceptance-types'
import outline from './vehicle-outline.png'
const props = defineProps<{
  content: AcceptanceContent
  payload: AcceptancePayload
  disabled: boolean
  version: number
  path: string
}>()
const emit = defineEmits<{ pending: [boolean] }>()
const extraLabel = ref('')
const step = ref(0),
  sections = ['车辆与读数', '钥匙证件与工具', '32 项功能检查', '外观与损伤', '差异与费用', '核对与签署']
const readings = [
  { key: 'mileage', label: '里程（公里）', max: 10000000 },
  { key: 'nextMaintenanceMileage', label: '下次保养里程（公里）', max: 10000000 },
  { key: 'fuelPercent', label: '油量（%）', max: 100 },
  { key: 'batteryPercent', label: '电量（%）', max: 100 },
  { key: 'waterPercent', label: '水量（%）', max: 100 }
] as const
const ureaLabels = { full: '已加满', refill: '需补充', not_applicable: '不适用' },
  results: Record<string, string> = {
    unchecked: '未检查',
    normal: '正常',
    abnormal: '异常',
    not_applicable: '不适用'
  }
const resultLabel = (v?: string) => results[v || ''] || '未记录'
const sides = { front: '车头', rear: '车尾', left: '左侧', right: '右侧' },
  kinds = { scratch: '划痕', crack: '裂痕', dent: '凹痕', paint: '油漆脱落' }
const decisions = { accepted: '接收', conditional: '附问题接收', reinspect: '整改复验', rejected: '拒收' }
const comparisons = {
    unverified: '待核实',
    existing: '已有损伤无变化',
    new: '新增损伤',
    worsened: '旧伤加重'
  },
  conclusions = { pending: '待检查', normal: '正常交接', exception: '有异常待处理', refused: '拒绝确认' }
const fixed = Object.entries({ ...sides, interior: '内饰', dashboard: '仪表' }).map(([key, label]) => ({
  key,
  label
}))
const damageViews = [
  { key: 'overviewAssetId', label: '损伤全景' },
  { key: 'detailAssetId', label: '损伤特写' }
] as const
type ViewKey = (typeof damageViews)[number]['key']
const baseline = computed(() => props.payload.baseline?.content),
  stockBefore = (key: string) => baseline.value?.inventory?.find((s) => s.code === key)?.quantity
const stockLabel = (key: string) =>
  props.payload.definitions?.inventory.find((i) => i.code === key)?.label || key
const definition = (key: string) => props.payload.definitions?.checks.find((i) => i.code === key)
const pendingFeeTotal = computed(() => ((props.payload.fees || []).filter(fee => fee.status === 'pending_confirmation').reduce((total, fee) => total + fee.amount, 0) / 100).toFixed(2))
const inventoryGroups = computed(() => {
  const definitions = props.payload.definitions?.inventory || []
  const groups = new Map<string, NonNullable<AcceptanceContent['inventory']>>()
  for (const item of props.content.inventory || []) {
    const name = definitions.find((definition) => definition.code === item.code)?.group || '随车物品'
    const items = groups.get(name) || []
    items.push(item)
    groups.set(name, items)
  }
  return Array.from(groups, ([name, items]) => ({ name, items }))
})
const applicableAcks = computed(() => [
  { key: 'inspection', label: '已核对车辆功能及物品清单' },
  { key: 'terms', label: '已核对交接约定及差异' },
  ...(props.payload.action === 'pickup'
    ? [
        { key: 'training', label: '已完成车辆使用培训' },
        { key: 'trialDrive', label: '已完成试驾' },
        { key: 'safety', label: '已完成安全告知' }
      ]
    : [])
])
const differences = computed(() => {
  const lines: string[] = []
  for (const item of props.content.inventory || []) {
    const previous = baseline.value?.inventory?.find(entry => entry.code === item.code)
    if (!previous) continue
    if (previous.quantity != null && item.quantity != null && previous.quantity !== item.quantity)
      lines.push(`${stockLabel(item.code)}：交出 ${previous.quantity}，收回 ${item.quantity}`)
    if (previous.state && item.state && previous.state !== item.state)
      lines.push(`${stockLabel(item.code)}：交车${previous.state}，还车${item.state}`)
  }
  for (const check of props.content.checks) {
    const previous = baseline.value?.checks.find(entry => entry.code === check.code)
    if (previous && previous.result !== check.result)
      lines.push(`${definition(check.code)?.label}：交车${resultLabel(previous.result)}，还车${resultLabel(check.result)} ${check.remark}`)
    else if (!previous && check.result === 'abnormal') lines.push(`${definition(check.code)?.label}：${check.remark}`)
  }
  for (const damage of props.content.damages) {
    if (damage.comparison !== 'existing') lines.push(`${damage.position}：${damage.description}`)
  }
  return lines
})
const extraPhotos = computed(() =>
  props.content.photos.filter(
    (p) =>
      !fixed.some((f) => f.key === p.position) &&
      !props.content.damages.some((d) => d.overviewAssetId === p.assetId || d.detailAssetId === p.assetId)
  )
)
function focusDamage(id: string) {
  document.getElementById('damage-' + id)?.scrollIntoView({ block: 'center' })
}
const locatingDamage = ref<string | null>(null)
const vehicleMap = ref<HTMLElement | null>(null)
function startLocation(id: string) {
  locatingDamage.value = id
  vehicleMap.value?.scrollIntoView({ block: 'center' })
}
function markPoint(e: MouseEvent) {
  if (props.disabled) return
  const r = (e.currentTarget as HTMLElement).getBoundingClientRect()
  const x = (e.clientX - r.left) / r.width
  const y = (e.clientY - r.top) / r.height
  const selected = props.content.damages.find(damage => damage.id === locatingDamage.value)
  if (selected) {
    selected.x = x
    selected.y = y
    locatingDamage.value = null
    focusDamage(selected.id)
  } else addDamage(x, y)
}
function addDamage(x: number | null = null, y: number | null = null, old?: Damage) {
  props.content.damages.push({
    id: crypto.randomUUID(),
    x,
    y,
    side: old?.side || 'front',
    type: old?.type || 'scratch',
    baselineDamageId: old?.id || null,
    position: old?.position || '',
    description: old?.description || '',
    comparison: 'unverified',
    overviewAssetId: null,
    detailAssetId: null
  })
}
function removePhoto(id: string) {
  props.content.photos = props.content.photos.filter((p) => p.assetId !== id)
}
function removeDamage(i: number) {
  const [d] = props.content.damages.splice(i, 1)
  for (const id of [d.overviewAssetId, d.detailAssetId]) if (id) removePhoto(id)
}
interface Job {
  id: string
  file: File
  position: string
  label: string
  damage?: Damage
  view?: ViewKey
  replaces?: string
  error: string
}
const jobs = ref<Job[]>([]),
  images = ref<Record<string, string>>({}),
  previewUrl = ref(''),
  previewOpen = ref(false)
let disposed = false
onBeforeUnmount(() => {
  disposed = true
  Object.values(images.value).forEach(URL.revokeObjectURL)
})
async function fetchPhoto(id: string, base = false) {
  const k = (base ? 'base:' : '') + id
  if (images.value[k]) return images.value[k]
  const link = base ? `${props.path}/baseline` : props.path
  const res = await requestText(`${link}/photos/${encodeURIComponent(id)}`)
  const blob = await res.blob()
  if (disposed) return ''
  return images.value[k] ?? (images.value[k] = URL.createObjectURL(blob))
}
watch(
  () => [step.value, props.content.photos.map((p) => p.assetId).join(), baseline.value],
  async () => {
    if (step.value !== 3) return
    const before = new Set([...(baseline.value?.damages.flatMap((d) => [d.overviewAssetId, d.detailAssetId]) || []),
      ...(baseline.value?.photos.filter(p => fixed.some(slot => slot.key === p.position)).map(p => p.assetId) || [])])
    await Promise.allSettled([
      ...props.content.photos.map((p) => fetchPhoto(p.assetId)),
      ...Array.from(before).filter((id): id is string => Boolean(id)).map((id) => fetchPhoto(id, true))
    ])
  },
  { immediate: true }
)
async function showImage(id: string, base = false) {
  try {
    previewUrl.value = await fetchPhoto(id, base)
    previewOpen.value = true
  } catch {
    ElMessage.error('照片暂时无法读取，请重试')
  }
}
function dropJob(id: string) {
  jobs.value = jobs.value.filter((j) => j.id !== id)
  emit('pending', jobs.value.length > 0)
}
async function upload(j: Job) {
  j.error = ''
  try {
    if (j.file.size > 5 * 1024 * 1024) throw new Error('照片超过 5MB，请重新选图')
    const form = new FormData()
    form.append('file', j.file)
    const query = new URLSearchParams({ source: 'pc', label: j.label, requestKey: j.id })
    const asset = await request<{ id: string }>(`${props.path}/photos?${query}`, {
      method: 'POST',
      body: form
    })
    if (disposed) return
    if (j.replaces) removePhoto(j.replaces)
    if (j.damage && j.view) {
      const old = j.damage[j.view]
      if (old) removePhoto(old)
      j.damage[j.view] = asset.id
    } else if (j.position !== 'other') {
      props.content.photos = props.content.photos.filter((p) => p.position !== j.position)
    }
    props.content.photos.push({ assetId: asset.id, position: j.position, label: j.label, remark: '' })
    dropJob(j.id)
  } catch (e) {
    j.error = e instanceof Error ? e.message : '上传失败'
  }
}
async function pickFiles(e: Event, position: string, label: string, damage?: Damage, view?: ViewKey, replaces?: string) {
  const el = e.target as HTMLInputElement
  const files = Array.from(el.files || [])
  el.value = ''
  for (const file of files) {
    const id = crypto.randomUUID()
    jobs.value.push({ id, file, position, label, damage, view, replaces, error: '' })
    emit('pending', true)
    await upload(jobs.value.find((j) => j.id === id)!)
  }
}
</script>
<style scoped>
.v2-editor {
  display: grid;
  grid-template-columns: minmax(135px, 18%) 1fr;
  gap: 20px;
}
.v2-editor nav {
  display: grid;
  align-content: start;
  gap: 5px;
}
.v2-editor button {
  cursor: pointer;
}
.v2-editor nav button,
.thumb,
.file {
  padding: 8px;
  border: 1px solid #ccd9d3;
  background: #fff;
  border-radius: 6px;
  color: #16483f;
}
.v2-editor nav [aria-current] {
  background: #e1f0e9;
  font-weight: bold;
}
.line,
.gallery,
.pager {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
  margin: 10px 0;
}
.line > label {
  min-width: 180px;
}
.line .el-select,
.line .el-input {
  width: 160px;
}
.secondary,
small {
  display: block;
  color: #5e7269;
}
.issue,
.tile {
  border: 1px solid #d6dfda;
  padding: 12px;
  border-radius: 6px;
  margin: 8px 0;
}
.thumb img {
  width: 115px;
  height: 80px;
  object-fit: cover;
  display: block;
}
.file {
  position: relative;
  overflow: hidden;
  display: inline-block;
}
.file input {
  position: absolute;
  inset: 0;
  opacity: 0;
  cursor: pointer;
  width: 100%;
}
.vehicle-map {
  position: relative;
  max-width: 350px;
}
.vehicle-map img {
  width: 100%;
}
.pin {
  position: absolute;
  transform: translate(-50%, -50%);
  border: 0;
  border-radius: 50%;
  background: #96570f;
  color: white;
}
.pager {
  justify-content: flex-end;
}
@media (max-width: 740px) {
  .v2-editor {
    display: block;
  }
  .v2-editor nav {
    display: flex;
    overflow: auto;
  }
  .v2-editor nav button {
    white-space: nowrap;
  }
}
.vehicle-photo { width: 180px; max-height: 120px; object-fit: contain; }
.review-summary { display: grid; grid-template-columns: auto 1fr; gap: 8px 16px; }
.review-summary dd { margin: 0; }
</style>
