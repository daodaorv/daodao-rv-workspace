<template>
  <SupplierRecoveriesDialog v-model="recoveryVisible" :settlement-id="recoverySettlementId" @changed="loadSettlements" />
  <el-dialog v-model="creditVisible" title="供应商应付调整" width="min(760px,95vw)">
    <el-alert title="按供应商确认的退费金额提交复核，不按客户退款自动折算。已付款的调整仅登记待追回，不代表已收回款项。" :closable="false" />
    <el-form label-position="top"><el-form-item label="调整编号"><el-input v-model="creditForm.reference" /></el-form-item><el-form-item label="减少应付金额（分）"><el-input-number v-model="creditForm.amountCents" :min="1" :precision="0" /></el-form-item><el-form-item label="供应商退费依据"><el-input v-model="creditForm.reason" type="textarea" /></el-form-item><el-button :loading="creditBusy" @click="submitCredit">提交调整复核</el-button></el-form>
    <el-table :data="credits"><el-table-column prop="reference" label="编号" /><el-table-column prop="amountCents" label="调整金额（分）" /><el-table-column prop="reason" label="依据" /><el-table-column label="状态"><template #default="s">{{ ({pending:'待复核',approved:'已通过',rejected:'已驳回'} as Record<string,string>)[s.row.status] || s.row.status }}</template></el-table-column><el-table-column prop="reviewReason" label="复核意见" /><el-table-column label="操作"><template #default="s"><template v-if="s.row.status === 'pending'"><el-button link :disabled="creditBusy" @click="reviewCredit(s.row.id,true)">通过</el-button><el-button link :disabled="creditBusy" @click="reviewCredit(s.row.id,false)">驳回</el-button></template></template></el-table-column></el-table>
  </el-dialog>
  <el-config-provider :locale="zhCn"
    ><section class="page">
      <h2>{{ mode === "suppliers" ? "供应商应付与付款" : "分润管理" }}</h2>
      <el-alert
        v-if="!enabled"
        title="分润管理暂未开放，请联系平台管理员核验合作业务与分润配置。"
        type="warning"
        :closable="false"
      /><template v-else
        ><nav aria-label="分润基础资料" class="commission-links">
          <router-link v-for="item in configurationLinks" :key="item.to" :to="item.to">{{ item.label }}</router-link>
        </nav><el-alert
          title="供应商成本只保留在平台财务台账；订单分润只使用收费项目快照中未勾选‘不参与分润’的金额。"
          :closable="false"
        /><el-tabs v-model="tab">
          <el-tab-pane v-if="mode === 'commission'" label="分润方案" name="plans"
          ><el-button type="primary" @click="openNewPlan"
              >新建分润方案</el-button
            ><el-button @click="loadPlans">刷新</el-button
            ><el-table :data="plans" empty-text="暂无方案"
              ><el-table-column
                prop="planNo"
                label="方案编号"
              /><el-table-column
                prop="businessType"
                label="业务类型"
              /><el-table-column prop="version" label="版本" /><el-table-column
                prop="status"
                label="状态"
              /><el-table-column label="操作" width="180"
                ><template #default="s"
                  ><el-button
                    v-if="s.row.status === 'draft'"
                    link
                    type="primary"
                    @click="approvePlan(s.row.id)"
                    >审批</el-button
                  ><el-button link type="primary" @click="copyPlan(s.row)">复制新版本</el-button></template
                ></el-table-column
              ></el-table
            ></el-tab-pane
          >
          <el-tab-pane v-if="mode === 'commission'" label="收费项规则" name="feeRules"
            ><el-form inline
              ><el-form-item label="资源类型"
                ><el-select
                  v-model="feeQuery.resourceType"
                  @change="loadFeeResourceOptions"
                  ><el-option label="车辆" value="vehicle" /><el-option
                    label="营地"
                    value="campsite" /><el-option
                    label="旅游产品"
                    value="tour" /><el-option
                    label="服务"
                    value="service" /></el-select></el-form-item
              ><el-form-item label="资源编号"
                ><VehicleLibrarySelect v-if="feeQuery.resourceType === 'vehicle'" v-model="feeQuery.resourceId" /><el-select
                  v-else-if="feeResourceOptions.length"
                  v-model="feeQuery.resourceId"
                  filterable
                  clearable
                  placeholder="选择真实资源"
                  ><el-option
                    v-for="item in feeResourceOptions"
                    :key="item.id"
                    :label="item.label"
                    :value="item.id" /></el-select
                ><el-input
                  v-else
                  v-model="feeQuery.resourceId"
                  placeholder="资源编号" /></el-form-item
              ><el-form-item label="收费项类型"
                ><el-select v-model="newFeeType" filterable clearable placeholder="选择标准收费项"
                  ><el-option v-for="item in feeCatalog" :key="item.feeType" :label="`${item.name}（${item.feeType}）`" :value="item.feeType"><template #default><span>{{ item.name }}（{{ item.feeType }}）</span><small class="fee-catalog-help">{{ item.description }}</small></template></el-option></el-select></el-form-item
              ><el-button type="primary" @click="loadFeeRules">查询</el-button
              ><el-button @click="addFeeRule">新增收费项</el-button></el-form
            ><el-table :data="feeRules" empty-text="暂无收费项规则"
              ><el-table-column
                prop="feeType"
                label="收费项类型" /><el-table-column label="不参与分润"
                ><template #default="s"
                  ><el-checkbox
                    v-model="s.row.excludeFromCommission"
                    @change="saveFeeRule(s.row)"
                    >不参与分润</el-checkbox
                  ></template
                ></el-table-column
              ><el-table-column prop="version" label="版本" /></el-table
          ></el-tab-pane>
          <el-tab-pane v-if="mode === 'commission'" label="订单分润" name="allocations"
            ><el-form inline class="allocation-filters">
              <el-form-item label="业务线"><el-select v-model="allocationQuery.businessType" clearable placeholder="全部">
                <el-option label="车辆租赁" value="vehicle_rental" /><el-option label="营地" value="campsite" /><el-option label="旅游" value="tour" /><el-option label="服务" value="service" />
                <el-option label="新车销售" value="new_vehicle_sale" /><el-option label="二手车销售" value="used_vehicle_sale" /><el-option label="寄售销售" value="consignment_sale" />
              </el-select></el-form-item>
              <el-form-item label="身份"><el-select v-model="allocationQuery.partyRole" clearable placeholder="全部"><el-option label="合作商" value="partner" /><el-option label="供应商" value="supplier" /><el-option label="车辆来源方" value="vehicle_source" /><el-option label="分销商" value="distributor" /><el-option label="合作门店" value="store" /><el-option label="用户" value="user" /></el-select></el-form-item>
              <el-form-item label="状态"><el-select v-model="allocationQuery.status" clearable placeholder="全部"><el-option label="待审核" value="pending_review" /><el-option label="已审核" value="approved" /><el-option label="已结算" value="settled" /><el-option label="已调整" value="adjusted" /></el-select></el-form-item>
              <el-button type="primary" @click="loadAllocations">查询</el-button><el-button @click="resetAllocationQuery">重置</el-button>
            </el-form
            ><el-button @click="exportAllocations">导出当前筛选</el-button><el-button :disabled="!selectedAllocations.length" :loading="creatingStatement" @click="createStatement">将所选分录生成结算单</el-button><p>请选择同一主体、同一身份的已审核分录；已入结算单的分录到“分润结算单”继续处理。</p><el-table :data="allocations" empty-text="暂无分润" @selection-change="selectedAllocations = $event"
              ><el-table-column type="selection" :selectable="canAddToStatement" /><el-table-column prop="orderNo" label="订单号" /><el-table-column
                prop="partyName"
                label="分润主体"
              /><el-table-column
                prop="partyRole"
                label="身份"
              /><el-table-column
                prop="basisCents"
                label="分润基数"
              /><el-table-column label="不参与分润收费项"><template #default="s"><span>{{ formatExcludedItems(s.row.excludedItems) }}</span></template></el-table-column><el-table-column prop="excludedCents" label="排除金额" /><el-table-column
                prop="amountCents"
                label="分润金额"
              /><el-table-column prop="adjustmentCents" label="退款调整" /><el-table-column prop="payableCents" label="可结算"
              /><el-table-column label="平台分佣后余额（元）" min-width="180"><template #default="s"><template v-if="s.row.partyId === 'platform'"><span>{{ s.row.platformBalance ? (s.row.platformBalance.retainedCents / 100).toFixed(2) : '待核对快照' }}</span><div v-if="s.row.platformBalance">额外分佣：{{ (s.row.platformBalance.extraCommissionCents / 100).toFixed(2) }}元</div><small>未扣供应商应付及其他成本</small></template><span v-else>—</span></template></el-table-column><el-table-column prop="status" label="状态" /><el-table-column
                label="操作"
                width="200"
                ><template #default="s"
                  ><el-button
                    v-if="s.row.status === 'pending_review' && s.row.partyRole !== 'hosting_owner'"
                    link
                    type="primary"
                    @click="approveAllocation(String(s.row.id))"
                    >审批</el-button
                  ><el-button v-if="s.row.status === 'adjusted'" link type="warning" @click="reviewAdjustment(String(s.row.id))">复核调整</el-button
                  ><el-button v-if="canSettleToWallet(s.row)" link type="success" :disabled="settlingAllocation" @click="settleAllocation(String(s.row.id))">结算入钱包</el-button><span v-else-if="s.row.status === 'approved' && s.row.settlementMethod === 'bank_transfer'">{{ s.row.settlementBatchId ? '请到分润结算单登记银行付款' : '请选择分录生成银行结算单' }}</span></template
                ></el-table-column
              ></el-table
            ></el-tab-pane
          >
          <el-tab-pane v-if="mode === 'suppliers'" label="供应商应付" name="suppliers"
            ><el-form inline><el-form-item label="来源类型"><el-select v-model="supplierQuery.sourceType" clearable placeholder="全部"><el-option label="旅游" value="tour"/><el-option label="营地" value="campsite"/><el-option label="维修" value="repair"/><el-option label="保养" value="maintenance"/><el-option label="采购履约" value="supplier_procurement"/><el-option label="整备" value="cleaning"/></el-select></el-form-item><el-form-item label="来源单号"><el-input v-model="supplierQuery.sourceNo" clearable placeholder="订单号"/></el-form-item><el-form-item label="状态"><el-select v-model="supplierQuery.status" clearable placeholder="全部"><el-option label="待审核" value="pending"/><el-option label="已审核" value="approved"/><el-option label="已付款" value="paid"/></el-select></el-form-item><el-button type="primary" @click="loadSettlements">查询</el-button></el-form><el-button @click="loadSettlements">刷新</el-button
            ><el-button type="primary" @click="createBatch"
              >将已审核应付生成结算批次</el-button
            ><el-table :data="settlements" empty-text="暂无应付"
              ><el-table-column
                prop="subjectName"
                label="供应商" /><el-table-column
                prop="sourceType"
                label="来源业务" /><el-table-column
                prop="sourceNo"
                label="来源单号" /><el-table-column
                prop="approvedCents"
                label="应付金额" /><el-table-column
                prop="status"
                label="状态" /><el-table-column prop="remainingPayableCents" label="剩余应付（分）" /><el-table-column prop="recoveryDueCents" label="待追回（分）" /><el-table-column prop="recoveredCents" label="已核销退回（分）" /><el-table-column label="调整"><template #default="s"><el-button link @click="openCredits(s.row)">退费调整</el-button><el-button link @click="openRecoveries(s.row)">退回款核销</el-button></template></el-table-column></el-table
            ><el-divider /><el-button @click="loadBatches"
              >刷新结算批次</el-button
            ><el-table :data="batches" empty-text="暂无结算批次"
              ><el-table-column prop="batchNo" label="批次号" /><el-table-column
                prop="totalCents"
                label="批次金额"
              /><el-table-column label="结算账户"><template #default="s">{{ s.row.settlementAccount ? `${s.row.settlementAccount.accountName}（${s.row.settlementAccount.accountType}）` : '历史兼容/待补录' }}</template></el-table-column><el-table-column label="状态"><template #default="s">{{ batchStatusText(s.row.status) }}</template></el-table-column><el-table-column
                label="操作"
                min-width="260"
                ><template #default="s"
                  ><el-button size="small" @click="showBatch(s.row.id)">查看明细</el-button
                  ><el-button
                    v-if="s.row.status === 'draft'"
                    size="small"
                    @click="reviewBatch(s.row.id)"
                    >复核</el-button
                  ><el-button
                    v-if="s.row.status === 'approved'"
                    size="small"
                    type="primary"
                    @click="payBatch(s.row.id)"
                    >登记付款</el-button
                  ><el-button v-if="['draft','approved'].includes(s.row.status)" size="small" @click="cancelBatch(s.row.id)">撤回批次</el-button
                  ></template
                ></el-table-column
              ></el-table
            ></el-tab-pane
          ><el-tab-pane v-if="mode === 'commission'" label="分润结算单" name="statements" lazy><CommissionSettlementBatchesPage v-if="tab === 'statements'" /></el-tab-pane></el-tabs
        >
        <el-alert
          v-if="error"
          type="error"
          :title="error"
          :closable="false"
        /><el-dialog v-model="batchVisible" title="结算批次明细" width="900px">
          <template v-if="selectedBatch?.cancellation"><el-alert :title="'批次已撤回：'+selectedBatch.cancellation.reason" :closable="false" /><p>以下为撤回时保留的历史明细，应付记录已释放，可调整后重新组批。</p><el-table :data="selectedBatch.cancellation.settlements"><el-table-column prop="sourceNo" label="来源单号" /><el-table-column prop="subjectId" label="供应商编号" /><el-table-column prop="approvedCents" label="撤回时应付（分）" /></el-table></template>
          <el-descriptions v-if="selectedBatch" :column="3" border>
            <el-descriptions-item label="批次号">{{ selectedBatch.batchNo }}</el-descriptions-item>
            <el-descriptions-item label="状态">{{ batchStatusText(selectedBatch.status) }}</el-descriptions-item>
            <el-descriptions-item label="批次金额">¥{{ (selectedBatch.totalCents / 100).toFixed(2) }}</el-descriptions-item>
            <el-descriptions-item label="结算账户">{{ selectedBatch.settlementAccountId ? '已绑定（' + selectedBatch.settlementAccountId + '）' : '历史兼容/待补录' }}</el-descriptions-item>
          </el-descriptions>
          <el-table v-if="selectedBatch" :data="selectedBatch.settlements" empty-text="暂无明细">
            <el-table-column prop="subjectName" label="合作方" /><el-table-column prop="sourceType" label="业务来源" /><el-table-column prop="sourceNo" label="来源单号" /><el-table-column label="应付金额"><template #default="scope">¥{{ (scope.row.approvedCents / 100).toFixed(2) }}</template></el-table-column><el-table-column prop="status" label="状态" />
          </el-table>
          <div v-if="selectedBatch?.paymentProofAssetIds?.length" class="payment-proofs">
            <span>已登记付款凭证：</span>
            <el-button v-for="(assetId, index) in selectedBatch.paymentProofAssetIds" :key="assetId" link type="primary" @click="openPaymentProof(assetId)">查看凭证{{ index + 1 }}</el-button>
          </div>
          <el-form v-if="selectedBatch?.status === 'approved'" inline><el-form-item label="付款流水号"><el-input v-model="paymentReference" placeholder="必填" /></el-form-item><el-form-item label="付款凭证"><input type="file" accept="image/png,image/jpeg,image/webp" @change="uploadPaymentProof" /><span>已上传 {{ paymentProofIds.length }} 张</span></el-form-item></el-form>
          <template #footer><el-button @click="batchVisible = false">关闭</el-button><el-button v-if="selectedBatch?.status === 'approved'" type="primary" @click="paySelectedBatch">登记付款</el-button></template>
        </el-dialog><el-dialog v-model="planVisible" :title="planDialogTitle"
          ><el-form
            ><el-form-item label="方案编号"
              ><el-input v-model="plan.planNo" /></el-form-item
            ><el-form-item label="业务线"
              ><el-select v-model="plan.businessType" @change="handlePlanBusinessTypeChange"
                ><el-option label="车辆租赁" value="vehicle_rental" /><el-option
                  label="营地"
                  value="campsite" /><el-option
                  label="旅游"
                  value="tour" /><el-option
                  label="服务订单"
                  value="service" /></el-select></el-form-item
            ><el-form-item label="分润主体"
              ><div class="participant-list"
                ><div v-for="(participant, index) in participants" :key="index" class="participant-row"
                  ><el-select v-model="participant.partyId" placeholder="选择已登记对应身份的合作方" filterable
                    ><el-option v-for="item in eligibleParties(participant.role)" :key="item.id" :label="item.name + '（' + item.partnerNo + '）'" :value="item.id" /></el-select
                  ><el-select v-model="participant.role" class="participant-role" placeholder="身份" @change="ensureParticipantMatchesRole(participant)"
                  ><el-option label="合作商" value="partner" /><el-option label="供应商" value="supplier" /><el-option label="服务执行方" value="service_provider" /><el-option label="车辆来源方" value="vehicle_source" /><el-option label="分销商" value="distributor" /><el-option label="合作门店" value="store" /></el-select
                  ><el-input-number v-model="participant.basisPoints" :min="0" :max="10000" :step="100" /><span class="field-help">分成比例（%）：{{ (participant.basisPoints / 100).toFixed(2) }}</span>
                  <el-button link type="danger" :disabled="participants.length <= 1" @click="participants.splice(index, 1)">删除</el-button
                ></div
                ><el-button size="small" @click="participants.push({ partyId: '', role: 'partner', basisPoints: 0 })">添加分润主体</el-button
              ></div></el-form-item
            ><el-form-item label="适用范围"
              ><div class="scope-list"><div v-for="(scope, index) in planScopes" :key="index" class="scope-row"
                ><el-select v-model="scope.resourceType" placeholder="范围类型" @change="changePlanScopeType(scope)"
                  ><el-option label="业务线" value="product_line" /><el-option label="车辆" value="vehicle" /><el-option label="营地" value="campsite" /><el-option label="旅游产品" value="tour" /><el-option label="服务工单" value="service" /></el-select
                ><VehicleLibrarySelect v-if="scope.resourceType === 'vehicle'" v-model="scope.resourceId" /><el-select v-else v-model="scope.resourceId" filterable placeholder="选择具体范围"
                  ><el-option v-for="item in planScopeOptions[scope.resourceType] || []" :key="item.id" :label="item.label" :value="item.id" /></el-select
                ><el-select v-model="scope.role" clearable placeholder="全部身份"><el-option label="合作商" value="partner" /><el-option label="供应商" value="supplier" /><el-option label="服务执行方" value="service_provider" /><el-option label="车辆来源方" value="vehicle_source" /><el-option label="分销商" value="distributor" /><el-option label="合作门店" value="store" /></el-select
                ><el-button link type="danger" :disabled="planScopes.length <= 1" @click="planScopes.splice(index, 1)">删除</el-button></div
                ><el-button size="small" @click="addPlanScope">添加适用范围</el-button></div></el-form-item
            ><el-form-item label="平台分成比例（基点）"
              ><el-input-number
                v-model="platformPoints"
                :min="0"
                :max="10000" /><span class="field-help">当前：{{ (platformPoints / 100).toFixed(2) }}%</span></el-form-item
            ><el-divider content-position="left">审批前金额试算</el-divider
            ><el-form-item label="试算收费项"><div class="preview-fees"><div v-for="item in previewFeeItems" :key="item.id" class="preview-fee-row"
              ><el-input v-model="item.name" placeholder="收费项名称" /><el-input-number v-model="item.amountYuan" :min="0" :precision="2" :step="10" /><span>元</span><el-checkbox v-model="item.excludeFromCommission">不参与分润</el-checkbox></div
              ><el-button @click="runPlanPreview">按当前比例试算</el-button></div></el-form-item
            ><el-descriptions v-if="previewResult" :column="3" border class="preview-result"
              ><el-descriptions-item label="订单总额">¥{{ (previewResult.orderTotalCents / 100).toFixed(2) }}</el-descriptions-item
              ><el-descriptions-item label="不参与分润">¥{{ (previewResult.excludedCents / 100).toFixed(2) }}</el-descriptions-item
              ><el-descriptions-item label="可分润金额">¥{{ (previewResult.distributableCents / 100).toFixed(2) }}</el-descriptions-item></el-descriptions
            ><el-table v-if="previewResult" :data="previewResult.allocations" size="small"><el-table-column prop="role" label="身份" /><el-table-column prop="partyId" label="主体" /><el-table-column label="比例"><template #default="scope">{{ (scope.row.basisPoints / 100).toFixed(2) }}%</template></el-table-column><el-table-column label="试算金额"><template #default="scope">¥{{ (scope.row.amountCents / 100).toFixed(2) }}</template></el-table-column></el-table
            ></el-form
          ><template #footer
            ><el-button @click="planVisible = false">取消</el-button
            ><el-button type="primary" @click="savePlan"
              >保存草稿</el-button
            ></template
          ></el-dialog
        >
      </template>
    </section></el-config-provider
  >
