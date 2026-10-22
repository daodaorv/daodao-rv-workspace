<template>
  <view class="page">
    <text class="title">房车静态停放托管</text>
    <text class="note">只停放维护，不参与运营出租</text>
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
    <button :disabled="!selected || !storeId || busy || loading || storeLoading" @tap="submit">提交停放申请</button>
    <text class="label">我的停放申请</text>
    <button size="mini" :disabled="loading" @tap="load">刷新</button>
    <view v-for="item in applications" :key="item.id" class="record">
      <text>{{item.plan.name}}</text><text>{{labels[item.status] || item.status}} · {{item.paymentStatus==='PAID'?'已支付':'未支付'}}</text>
      <text>{{item.months}} 个月 · 应付 {{money(item.totalFee)}} 元</text>
      <text class="detail-text">{{item.licensePlate}} · 交付门店：{{item.store?.name || '待完善'}}</text>
      <text v-if="item.endAt" class="detail-text">到期：{{new Date(item.endAt).toLocaleDateString()}}</text>
      <button v-if="item.status==='APPROVED' && item.paymentStatus==='UNPAID'" :disabled="busy" @tap="pay(item)">余额支付 {{money(item.totalFee)}} 元</button>
      <button v-if="item.status==='APPROVED' && item.paymentStatus==='PAID'" :disabled="busy" @tap="beginRenew(item)">续费</button>
      <view v-if="renewingId===item.id" class="renewal-panel">
        <text class="label">选择续费周期</text>
        <radio-group class="options" @change="changeRenewalMonths"><label v-for="option in renewalOptions" :key="option.months"><radio :value="String(option.months)" :checked="renewalMonths===option.months" />{{option.months}} 个月 · {{money(option.packageFee)}} 元</label></radio-group>
        <text v-if="!renewalOptions.length" class="note">当前没有可续费的上架套餐</text>
        <text v-if="renewalSelection" class="price">本次续费 {{renewalSelection.months}} 个月：{{money(renewalSelection.packageFee)}} 元</text>
        <radio-group class="options" @change="changeRenewalMethod"><label><radio value="balance" :checked="renewalMethod==='balance'" />余额支付</label><label v-if="nativePayment"><radio :value="nativePayment" :checked="renewalMethod===nativePayment" />{{nativePayment==='wechat'?'微信支付':'支付宝支付'}}</label></radio-group>
        <button :disabled="busy || !renewalSelection" @tap="confirmRenewal(item)">{{NEXT_API_BASE_URL?'确认续费报价':'确认续费金额并支付'}}</button>
      </view>
      <button v-if="item.vehicle" @tap="viewRecords(item.vehicle.id)">查看维护与事件记录</button>
    </view>
    <button v-if="applicationPage < applicationPages" size="mini" :disabled="loading || loadingMore" @tap="loadMore">{{loadingMore?'加载中…':'加载更多申请'}}</button>
  </view>
