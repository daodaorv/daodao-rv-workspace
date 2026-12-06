<template>
  <view class="paper">
    <scroll-view scroll-x :scroll-into-view="'section-' + step" class="step-scroll"><view class="menu"
      ><button
        v-for="(name, i) in sections"
        :key="name"
        :id="'section-' + i"
        size="mini"
        :class="{ selected: i === step }"
        @tap="step = i"
      >
        {{ name }}
      </button></view></scroll-view>
    <text class="title">{{ sections[step] }}</text>
    <view v-if="payload.legacyReview && [0, 2, 3, 5].includes(step)" class="review">
      <text class="title">原验收记录 · 第 {{ payload.legacyReview.version }} 版</text>
      <text class="hint">已保留原读数、照片和备注。请按当前清单逐项核验，并现场补录原损伤的标点、朝向和类型。</text>
      <view v-for="item in payload.legacyReview.checks" :key="item.code">{{ item.label }}：{{ label(results, item.result) }} {{ item.remark }}</view>
      <view v-for="item in payload.legacyReview.damages" :key="item.id">原损伤：{{ item.position }} · {{ item.description }} · {{ legacyComparisons[item.comparison] || '待核实' }}</view>
      <view v-if="payload.legacyReview.conclusion">原结论：{{ label(conclusions, payload.legacyReview.conclusion) }}</view>
      <view v-if="payload.legacyReview.remark">原备注：{{ payload.legacyReview.remark }}</view>
    </view>
    <view v-if="step === 0">
      <image v-if="payload.context?.vehicleImage" class="vehicle-cover" :src="payload.context.vehicleImage" mode="aspectFill" />
      <view v-if="payload.context?.contractNo">合同编号：{{ payload.context.contractNo }}</view>
      <text>{{ payload.context?.vehicleName }} {{ payload.context?.licensePlate || '未登记车牌' }} {{ payload.context?.vin || '' }}</text>
      <view v-if="payload.context?.storeName">办理门店：{{ payload.context.storeName }}</view>
      <view v-if="payload.context?.businessNo || payload.context?.sourceId">来源单号：{{ payload.context.businessNo || payload.context.sourceId }}</view>
      <text v-for="item in payload.context?.intakeDetails" :key="item.label">{{ item.label }}：{{ item.value }}</text>
      <picker mode="date" :disabled="disabled" @change="setTime('date', $event.detail.value)"
        ><view>交接日期 {{ dateText || '选择日期' }}</view></picker
      ><picker mode="time" :disabled="disabled" @change="setTime('time', $event.detail.value)"
        ><view>交接时间 {{ timeText || '选择时间' }}</view></picker
      >
      <view v-for="item in readings" :key="item.key" class="field"
        ><text>{{ item.name }}</text
        ><text v-if="before" class="hint">交车 {{ before[item.key] ?? '未记录' }}</text
        ><input
          type="number"
          :disabled="disabled"
          :value="content[item.key]"
          placeholder="填写读数"
          @input="content[item.key] = numberOrNull($event.detail.value)"
      /></view>
      <picker :disabled="disabled" :range="urea.names" @change="content.urea = urea.keys[$event.detail.value]"
        ><view>尿素 {{ label(urea, content.urea) }}<text v-if="before" class="hint">交车：{{ before.urea ? label(urea, before.urea) : '未记录' }}</text></view></picker
      >
    </view>
    <view v-if="step === 1"
      ><view v-for="section in inventoryGroups" :key="section.name">
      <text class="title">{{ section.name }}</text>
      <view v-for="item in section.items" :key="item.code" class="field"
        ><text>{{ stockName(item.code) }}</text
        ><text v-if="before" class="hint">交出 {{ stockBefore(item.code) ?? '未记录' }} · {{ stockBaseline(item.code)?.state || '状态未记录' }}</text
        ><input
          type="number"
          :value="item.quantity"
          :disabled="disabled"
          placeholder="清点数量"
          @input="item.quantity = numberOrNull($event.detail.value)" /><input
          v-model="item.state" :disabled="disabled" maxlength="1000" placeholder="物品状态，如完好、缺失或损坏" /><input
          v-model="item.remark"
          :disabled="disabled"
          placeholder="清点说明"
      /></view></view>
      <view v-for="(item, i) in content.extras" :key="i" class="field"
        ><input v-model="item.name" :disabled="disabled" placeholder="额外附件名称" /><input
          type="number"
          :value="item.quantity"
          :disabled="disabled"
          @input="item.quantity = Number($event.detail.value)"
        /><input v-model="item.state" :disabled="disabled" placeholder="附件状态" /><button
          v-if="!disabled"
          size="mini"
          @tap="content.extras.splice(i, 1)"
        >
          移除附件
        </button></view
      ><button v-if="!disabled" @tap="content.extras.push({ name: '', quantity: 1, state: '' })">
        添加随车附件
      </button>
    </view>
    <view v-if="step === 2"
      ><text>已检查 {{ checked }} / {{ content.checks.length }} 项</text
      ><view v-if="checked < content.checks.length" class="hint">未检查：{{ uncheckedNames }}</view
      ><view class="menu"
        ><button size="mini" @tap="group = 0">驾驶与机械</button
        ><button size="mini" @tap="group = 1">水电与生活区</button></view
      >
      <view v-for="item in content.checks.slice(group * 16, group * 16 + 16)" :key="item.code" class="field"
        ><text>{{ checkDef(item.code)?.label }}</text
        ><text class="hint">{{ checkDef(item.code)?.hint }}</text
        ><text v-if="before" class="hint"
          >交车：{{ label(results, before.checks.find((v) => v.code === item.code)?.result) }}</text
        ><picker
          :disabled="disabled"
          :range="results.names"
          @change="item.result = results.keys[$event.detail.value]"
          ><view>{{ label(results, item.result) }}</view></picker
        ><input v-model="item.remark" :disabled="disabled" placeholder="异常或不适用原因"
      /></view>
    </view>
    <view v-if="step === 3"
      ><text v-if="markTarget" class="hint">请点击车身图，记录选中损伤的位置。</text><view class="map" @tap="placeMark"
        ><image class="map-image" src="/static/acceptance-vehicle-outline.png" mode="widthFix" /><text
          v-for="pin in pins"
          :key="pin.id"
          class="pin"
          :style="{ left: pin.x * 100 + '%', top: pin.y * 100 + '%' }"
          >{{ pin.number }}</text
        ></view
      >
      <view v-for="old in before?.damages || []" :key="old.id" class="field"
        ><text>交车旧伤 {{ old.position }} · {{ old.description }}</text
        ><view class="tiles"
          ><image
            v-for="id in [old.overviewAssetId, old.detailAssetId].filter(Boolean)"
            :key="id"
            class="thumb"
            :src="images['base:' + id]"
            mode="aspectFill"
            @tap="preview('base:' + id)" /></view
        ><button
          v-if="!disabled && !content.damages.some((v) => v.baselineDamageId === old.id)"
          size="mini"
          @tap="addDamage(old)"
        >
          记录复核
        </button></view
      >
      <button v-if="!disabled" @tap="addDamage()">添加损伤</button
      ><view v-for="(damage, i) in content.damages" :key="damage.id" class="field"
        ><text>损伤 {{ i + 1 }}</text><button v-if="!disabled" size="mini" @tap="markTarget = damage.id">{{ damage.x == null || damage.y == null ? '补录车身标点' : '调整车身标点' }}</button
        ><picker
          :disabled="disabled"
          :range="sides.names"
          @change="damage.side = sides.keys[$event.detail.value]"
          ><view>{{ label(sides, damage.side) }}</view></picker
        ><picker
          :disabled="disabled"
          :range="kinds.names"
          @change="damage.type = kinds.keys[$event.detail.value]"
          ><view>{{ label(kinds, damage.type) }}</view></picker
        ><picker
          :disabled="disabled"
          :range="comparisons.names"
          @change="changeComparison(damage, comparisons.keys[$event.detail.value])"
          ><view>{{ label(comparisons, damage.comparison) }}</view></picker
        ><view v-if="payload.action === 'return' && damage.comparison !== 'existing'"><switch :checked="damage.disposition === 'repair'" :disabled="disabled" @change="damage.disposition = $event.detail.value ? 'repair' : undefined" />转维修处理</view><input v-model="damage.position" :disabled="disabled" placeholder="损伤部位" /><textarea
          v-model="damage.description"
          :disabled="disabled"
          placeholder="程度与说明"
        />
        <view v-for="slot in damageSlots" :key="slot.key"
          ><image
            v-if="images[damage[slot.key]]"
            class="thumb"
            :src="images[damage[slot.key]]"
            mode="aspectFill"
            @tap="preview(damage[slot.key])"
          /><button v-if="!disabled" size="mini" @tap="choose('other', slot.name, damage, slot.key)">
            {{ slot.name }} · 添加或更换
          </button></view
        ><button v-if="!disabled" size="mini" @tap="removeDamage(i)">移除损伤</button></view
      >
      <text class="title">六个固定机位</text
      ><view class="tiles"
        ><view v-for="slot in fixed" :key="slot.key" class="tile"
          ><text>{{ slot.name }}</text
          ><view v-for="photo in before?.photos.filter(p => p.position === slot.key)" :key="'base:' + photo.assetId">
            <text>交车照片</text><image class="thumb" mode="aspectFill" :src="images['base:' + photo.assetId]" @tap="preview('base:' + photo.assetId)" />
          </view><text v-if="before && content.photos.some(p => p.position === slot.key)">还车照片</text
          ><image
            v-for="p in content.photos.filter((p) => p.position === slot.key)"
            :key="p.assetId"
            :src="images[p.assetId]"
            class="thumb"
            mode="aspectFill"
            @tap="preview(p.assetId)"
          /><button v-if="!disabled" size="mini" @tap="choose(slot.key, slot.name)">添加或更换</button></view
        ></view
      >
      <text class="title">附加车况照片</text
      ><view class="tiles"
        ><view v-for="p in extraPhotos" :key="p.assetId" class="tile"
          ><image :src="images[p.assetId]" class="thumb" mode="aspectFill" @tap="preview(p.assetId)" /><input
            v-model="p.label"
            :disabled="disabled"
            placeholder="部位，如车顶天窗"
          /><button v-if="!disabled" size="mini" @tap="choose('other', p.label || '附加照片', undefined, undefined, p.assetId)">更换照片</button><button v-if="!disabled" size="mini" @tap="removePhoto(p.assetId)">移除</button></view
        ></view
      ><input v-if="!disabled" v-model="extraLabel" maxlength="100" placeholder="本次拍摄部位，例如底盘" />
      <button v-if="!disabled" @tap="choose('other', extraLabel.trim() || '附加照片')">添加附加照片（相册可多选）</button>
      <view v-for="job in jobs" :key="job.id" class="field"
        ><image class="thumb" :src="job.file" mode="aspectFill" @tap="previewLocal(job.file)" /><text>{{ job.label }} · {{ job.error || '上传中' }}</text
        ><button v-if="job.error" size="mini" @tap="upload(job)">重试</button
        ><button v-if="job.error" size="mini" @tap="drop(job.id)">移除</button></view
      >
    </view>
    <view v-if="step === 4"
      ><view v-for="line in diff" :key="line">{{ line }}</view
      ><text v-if="!diff.length">当前未记录差异</text><view v-if="payload.fees?.length"><text>{{ payload.editable ? '本次附加费用' : '冻结时的费用' }}</text><view v-for="fee in payload.fees" :key="fee.id">{{ fee.reason }}<text v-if="fee.differenceKey"> · {{ fee.differenceKey }}</text><text v-if="fee.quantity"> · {{ fee.quantity }} 份</text> · ¥{{ (fee.amount / 100).toFixed(2) }} · {{ chargeStatuses[fee.status] || '费用状态待核查' }}</view></view><view v-if="payload.orderId" class="total">本次待客户确认：¥{{ pendingFeeTotal }}</view><slot name="fees"
    /></view>
    <view v-if="step === 5"
      ><view class="review">
        <text class="title">本版验收摘要</text>
        <view>实测里程：{{ content.mileage == null ? '未记录' : content.mileage + ' 公里' }}</view>
        <view>功能已查：{{ checked }} / {{ content.checks.length }} 项</view>
        <view>损伤记录：{{ content.damages.length }} 处</view>
        <view>现场差异：{{ diff.length }} 项</view>
        <view v-if="payload.orderId">本次待客户确认：¥{{ pendingFeeTotal }}</view>
        <view>验收版本：{{ version ? '第 ' + version + ' 版' : '草稿尚未保存' }}</view>
        <view v-if="payload.context && !payload.context.signerAccountId" class="hint">授权签署人待绑定，请先核对来源业务。</view>
        <view>门店员工：{{ payload.record?.staffSigned ? '已签署' : '未签署' }}</view>
        <view>{{ signerLabel }}：{{ payload.record?.customerSigned ? '已签署' : '未签署' }}</view>
      </view><view v-for="ack in acks" :key="ack.key" class="field"
        ><switch
          :checked="content.acknowledgements[ack.key]"
          :disabled="disabled"
          @change="content.acknowledgements[ack.key] = $event.detail.value"
        />{{ ack.name }}</view
      ><picker
        v-if="!['pickup', 'return'].includes(payload.action)"
        :disabled="disabled"
        :range="decisions.names"
        @change="content.decision = decisions.keys[$event.detail.value]"
        ><view>接收结论 {{ label(decisions, content.decision) }}</view></picker
      >
      <view v-if="content.decision === 'conditional'"><text>车辆保管人</text><input v-model="content.custodyContact" maxlength="100" :disabled="disabled" placeholder="填写实际车辆保管人" /><text>整改跟进人</text><input v-model="content.followupContact" maxlength="100" :disabled="disabled" placeholder="填写整改跟进人" /></view>
      <picker
        :disabled="disabled"
        :range="conclusions.names"
        @change="content.conclusion = conclusions.keys[$event.detail.value]"
        ><view>验收结论 {{ label(conclusions, content.conclusion) }}</view></picker
      ><textarea v-model="content.remark" :disabled="disabled" placeholder="现场备注与处理安排" />
    </view>
    <view class="step-actions">
      <button v-if="payload.editable" :disabled="disabled" @tap="emit('save')">保存草稿</button>
      <button v-if="step < sections.length - 1" type="primary" @tap="step++">下一步 →</button>
      <button v-else-if="payload.editable" type="primary" :disabled="disabled || jobs.length > 0" @tap="confirmFreeze">核对并冻结</button>
    </view>
  </view>
