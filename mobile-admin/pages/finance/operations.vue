<template>
  <view class="screen direction-b-screen operation-screen finance-screen">
    <view class="operation-actions">
      <button class="action" :class="{ 'tab-active': !showEnterprise && tab === item.key }" v-for="item in available" :key="item.key" size="mini" :disabled="busy || (!showEnterprise && tab === item.key)" @tap="showEnterprise = false; selectTab(item.key)">{{ item.name }}</button>
      <button v-if="canReviewEnterprise" class="action" :class="{ 'tab-active': showEnterprise }" size="mini" :disabled="busy || showEnterprise" @tap="showEnterprise = true">企业对公凭证审核</button>
    </view>
    <view v-if="identityError || error" class="error">{{ identityError || error }}</view>
    <EnterpriseProofReview v-if="showEnterprise && canReviewEnterprise" :actions="enterpriseProofActions" />
    <template v-else-if="current">
      <view class="card">
        <view v-if="current.options"><picker :range="current.options" range-key="name" @change="filter = current.options[$event.detail.value].value"><view>筛选：{{ current.options.find(item => item.value === filter)?.name || '全部' }}</view></picker></view>
        <input v-if="current.search" v-model.trim="keyword" :placeholder="current.search" />
        <button class="action action-primary" :disabled="busy" size="mini" @tap="query">查询</button>
        <view v-if="tab === 'campaigns' && !canManageCampaigns">当前为只读模式，仅可查看充值奖励方案。</view>
        <button v-if="tab === 'campaigns' && canManageCampaigns" class="action" size="mini" @tap="editing = !editing">{{ editing ? '收起表单' : '新增方案' }}</button>
      </view>
      <view v-if="tab === 'campaigns' && canManageCampaigns && editing" class="card"><input v-model.trim="name" maxlength="80" placeholder="方案名称" /><input v-model="threshold" type="digit" placeholder="充值门槛（元）" />
          <picker :range="['固定金额', '百分比']" @change="percent = Number($event.detail.value) === 1"><view>奖励类型：{{ percent ? '百分比' : '固定金额' }}</view></picker>
          <input v-model="reward" type="digit" :placeholder="percent ? '奖励比例（整数百分比）' : '奖励金额（元）'" />
          <picker mode="date" :value="date" @change="date = $event.detail.value"><view>生效日期：{{ date }}</view></picker><picker mode="time" :value="time" @change="time = $event.detail.value"><view>北京时间：{{ time }}</view></picker>
          <button class="action action-primary" :disabled="busy" @tap="createCampaign">保存草稿</button>
      </view>
      <view v-for="row in rows" :key="row.id" class="card">
        <template v-if="tab === 'campaigns'"><view>{{ row.name }} · {{ label(row.status) }}</view><view>满 ¥{{ cents(row.thresholdAmount) }} 奖励 {{ row.rewardType === 'percentage' ? row.rewardAmount + '%' : '¥' + cents(row.rewardAmount) }}</view><view>生效时间：{{ row.startsAt }}{{ row.endsAt ? ' 至 ' + row.endsAt : '' }}</view>
          <template v-if="canManageCampaigns"><button class="action" v-for="action in transitions[row.status] || []" :key="action" :disabled="busy" size="mini" @tap="setCampaign(row, action)">{{ actionLabels[action] }}</button></template></template>
        <template v-else-if="tab === 'ledger'"><view>{{ row.account?.nickname }} · {{ row.type === 'INCOME' ? '收入' : '支出' }} ¥{{ row.amount }}</view><view>{{ label(row.fundingType) }} · 余额 ¥{{ row.balanceAfter }}</view><view>{{ row.relatedId }} {{ row.description }}</view><view>{{ row.createdAt }}</view></template>
        <template v-else-if="tab === 'refunds'"><view>{{ row.refundNo }} · {{ label(row.status) }}</view><view>{{ row.paymentNo }} · 退款本金 ¥{{ cents(row.amount) }}</view><view>{{ row.reason }} {{ row.createdAt }}</view></template>
        <template v-else-if="tab === 'proofs'"><view>{{ row.orderNo }} · {{ label(row.reviewStatus) }}</view><view>转账金额 ¥{{ cents(row.payment?.amount) }} · {{ row.payment?.paymentNo }}</view><view>{{ row.remark }} {{ row.createdAt }}</view><view>{{ row.reviewRemark }}</view><button class="action" v-for="(id, index) in row.assetIds" :key="id" size="mini" @tap="preview(id)">查看凭证 {{ index + 1 }}</button>
          <template v-if="row.reviewStatus === 'pending' && row.payment?.status === 'pending'"><input v-model.trim="remarks[row.id]" maxlength="200" placeholder="审核意见（驳回时必填）"/><button class="action action-success" :disabled="busy" size="mini" @tap="review(row, true)">审核通过</button><button class="action action-danger" :disabled="busy" size="mini" @tap="review(row, false)">驳回凭证</button></template></template>
        <template v-else><view>{{ row.withdrawalNo }} · {{ label(row.status) }} · ¥{{ row.amount }}</view><view>{{ row.applicant?.nickname }} {{ row.applicant?.phone }} · {{ label(row.accountType) }}</view><view>收款信息：{{ formatAccount(row.accountInfo) }}</view><view>{{ row.createdAt }} {{ row.reviewRemark }}</view><view v-if="row.transfer">转账进度：{{ label(row.transfer.status) }} {{ row.transfer.failureMessage }}</view>
          <template v-if="canReviewWithdrawal && row.status === 'pending'"><input v-model.trim="remarks[row.id]" maxlength="200" placeholder="审核意见（驳回时必填）"/><button class="action action-success" :disabled="busy" size="mini" @tap="review(row, true)">审核通过</button><button class="action action-danger" :disabled="busy" size="mini" @tap="review(row, false)">驳回提现</button></template>
          <button class="action" v-if="canReviewWithdrawal && row.status === 'approved' && row.accountType === 'wechat' && !row.transfer" :disabled="busy" @tap="transfer(row)">提交微信转账</button></template>
      </view>
      <view v-if="!busy && !rows.length">暂无记录</view><button class="action" v-if="rows.length < total" :disabled="busy" @tap="run(() => load(page + 1))">加载更多</button>
    </template>
  </view>
