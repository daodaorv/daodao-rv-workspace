<template>
  <view class="page">
    <text class="title">房车静态停放托管</text>
    <text class="note">只停放维护，不参与运营出租</text>
    <view class="price-guide">
      <text class="price-guide-title">停放起步价</text>
      <text class="price">{{ pricingSummary }}</text>
      <text class="detail-text">可叠加增值服务</text>
    </view>
    <text v-if="error" class="error">{{ error }}</text>
    <text class="label">停放场地</text>
    <radio-group class="options" @change="changeSite"><label><radio value="outdoor" :checked="site==='outdoor'" />露天</label><label><radio value="indoor" :checked="site==='indoor'" />室内</label></radio-group>
    <text class="label">车型</text>
    <picker :range="vehicleTypeLabels" @change="changeVehicle"><view class="picker">{{ vehicleType ? getVehicleTypeLabel(vehicleType) : '请选择房车类型' }}</view></picker>
    <text class="label">套餐周期</text>
    <radio-group class="options" @change="changeMonths"><label v-for="item in periods" :key="item.months"><radio :value="String(item.months)" :checked="months===item.months" />{{item.name}}</label></radio-group>
    <picker v-if="matches.length>1" :range="matches" range-key="name" @change="changePlan"><view class="picker">{{selected?.name || '请选择套餐'}}</view></picker>
    <view v-if="selected" class="summary"><text>{{selected.name}}</text><text class="price">{{money(selected.packageFee)}} 元 / {{months}} 个月</text><text>{{selected.benefits.join('、')}}</text></view>
    <text v-else class="note">{{loading?'加载中…':'当前组合暂无可售套餐'}}</text>
    <text class="label">交付门店</text>
    <picker :range="cityOptions" range-key="name" @change="changeCity"><view class="picker">{{cityOptions.find(c=>c.id===cityId)?.name || '全部城市'}}</view></picker>
    <button size="mini" :disabled="locating" @tap="locate">{{locating?'定位中…':'推荐附近门店'}}</button>
    <text v-if="locationMessage" class="note">{{locationMessage}}</text>
    <text v-if="storeLoading" class="note">门店加载中…</text>
    <text v-else-if="!stores.length" class="note">当前城市暂无提供该场地静态托管的门店</text>
    <radio-group @change="changeStore"><label v-for="s in stores" :key="s.id" class="store-option"><radio :value="s.id" :checked="storeId===s.id"/><view><text class="detail-text">{{s.name}} <text v-if="s.distanceKm!==null">· 直线 {{s.distanceKm}} 公里</text></text><text class="detail-text">{{s.cityName}} · {{s.address}}</text><text class="detail-text">{{s.businessHours}} · {{s.phone}}</text></view></label></radio-group>
    <text class="label">交车信息</text>
    <input v-model="delivery.ownerName" class="picker form-field" placeholder="车主姓名" maxlength="40" />
    <input v-model="delivery.contactPhone" class="picker form-field" placeholder="联系电话" type="number" maxlength="11" />
    <input v-model="delivery.licensePlate" class="picker form-field" placeholder="车牌号" maxlength="15" />
    <input v-model="delivery.vehicleName" class="picker form-field" placeholder="车辆品牌及名称" maxlength="80" />
    <view v-if="selected && addons.length" class="summary">
      <text class="label">静态停放保管增值（可选，单独计费）</text>
      <checkbox-group @change="changeAddons">
        <view v-for="addon in addons" :key="addon.id" class="store-option">
          <label><checkbox :value="addon.id" :checked="addonIds.includes(addon.id)" />{{ addon.name }} · {{ money(addon.priceCents) }} 元</label>
          <FeeDescriptionButton :fee="addon" @open="activeFee = $event" />
        </view>
      </checkbox-group>
      <text class="price">合计 {{ money(selected.packageFee + addonTotal) }} 元</text>
    </view>
    <button class="submit-btn" :disabled="!selected || !storeId || busy || loading || storeLoading" @tap="submit">提交停放申请</button>
    <text class="label">我的停放申请</text>
    <button size="mini" :disabled="loading" @tap="load">刷新</button>
    <view v-for="item in applications" :key="item.id" class="record">
      <text>{{item.plan.name}}</text><text>{{labels[item.status] || '状态待核查'}} · {{ paymentLabels[item.paymentStatus] || '付款状态待核对' }}</text>
      <text>{{item.months}} 个月 · 应付 {{money(item.totalFee)}} 元</text>
      <text v-for="fee in item.feeSnapshot?.items || []" :key="fee.feeId" class="detail-text">{{ fee.name }} · {{ money(fee.amountCents) }} 元</text>
      <text class="detail-text">{{item.licensePlate}} · 交付门店：{{item.store?.name || '待完善'}}</text>
      <ParkingDeliveryActions :application="item" @updated="load" />
      <text v-if="item.endAt" class="detail-text">到期：{{new Date(item.endAt).toLocaleDateString()}}</text>
      <button v-if="item.status==='APPROVED' && item.paymentStatus==='UNPAID'" :disabled="busy" @tap="pay(item)">余额支付 {{money(item.totalFee)}} 元</button>
      <button v-if="item.status==='APPROVED' && item.paymentStatus==='PAID'" :disabled="busy || loading" @tap="beginRenew(item)">续费</button>
      <view v-if="renewingId===item.id" class="renewal-panel">
        <text class="label">选择续费周期</text>
        <radio-group class="options" @change="changeRenewalMonths"><label v-for="option in renewalOptions" :key="option.months"><radio :value="String(option.months)" :checked="renewalMonths===option.months" />{{option.months}} 个月 · {{money(option.packageFee)}} 元</label></radio-group>
        <text v-if="!renewalOptions.length" class="note">当前没有可续费的上架套餐</text>
        <view v-if="renewalSelection && addons.length">
          <text class="label">静态停放保管增值（可选，单独计费）</text>
          <checkbox-group @change="changeRenewalAddons">
            <view v-for="addon in addons" :key="addon.id" class="store-option">
              <label><checkbox :value="addon.id" :checked="renewalAddonIds.includes(addon.id)" />{{ addon.name }} · {{ money(addon.priceCents) }} 元</label>
              <FeeDescriptionButton :fee="addon" @open="activeFee = $event" />
            </view>
          </checkbox-group>
        </view>
        <text v-if="renewalSelection" class="price">本次续费 {{ renewalSelection.months }} 个月 · 合计 {{ money(renewalSelection.packageFee + renewalAddonTotal) }} 元</text>
        <radio-group class="options" @change="changeRenewalMethod"><label><radio value="balance" :checked="renewalMethod==='balance'" />余额支付</label><label v-if="nativePayment"><radio :value="nativePayment" :checked="renewalMethod===nativePayment" />{{nativePayment==='wechat'?'微信支付':'支付宝支付'}}</label></radio-group>
        <button :disabled="busy || loading || (!renewalSelection && !pendingRenewals.has(item.id))" @tap="confirmRenewal(item)">{{ pendingRenewals.has(item.id) ? '核对并重试上次续费' : '确认续费金额并支付' }}</button>
      </view>
      <button v-if="item.vehicle" @tap="viewRecords(item.vehicle.id)">查看维护与事件记录</button>
    </view>
    <button v-if="applicationPage < applicationPages" size="mini" :disabled="loading || loadingMore" @tap="loadMore">{{loadingMore?'加载中…':'加载更多申请'}}</button>
    <FeeDescriptionPopup :fee="activeFee" @close="activeFee = null" />
  </view>