</template>
<script setup>
import { chargeStatuses } from '../utils/rental-charge-status.mjs'
import { computed, getCurrentInstance, onBeforeUnmount, ref, watch } from 'vue'
import { downloadPhoto, uploadPhoto, getSessionAccountId } from '../utils/api.js'
const props = defineProps({ content: Object, payload: Object, disabled: Boolean, version: Number, path: String })
const emit = defineEmits(['pending', 'save', 'freeze'])
const extraLabel = ref('')
const markTarget = ref('')
const pins = computed(() => props.content.damages.flatMap((item, i) => Number.isFinite(item.x) && Number.isFinite(item.y) ? [{id:item.id, number:i + 1, x:item.x, y:item.y}] : []))
const legacyComparisons = { unverified:'待核实', existing:'已有损伤', new_or_worse:'新增或加重' }
const step = ref(['completed', 'awaiting_signatures', 'disputed'].includes(props.payload.record?.status) ? 5 : 0),
  group = ref(0),
  before = computed(() => props.payload.baseline?.content),
  jobs = ref([]),
  images = ref({})
const instance = getCurrentInstance()
const actor = getSessionAccountId()
let active = true
onBeforeUnmount(() => {
  active = false
})
function current() {
  if (!active || !actor || actor !== getSessionAccountId()) throw Error('请重新打开交接记录')
}
const sections = computed(() => ['车辆与读数', '钥匙证件与工具', '功能检查', '外观与损伤', props.payload.orderId ? '差异与费用' : '差异核对', '核对与签署'])
const pairs = (keys, names) => ({ keys: keys.split(' '), names: names.split(' ') }),
  label = (def, key) => def.names[def.keys.indexOf(key)] || '待填写'