</template>
<script setup>
import { ref, computed, watch } from 'vue'
import { useStaffIdentity } from '../../utils/staff-identity.js'
import { request, downloadPhoto, getSessionAccountId } from '../../utils/api.js'
import { fetchEnterpriseTransferProofs, reviewEnterpriseTransferProof, enterpriseTransferProofContentPath } from '../../utils/enterprise-orders.js'
import EnterpriseProofReview from './EnterpriseProofReview.vue'
const { identity, identityError } = useStaffIdentity()
const labels = { draft: '草稿', published: '已发布', paused: '已暂停', ended: '已结束', pending: '待审核', approved: '已通过', rejected: '已驳回', PENDING_REVIEW: '待审核', APPROVED: '已批准', REJECTED: '已驳回', PROCESSING: '处理中', SUBMITTING: '提交中', SUCCEEDED: '已成功', SUCCESS:'已成功', FAILED: '失败', CLOSED: '已关闭', WAIT_USER_CONFIRM: '待收款确认', wechat: '微信', alipay: '支付宝', bank: '银行卡', recharge_principal: '充值本金', recharge_bonus: '充值奖励', commission: '分润' }
const label = value => labels[value] || '待核对'
const opts = values => [{ value: '', name: '全部' }, ...values.map(value => ({ value, name: label(value) }))]
const defs = [
  {key:'campaigns', name:'充值奖励方案', permission:'finance.view', path:'/finance/wallet-recharge-campaigns'},
  {key:'ledger', name:'钱包资金台账', permission:'finance.view', path:'/finance/wallet-transactions', options:opts(['recharge_principal','recharge_bonus','commission']), search:'用户账号 ID'},
  {key:'refunds', name:'充值退款台账', permission:'finance.view', path:'/finance/wallet-recharge-refunds', options:opts(['PENDING_REVIEW','PROCESSING','SUCCEEDED','REJECTED']), search:'原充值支付单号'},
  {key:'proofs', name:'转账凭证审核', permission:'payment.review', path:'/payments/review', options:opts(['pending','approved','rejected']), search:'订单号'},
  {key:'withdrawals', name:'提现审核', permission:'wallet.withdrawals.view', path:'/wallet/withdrawals', options:['pending','approved','rejected'].map(value => ({value,name:label(value)}))}
]
const available = computed(() => defs.filter(item => identity.value?.permissions.includes(item.permission) &&
  (identity.value.isPlatformStaff || (identity.value.hasStore && item.key === 'proofs'))))