</template>
<script setup lang="ts">
import VehicleLibrarySelect from '@/modules/vehicles/components/VehicleLibrarySelect.vue'
import SupplierRecoveriesDialog from './SupplierRecoveriesDialog.vue'
import { computed, onMounted, ref, watch } from "vue";
import { ElMessage, ElMessageBox } from "element-plus";
import { useAuthStore } from "../../stores/auth";
import { commissionConfigurationLinks, isCommissionConfigurationEnabled } from "./commission-configuration";
import zhCn from "element-plus/es/locale/lang/zh-cn";
import {
  listCommissionPlans,
  createCommissionPlan,
  createCommissionSettlementBatch,
  approveCommissionPlan,
  listCommissionAllocations,
  exportCommissionAllocations,
  approveCommissionAllocation,
  reviewCommissionAdjustment,
  settleCommissionAllocation,
  previewCommission,
  type CommissionPlan,
  type CommissionAllocation,
  listCommissionFeeRules,
  saveCommissionFeeRule,
  type CommissionFeeRule,
  type CommissionFeeCatalogItem,
  listCommissionFeeCatalog,
} from "../../api/commission";
import {
  listSupplierSettlements,
  cancelSupplierBatch,
  listSupplierCredits, createSupplierCredit, reviewSupplierCredit, type SupplierCredit,
  listSettlementBatches,
  createSettlementBatch,
  reviewSettlementBatch,
  paySettlementBatch,
  getSettlementBatch,
  uploadSettlementPaymentProof,
  getSettlementPaymentProof,
  type SettlementBatchDetail,
  type SupplierSettlement,
  type SettlementBatch,
} from "../../api/supplier-settlements";
import { listCooperationParties } from "../../api/cooperation";
import { fetchAdminCampsites } from "../../api/campsite";
import { fetchAdminTours } from "../../api/tour";
import { listServiceWorkOrders } from "../../api/service-work-orders";
import CommissionSettlementBatchesPage from './CommissionSettlementBatchesPage.vue';
import { loadCommissionVehicleOptions } from './vehicle-options';
const props = withDefaults(defineProps<{ mode?: 'commission' | 'suppliers'; initialTab?: string }>(), { mode: 'commission', initialTab: 'plans' });
const enabled = props.mode === 'suppliers' || isCommissionConfigurationEnabled(import.meta.env);
const auth = useAuthStore();
const configurationLinks = computed(() => commissionConfigurationLinks(auth.permissionSet));
const copiedPlanVersion = ref<number | null>(null);
const planDialogTitle = computed(() => copiedPlanVersion.value === null ? "新建分润方案" : `复制为新版本（当前 v${copiedPlanVersion.value}）`);
const planTerms = ref({
  basisType: "fee_items",
  applicableFeeTypes: [] as string[],
  excludedFeeTypes: [] as string[],
  settlementTrigger: "completed_after_dispute",
  settlementCycle: "monthly",
  refundAdjustmentRule: "next_period",
  refundWindowDays: 0,
});
const tab = ref(props.mode === "suppliers" ? "suppliers" : props.initialTab),
  planVisible = ref(false),
  platformPoints = ref(7000),
  newFeeType = ref("");