const urea = pairs('full refill not_applicable', '已加满 需补充 不适用'),
  results = pairs('unchecked normal abnormal not_applicable', '未检查 正常 异常 不适用'),
  kinds = pairs('scratch crack dent paint', '划痕 裂痕 凹痕 油漆脱落'),
  sides = pairs('front rear left right', '车头 车尾 左侧 右侧'),
  conclusions = pairs('pending normal exception refused', '待检查 正常交接 有异常待处理 拒绝确认'),
  comparisons = pairs('unverified existing new worsened', '待核实 已有损伤无变化 新增损伤 旧伤加重'),
  decisions = pairs('accepted conditional reinspect rejected', '接收 附问题接收 整改复验 拒收')
const entries = (keys, names) => keys.split(' ').map((key, i) => ({ key, name: names.split(' ')[i] })),
  readings = entries(
    'mileage nextMaintenanceMileage fuelPercent batteryPercent waterPercent',
    '里程（公里） 下次保养里程（公里） 油量（%） 电量（%） 水量（%）'
  ),
  damageSlots = entries('overviewAssetId detailAssetId', '损伤全景 损伤特写'),
  fixed = entries('front rear left right interior dashboard', '车头 车尾 左侧 右侧 内饰 仪表')
const acks = computed(() =>
  entries(
    props.payload.action === 'pickup' ? 'inspection terms training trialDrive safety' : 'inspection terms',
    '已核对功能及物品 已核对交接条款 已完成使用培训 已完成试驾 已完成安全告知'
  )
)
const checkDef = (k) => props.payload.definitions?.checks.find((v) => v.code === k),
  stockName = (k) => props.payload.definitions?.inventory.find((v) => v.code === k)?.label || '随车物品',
  stockBaseline = (k) => before.value?.inventory?.find((v) => v.code === k),
  stockBefore = (k) => stockBaseline(k)?.quantity,
  checked = computed(() => props.content.checks.filter((i) => i.result !== 'unchecked').length),
  uncheckedNames = computed(() => props.content.checks.filter(i => i.result === 'unchecked').map(i => checkDef(i.code)?.label || '检查项').join('、'))
