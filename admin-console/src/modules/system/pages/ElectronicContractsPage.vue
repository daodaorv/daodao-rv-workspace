<template>
  <section class="contracts">
    <h2>电子合同</h2>
    <p>当前使用已发布 PDF 标准模板。先核对模板参数和当事人，再发起签署；签约不代表付款、交车或过户完成。</p>
    <el-alert v-if="message" :title="message" :closable="false" />
    <el-button @click="load">刷新合同</el-button>
    <el-button @click="editing = !editing">准备合同</el-button>
    <section v-if="editing">
      <el-select v-model="templateId" placeholder="选择合同模板" @change="fields = {}">
        <el-option v-for="item in templates" :key="item.id" :label="item.title + (item.available ? '' : '（业务入口待接入）')" :value="item.id" :disabled="!item.available" />
      </el-select>
      <el-form label-position="top">
        <el-form-item label="关联租赁订单或托管绑定编号"><el-input v-model="businessId" /></el-form-item>
        <el-form-item label="内容版本"><el-input-number v-model="version" :min="1" /></el-form-item>
        <el-form-item v-for="key in selected?.fields.filter(k => !automaticFields.includes(k))" :key="key" :label="fieldLabels[key] || '合同约定内容'">
          <el-input v-model="fields[key]" type="textarea" :rows="2" />
        </el-form-item>
        <h3>个人签署方（须与业务本人一致）</h3>
        <el-form-item label="客户账号编号"><el-input v-model="customer.accountId" /></el-form-item>
        <el-form-item label="姓名"><el-input v-model="customer.fullName" /></el-form-item>
        <el-form-item label="身份证号"><el-input v-model="customer.identityCard" type="password" show-password /></el-form-item>
        <el-form-item label="本人手机号"><el-input v-model="customer.mobile" /></el-form-item>
        <h3>企业签署方（由当前管理员作为经办人进入签署）</h3>
        <el-form-item label="企业名称"><el-input v-model="enterprise.fullName" /></el-form-item>
        <el-form-item label="统一社会信用代码"><el-input v-model="enterprise.identityCard" /></el-form-item>
        <el-form-item label="君子签认证邮箱"><el-input v-model="enterprise.email" /></el-form-item>
        <el-button :loading="busy" @click="create">保存冻结版本</el-button>
      </el-form>
    </section>
    <el-table :data="records">
      <el-table-column prop="title" label="合同" />
      <el-table-column prop="businessId" label="业务编号" />
      <el-table-column prop="version" label="版本" width="70" />
      <el-table-column label="签约状态"><template #default="{ row }">{{ statusLabels[row.status] || '待核实' }}</template></el-table-column>
      <el-table-column label="归档"><template #default="{ row }">{{ row.archiveStatus === 'archived' ? '已归档' : row.archiveStatus === 'failed' ? '待重试' : '待归档' }}</template></el-table-column>
      <el-table-column label="操作" width="320"><template #default="{ row }">
        <el-button text @click="preview(row.id)">查看模板参数</el-button>
        <el-button v-if="row.status === 'draft'" text :disabled="busy" @click="act(row.id, 'send')">发起沙箱签约</el-button>
        <el-button text :disabled="busy" @click="act(row.id, 'sync')">同步状态</el-button>
        <el-button v-if="['pending','signed'].includes(row.status)" text @click="sign(row.id)">本人签署</el-button>
        <el-button v-if="row.archiveStatus === 'archived'" text @click="download(row.id)">下载合同</el-button>
      </template></el-table-column>
    </el-table>
    <el-dialog v-model="previewVisible" title="冻结 PDF 模板参数" width="85%"><pre class="preview">{{ html }}</pre></el-dialog>
  </section>
