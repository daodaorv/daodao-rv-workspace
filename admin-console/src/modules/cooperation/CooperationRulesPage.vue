<template>
  <section class="rules-page">
    <h1>合作业务收费与分润规则</h1><p>规则按业务类型建立版本。批准后不可覆盖；后续订单必须引用已批准版本，历史订单保持原规则。</p>
    <el-alert v-if="!enabled" title="合作业务仍在开发验收，当前未启用。" type="info" :closable="false" />
    <template v-else>
      <el-alert v-if="error" :title="error" type="error" :closable="false" />
      <el-select v-model="businessType" :disabled="busy" @change="changeType"><el-option label="临时合作服务" value="temporary" /><el-option label="代运营托管" value="managed" /><el-option label="二手车寄售" value="consignment" /></el-select>
      <el-button :disabled="busy" @click="load">刷新</el-button><el-button :disabled="busy" type="primary" @click="open">建立新版本</el-button>
      <el-table :data="items" v-loading="busy"><el-table-column prop="name" label="方案名称" /><el-table-column prop="version" label="版本" width="80" /><el-table-column label="状态" width="100"><template #default="{row}">{{ row.status==='approved'?'已批准':'草稿' }}</template></el-table-column><el-table-column label="规则内容" min-width="300"><template #default="{row}"><p v-for="line in describe(row)" :key="line">{{ line }}</p></template></el-table-column><el-table-column label="操作" width="150"><template #default="{row}"><el-button v-if="row.status==='draft'" :disabled="busy" @click="approve(row)">批准本版本</el-button><span v-else>已冻结</span></template></el-table-column></el-table>
      <el-pagination v-model:current-page="page" :total="total" :page-size="30" layout="prev,pager,next,total" @current-change="load" />
    </template>
    <el-dialog v-model="visible" title="建立规则新版本" width="min(720px,94vw)" :close-on-click-modal="false">
      <el-alert v-if="formError" :title="formError" type="error" :closable="false" />
      <el-form label-position="top" :disabled="saving">
        <el-form-item label="方案名称"><el-input v-model="name" maxlength="120" /></el-form-item>
        <template v-if="businessType==='temporary'"><el-alert title="金额仅作为本规则版本的收费标准；批准后冻结，后续订单按订单快照执行。" type="info" :closable="false" /><el-form-item label="一组取还车服务费（元）"><el-input-number v-model="handoverPairYuan" :min="0" :max="1000000" :precision="2" /></el-form-item><el-form-item label="停车费（元/日）"><el-input-number v-model="parkingDayYuan" :min="0" :max="1000000" :precision="2" /></el-form-item></template>
        <template v-if="businessType==='consignment'">
          <el-alert title="寄售停车费减免，付款责任方为寄售方，不套用合作车辆375元与10元收费。" type="info" :closable="false" />
          <el-form-item label="寄售佣金方式"><el-radio-group v-model="commissionMode"><el-radio value="percentage">按成交额比例</el-radio><el-radio value="fixed">固定金额</el-radio></el-radio-group></el-form-item>
          <el-form-item :label="commissionMode==='fixed'?'佣金（元）':'佣金比例（%）'"><el-input-number v-model="commissionValue" :min="0" :max="commissionMode==='fixed'?1000000:100" :precision="2" /></el-form-item>
          <el-form-item label="停车费减免条件"><el-input v-model="waiverConditions" type="textarea" maxlength="1000" /></el-form-item>
        </template>
        <h3>多方分润</h3><p>以实际分润主体建立比例，总计必须为100%；本配置不直接付款或核销。</p>
        <div v-for="(share,index) in shares" :key="index" class="share-row"><el-select v-model="share.partyId" filterable remote :remote-method="searchPartners" placeholder="选择平台或搜索有效合作方"><el-option label="平台" value="platform" /><el-option v-for="partner in partners" :key="partner.id" :value="partner.id" :label="partner.name+' · '+partner.partnerNo" /></el-select><el-input-number v-model="share.percent" :min="0" :max="100" :precision="2" /><span>%</span><el-button @click="shares.splice(index,1)">移除</el-button></div>
        <el-button @click="shares.push({partyId:'',percent:0})">添加分润主体</el-button>
      </el-form>
      <template #footer><el-button :disabled="saving" @click="visible=false">取消</el-button><el-button type="primary" :loading="saving" @click="save">保存新版本草稿</el-button></template>
    </el-dialog>
  </section>