</template>
<script setup lang="ts">
import FeeDescriptionButton from '@/components/business/FeeDescriptionButton.vue'
import FeeDescriptionPopup from '@/components/business/FeeDescriptionPopup.vue'
import type { FeeDescription } from '@/utils/fee-description'

import { computed, ref } from 'vue'
import ParkingDeliveryActions from './ParkingDeliveryActions.vue'
import { getNativePaymentProvider, getPaymentAuthCode } from '@/utils/native-payment'
import { VEHICLE_TYPE_OPTIONS, normalizeVehicleType, getVehicleTypeLabel } from '@/types/vehicle-types'
import { onShow } from '@dcloudio/uni-app'
import { get, post } from '@/utils/request'

import { getStaticParkingAddons, getStaticParkingApplications, getStaticParkingPlans, getStaticParkingRenewalOptions, renewStaticParking } from '@/api/hosting'
import { formatStaticParkingStartingPrice } from '@/utils/static-parking-pricing'

import type { StaticParkingAddon, StaticParkingApplication as Application, StaticParkingMonths, StaticParkingPaymentMethod, StaticParkingPlan as Plan } from '@/api/hosting'
type StoreOption={id:string;name:string;cityName:string;address:string;phone:string;businessHours:string;distanceKm:number|null}
const cities=ref<{id:string;name:string}[]>([]),cityId=ref(''),storeId=ref(''),stores=ref<StoreOption[]>([]),storeLoading=ref(false),locating=ref(false),locationMessage=ref('')
const coordinates=ref<{latitude:number;longitude:number}|null>(null)
const cityOptions=computed(()=>[{id:'',name:'全部城市'},...cities.value])
const delivery=ref({ownerName:'',contactPhone:'',licensePlate:'',vehicleName:''})
let storeRequest=0
let loadGeneration=0
let plansGeneration=0
const base='/v1/hosting/static-parking'
const plans=ref<Plan[]>([]), applications=ref<Application[]>([]), site=ref('outdoor'), vehicleType=ref(''), months=ref(1), planId=ref(''), busy=ref(false), loading=ref(false), error=ref('')
const applicationPage=ref(0), applicationPages=ref(0), loadingMore=ref(false)
const renewingId=ref(''), renewalMonths=ref<StaticParkingMonths>(1), renewalMethod=ref<StaticParkingPaymentMethod>('balance')
const activeFee = ref<FeeDescription | null>(null)