</template>
<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { ElAlert, ElButton, ElDialog, ElForm, ElFormItem, ElInput, ElInputNumber, ElOption, ElSelect, ElTable, ElTableColumn, ElMessageBox } from 'element-plus'
import { request, requestText } from '@/api/http'
import { useAuthStore } from '@/stores/auth'
const authStore = useAuthStore()
const base = '/admin/v1/electronic-contracts'
const templates = ref<Array<{ id: string; title: string; available: boolean; fields: string[] }>>([])
const records = ref<Array<{ id: string; title: string; businessId: string; version: number; status: string; archiveStatus: string }>>([])
const templateId = ref('rental-pdf-v1'), businessId = ref(''), version = ref(1), fields = ref<Record<string,string>>({})
const selected = computed(() => templates.value.find(t => t.id === templateId.value))
const automaticFields = ['contractNo','version','orderNo','payableAmount','renterName','renterIdentity','vehicleModel','plateNumber','vin','seats','vehicleIdentification','lessorName','lessorCreditCode','ownerName','ownerIdentity','operatorName','operatorIdentity']
const customer = ref({ accountId: '', fullName: '', identityCard: '', mobile: '' })
const enterprise = ref({ fullName: '', identityCard: '', email: '' })
const editing = ref(false), busy = ref(false), message = ref(''), previewVisible = ref(false), html = ref('')
const statusLabels: Record<string,string> = { draft:'待发起',sending:'发起中',uncertain:'发起待核实',pending:'待签署',signed:'已签待保全',preserved:'已保全',refused:'已拒签',voided:'已作废' }
const fieldLabels: Record<string,string> = {
  orderNo:'订单编号',lessorName:'出租方名称',lessorCreditCode:'出租方信用代码',lessorContact:'出租方联系方式',renterName:'承租人姓名',renterIdentity:'承租人证件',renterContact:'承租人联系方式',
  vehicleModel:'车辆型号',plateNumber:'车牌',vin:'车架号',registrationType:'登记类型',seats:'核载人数',authorizedDrivers:'授权驾驶员',pickupTime:'取车时间',returnTime:'还车时间',pickupLocation:'取车地点',returnLocation:'还车地点',
  rentalAmount:'租金',insuranceTerms:'保险方案和费用',extras:'附加服务',discountAmount:'优惠金额',payableAmount:'应付金额',vehicleDeposit:'车辆押金',violationDeposit:'违章押金',depositReturnRule:'押金退还规则',usageCharges:'使用及超额费用',
  cancellationRules:'取消退订规则',pickupAcceptanceNo:'取车验收单关联约定',returnAcceptanceNo:'还车验收单关联约定',incidentProcedure:'事故处理',insurancePolicy:'实际保险保单',privacyNoticeVersion:'隐私告知版本',noticeRule:'通知送达',terminationAndDispute:'解除及争议处理',effectiveCondition:'生效条件',
  ownerName:'委托人姓名',ownerIdentity:'委托人证件',operatorName:'运营方名称',operatorIdentity:'运营方证照',vehicleIdentification:'车辆标识',ownershipEvidence:'权属依据',startDate:'开始日期',endDate:'结束日期',authorizationScope:'授权范围',exclusivity:'独家授权约定',
  admissionRequirements:'准入材料',existingOrderRule:'已有订单处理',revenueBasis:'分润基数',allowedCosts:'允许扣除项目',distributionShares:'各方比例',settlementPeriod:'结算周期',objectionPeriod:'异议期',repairApproval:'维修审批',insuranceResponsibility:'保险责任',operationalRisk:'运营责任',
  ownerUseRules:'车主自用规则',reportingRules:'经营信息和对账',exitNotice:'退出通知期',futureOrderHandling:'未来订单处理',exitAcceptance:'退出验收',finalSettlement:'最终结算',privacyNoticeAndDispute:'资料处理及争议'
}
async function load() { try { records.value = await request(base); templates.value = await request(base+'/templates') } catch { message.value='合同读取失败，请检查权限和后端连接' } }
async function create() {
  busy.value=true
  try {
    const actorId = authStore.profile?.id
    if (!actorId) throw new Error('请刷新登录资料后再创建合同')
    const rental=templateId.value==='rental-pdf-v1'
    await request(base,{method:'POST',body:JSON.stringify({businessType:rental?'rental':'hosting',businessId:businessId.value,templateId:templateId.value,version:version.value,fields:fields.value,
      signers:[{...customer.value,identityType:1,searchKey:rental?'承租方签署处':'委托人签署处'},{...enterprise.value,accountId:actorId,identityType:12,searchKey:rental?'出租方签署处':'运营方签署处'}]})})
    message.value='已冻结合同版本，请查看正文核对后发起'; editing.value=false; await load()
  } catch(error) {message.value=(error as Error).message} finally {busy.value=false}
}
async function act(id:string, action:string) {
  if(action==='send') { try { await ElMessageBox.confirm('将向君子签沙箱提交当前冻结合同和签署人资料，请确认正文及身份信息准确。','发起沙箱合同') } catch { return } }
  busy.value=true
  try {await request(`${base}/${id}/${action}`,{method:'POST'});await load();message.value='已更新，请以合同状态为准'} catch(error){message.value=(error as Error).message} finally{busy.value=false}
}
async function preview(id:string) {try{const result=await request<Record<string, unknown>>(`${base}/${id}`);html.value=JSON.stringify(result,null,2);previewVisible.value=true}catch{message.value='模板参数读取失败'}}
async function sign(id:string) {try{const result=await request<{url:string}>(`${base}/${id}/signing-link`,{method:'POST'});window.open(result.url,'_blank','noopener,noreferrer')}catch{message.value='当前账号无法获取签署链接'}}
async function download(id:string){try{const response=await requestText(`${base}/${id}/file`);const url=URL.createObjectURL(await response.blob());const a=document.createElement('a');a.href=url;a.download='电子合同.pdf';a.click();setTimeout(()=>URL.revokeObjectURL(url),30000)}catch{message.value='合同尚不可下载'}}
onMounted(load)
</script>
<style scoped>.contracts{padding:24px}.contracts p{margin:12px 0}.contracts .el-form{max-width:800px;margin-top:20px}.preview{width:100%;height:70vh;border:0}</style>