const canManageCampaigns = computed(() => identity.value?.isPlatformStaff && identity.value.permissions.includes('finance.wallet_campaigns.manage'))
function requireCampaignManagement() {
  if (canManageCampaigns.value && current.value?.key === 'campaigns') return true
  error.value = '无权管理充值奖励方案'
  return false
}
const canReviewWithdrawal = computed(() => identity.value?.permissions.includes('wallet.withdrawals.review'))
const canReviewEnterprise = computed(() => identity.value?.isPlatformStaff && identity.value.permissions.includes('payment.review'))
const showEnterprise = ref(false)
const enterpriseProofActions = { list: fetchEnterpriseTransferProofs, review: reviewEnterpriseTransferProof, image: (id, assetId) => downloadPhoto(enterpriseTransferProofContentPath(id, assetId)) }
const tab = ref(''), current = computed(() => available.value.find(item => item.key === tab.value))
const rows = ref([]), page = ref(1), total = ref(0), filter = ref(''), keyword = ref(''), applied = ref({}), busy = ref(false), error = ref(''), remarks = ref({})
const editing = ref(false), name = ref(''), threshold = ref(''), reward = ref(''), percent = ref(false)
const now = new Date(Date.now() + 8 * 3600000).toISOString(), date = ref(now.slice(0,10)), time = ref(now.slice(11,16))
const transitions = { draft:['published'], published:['paused'], paused:['published','ended'] }, actionLabels = { published:'发布', paused:'暂停', ended:'结束' }
const cents = value => (Number(value || 0) / 100).toFixed(2)
function formatAccount(info) { return typeof info === 'string' ? info : Object.values(info || {}).filter(Boolean).join(' · ') || '暂无' }
let generation = 0
function selectTab(key) { generation++; busy.value=false; rows.value=[]; total.value=0; filter.value=key === 'withdrawals' ? 'pending' : ''; keyword.value=''; remarks.value={}; tab.value=key; if (key) query() }
watch(available, items => selectTab(items.find(item => item.key === tab.value)?.key || items[0]?.key || ''), { immediate:true })
async function run(action) { if (busy.value || !current.value) return; const version=generation; busy.value=true; error.value=''; try { await action() } catch (cause) { if (version===generation) error.value=cause.message || '操作失败' } finally { if(version===generation) busy.value=false } }
async function load(n) { const selected=current.value, version=generation, actor=getSessionAccountId(); const result=await request('/ops/v1'+selected.path,{data:{...applied.value,page:n,pageSize:20}}); if(version!==generation || actor!==getSessionAccountId()) return; const items=Array.isArray(result)?result:result.transactions || result.refunds || result.proofs || result.withdrawals || []; rows.value=n===1?items:[...rows.value,...items]; total.value=result.pagination?.total ?? result.total ?? items.length; page.value=n }
function query() { applied.value={}; if(filter.value) applied.value[tab.value==='ledger'?'fundingType':'status']=filter.value; if(keyword.value) applied.value[{ledger:'accountId',refunds:'paymentNo',proofs:'orderNo'}[tab.value]]=keyword.value; return run(() => load(1)) }
function confirm(title,content) { return new Promise(resolve => uni.showModal({title,content,success: result => resolve(result.confirm),fail:()=>resolve(false)})) }
function change(title,content,path,method,data,onSaved) { return run(async()=>{ const actor=getSessionAccountId(),version=generation; if(!await confirm(title,content) || actor!==getSessionAccountId() || version!==generation) return; await request('/ops/v1'+path,{method,data}); if(actor===getSessionAccountId() && version===generation) { onSaved?.(); await load(1) } }) }
function createCampaign() {
  if (!requireCampaignManagement()) return
  const thresholdCents=Math.round(Number(threshold.value)*100), rewardCents=percent.value?Number(reward.value):Math.round(Number(reward.value)*100); if(!name.value || !Number.isSafeInteger(thresholdCents) || thresholdCents<1 || !Number.isSafeInteger(rewardCents) || rewardCents<1 || (percent.value && rewardCents>100)) {error.value='请填写方案名称、有效门槛和奖励';return} const data={name:name.value,thresholdCents,rewardCents,rewardType:percent.value?'percentage':'fixed',startsAt:date.value+'T'+time.value+':00+08:00'}; return change('保存充值奖励草稿',name.value,current.value.path,'POST',data,()=>{ editing.value=false; name.value='';reward.value='';threshold.value='' }) }
function setCampaign(row,status) {
  if (!requireCampaignManagement()) return
  return change(actionLabels[status]+'奖励方案',row.name,current.value.path+'/'+encodeURIComponent(row.id)+'/status','PATCH',{status}) }
function review(row,approved) { const action=approved?'approve':'reject', remark=remarks.value[row.id] || ''; if(!approved && !remark){error.value='请填写驳回原因';return} const proof=tab.value==='proofs'; const title=proof?(approved?'确认通过凭证审核':'确认驳回付款凭证'):(approved?'确认通过提现审核':'确认驳回提现审核'); return change(title,proof?row.orderNo:row.withdrawalNo+' · ¥'+row.amount,proof?current.value.path:current.value.path+'/'+encodeURIComponent(row.id)+'/review','POST',proof?{orderNo:row.orderNo,action,remark,paymentNo:row.payment.paymentNo}:{action,remark,secondConfirmText:title}) }
function transfer(row) { return change('确认提交微信转账',row.withdrawalNo+' · ¥'+row.amount,current.value.path+'/'+encodeURIComponent(row.id)+'/transfer','POST',{}) }
function preview(id) { return run(async()=>{const actor=getSessionAccountId(); const file=await downloadPhoto('/ops/v1/payments/transfer-proof-assets/'+encodeURIComponent(id)+'/content'); if(actor===getSessionAccountId()) uni.previewImage({urls:[file]})}) }
</script>

<style scoped src="../../styles/operations-direction-b.css"></style>
<style scoped src="./finance-direction-b.css"></style>