const addons = ref<StaticParkingAddon[]>([])
const addonIds = ref<string[]>([])
const renewalAddonIds = ref<string[]>([])
const selectedAddons = (ids: string[]) => addons.value.filter(addon => ids.includes(addon.id))
const addonTotal = computed(() => selectedAddons(addonIds.value).reduce((sum, addon) => sum + addon.priceCents, 0))
const renewalAddonTotal = computed(() => selectedAddons(renewalAddonIds.value).reduce((sum, addon) => sum + addon.priceCents, 0))
const feeSelections = (items: StaticParkingAddon[]) => items.map(({ id, version }) => ({ feeId: id, version }))
// 只保存原交易业务参数，支付凭据每次重新获取。
const pendingRenewals = ref(new Map<string, {
  key: string; months: StaticParkingMonths; method: StaticParkingPaymentMethod
  amount: number; fees: ReturnType<typeof feeSelections>
}>())
function changeAddons(event: { detail: { value: string[] } }) {
  addonIds.value = event.detail.value
}
function changeRenewalAddons(event: { detail: { value: string[] } }) {
  renewalAddonIds.value = event.detail.value
}
const nativePayment = getNativePaymentProvider()
const renewalApplication=computed(()=>applications.value.find(item=>item.id===renewingId.value))
const renewalOptions=computed(()=>renewalApplication.value?getStaticParkingRenewalOptions(renewalApplication.value,plans.value):[])
const renewalSelection=computed(()=>renewalOptions.value.find(option=>option.months===renewalMonths.value))
const periods=[{months:1,name:'月套餐'},{months:3,name:'季套餐'},{months:12,name:'年套餐'}]
const labels:Record<string,string>={PENDING_REVIEW:'待审核',APPROVED:'待门店验车入场',REJECTED:'已驳回',ACTIVE:'托管中',CANCELLED:'已取消',REFUNDED:'已退款'}
const paymentLabels: Record<string, string> = { PAID: '已支付', UNPAID: '未支付', REFUNDED: '已退款' }
const vehicleTypes=computed(()=>VEHICLE_TYPE_OPTIONS.filter(option=>plans.value.some(p=>p.parkingType===site.value&&normalizeVehicleType(p.vehicleType)===option.value)).map(option=>String(option.value)))
const vehicleTypeLabels=computed(()=>vehicleTypes.value.map(getVehicleTypeLabel))
const matches=computed(()=>plans.value.filter(p=>p.parkingType===site.value&&normalizeVehicleType(p.vehicleType)===vehicleType.value&&p.months===months.value))
const selected=computed(()=>matches.value.find(p=>p.id===planId.value)||matches.value[0])
const pricingSummary=computed(()=>formatStaticParkingStartingPrice(plans.value))
const money=(cents:number)=>(cents/100).toFixed(2)
function changeSite(e:{detail:{value:string}}){site.value=e.detail.value;vehicleType.value=vehicleTypes.value[0]||'';planId.value='';storeId.value='';void loadStores()}
function changeVehicle(e:{detail:{value:string}}){vehicleType.value=vehicleTypes.value[Number(e.detail.value)]||'';planId.value=''}
function changeMonths(e:{detail:{value:string}}){months.value=Number(e.detail.value);planId.value=''}
function changePlan(e:{detail:{value:string}}){planId.value=matches.value[Number(e.detail.value)]?.id||''}
function changeCity(e:{detail:{value:string}}){cityId.value=cityOptions.value[Number(e.detail.value)]?.id||'';storeId.value='';void loadStores()}
function changeStore(e:{detail:{value:string}}){storeId.value=e.detail.value}
async function loadStores(){const requestId=++storeRequest;storeLoading.value=true;try{const result=await get<StoreOption[]>(`${base}/stores`,{parkingType:site.value,...(cityId.value?{cityId:cityId.value}:{}),...(coordinates.value||{})});if(requestId!==storeRequest)return;stores.value=Array.isArray(result.data)?result.data:[];if(!stores.value.some(s=>s.id===storeId.value))storeId.value=''}catch(e){if(requestId!==storeRequest)return;stores.value=[];storeId.value='';error.value=e instanceof Error?e.message:'门店加载失败'}finally{if(requestId===storeRequest)storeLoading.value=false}}
function locate(){locating.value=true;uni.getLocation({type:'gcj02',success:result=>{coordinates.value={latitude:result.latitude,longitude:result.longitude};locationMessage.value='已按直线距离从近到远排序';void loadStores()},fail:()=>{locationMessage.value='未获取到定位，可继续按城市选择门店'},complete:()=>{locating.value=false}})}
function viewRecords(id:string){uni.navigateTo({url:`/pages/hosting-sub/static-parking/records?vehicleId=${encodeURIComponent(id)}`})}
function askPaymentPassword(){return new Promise<string>(resolve=>uni.showModal({title:'输入支付密码',editable:true,placeholderText:'请输入6位数字支付密码',success:r=>resolve(r.confirm?String(r.content||'').trim():''),fail:()=>resolve('')}))}
async function load(){
  const requestId = ++loadGeneration
  const plansReqId = ++plansGeneration
  loading.value = true
  loadingMore.value = false
  error.value = ''
  const showLoadError = (cause: unknown, fallback: string) => {
    if (requestId === loadGeneration && !error.value) error.value = cause instanceof Error ? cause.message : fallback
  }
  await Promise.all([
    getStaticParkingPlans().then(nextPlans => {
      if (plansReqId !== plansGeneration) return
      plans.value = Array.isArray(nextPlans) ? nextPlans : []
      if (!vehicleTypes.value.includes(vehicleType.value)) vehicleType.value = vehicleTypes.value[0] || ''
    }).catch(cause => {
      if (plansReqId !== plansGeneration) return
      plans.value = []
      showLoadError(cause, '套餐加载失败')
    }),
    getStaticParkingAddons().then(nextAddons => {
      if (requestId === loadGeneration) addons.value = nextAddons
    }).catch(cause => showLoadError(cause, '增值项加载失败')),
    get<{ id: string; name: string }[]>('/v1/stores/cities').then(result => {
      if (requestId === loadGeneration) cities.value = Array.isArray(result.data) ? result.data : []
    }).catch(cause => showLoadError(cause, '城市加载失败')),
    loadStores(),
    getStaticParkingApplications(1).then(result => {
      if (requestId !== loadGeneration) return
      applications.value = result.applications
      applicationPage.value = result.pagination.current
      applicationPages.value = result.pagination.pages
    }).catch(cause => showLoadError(cause, '加载申请失败'))
  ])
  if (requestId === loadGeneration) loading.value = false
}
async function loadMore() {
  if (loading.value || loadingMore.value || applicationPage.value >= applicationPages.value) return
  const requestId = loadGeneration
  loadingMore.value = true
  error.value = ''
  try {
    const result = await getStaticParkingApplications(applicationPage.value + 1)
    if (requestId !== loadGeneration) return
    applications.value.push(...result.applications)
    applicationPage.value = result.pagination.current
    applicationPages.value = result.pagination.pages
  } catch (cause) {
    if (requestId === loadGeneration) error.value = cause instanceof Error ? cause.message : '加载申请失败'
  } finally {
    if (requestId === loadGeneration) loadingMore.value = false
  }
}
async function submit(){if(!selected.value||!storeId.value||busy.value)return;if(!delivery.value.ownerName.trim()||!/^1[3-9]\d{9}$/.test(delivery.value.contactPhone)||delivery.value.licensePlate.trim().length<5||!delivery.value.vehicleName.trim()){uni.showToast({title:'请填写完整有效的交车信息',icon:'none'});return}busy.value=true;try{await post(`${base}/apply`,{planId:selected.value.id,storeId:storeId.value,...delivery.value,feeSelections:feeSelections(selectedAddons(addonIds.value)),confirmedAmount:selected.value.packageFee+addonTotal.value});addonIds.value=[];await load();uni.showToast({title:'申请已提交',icon:'success'})}catch(e){error.value=e instanceof Error?e.message:'提交失败'}finally{busy.value=false}}
function pay(item:Application){uni.showModal({title:'确认余额支付',content:`支付 ${money(item.totalFee)} 元购买 ${item.months} 个月停放套餐？`,success:async result=>{if(!result.confirm||busy.value)return;const password=await askPaymentPassword();if(!/^\d{6}$/.test(password)){if(password)error.value='请输入6位数字支付密码';return}busy.value=true;try{await post(`${base}/${item.id}/pay`,{method:'balance',paymentPassword:password});await load();uni.showToast({title:'支付成功',icon:'success'})}catch(e){error.value=e instanceof Error?e.message:'支付失败'}finally{busy.value=false}}})}
async function beginRenew(item: Application) {
  if (busy.value || loading.value) return
  const plansReqId = ++plansGeneration
  busy.value = true
  error.value = ''
  try {
    const nextPlans = await getStaticParkingPlans()
    if (plansReqId !== plansGeneration) return
    plans.value = Array.isArray(nextPlans) ? nextPlans : []
    const options = getStaticParkingRenewalOptions(item, plans.value)
    renewingId.value = item.id
    renewalMonths.value = (options[0]?.months ?? 1) as StaticParkingMonths
    renewalMethod.value = 'balance'
    renewalAddonIds.value = []
    if (!options.length) error.value = '当前没有可续费的上架套餐'
  } catch (e) {
    if (plansReqId === plansGeneration) {
      plans.value = []
      error.value = e instanceof Error ? e.message : '续费套餐加载失败'
    }
  } finally {
    busy.value = false
  }
}
function changeRenewalMonths(e: { detail: { value: string } }) {
  renewalMonths.value = Number(e.detail.value) as StaticParkingMonths
}
function changeRenewalMethod(e: { detail: { value: string } }) {
  renewalMethod.value = e.detail.value as StaticParkingPaymentMethod
}
function invokeNativePayment(method: 'wechat' | 'alipay', params: Record<string, unknown>) {
  return new Promise<void>((resolve, reject) => uni.requestPayment({
    provider: method === 'wechat' ? 'wxpay' : 'alipay',
    ...params,
    success: () => resolve(),
    fail: reject
  } as any))
}
// 对应服务端 verifyPaymentPassword 在查询幂等键之前返回的业务拒绝。
const passwordRejections = new Set([
  '支付密码必须为6位数字', '请先设置支付密码', '支付密码已锁定，请稍后重试或通过短信重置',
  '支付密码连续错误3次，已锁定30分钟', '支付密码不正确', '支付密码验证冲突，请重试'
])
async function confirmRenewal(item: Application) {
  const pending = pendingRenewals.value.get(item.id)
  const choice = renewalSelection.value
  if (busy.value || loading.value || renewingId.value !== item.id || (!choice && !pending)) return
  busy.value = true
  error.value = ''
  const selectedMethod = renewalMethod.value
  const method = pending?.method ?? selectedMethod
  const selectedFees = feeSelections(selectedAddons(renewalAddonIds.value))
  const quotedAmount = (choice?.packageFee ?? 0) + renewalAddonTotal.value
  const amount = pending?.amount ?? quotedAmount
  const months = pending?.months ?? renewalMonths.value
  const plansReqId = ++plansGeneration
  let submitted = false
  const requireCurrentConfirmation = () => {
    const current = renewalSelection.value
    const sameQuote = renewingId.value === item.id && renewalMethod.value === selectedMethod &&
      current?.months === choice?.months && current?.packageFee === choice?.packageFee &&
      (current?.packageFee ?? 0) + renewalAddonTotal.value === quotedAmount &&
      JSON.stringify(feeSelections(selectedAddons(renewalAddonIds.value))) === JSON.stringify(selectedFees)
    if (plansReqId === plansGeneration && sameQuote) return true
    if (!error.value) error.value = '续费信息已更新，请重新确认金额'
    return false
  }
  try {
    const nextPlans = await getStaticParkingPlans()
    if (plansReqId !== plansGeneration) {
      return
    }
    const latestPlans = Array.isArray(nextPlans) ? nextPlans : []
    plans.value = latestPlans
    const fresh = getStaticParkingRenewalOptions(item, latestPlans).find(option => option.months === months)
    if (!pending && !fresh) {
      error.value = '该周期套餐已下架，请重新选择'
      return
    }
    if (!pending && fresh?.packageFee !== choice?.packageFee) {
      error.value = '套餐价格已更新，请重新确认金额'
      return
    }
    if (!requireCurrentConfirmation()) return
    const confirmed = await new Promise<boolean>(resolve => uni.showModal({
      title: pending ? '核对上次续费' : '确认续费金额',
      content: pending
        ? `上次续费 ${months} 个月，含原选增值共 ${money(amount)} 元。已支付不会重复扣款，未支付将按原单继续${method === 'balance' ? '余额' : '在线'}支付，是否继续？`
        : `续费 ${months} 个月，含所选保管增值，合计支付 ${money(amount)} 元？`,
      success: result => resolve(Boolean(result.confirm)),
      fail: () => resolve(false)
    }))
    if (!confirmed || !requireCurrentConfirmation()) return

    if (method !== 'balance' && method !== nativePayment) throw new Error('请在对应小程序内使用在线支付')
    const authCode = method === 'balance' ? undefined : await getPaymentAuthCode(method)
    const paymentPassword = method === 'balance' ? await askPaymentPassword() : undefined
    if (method === 'balance' && !paymentPassword) return
    if (!requireCurrentConfirmation()) return
    if (method === 'balance' && !/^\d{6}$/.test(paymentPassword || '')) {
      error.value = '请输入6位数字支付密码'
      return
    }
    const key = pending?.key ?? `static-parking-${Date.now()}-${Math.random().toString(36).slice(2)}`
    const fees = pending?.fees ?? selectedFees
    pendingRenewals.value.set(item.id, { key, months, method, amount, fees })
    submitted = true
    const result = await renewStaticParking(item.id, months, method, amount, key, authCode, paymentPassword, fees)
    if ('renewal' in result) {
      if (result.renewal.status === 'PAID') {
        await load()
        renewingId.value = ''
        pendingRenewals.value.delete(item.id)
        uni.showToast({ title: '续费成功', icon: 'success' })
        return
      }
      if (!result.paymentParams) throw new Error('支付单已创建，但支付参数缺失，请稍后重试')
      await invokeNativePayment(method as 'wechat' | 'alipay', result.paymentParams)
      await load()
      uni.showToast({ title: '支付已发起，请刷新确认', icon: 'none' })
      return
    }
    if (result.status === 'PAID') {
      await load()
      renewingId.value = ''
      pendingRenewals.value.delete(item.id)
      uni.showToast({ title: '续费成功', icon: 'success' })
      return
    }
    await load()
    uni.showToast({ title: '续费处理中，请刷新确认', icon: 'none' })
  } catch (e) {
    const message = e instanceof Error ? e.message : '续费失败'
    if (submitted) {
      // 重试验密失败无法证明之前的交易未执行，只有首次余额请求可据此释放原键。
      const failure = e as { statusCode?: number; code?: number }
      const firstPasswordRejection = !pending && method === 'balance' && failure?.code === 409 && passwordRejections.has(message)
      if (failure?.statusCode === 409 && (firstPasswordRejection ||
        ['套餐或保管增值价格已更新，请重新确认金额', '当前续费周期暂无上架套餐', '费用配置已变化，请重新确认', '余额不足，请先充值'].includes(message))) {
        pendingRenewals.value.delete(item.id)
      }
      const reload = load()
      const requestId = loadGeneration
      await reload
      if (requestId === loadGeneration) error.value = message
    } else if (plansReqId === plansGeneration) {
      error.value = message
    }
  } finally {
    busy.value = false
  }
}
onShow(load)
</script>
<style scoped>
.page {
  box-sizing: border-box;
  min-height: 100vh;
  padding: 32rpx;
  background: var(--dd-bg);
  color: var(--dd-ink);
}