const inventoryGroups = computed(() => {
  const groups = new Map()
  for (const item of props.content.inventory) {
    const definition = props.payload.definitions?.inventory?.find(row => row.code === item.code)
    const name = definition?.group || '随车物品'
    if (!groups.has(name)) groups.set(name, [])
    groups.get(name).push(item)
  }
  return Array.from(groups, ([name, items]) => ({ name, items }))
})
const pendingFeeTotal = computed(() => ((props.payload.fees || [])
  .filter(fee => fee.status === 'pending_confirmation')
  .reduce((sum, fee) => sum + fee.amount, 0) / 100).toFixed(2))
const sceneSigners = { partner_supply: '合作方代表', cooperation_service: '合作方代表', showroom: '供方经办人', hosting_owner: '托管车主', consignment: '寄售委托人' }
const signerLabel = computed(() => sceneSigners[props.payload.context?.intakeScene] || (props.payload.orderId ? '租赁客户' : '授权交接人'))
const diff = computed(() =>
  props.content.inventory
    .filter((i) => stockBefore(i.code) != null && i.quantity != null && stockBefore(i.code) !== i.quantity)
    .map((i) => `${stockName(i.code)}：交出 ${stockBefore(i.code)}，收回 ${i.quantity}`)
    .concat(
      props.content.inventory.filter(i => stockBaseline(i.code)?.state && i.state && stockBaseline(i.code).state !== i.state)
        .map(i => stockName(i.code) + '：交出' + stockBaseline(i.code).state + '，收回' + i.state),
      props.content.checks.flatMap(item => {
        const prior = before.value?.checks?.find(entry => entry.code === item.code)
        const name = checkDef(item.code)?.label || '检查项'
        if (prior && prior.result !== item.result)
          return [name + '：交车' + label(results, prior.result) + '，还车' + label(results, item.result) + ' ' + item.remark]
        return !prior && item.result === 'abnormal' ? [name + '：' + item.remark] : []
      }),
      props.content.damages
        .filter((i) => i.comparison !== 'existing')
        .map((i) => `${i.position}：${i.description}`)
    )
)
const extraPhotos = computed(() =>
  props.content.photos.filter(
    (p) =>
      !fixed.some((f) => f.key === p.position) &&
      !props.content.damages.some((d) => d.overviewAssetId === p.assetId || d.detailAssetId === p.assetId)
  )
)
function confirmFreeze() {
  if (props.disabled || jobs.value.length) return
  uni.showModal({ title: '冻结本次交接版本', content: '请核对资料及本次费用。冻结后由双方分别签署，更正需要建立新版本。', confirmText: '确认冻结', success: result => { if (result.confirm && !props.disabled && !jobs.value.length) emit('freeze') } })
}
function numberOrNull(s) {
  return s === '' ? null : Number(s)
}
function changeComparison(damage, comparison) {
  damage.comparison = comparison
  delete damage.disposition
}
function stamp(date) {
  const pad = (n) => String(n).padStart(2, '0')
  return [
    date.getFullYear() + '-' + pad(date.getMonth() + 1) + '-' + pad(date.getDate()),
    pad(date.getHours()) + ':' + pad(date.getMinutes())
  ]
}
const dateText = computed(() =>
    props.content.handoverAt ? stamp(new Date(props.content.handoverAt))[0] : ''
  ),
  timeText = computed(() => (props.content.handoverAt ? stamp(new Date(props.content.handoverAt))[1] : ''))