</template>
<script setup lang="ts">
import { ref,onMounted } from 'vue'
import { ElMessageBox } from 'element-plus'
import { request } from '../../api/http'
import { listCooperationRules,createCooperationRule,approveCooperationRule,type CooperationRule,type CooperationPartner } from '../../api/cooperation'
import { cooperationManagementEnabled as enabled } from '../../config/business-features'
const businessType=ref<'temporary'|'managed'|'consignment'>('temporary'),items=ref<CooperationRule[]>([]),page=ref(1),total=ref(0),busy=ref(false),error=ref(''),visible=ref(false),saving=ref(false),formError=ref('')
const name=ref(''),commissionMode=ref<'fixed'|'percentage'>('percentage'),commissionValue=ref(0),waiverConditions=ref('有效寄售托管期间免收停放费'),handoverPairYuan=ref(375),parkingDayYuan=ref(10),shares=ref<Array<{partyId:string;percent:number}>>([]),partners=ref<CooperationPartner[]>([])
async function load(){if(!enabled)return;busy.value=true;error.value='';try{const result=await listCooperationRules(businessType.value,page.value);items.value=result.items;total.value=result.total}catch(e){error.value=e instanceof Error?e.message:'加载失败'}finally{busy.value=false}}
function changeType(){page.value=1;load()}
async function searchPartners(keyword:string){try{const result=await request<{items:CooperationPartner[]}>(`/admin/v1/cooperation/rules/parties?keyword=${encodeURIComponent(keyword)}`);const byId=new Map([...partners.value.filter(p=>shares.value.some(s=>s.partyId===p.id)),...result.items].map(p=>[p.id,p]));partners.value=[...byId.values()]}catch(e){formError.value=e instanceof Error?e.message:'分润主体加载失败'}}
function open(){name.value='';handoverPairYuan.value=375;parkingDayYuan.value=10;shares.value=businessType.value==='managed'?[{partyId:'platform',percent:100}]:[];formError.value='';visible.value=true;searchPartners('')}
async function save(){if(saving.value)return;saving.value=true;formError.value='';try{const revenueShare=shares.value.map(s=>({partyId:s.partyId,basisPoints:Math.round(s.percent*100)}));const config=businessType.value==='temporary'?{businessType:businessType.value,handoverPairCents:Math.round(handoverPairYuan.value*100),parkingDayCents:Math.round(parkingDayYuan.value*100),longStayRule:'calendar_boundary_eight_hours',revenueShare}:businessType.value==='managed'?{businessType:businessType.value,revenueShare}:{businessType:businessType.value,commission:commissionMode.value==='fixed'?{mode:'fixed',amountCents:Math.round(commissionValue.value*100)}:{mode:'percentage',basisPoints:Math.round(commissionValue.value*100)},parkingWaived:true,waiverConditions:waiverConditions.value,payer:'consignor',revenueShare};await createCooperationRule(name.value,config);visible.value=false;await load()}catch(e){formError.value=e instanceof Error?e.message:'保存失败'}finally{saving.value=false}}
async function approve(rule:CooperationRule){try{const result=await ElMessageBox.prompt('批准后本版本不可修改。请核对所有比例与收费并说明原因。','批准规则',{inputValidator:value=>Boolean(value&&value.trim().length>=5)||'请至少填写5字',confirmButtonText:'确认批准',cancelButtonText:'取消'});busy.value=true;await approveCooperationRule(rule.id,result.value);await load()}catch(e){if(e!=='cancel'&&e!=='close')error.value=e instanceof Error?e.message:'批准失败'}finally{busy.value=false}}
function describe(rule:CooperationRule){const config=rule.config;const names=(config.partySnapshots??[]) as Array<{partyId:string;name:string}>;const lines=rule.businessType==='temporary'?[`取还一组${Number(config.handoverPairCents??0)/100}元；停车${Number(config.parkingDayCents??0)/100}元/日；首尾日超过8小时计费`]:rule.businessType==='managed'?['代运营按已配置主体分润']:['寄售方付款；停车费减免：'+config.waiverConditions];if(config.commission){const c=config.commission as {mode:string;amountCents?:number;basisPoints?:number};lines.push(c.mode==='fixed'?`佣金${(c.amountCents??0)/100}元`:`佣金比例${(c.basisPoints??0)/100}%`)}for(const s of (config.revenueShare??[]) as Array<{partyId:string;basisPoints:number}>)lines.push(`${names.find(p=>p.partyId===s.partyId)?.name??(s.partyId==='platform'?'平台':'合作方')}：${s.basisPoints/100}%`);return lines}
onMounted(load)
</script>
<style scoped>.rules-page{padding:24px}.share-row{display:flex;gap:10px;margin:12px 0;align-items:center}.el-table,.el-pagination{margin-top:20px}</style>