.title {
  display: block;
  font-size: var(--dd-mini-title);
  font-weight: 700;
}

.note,
.error {
  display: block;
  margin: 20rpx 0;
  color: var(--dd-text-secondary);
}

.error {
  color: var(--dd-danger);
}

.price-guide,
.summary,
.record {
  margin-top: 16rpx;
  padding: 24rpx;
  background: var(--dd-surface);
  border: 1rpx solid var(--dd-line);
  border-radius: var(--dd-radius-lg);
}

.price-guide-title,
.label {
  display: block;
  font-weight: 600;
}

.label {
  margin: 32rpx 0 16rpx;
}

.summary .label {
  margin-top: 0;
}

.price {
  display: block;
  color: var(--dd-orange-600);
  font-size: var(--dd-mini-price);
  font-weight: 700;
  margin: 12rpx 0;
}

.detail-text {
  display: block;
  margin: 8rpx 0;
  color: var(--dd-text-secondary);
  font-size: var(--dd-mini-support);
}

.summary text,
.record text {
  display: block;
  margin: 12rpx 0;
}

.options {
  display: flex;
  flex-wrap: wrap;
  gap: 20rpx;
}

.picker {
  padding: 24rpx;
  background: var(--dd-surface);
  border: 1rpx solid var(--dd-line);
  border-radius: var(--dd-radius);
}

.form-field {
  margin: 16rpx 0;
}

.store-option {
  display: flex;
  align-items: flex-start;
  gap: 16rpx;
  padding: 24rpx 0;
  border-bottom: 1rpx solid var(--dd-line);
}

.renewal-panel {
  padding: 20rpx;
  margin-top: 16rpx;
  border-radius: var(--dd-radius);
  background: var(--dd-teal-50);
}

.renewal-panel .price {
  margin: 16rpx 0;
  font-size: var(--dd-mini-body);
}

button {
  margin-top: 24rpx;
  border: 1rpx solid var(--dd-nav);
  border-radius: var(--dd-radius);
  background: var(--dd-surface);
  color: var(--dd-nav);
}

button::after {
  border: none;
}

.submit-btn {
  min-height: 88rpx;
  border-color: transparent;
  background: var(--dd-action-primary);
  color: var(--dd-action-primary-text);
  font-size: var(--dd-mini-button);
}
.submit-btn:not([disabled]):hover,
.submit-btn:not([disabled]):active {
  color: var(--dd-action-primary-interactive-text);
  background: var(--dd-orange-700);
}

button[disabled] {
  border-color: var(--dd-line);
  background: var(--dd-line-soft);
  color: var(--dd-text-secondary);
}
</style>