</template>
<script setup lang="ts">
import { computed, ref } from 'vue'
import { VEHICLE_TYPE_OPTIONS, normalizeVehicleType, getVehicleTypeLabel } from '@/types/vehicle-types'
import { onShow } from '@dcloudio/uni-app'
import { get, post } from '@/utils/request'
import { NEXT_API_BASE_URL } from '@/config/api'
import { getStaticParkingApplications, getStaticParkingPlans, getStaticParkingRenewalOptions, getNextStaticParkingRenewalQuote, createNextStaticParkingRenewalIntent, renewStaticParking } from '@/api/hosting'
import { buildNextStaticParkingRenewalInput } from '@/utils/static-parking-next-adapter'
import type { StaticParkingApplication as Application, StaticParkingMonths, StaticParkingPaymentMethod, StaticParkingPlan as Plan } from '@/api/hosting'
type StoreOption={id:string;name:string;cityName:string;address:string;phone:string;businessHours:string;distanceKm:number|null}
const cities=ref<{id:string;name:string}[]>([]),cityId=ref(''),storeId=ref(''),stores=ref<StoreOption[]>([]),storeLoading=ref(false),locating=ref(false),locationMessage=ref('')
const coordinates=ref<{latitude:number;longitude:number}|null>(null)
const cityOptions=computed(()=>[{id:'',name:'全部城市'},...cities.value])
const delivery=ref({ownerName:'',contactPhone:'',licensePlate:'',vehicleName:''})
let storeRequest=0
const base='/v1/hosting/static-parking'
const plans=ref<Plan[]>([]), applications=ref<Application[]>([]), site=ref('outdoor'), vehicleType=ref(''), months=ref(1), planId=ref(''), busy=ref(false), loading=ref(false), error=ref('')
const applicationPage=ref(0), applicationPages=ref(0), loadingMore=ref(false)
const renewingId=ref(''), renewalMonths=ref<StaticParkingMonths>(1), renewalMethod=ref<StaticParkingPaymentMethod>('balance'), renewalKey=ref('')
let nativePayment: 'wechat' | 'alipay' | '' = ''
// #ifdef MP-WEIXIN
nativePayment = 'wechat'
// #endif
// #ifdef MP-ALIPAY
nativePayment = 'alipay'
// #endif
const renewalApplication=computed(()=>applications.value.find(item=>item.id===renewingId.value))
const renewalOptions=computed(()=>renewalApplication.value?getStaticParkingRenewalOptions(renewalApplication.value,plans.value):[])
const renewalSelection=computed(()=>renewalOptions.value.find(option=>option.months===renewalMonths.value))
const periods=[{months:1,name:'月套餐'},{months:3,name:'季套餐'},{months:12,name:'年套餐'}]
const labels:Record<string,string>={PENDING_REVIEW:'待审核',APPROVED:'待门店验车入场',REJECTED:'已驳回',ACTIVE:'托管中'}
const vehicleTypes=computed(()=>VEHICLE_TYPE_OPTIONS.filter(option=>plans.value.some(p=>p.parkingType===site.value&&normalizeVehicleType(p.vehicleType)===option.value)).map(option=>String(option.value)))
const vehicleTypeLabels=computed(()=>vehicleTypes.value.map(getVehicleTypeLabel))
const matches=computed(()=>plans.value.filter(p=>p.parkingType===site.value&&normalizeVehicleType(p.vehicleType)===vehicleType.value&&p.months===months.value))
const selected=computed(()=>matches.value.find(p=>p.id===planId.value)||matches.value[0])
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
async function load(){loading.value=true;error.value='';try{plans.value=await getStaticParkingPlans();if(!vehicleTypes.value.includes(vehicleType.value))vehicleType.value=vehicleTypes.value[0]||'';const cityResult=await get<{id:string;name:string}[]>('/v1/stores/cities');cities.value=Array.isArray(cityResult.data)?cityResult.data:[];await loadStores();const result=await getStaticParkingApplications(1);applications.value=result.applications;applicationPage.value=result.pagination.current;applicationPages.value=result.pagination.pages}catch(e){error.value=e instanceof Error?e.message:'加载失败'}finally{loading.value=false}}
async function loadMore(){if(loading.value||loadingMore.value||applicationPage.value>=applicationPages.value)return;loadingMore.value=true;error.value='';try{const result=await getStaticParkingApplications(applicationPage.value+1);applications.value.push(...result.applications);applicationPage.value=result.pagination.current;applicationPages.value=result.pagination.pages}catch(e){error.value=e instanceof Error?e.message:'加载申请失败'}finally{loadingMore.value=false}}
async function submit(){if(!selected.value||!storeId.value||busy.value)return;if(!delivery.value.ownerName.trim()||!/^1[3-9]\d{9}$/.test(delivery.value.contactPhone)||delivery.value.licensePlate.trim().length<5||!delivery.value.vehicleName.trim()){uni.showToast({title:'请填写完整有效的交车信息',icon:'none'});return}busy.value=true;try{await post(`${base}/apply`,{planId:selected.value.id,storeId:storeId.value,...delivery.value});await load();uni.showToast({title:'申请已提交',icon:'success'})}catch(e){error.value=e instanceof Error?e.message:'提交失败'}finally{busy.value=false}}
function pay(item:Application){uni.showModal({title:'确认余额支付',content:`支付 ${money(item.totalFee)} 元购买 ${item.months} 个月停放套餐？`,success:async result=>{if(!result.confirm||busy.value)return;busy.value=true;try{await post(`${base}/${item.id}/pay`,{method:'balance'});await load();uni.showToast({title:'支付成功',icon:'success'})}catch(e){error.value=e instanceof Error?e.message:'支付失败'}finally{busy.value=false}}})}
async function beginRenew(item: Application) {
  if (busy.value) return
  busy.value = true
  error.value = ''
  try {
    plans.value = await getStaticParkingPlans()
    const options = getStaticParkingRenewalOptions(item, plans.value)
    renewingId.value = item.id
    renewalMonths.value = (options[0]?.months ?? 1) as StaticParkingMonths
    renewalMethod.value = 'balance'
    renewalKey.value = ''
    if (!options.length) error.value = '当前没有可续费的上架套餐'
  } catch (e) {
    error.value = e instanceof Error ? e.message : '续费套餐加载失败'
  } finally {
    busy.value = false
  }
}
function changeRenewalMonths(e: { detail: { value: string } }) {
  renewalMonths.value = Number(e.detail.value) as StaticParkingMonths
  renewalKey.value = ''
}
function changeRenewalMethod(e: { detail: { value: string } }) {
  renewalMethod.value = e.detail.value as StaticParkingPaymentMethod
  renewalKey.value = ''
}
function getPaymentAuthCode(method: 'wechat' | 'alipay') {
  return new Promise<string>((resolve, reject) => uni.login({
    provider: method === 'wechat' ? 'weixin' : 'alipay',
    success: result => result.code ? resolve(result.code) : reject(new Error('获取支付授权失败')),
    fail: () => reject(new Error('获取支付授权失败，请重试'))
  }))
}
function invokeNativePayment(method: 'wechat' | 'alipay', params: Record<string, unknown>) {
  return new Promise<void>((resolve, reject) => uni.requestPayment({
    provider: method === 'wechat' ? 'wxpay' : 'alipay',
    ...params,
    success: () => resolve(),
    fail: reject
  } as any))
}
async function confirmRenewal(item: Application) {
  if (busy.value || !renewalSelection.value) return
  busy.value = true
  error.value = ''
  const choice = renewalSelection.value
  const method = renewalMethod.value
  try {
    plans.value = await getStaticParkingPlans()
    const fresh = getStaticParkingRenewalOptions(item, plans.value).find(option => option.months === choice.months)
    if (!fresh) {
      error.value = '该周期套餐已下架，请重新选择'
      renewalKey.value = ''
      return
    }
    if (fresh.packageFee !== choice.packageFee) {
      error.value = '套餐价格已更新，请重新确认金额'
      renewalKey.value = ''
      return
    }
    const confirmed = await new Promise<boolean>(resolve => uni.showModal({
      title: '确认续费金额',
      content: `续费 ${choice.months} 个月，按当前上架整价支付 ${money(fresh.packageFee)} 元？`,
      success: result => resolve(Boolean(result.confirm)),
      fail: () => resolve(false)
    }))
    if (!confirmed) return
    const key = renewalKey.value || `static-parking-${Date.now()}-${Math.random().toString(36).slice(2)}`
    renewalKey.value = key
    if (NEXT_API_BASE_URL) {
      const quoteInput = buildNextStaticParkingRenewalInput(item.endAt, choice.months, fresh.packageFee)
      if (!quoteInput) throw new Error('当前申请缺少有效到期日，无法完成续费报价核验')
      const quote = await getNextStaticParkingRenewalQuote(item.id, quoteInput.endDate, quoteInput.amountSnapshot)
      if (quote.status !== 'quote' || quote.paymentStatus !== 'unpaid' || quote.amountSnapshot !== fresh.packageFee) {
        throw new Error('新后端续费报价与当前套餐不一致，请刷新后重试')
      }
    }
    if (NEXT_API_BASE_URL) {
      const quoteInput = buildNextStaticParkingRenewalInput(item.endAt, choice.months, fresh.packageFee)
      if (!quoteInput) throw new Error('当前申请缺少有效到期日，无法创建续费意向')
      const intent = await createNextStaticParkingRenewalIntent(item.id, quoteInput.endDate, quoteInput.amountSnapshot, key)
      if (intent.status !== 'created' || intent.paymentStatus !== 'unpaid') throw new Error('续费意向状态异常，请刷新后重试')
      await load()
      renewingId.value = ''
      renewalKey.value = ''
      uni.showToast({ title: '续费意向已提交，待支付', icon: 'none' })
      return
    }
    if (method !== 'balance' && method !== nativePayment) throw new Error('请在对应小程序内使用在线支付')
    const authCode = method === 'balance' ? undefined : await getPaymentAuthCode(method)
    const result = await renewStaticParking(item.id, choice.months as StaticParkingMonths, method, fresh.packageFee, key, authCode)
    if ('renewal' in result) {
      if (result.renewal.status === 'PAID') {
        await load()
        renewingId.value = ''
        renewalKey.value = ''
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
      renewalKey.value = ''
      uni.showToast({ title: '续费成功', icon: 'success' })
      return
    }
    await load()
    uni.showToast({ title: '续费处理中，请刷新确认', icon: 'none' })
  } catch (e) {
    const message = e instanceof Error ? e.message : '续费失败'
    await load()
    error.value = message
  } finally {
    busy.value = false
  }
}
onShow(load)
</script>
<style scoped>
.store-option{display:flex;align-items:flex-start;gap:16rpx;padding:24rpx 0;border-bottom:1px solid #d0d5dd}.detail-text{display:block;margin:8rpx 0}.form-field{margin:16rpx 0}
.page{padding:32rpx;color:#20252b}.title{display:block;font-size:40rpx;font-weight:700}.note{display:block;color:#667085;margin:20rpx 0}.label{display:block;font-weight:600;margin:32rpx 0 16rpx}.options{display:flex;flex-wrap:wrap;gap:20rpx}.picker{padding:24rpx;border:1px solid #d0d5dd;border-radius:6px}.summary,.record{padding:24rpx 0;border-bottom:1px solid #d0d5dd}.summary text,.record text{display:block;margin:12rpx 0}.price{font-size:36rpx;font-weight:700}.error{display:block;color:#b42318;margin:20rpx 0}button{margin-top:24rpx;background:#167567;color:#fff;font-size:30rpx}button[disabled]{background:#e4e7ec;color:#667085}
.renewal-panel{padding:20rpx;margin-top:16rpx;background:#f4f8f6;border-radius:8rpx}.renewal-panel .price{display:block;margin:16rpx 0;font-size:30rpx}
</style>