type EditablePlanScope = { resourceType: "product_line" | "vehicle" | "campsite" | "tour" | "service"; resourceId: string; role: string };
const planScopes = ref<EditablePlanScope[]>([{ resourceType: "product_line", resourceId: "vehicle_rental", role: "" }]);
const planScopeOptions = ref<Record<string, Array<{ id: string; label: string }>>>({});
const previewFeeItems = ref([
  { id: "rent", feeType: "rent", name: "参与分润项目", amountYuan: 1000, excludeFromCommission: false },
  { id: "excluded", feeType: "service_fee", name: "不参与分润项目", amountYuan: 0, excludeFromCommission: true },
]);
const previewResult = ref<Awaited<ReturnType<typeof previewCommission>> | null>(null);
const allocationQuery = ref({ businessType: "", partyRole: "", status: "" });
const supplierQuery = ref({ sourceType: "", sourceNo: "", status: "" });
const plan = ref({
    planNo: "",
    businessType: "vehicle_rental",
  }),
  participants = ref<Array<{ partyId: string; role: string; basisPoints: number }>>([{ partyId: "", role: "partner", basisPoints: 3000 }]),
  parties = ref<Array<{ id: string; name: string; partnerNo: string; roles: string[] }>>([]);
const profileRole = (role: string) => role === "partner" ? "operator" : role;
const eligibleParties = (role: string) => parties.value.filter((party) => party.roles.includes(profileRole(role)));
const ensureParticipantMatchesRole = (participant: { partyId: string; role: string }) => {
  if (participant.partyId && !eligibleParties(participant.role).some((party) => party.id === participant.partyId)) participant.partyId = "";
};
const plans = ref<CommissionPlan[]>([]),
  settlements = ref<SupplierSettlement[]>([]),
  batches = ref<SettlementBatch[]>([]),
  allocations = ref<CommissionAllocation[]>([]),
  error = ref("");