function setTime(kind, val) {
  const [day, time] = stamp(new Date(props.content.handoverAt || Date.now()))
  props.content.handoverAt = new Date(
    (kind === 'date' ? val : day) + 'T' + (kind === 'time' ? val : time) + ':00'
  ).toISOString()
}
function removePhoto(id) {
  props.content.photos = props.content.photos.filter((v) => v.assetId !== id)
}
function removeDamage(i) {
  const [d] = props.content.damages.splice(i, 1)
  ;[d.overviewAssetId, d.detailAssetId].filter(Boolean).forEach(removePhoto)
}
const unique = () => Date.now().toString(36) + '-' + Math.random().toString(36).slice(2)
function addDamage(old, x = 0.5, y = 0.5) {
  props.content.damages.push({
    id: 'damage-' + unique(),
    position: old?.position || '',
    description: old?.description || '',
    side: old?.side || 'front',
    x: old?.x ?? x,
    y: old?.y ?? y,
    type: old?.type || 'scratch',
    baselineDamageId: old?.id || null,
    comparison: 'unverified',
    overviewAssetId: null,
    detailAssetId: null
  })
}
function placeMark(e) {
  if (props.disabled) return
  const touch = e.changedTouches?.[0]
  if (!touch) return
  uni
    .createSelectorQuery()
    .in(instance.proxy)
    .select('.map')
    .boundingClientRect((r) => {
      if (!r || !active || !r.width || !r.height) return
      const x = Math.max(0, Math.min(1, (touch.clientX - r.left) / r.width))
      const y = Math.max(0, Math.min(1, (touch.clientY - r.top) / r.height))
      if (markTarget.value) {
        const item = props.content.damages.find(damage => damage.id === markTarget.value)
        if (item) { item.x = x; item.y = y }
        markTarget.value = ''
      } else addDamage(null, x, y)
    })
    .exec()
}
function preview(key) {
  const file = images.value[key]
  if (file) uni.previewImage({ urls: [file] })
}
watch(
  () => [step.value, props.content.photos.map((p) => p.assetId).join(), before.value],
  async () => {
    if (step.value !== 3) return
    const base = props.payload.baseline
    const list = props.content.photos.map((p) => [p.assetId, props.path, p.assetId])
    if (base) {
      const ids = new Set([...base.content.damages.flatMap(d => [d.overviewAssetId, d.detailAssetId]),
        ...base.content.photos.filter(p => fixed.some(slot => slot.key === p.position)).map(p => p.assetId)])
      for (const id of ids) if (id) list.push(['base:' + id, props.path + '/baseline', id])
    }
    await Promise.allSettled(
      list
        .filter(([key]) => !images.value[key])
        .map(async ([key, path, id]) => {
          const file = await downloadPhoto(path + '/photos/' + encodeURIComponent(id))
          current()
          images.value[key] = file
        })
    )
  }
)
function previewLocal(file) {
  uni.previewImage({ urls: [file] })
}
function drop(id) {
  jobs.value = jobs.value.filter((j) => j.id !== id)
  emit('pending', jobs.value.length > 0)
}
async function upload(j) {
  j.error = ''
  try {
    current()
    const query = Object.entries(j.meta)
      .map(([k, v]) => encodeURIComponent(k) + '=' + encodeURIComponent(v))
      .join('&')
    const asset = await uploadPhoto(props.path + '/photos?' + query, j.file)
    current()
    if (j.replaces) removePhoto(j.replaces)
    if (j.damage && j.key) {
      const old = j.damage[j.key]
      if (old) removePhoto(old)
      j.damage[j.key] = asset.id
    } else if (j.position !== 'other')
      props.content.photos = props.content.photos.filter((p) => p.position !== j.position)
    props.content.photos.push({ assetId: asset.id, position: j.position, label: j.label, remark: '' })
    drop(j.id)
  } catch (e) {
    j.error = e.message || '上传失败，请重试'
  }
}
async function choose(position, name, damage, key, replaces) {
  try {
    current()
    const action = await new Promise((success, fail) =>
      uni.showActionSheet({ itemList: ['现场拍摄', '相册补传'], success, fail })
    )
    const camera = action.tapIndex === 0
    const files = await new Promise((success, fail) =>
      uni.chooseImage({
        count: camera || position !== 'other' || damage || replaces ? 1 : 9,
        sourceType: [camera ? 'camera' : 'album'],
        sizeType: ['compressed'],
        success,
        fail
      })
    )
    const capturedAt = new Date().toISOString()
    const location = camera
      ? await new Promise((resolve) =>
          uni.getLocation({
            type: 'gcj02',
            success: (res) =>
              resolve({
                latitude: res.latitude,
                longitude: res.longitude,
                ...(Number.isFinite(res.accuracy) ? { accuracy: res.accuracy } : {}),
                locationAt: new Date().toISOString()
              }),
            fail: () => resolve({})
          })
        )
      : {}
    for (const file of files.tempFilePaths) {
      current()
      const id = unique()
      const job = {
        id,
        file,
        position,
        label: name,
        damage,
        key,
        replaces,
        error: '',
        meta: {
          source: camera ? 'camera' : 'album',
          label: name,
          requestKey: id,
          ...(camera ? { capturedAt, ...location } : {})
        }
      }
      jobs.value.push(job)
      emit('pending', true)
      await upload(jobs.value.find((j) => j.id === id))
    }
  } catch (e) {
    if (!String(e.errMsg || '').includes('cancel'))
      uni.showToast({ title: e.message || '选图失败', icon: 'none' })
  }
}
</script>
<style scoped>
.review, .total { background: #eef6f2; border-radius: 12rpx; padding: 20rpx; line-height: 1.7; }
.vehicle-cover { width: 100%; height: 240rpx; border-radius: 12rpx; }
.paper {
  padding: 16rpx;
}
.step-scroll { width: 100%; white-space: nowrap; }
.menu { display: inline-flex; gap: 8rpx; padding: 6rpx 0; }
.menu button { flex: none; margin: 0; color: #244b49; background: white; }
.menu button.selected { background: #075f59; color: white; }
.tiles {
  display: flex;
  flex-wrap: wrap;
  gap: 8rpx;
}
.title,
.hint,
.tile text {
  display: block;
}
.title {
  font-weight: 700;
  font-size: 32rpx;
  margin: 20rpx 0;
}
.hint {
  color: #607368;
  font-size: 24rpx;
}
.field,
.tile {
  border: 1px solid #cddbd3;
  border-radius: 12rpx;
  padding: 14rpx;
  margin: 10rpx 0;
}
.tile {
  width: 44%;
}
.thumb {
  width: 155rpx;
  height: 110rpx;
}
.map {
  position: relative;
}
.map-image {
  width: 100%;
}
.pin {
  position: absolute;
  transform: translate(-50%, -50%);
  background: #825410;
  color: white;
  padding: 2rpx 8rpx;
  border-radius: 18rpx;
}
.paper input,
.paper textarea,
.paper picker {
  background: #f3f7f4;
  padding: 12rpx;
  margin: 6rpx 0;
}
.step-actions { display: flex; justify-content: space-between; gap: 16rpx; padding: 20rpx 0; }
.step-actions button { margin: 0; }
</style>
