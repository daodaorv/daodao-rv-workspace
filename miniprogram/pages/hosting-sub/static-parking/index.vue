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
      <button v-if="item.vehicle" @tap="viewRecords(item.vehicle.id)">查看维护与事件记录</button>
    </view>
  </view>
</template>
<script setup lang="ts">
import { computed, ref } from 'vue'
import { VEHICLE_TYPE_OPTIONS, normalizeVehicleType, getVehicleTypeLabel } from '@/types/vehicle-types'
import { onShow } from '@dcloudio/uni-app'
import { get, post } from '@/utils/request'
type Plan={id:string;name:string;parkingType:string;vehicleType:string;months:number;packageFee:number;benefits:string[]}
type Application={id:string;plan:Plan;months:number;totalFee:number;status:string;paymentStatus:string;licensePlate:string|null;store:{name:string}|null;vehicle:{id:string}|null;endAt:string|null}
type StoreOption={id:string;name:string;cityName:string;address:string;phone:string;businessHours:string;distanceKm:number|null}
const cities=ref<{id:string;name:string}[]>([]),cityId=ref(''),storeId=ref(''),stores=ref<StoreOption[]>([]),storeLoading=ref(false),locating=ref(false),locationMessage=ref('')
const coordinates=ref<{latitude:number;longitude:number}|null>(null)
const cityOptions=computed(()=>[{id:'',name:'全部城市'},...cities.value])
const delivery=ref({ownerName:'',contactPhone:'',licensePlate:'',vehicleName:''})
let storeRequest=0
const base='/v1/hosting/static-parking'
const plans=ref<Plan[]>([]), applications=ref<Application[]>([]), site=ref('outdoor'), vehicleType=ref(''), months=ref(1), planId=ref(''), busy=ref(false), loading=ref(false), error=ref('')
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
async function load(){loading.value=true;error.value='';try{const result=await get<{plans:Plan[]}>(`${base}/plans`);plans.value=Array.isArray(result.data?.plans)?result.data.plans:[];if(!vehicleTypes.value.includes(vehicleType.value))vehicleType.value=vehicleTypes.value[0]||'';const cityResult=await get<{id:string;name:string}[]>('/v1/stores/cities');cities.value=Array.isArray(cityResult.data)?cityResult.data:[];await loadStores();const records=await get<Application[]>(`${base}/applications`);applications.value=Array.isArray(records.data)?records.data:[]}catch(e){error.value=e instanceof Error?e.message:'加载失败'}finally{loading.value=false}}
async function submit(){if(!selected.value||!storeId.value||busy.value)return;if(!delivery.value.ownerName.trim()||!/^1[3-9]\d{9}$/.test(delivery.value.contactPhone)||delivery.value.licensePlate.trim().length<5||!delivery.value.vehicleName.trim()){uni.showToast({title:'请填写完整有效的交车信息',icon:'none'});return}busy.value=true;try{await post(`${base}/apply`,{planId:selected.value.id,storeId:storeId.value,...delivery.value});await load();uni.showToast({title:'申请已提交',icon:'success'})}catch(e){error.value=e instanceof Error?e.message:'提交失败'}finally{busy.value=false}}
function pay(item:Application){uni.showModal({title:'确认余额支付',content:`支付 ${money(item.totalFee)} 元购买 ${item.months} 个月停放套餐？`,success:async result=>{if(!result.confirm||busy.value)return;busy.value=true;try{await post(`${base}/${item.id}/pay`,{method:'balance'});await load();uni.showToast({title:'支付成功',icon:'success'})}catch(e){error.value=e instanceof Error?e.message:'支付失败'}finally{busy.value=false}}})}
onShow(load)
</script>
<style scoped>
.store-option{display:flex;align-items:flex-start;gap:16rpx;padding:24rpx 0;border-bottom:1px solid #d0d5dd}.detail-text{display:block;margin:8rpx 0}.form-field{margin:16rpx 0}
.page{padding:32rpx;color:#20252b}.title{display:block;font-size:40rpx;font-weight:700}.note{display:block;color:#667085;margin:20rpx 0}.label{display:block;font-weight:600;margin:32rpx 0 16rpx}.options{display:flex;flex-wrap:wrap;gap:20rpx}.picker{padding:24rpx;border:1px solid #d0d5dd;border-radius:6px}.summary,.record{padding:24rpx 0;border-bottom:1px solid #d0d5dd}.summary text,.record text{display:block;margin:12rpx 0}.price{font-size:36rpx;font-weight:700}.error{display:block;color:#b42318;margin:20rpx 0}button{margin-top:24rpx;background:#167567;color:#fff;font-size:30rpx}button[disabled]{background:#e4e7ec;color:#667085}
</style>