const feeQuery = ref({
    resourceType: "vehicle" as "vehicle" | "campsite" | "tour" | "service",
    resourceId: "",
  }),
  feeRules = ref<CommissionFeeRule[]>([]);
const feeResourceOptions = ref<Array<{ id: string; label: string }>>([]);
const feeCatalog = ref<CommissionFeeCatalogItem[]>([]);
const businessLineOptions = [
  { id: "vehicle_rental", label: "车辆租赁" },
  { id: "campsite", label: "营地" },
  { id: "tour", label: "旅游" },
  { id: "service", label: "服务订单" },
];
const batchVisible = ref(false);
const selectedBatch = ref<SettlementBatchDetail | null>(null);
const paymentReference = ref("");
const paymentProofIds = ref<string[]>([]);
const message = (e: unknown) => (e instanceof Error ? e.message : "操作失败");
const formatExcludedItems = (value: unknown) => {
  if (!Array.isArray(value) || value.length === 0) return "无";
  return value.map((item) => {
    const row = item as { name?: unknown; amountCents?: unknown };
    const name = String(row.name || "收费项");
    const amount = typeof row.amountCents === "number" ? row.amountCents : 0;
    return `${name} ¥${(amount / 100).toFixed(2)}`;
  }).join("、");
};
const loadPlans = async () => {
  try {
    plans.value = (await listCommissionPlans()).items;
  } catch (e) {
    error.value = message(e);
  }
};
const openNewPlan = async () => {
  copiedPlanVersion.value = null;
  plan.value = { planNo: "", businessType: "vehicle_rental" };
  planTerms.value = { basisType: "fee_items", applicableFeeTypes: [], excludedFeeTypes: [], settlementTrigger: "order_completed_refund_window", settlementCycle: "monthly", refundAdjustmentRule: "next_period", refundWindowDays: 0 };
  platformPoints.value = 7000;
  participants.value = [{ partyId: "", role: "partner", basisPoints: 3000 }];
  planScopes.value = [{ resourceType: "product_line", resourceId: "vehicle_rental", role: "" }];
  previewResult.value = null;
  await loadAllPlanScopeOptions();
  try { parties.value = (await listCooperationParties()).items; } catch (e) { error.value = message(e); }
  participants.value.forEach(ensureParticipantMatchesRole);
  planVisible.value = true;
};
const copyPlan = async (source: CommissionPlan) => {
  const platform = source.participants.find((item) => item.role === "platform");
  copiedPlanVersion.value = source.version;
  plan.value = { planNo: source.planNo, businessType: source.businessType };
  planTerms.value = {
    basisType: source.basisType,
    applicableFeeTypes: [...source.applicableFeeTypes],
    excludedFeeTypes: [...source.excludedFeeTypes],
    settlementTrigger: 'order_completed_refund_window',
    refundWindowDays: source.refundWindowDays,
    settlementCycle: source.settlementCycle,
    refundAdjustmentRule: source.refundAdjustmentRule,
  };
  platformPoints.value = platform?.basisPoints ?? 0;
  participants.value = source.participants
    .filter((item) => item.role !== "platform")
    .map((item) => ({ ...item }));
  if (participants.value.length === 0) participants.value = [{ partyId: "", role: "partner", basisPoints: 0 }];
  planScopes.value = source.scopes.length
    ? source.scopes.map((scope) => ({ resourceType: scope.resourceType as EditablePlanScope["resourceType"], resourceId: scope.resourceId || "", role: scope.role || "" }))
    : [{ resourceType: "product_line", resourceId: source.businessType, role: "" }];
  previewResult.value = null;
  await loadAllPlanScopeOptions();
  try { parties.value = (await listCooperationParties()).items; } catch (e) { error.value = message(e); }
  participants.value.forEach(ensureParticipantMatchesRole);
  planVisible.value = true;
};
const creditVisible=ref(false), creditBusy=ref(false), creditSettlementId=ref(''), credits=ref<SupplierCredit[]>([])
const recoveryVisible=ref(false),recoverySettlementId=ref('')
function openRecoveries(row:SupplierSettlement){recoverySettlementId.value=row.id;recoveryVisible.value=true}
const batchStatusText=(status:string)=>({draft:'待复核',approved:'待登记付款',paid:'已登记付款',cancelled:'已撤回'} as Record<string,string>)[status] || '待核对'
async function cancelBatch(id:string) {
  try {
    const result=await ElMessageBox.prompt('撤回后释放应付明细，可调整后重新组批。请填写原因。','撤回付款批次',{inputValidator:value=>Boolean(value?.trim())||'请填写撤回原因'})
    if(!('value' in result))return
    await cancelSupplierBatch(id,result.value); await loadBatches(); await loadSettlements()
    ElMessage.success('批次已撤回，原批次与撤回记录保留')
  } catch(error) { if(error!=='cancel'&&error!=='close')ElMessage.error(error instanceof Error?error.message:'撤回失败') }
}
const creditForm=ref({reference:'',amountCents:1,reason:''})
async function openCredits(row:SupplierSettlement) {
  creditSettlementId.value=row.id; credits.value=[]; creditForm.value={reference:crypto.randomUUID(),amountCents:1,reason:''}
  try { credits.value=await listSupplierCredits(row.id); creditVisible.value=true }
  catch(error) { ElMessage.error(error instanceof Error?error.message:'调整记录加载失败') }
}
async function submitCredit() {
  if(creditBusy.value)return
  creditBusy.value=true
  try { await createSupplierCredit(creditSettlementId.value,creditForm.value); credits.value=await listSupplierCredits(creditSettlementId.value); creditForm.value={reference:crypto.randomUUID(),amountCents:1,reason:''}; ElMessage.success('已提交调整复核') }
  catch(error) { ElMessage.error(error instanceof Error?error.message:'提交失败') }
  finally { creditBusy.value=false }
}
async function reviewCredit(id:string,approved:boolean) {
  if(creditBusy.value)return
  creditBusy.value=true
  try {
    const result=await ElMessageBox.prompt('请输入核对供应商退费依据后的复核意见','复核应付调整',{inputValidator:value=>Boolean(value?.trim())||'请填写复核意见'})
    if(!('value' in result))return
    await reviewSupplierCredit(creditSettlementId.value,id,{approved,reason:result.value})
    credits.value=await listSupplierCredits(creditSettlementId.value); await loadSettlements()
    ElMessage.success(approved?'调整已生效，已付款项仍需追回核销':'已驳回调整')
  } catch(error) { if(error!=='cancel'&&error!=='close')ElMessage.error(error instanceof Error?error.message:'复核失败') }
  finally { creditBusy.value=false }
}
const loadSettlements = async () => {
  try {
    settlements.value = (await listSupplierSettlements({ sourceType: supplierQuery.value.sourceType || undefined, sourceNo: supplierQuery.value.sourceNo || undefined, status: supplierQuery.value.status || undefined, page: 1 })).items;
  } catch (e) {
    error.value = message(e);
  }
};
const loadBatches = async () => {
  try {
    batches.value = await listSettlementBatches({ status: supplierQuery.value.status || undefined });
  } catch (e) {
    error.value = message(e);
  }
};
const reviewBatch = async (id: string) => {
  try {
    await reviewSettlementBatch(id);
    await loadBatches();
  } catch (e) {
    error.value = message(e);
  }
};
const showBatch = async (id: string) => {
  try {
    selectedBatch.value = await getSettlementBatch(id);
    paymentReference.value = selectedBatch.value.paymentReference || "";
    paymentProofIds.value = selectedBatch.value.paymentProofAssetIds || [];
    batchVisible.value = true;
  } catch (e) {
    error.value = message(e);
  }
};
const uploadPaymentProof = async (event: Event) => {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  if (!file || !selectedBatch.value) return;
  try {
    if (file.size > 10 * 1024 * 1024) throw new Error("付款凭证不能超过10MB");
    const result = await uploadSettlementPaymentProof(selectedBatch.value.id, file);
    paymentProofIds.value.push(result.id);
  } catch (e) {
    error.value = message(e);
  } finally {
    input.value = "";
  }
};
const paySelectedBatch = async () => {
  if (!selectedBatch.value || !paymentReference.value.trim()) {
    error.value = "请输入付款流水号";
    return;
  }
  try {
    await paySettlementBatch(selectedBatch.value.id, { paymentReference: paymentReference.value.trim(), paymentProofAssetIds: paymentProofIds.value });
    batchVisible.value = false;
    await Promise.all([loadSettlements(), loadBatches()]);
  } catch (e) {
    error.value = message(e);
  }
};
const openPaymentProof = async (assetId: string) => {
  if (!selectedBatch.value) return;
  try {
    const blob = await getSettlementPaymentProof(selectedBatch.value.id, assetId);
    const url = URL.createObjectURL(blob);
    window.open(url, "_blank", "noopener,noreferrer");
    window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
  } catch (e) {
    error.value = message(e);
  }
};
const payBatch = async (id: string) => {
  await showBatch(id);
};
const createBatch = async () => {
  const ids = settlements.value
    .filter((item) => item.status === "approved" && !item.batchId)
    .map((item) => item.id);
  if (!ids.length) {
    error.value = "当前没有可生成批次的已审核应付";
    return;
  }
  try {
    await createSettlementBatch(ids);
    await Promise.all([loadSettlements(), loadBatches()]);
  } catch (e) {
    error.value = message(e);
  }
};
const selectedAllocations = ref<CommissionAllocation[]>([]);
const creatingStatement = ref(false);
const settlingAllocation = ref(false);
const canAddToStatement = (row: CommissionAllocation) => row.status === 'approved' && !row.settlementBatchId && row.partyId !== 'platform' && row.partyRole !== 'platform' && row.partyRole !== 'hosting_owner' && row.payableCents > 0;
const canSettleToWallet = (row: CommissionAllocation) => canAddToStatement(row) && row.settlementMethod === 'wallet';
async function createStatement() {
  if (creatingStatement.value || !selectedAllocations.value.length) return;
  const first = selectedAllocations.value[0];
  if (selectedAllocations.value.some(row => row.partyId !== first.partyId || row.partyRole !== first.partyRole)) {
    error.value = '同一结算单只能包含同一主体、同一身份的分录'; return;
  }
  creatingStatement.value = true;
  try {
    await createCommissionSettlementBatch({ allocationIds: selectedAllocations.value.map(row => row.id) });
    selectedAllocations.value = [];
    await loadAllocations();
    tab.value = 'statements';
    ElMessage.success('已生成结算单，请继续复核');
  } catch (e) { error.value = message(e); } finally { creatingStatement.value = false; }
}
const loadAllocations = async () => {
  try {
    allocations.value = (await listCommissionAllocations(allocationQuery.value)).items;
  } catch (e) {
    error.value = message(e);
  }
};
const resetAllocationQuery = () => { allocationQuery.value = { businessType: "", partyRole: "", status: "" }; void loadAllocations(); };
const exportAllocations = async () => {
  try {
    const response = await exportCommissionAllocations(allocationQuery.value);
    const blob = await response.blob();
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = "分润台账.csv";
    anchor.click();
    URL.revokeObjectURL(url);
  } catch (e) {
    error.value = message(e);
  }
};
const loadFeeResourceOptions = async () => {
  feeQuery.value.resourceId = "";
  feeResourceOptions.value = [];
  feeCatalog.value = [];
  try {
    feeCatalog.value = await listCommissionFeeCatalog(feeQuery.value.resourceType);
    if (feeQuery.value.resourceType === "vehicle") {
      feeResourceOptions.value = await loadCommissionVehicleOptions();
    } else if (feeQuery.value.resourceType === "campsite") {
      const result = await fetchAdminCampsites({});
      feeResourceOptions.value = result.map((item) => ({
        id: item.id,
        label: item.name,
      }));
    } else if (feeQuery.value.resourceType === "tour") {
      const result = await fetchAdminTours({});
      feeResourceOptions.value = result.map((item) => ({
        id: item.id,
        label: item.title,
      }));
    } else if (feeQuery.value.resourceType === "service") {
      const result = await listServiceWorkOrders(1);
      feeResourceOptions.value = result.items.map((item) => ({
        id: item.id,
        label: `${item.workOrderNo} · ${item.serviceType}`,
      }));
    }
  } catch (e) {
    error.value = message(e);
  }
};
const loadScopeOptions = async (resourceType: EditablePlanScope["resourceType"]) => {
  if (resourceType === "product_line") {
    planScopeOptions.value.product_line = businessLineOptions.filter((item) => item.id === plan.value.businessType);
    return;
  }
  if (planScopeOptions.value[resourceType]) return;
  try {
    if (resourceType === "vehicle") {
      planScopeOptions.value.vehicle = await loadCommissionVehicleOptions();
    } else if (resourceType === "campsite") {
      const result = await fetchAdminCampsites({});
      planScopeOptions.value.campsite = result.map((item) => ({ id: item.id, label: item.name }));
    } else if (resourceType === "tour") {
      const result = await fetchAdminTours({});
      planScopeOptions.value.tour = result.map((item) => ({ id: item.id, label: item.title }));
    } else {
      const result = await listServiceWorkOrders(1);
      planScopeOptions.value.service = result.items.map((item) => ({ id: item.id, label: `${item.workOrderNo} · ${item.serviceType}` }));
    }
  } catch (e) {
    error.value = message(e);
  }
};
const loadAllPlanScopeOptions = async () => {
  await Promise.all([...new Set(planScopes.value.map((scope) => scope.resourceType))].map(loadScopeOptions));
};
const changePlanScopeType = async (scope: EditablePlanScope) => {
  scope.resourceId = scope.resourceType === "product_line" ? plan.value.businessType : "";
  previewResult.value = null;
  await loadScopeOptions(scope.resourceType);
};
const addPlanScope = () => {
  planScopes.value.push({ resourceType: "product_line", resourceId: plan.value.businessType, role: "" });
  void loadScopeOptions("product_line");
};
const handlePlanBusinessTypeChange = () => {
  planScopes.value.forEach((scope) => {
    if (scope.resourceType === "product_line") scope.resourceId = plan.value.businessType;
  });
  planScopeOptions.value.product_line = businessLineOptions.filter((item) => item.id === plan.value.businessType);
  previewResult.value = null;
};
const loadFeeRules = async () => {
  if (!feeQuery.value.resourceId.trim()) {
    error.value = "请填写资源编号";
    return;
  }
  try {
    feeRules.value = await listCommissionFeeRules(
      feeQuery.value.resourceType,
      feeQuery.value.resourceId.trim(),
    );
  } catch (e) {
    error.value = message(e);
  }
};
const saveFeeRule = async (rule: CommissionFeeRule) => {
  try {
    await saveCommissionFeeRule({
      resourceType: feeQuery.value.resourceType,
      resourceId: feeQuery.value.resourceId.trim(),
      feeType: rule.feeType,
      excludeFromCommission: rule.excludeFromCommission,
      expectedVersion: rule.version,
    });
    await loadFeeRules();
  } catch (e) {
    error.value = message(e);
  }
};
const addFeeRule = async () => {
  if (!feeQuery.value.resourceId.trim() || !newFeeType.value.trim()) {
    error.value = "请填写资源编号和收费项类型";
    return;
  }
  try {
    await saveCommissionFeeRule({
      resourceType: feeQuery.value.resourceType,
      resourceId: feeQuery.value.resourceId.trim(),
      feeType: newFeeType.value.trim(),
      excludeFromCommission: false,
    });
    newFeeType.value = "";
    await loadFeeRules();
  } catch (e) {
    error.value = message(e);
  }
};
const approvePlan = async (id: string) => {
  try {
    const result = await ElMessageBox.prompt("请填写本次分润方案审批依据，至少5个字。", "审批分润方案", {
      inputValidator: (value) => Boolean(value?.trim() && value.trim().length >= 5) || "请填写至少5个字的审批依据",
      confirmButtonText: "确认审批",
      cancelButtonText: "取消",
    });
    await approveCommissionPlan(id, result.value);
    await loadPlans();
  } catch (e) {
    if (e !== "cancel" && e !== "close") error.value = message(e);
  }
};
const approveAllocation = async (id: string) => {
  try {
    await approveCommissionAllocation(id);
    await loadAllocations();
  } catch (e) {
    error.value = message(e);
  }
};
const settleAllocation = async (id: string) => {
  if (settlingAllocation.value) return;
  const row = allocations.value.find(item => item.id === id);
  if (!row || !canSettleToWallet(row)) {
    error.value = row?.settlementMethod === 'bank_transfer' ? '合作方分润请生成银行结算单，复核后登记银行付款' : '该分录不能结算入钱包，请刷新核对结算方式及状态';
    return;
  }
  settlingAllocation.value = true;
  try {
    await settleCommissionAllocation(id);
    await loadAllocations();
  } catch (e) {
    error.value = message(e);
  } finally {
    settlingAllocation.value = false;
  }
};
const reviewAdjustment = async (id: string) => {
  try {
    const result = await ElMessageBox.prompt('请输入退款调整复核意见。通过后按主体结算方式处理：合作方生成银行结算单，用户结算入钱包。', '复核分润调整', { inputValidator: value => Boolean(value?.trim()) || '请填写复核意见', confirmButtonText: '通过并恢复可结算', cancelButtonText: '保持待复核' })
    await reviewCommissionAdjustment(id, { approved: true, reason: result.value })
    ElMessage.success('调整复核通过，已恢复为可结算')
    await loadAllocations()
  } catch (error) {
    if (error !== 'cancel' && error !== 'close') ElMessage.error(error instanceof Error ? error.message : '调整复核失败')
  }
};
const currentParticipants = () => [
  { partyId: "platform", role: "platform", basisPoints: platformPoints.value },
  ...participants.value.map((item) => ({ ...item })),
];
const validatePlanParticipants = () => {
  if (participants.value.some((item) => !item.partyId.trim())) throw new Error("请选择全部分润主体");
  if (currentParticipants().reduce((sum, item) => sum + item.basisPoints, 0) !== 10000) throw new Error("分润比例合计必须为100%");
};
const runPlanPreview = async () => {
  try {
    validatePlanParticipants();
    const feeItems = previewFeeItems.value.map((item) => ({
      id: item.id,
      feeType: item.feeType,
      name: item.name.trim() || "收费项",
      amountCents: Math.round(item.amountYuan * 100),
      excludeFromCommission: item.excludeFromCommission,
    }));
    previewResult.value = await previewCommission({ feeItems, participants: currentParticipants() });
  } catch (e) {
    error.value = message(e);
  }
};
const savePlan = async () => {
  try {
    if (!plan.value.planNo.trim()) throw new Error("请填写方案编号");
    validatePlanParticipants();
    if (!planScopes.value.length || planScopes.value.some((scope) => !scope.resourceId.trim())) throw new Error("请完整选择适用范围");
    const scopeKeys = planScopes.value.map((scope) => `${scope.resourceType}:${scope.resourceId}:${scope.role.trim()}`);
    if (new Set(scopeKeys).size !== scopeKeys.length) throw new Error("适用范围不能重复");
    await createCommissionPlan({
      ...plan.value,
      ...planTerms.value,
      participants: currentParticipants(),
      scopes: planScopes.value.map((scope) => ({ resourceType: scope.resourceType, resourceId: scope.resourceId, ...(scope.role.trim() ? { role: scope.role.trim() } : {}) })),
    });
    planVisible.value = false;
    await loadPlans();
  } catch (e) {
    error.value = message(e);
  }
};
function loadActiveTab() {
  error.value = "";
  if (!enabled) return;
  if (props.mode === 'suppliers') {
    void loadSettlements(); void loadBatches(); return;
  }
  if (tab.value === 'plans') void loadPlans();
  if (tab.value === 'allocations') void loadAllocations();
  if (tab.value === 'feeRules') void loadFeeResourceOptions();
}
watch(tab, loadActiveTab);
onMounted(loadActiveTab);

</script>
<style scoped>
.commission-links {
  display: flex;
  flex-wrap: wrap;
  gap: 16px;
  margin-bottom: 16px;
}
.page {
  padding: 24px;
}
.allocation-filters .el-select {
  width: 160px;
}
.page h1 {
  margin-top: 0;
}
.participant-list {
  width: 100%;
}
.participant-row {
  display: flex;
  gap: 8px;
  align-items: center;
  margin-bottom: 8px;
}
.field-help {
  color: var(--el-text-color-secondary);
  font-size: 12px;
  line-height: 1.5;
  margin-top: 4px;
}
.fee-catalog-help {
  display: block;
  color: var(--el-text-color-secondary);
  font-size: 12px;
}
.participant-row .el-select:first-child {
  min-width: 220px;
}
.participant-role {
  width: 130px;
}
.scope-list,
.preview-fees {
  width: 100%;
}
.scope-row,
.preview-fee-row {
  display: grid;
  grid-template-columns: minmax(120px, 0.8fr) minmax(180px, 1.4fr) minmax(120px, 0.8fr) auto;
  gap: 8px;
  align-items: center;
  margin-bottom: 8px;
}
.preview-fee-row {
  grid-template-columns: minmax(180px, 1fr) 180px auto auto;
}
.preview-result {
  margin-bottom: 12px;
}
@media (max-width: 900px) {
  .scope-row,
  .preview-fee-row {
    grid-template-columns: 1fr;
  }
}
</style>
