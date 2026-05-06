<template>
  <div class="page">
    <section class="toolbar">
      <div>
        <p class="eyebrow">订单售后</p>
        <h2>续租与异常单</h2>
      </div>
      <div class="toolbar-actions">
        <el-button :loading="exporting" @click="handleReconciliationExport">导出对账</el-button>
        <el-button type="primary" @click="loadAll">刷新</el-button>
      </div>
    </section>

    <el-alert v-if="errorMessage" type="error" :closable="false" :title="errorMessage" />

    <el-tabs>
      <el-tab-pane label="续租审批">
        <el-table v-loading="loading" :data="renewals" row-key="id" border empty-text="暂无续租申请">
          <el-table-column prop="extensionNo" label="续租单" min-width="140" />
          <el-table-column prop="orderNo" label="订单" min-width="150" />
          <el-table-column prop="requestedDays" label="天数" min-width="80" />
          <el-table-column prop="totalAmount" label="金额" min-width="100" />
          <el-table-column prop="status" label="状态" min-width="130" />
          <el-table-column label="操作" min-width="180">
            <template #default="{ row }">
              <el-button link type="success" :loading="activeId === row.id" @click="handleRenewal(row, 'approve')">通过</el-button>
              <el-button link type="danger" :loading="activeId === row.id" @click="handleRenewal(row, 'reject')">驳回</el-button>
            </template>
          </el-table-column>
        </el-table>
      </el-tab-pane>

      <el-tab-pane label="事故/故障">
        <el-table v-loading="loading" :data="incidents" row-key="id" border empty-text="暂无异常单">
          <el-table-column prop="reportNo" label="异常单" min-width="140" />
          <el-table-column prop="orderNo" label="订单" min-width="150" />
          <el-table-column prop="reportType" label="类型" min-width="100" />
          <el-table-column prop="status" label="状态" min-width="120" />
          <el-table-column prop="description" label="描述" min-width="220" />
          <el-table-column label="操作" min-width="240">
            <template #default="{ row }">
              <el-button link type="primary" :loading="activeId === row.id" @click="handleIncident(row, 'processing', true)">派发跟进</el-button>
              <el-button link type="warning" :loading="activeId === row.id" @click="openIncidentWorkOrder(row, 'repair')">维修工单</el-button>
              <el-button link type="warning" :loading="activeId === row.id" @click="openIncidentWorkOrder(row, 'cleaning')">清洁工单</el-button>
              <el-button link type="warning" :loading="activeId === row.id" @click="openIncidentWorkOrder(row, 'maintenance')">整备工单</el-button>
              <el-button link type="primary" :loading="activeId === row.id" @click="openResolutionDrawer(row)">理赔/赔付</el-button>
              <el-button link type="primary" :loading="activeId === row.id" @click="openExpenseDrawer(row)">费用凭证</el-button>
              <el-button link type="success" :loading="activeId === row.id" @click="handleIncident(row, 'resolved', false)">标记解决</el-button>
              <el-button link type="danger" :loading="activeId === row.id" @click="handleIncident(row, 'rejected', false)">驳回</el-button>
            </template>
          </el-table-column>
        </el-table>
      </el-tab-pane>

      <el-tab-pane label="理赔/赔付台账">
        <el-table v-loading="loading" :data="resolutions" row-key="id" border empty-text="暂无理赔/赔付台账">
          <el-table-column prop="resolutionNo" label="台账号" min-width="150" />
          <el-table-column prop="reportNo" label="异常单" min-width="140" />
          <el-table-column prop="orderNo" label="订单" min-width="150" />
          <el-table-column prop="responsibility" label="责任" min-width="110" />
          <el-table-column prop="claimStatus" label="理赔状态" min-width="120" />
          <el-table-column prop="claimAmount" label="理赔金额" min-width="110" />
          <el-table-column prop="compensationType" label="赔付方式" min-width="120" />
          <el-table-column prop="compensationAmount" label="赔付金额" min-width="110" />
          <el-table-column prop="status" label="状态" min-width="110" />
          <el-table-column label="操作" min-width="180">
            <template #default="{ row }">
              <el-button link type="primary" :disabled="isResolutionClosed(row)" :loading="activeId === row.id" @click="handleResolutionStatus(row, 'confirmed')">确认</el-button>
              <el-button link type="success" :disabled="isResolutionClosed(row)" :loading="activeId === row.id" @click="handleResolutionStatus(row, 'settled')">结清</el-button>
              <el-button link type="danger" :disabled="isResolutionClosed(row)" :loading="activeId === row.id" @click="handleResolutionStatus(row, 'cancelled')">取消</el-button>
            </template>
          </el-table-column>
        </el-table>
      </el-tab-pane>

      <el-tab-pane label="费用凭证审核">
        <el-table v-loading="loading" :data="expenses" row-key="id" border empty-text="暂无费用凭证">
          <el-table-column prop="expenseNo" label="凭证号" min-width="150" />
          <el-table-column prop="reportNo" label="异常单" min-width="140" />
          <el-table-column prop="orderNo" label="订单" min-width="150" />
          <el-table-column prop="expenseType" label="类型" min-width="130" />
          <el-table-column prop="vendorName" label="供应商" min-width="150" />
          <el-table-column prop="invoiceNo" label="发票号" min-width="140" />
          <el-table-column prop="amount" label="金额" min-width="110" />
          <el-table-column prop="taxAmount" label="税额" min-width="110" />
          <el-table-column prop="status" label="状态" min-width="110" />
          <el-table-column prop="taxValidationStatus" label="税票校验" min-width="120" />
          <el-table-column label="操作" min-width="320">
            <template #default="{ row }">
              <el-button link type="success" :disabled="row.status !== 'pending'" :loading="activeId === row.id" @click="handleExpenseReview(row, 'approve')">通过</el-button>
              <el-button link type="danger" :disabled="row.status !== 'pending'" :loading="activeId === row.id" @click="handleExpenseReview(row, 'reject')">驳回</el-button>
              <el-button link type="success" :disabled="row.status !== 'approved' || !row.invoiceNo" :loading="activeId === row.id" @click="handleExpenseTaxValidation(row, 'valid')">税票有效</el-button>
              <el-button link type="warning" :disabled="row.status !== 'approved'" :loading="activeId === row.id" @click="handleExpenseTaxValidation(row, 'invalid')">税票异常</el-button>
              <el-button link type="info" :disabled="row.status !== 'approved'" :loading="activeId === row.id" @click="handleExpenseTaxValidation(row, 'not_applicable')">无需税票</el-button>
              <el-button link type="primary" :disabled="row.status !== 'approved'" :loading="activeId === row.id" @click="openVendorSettlementDrawer(row)">生成结算</el-button>
            </template>
          </el-table-column>
        </el-table>
      </el-tab-pane>

      <el-tab-pane label="供应商结算台账">
        <el-table v-loading="loading" :data="vendorSettlements" row-key="id" border empty-text="暂无供应商结算台账">
          <el-table-column prop="settlementNo" label="结算单" min-width="150" />
          <el-table-column prop="expenseNo" label="凭证号" min-width="150" />
          <el-table-column prop="orderNo" label="订单" min-width="150" />
          <el-table-column prop="vendorName" label="供应商" min-width="150" />
          <el-table-column prop="invoiceNo" label="发票号" min-width="140" />
          <el-table-column prop="payableAmount" label="应付金额" min-width="110" />
          <el-table-column prop="taxAmount" label="税额" min-width="110" />
          <el-table-column prop="plannedPayAt" label="计划付款" min-width="180" />
          <el-table-column prop="status" label="状态" min-width="110" />
          <el-table-column prop="paidAmount" label="实付金额" min-width="110" />
          <el-table-column prop="paymentMethod" label="付款方式" min-width="120" />
          <el-table-column prop="paymentReferenceNo" label="付款流水" min-width="160" />
          <el-table-column prop="paidAt" label="付款时间" min-width="180" />
          <el-table-column label="操作" min-width="220">
            <template #default="{ row }">
              <el-button link type="primary" :disabled="row.status !== 'pending'" :loading="activeId === row.id" @click="handleVendorSettlementStatus(row, 'confirmed')">确认</el-button>
              <el-button link type="success" :disabled="row.status !== 'confirmed'" :loading="activeId === row.id" @click="openVendorPaymentProofDrawer(row)">登记付款</el-button>
              <el-button link type="danger" :disabled="isVendorSettlementClosed(row)" :loading="activeId === row.id" @click="handleVendorSettlementStatus(row, 'cancelled')">取消</el-button>
            </template>
          </el-table-column>
        </el-table>
      </el-tab-pane>
    </el-tabs>

    <el-drawer v-model="workOrderDrawerVisible" title="异常工单处理" size="420px">
      <el-form label-position="top">
        <el-form-item label="工单类型">
          <el-select v-model="incidentWorkOrderForm.taskType">
            <el-option label="现场跟进" value="incident_followup" />
            <el-option label="维修" value="repair" />
            <el-option label="清洁" value="cleaning" />
            <el-option label="整备" value="maintenance" />
            <el-option label="巡检" value="inspection" />
          </el-select>
        </el-form-item>
        <el-form-item label="车辆状态">
          <el-select v-model="incidentWorkOrderForm.vehicleStatus" clearable>
            <el-option label="维修中" value="maintenance" />
            <el-option label="清洁中" value="cleaning" />
            <el-option label="下线" value="offline" />
            <el-option label="锁定" value="locked" />
          </el-select>
        </el-form-item>
        <el-form-item label="截止时间">
          <el-date-picker
            v-model="incidentWorkOrderForm.dueAt"
            type="datetime"
            value-format="YYYY-MM-DDTHH:mm:ss.SSS[Z]"
            placeholder="选择截止时间"
          />
        </el-form-item>
        <el-form-item label="记录标题">
          <el-input v-model="incidentWorkOrderForm.operationRecord.title" />
        </el-form-item>
        <el-form-item label="记录类型">
          <el-select v-model="incidentWorkOrderForm.operationRecord.recordType">
            <el-option label="维修" value="maintenance" />
            <el-option label="清洁" value="cleaning" />
            <el-option label="事故" value="accident" />
            <el-option label="巡检" value="inspection" />
          </el-select>
        </el-form-item>
        <el-form-item label="费用">
          <el-input-number v-model="incidentWorkOrderForm.operationRecord.cost" :min="0" :precision="2" />
        </el-form-item>
        <el-form-item label="经办人">
          <el-input v-model="incidentWorkOrderForm.operationRecord.handlerName" />
        </el-form-item>
        <el-form-item label="处理说明">
          <el-input v-model="incidentWorkOrderForm.remark" type="textarea" :rows="3" />
        </el-form-item>
        <el-form-item label="附件 URL">
          <el-input v-model="incidentWorkOrderForm.attachmentText" type="textarea" :rows="3" />
        </el-form-item>
        <div class="drawer-actions">
          <el-button @click="workOrderDrawerVisible = false">取消</el-button>
          <el-button type="primary" :loading="Boolean(activeId)" @click="submitIncidentWorkOrder">提交</el-button>
        </div>
      </el-form>
    </el-drawer>

    <el-drawer v-model="resolutionDrawerVisible" title="理赔/赔付处理方案" size="460px">
      <el-form label-position="top">
        <el-form-item label="责任判断">
          <el-select v-model="resolutionForm.responsibility">
            <el-option label="客户责任" value="customer" />
            <el-option label="平台责任" value="platform" />
            <el-option label="车主责任" value="vehicle_owner" />
            <el-option label="第三方责任" value="third_party" />
            <el-option label="共同责任" value="shared" />
            <el-option label="待确认" value="unknown" />
          </el-select>
        </el-form-item>
        <el-form-item label="理赔状态">
          <el-select v-model="resolutionForm.claimStatus">
            <el-option label="无需理赔" value="not_required" />
            <el-option label="待提交" value="pending" />
            <el-option label="已提交" value="submitted" />
            <el-option label="已核赔" value="approved" />
            <el-option label="已拒赔" value="rejected" />
            <el-option label="已结清" value="settled" />
          </el-select>
        </el-form-item>
        <el-form-item label="理赔金额">
          <el-input-number v-model="resolutionForm.claimAmount" :min="0" :precision="2" />
        </el-form-item>
        <el-form-item label="核赔金额">
          <el-input-number v-model="resolutionForm.approvedClaimAmount" :min="0" :precision="2" />
        </el-form-item>
        <el-form-item label="客户赔付方式">
          <el-select v-model="resolutionForm.compensationType">
            <el-option label="无" value="none" />
            <el-option label="退款" value="refund" />
            <el-option label="优惠券" value="coupon" />
            <el-option label="钱包补偿" value="wallet_credit" />
            <el-option label="线下处理" value="offline" />
          </el-select>
        </el-form-item>
        <el-form-item label="客户赔付金额">
          <el-input-number v-model="resolutionForm.compensationAmount" :min="0" :precision="2" />
        </el-form-item>
        <el-form-item label="拟扣保证金">
          <el-input-number v-model="resolutionForm.deductGuaranteeAmount" :min="0" :precision="2" />
        </el-form-item>
        <el-form-item label="处理方案">
          <el-input v-model="resolutionForm.resolution" type="textarea" :rows="3" />
        </el-form-item>
        <el-form-item label="协商摘要">
          <el-input v-model="resolutionForm.negotiationSummary" type="textarea" :rows="3" />
        </el-form-item>
        <el-form-item label="附件 URL">
          <el-input v-model="resolutionForm.attachmentText" type="textarea" :rows="3" />
        </el-form-item>
        <el-form-item label="初始状态">
          <el-select v-model="resolutionForm.status">
            <el-option label="草稿" value="draft" />
            <el-option label="已确认" value="confirmed" />
          </el-select>
        </el-form-item>
        <div class="drawer-actions">
          <el-button @click="resolutionDrawerVisible = false">取消</el-button>
          <el-button type="primary" :loading="Boolean(activeId)" @click="submitResolution">提交</el-button>
        </div>
      </el-form>
    </el-drawer>

    <el-drawer v-model="expenseDrawerVisible" title="费用凭证" size="460px">
      <el-form label-position="top">
        <el-form-item label="凭证类型">
          <el-select v-model="expenseForm.expenseType">
            <el-option label="维修发票" value="repair_invoice" />
            <el-option label="维修报价" value="repair_quote" />
            <el-option label="清洁发票" value="cleaning_invoice" />
            <el-option label="巡检报告" value="inspection_report" />
            <el-option label="其他" value="other" />
          </el-select>
        </el-form-item>
        <el-form-item label="关联运营记录 ID">
          <el-input v-model="expenseForm.operationRecordId" />
        </el-form-item>
        <el-form-item label="供应商">
          <el-input v-model="expenseForm.vendorName" />
        </el-form-item>
        <el-form-item label="发票号">
          <el-input v-model="expenseForm.invoiceNo" />
        </el-form-item>
        <el-form-item label="金额">
          <el-input-number v-model="expenseForm.amount" :min="0" :precision="2" />
        </el-form-item>
        <el-form-item label="税额">
          <el-input-number v-model="expenseForm.taxAmount" :min="0" :precision="2" />
        </el-form-item>
        <el-form-item label="说明">
          <el-input v-model="expenseForm.description" type="textarea" :rows="3" />
        </el-form-item>
        <el-form-item label="附件 URL">
          <el-input v-model="expenseForm.attachmentText" type="textarea" :rows="3" />
        </el-form-item>
        <div class="drawer-actions">
          <el-button @click="expenseDrawerVisible = false">取消</el-button>
          <el-button type="primary" :loading="Boolean(activeId)" @click="submitExpense">提交</el-button>
        </div>
      </el-form>
    </el-drawer>

    <el-drawer v-model="vendorSettlementDrawerVisible" title="供应商应付结算" size="460px">
      <el-form label-position="top">
        <el-form-item label="应付金额">
          <el-input-number v-model="vendorSettlementForm.payableAmount" :min="0" :precision="2" />
        </el-form-item>
        <el-form-item label="税额">
          <el-input-number v-model="vendorSettlementForm.taxAmount" :min="0" :precision="2" />
        </el-form-item>
        <el-form-item label="收款户名">
          <el-input v-model="vendorSettlementForm.payeeAccountName" />
        </el-form-item>
        <el-form-item label="收款账号">
          <el-input v-model="vendorSettlementForm.payeeAccountNo" />
        </el-form-item>
        <el-form-item label="开户行">
          <el-input v-model="vendorSettlementForm.payeeBankName" />
        </el-form-item>
        <el-form-item label="计划付款时间">
          <el-date-picker
            v-model="vendorSettlementForm.plannedPayAt"
            type="datetime"
            value-format="YYYY-MM-DDTHH:mm:ss.SSS[Z]"
            placeholder="选择计划付款时间"
          />
        </el-form-item>
        <el-form-item label="结算备注">
          <el-input v-model="vendorSettlementForm.settlementRemark" type="textarea" :rows="3" />
        </el-form-item>
        <el-form-item label="附件 URL">
          <el-input v-model="vendorSettlementForm.attachmentText" type="textarea" :rows="3" />
        </el-form-item>
        <el-form-item label="初始状态">
          <el-select v-model="vendorSettlementForm.status">
            <el-option label="待确认" value="pending" />
            <el-option label="已确认" value="confirmed" />
          </el-select>
        </el-form-item>
        <div class="drawer-actions">
          <el-button @click="vendorSettlementDrawerVisible = false">取消</el-button>
          <el-button type="primary" :loading="Boolean(activeId)" @click="submitVendorSettlement">提交</el-button>
        </div>
      </el-form>
    </el-drawer>

    <el-drawer v-model="vendorPaymentProofDrawerVisible" title="供应商付款凭证" size="460px">
      <el-form label-position="top">
        <el-form-item label="实付金额">
          <el-input-number v-model="vendorPaymentProofForm.paidAmount" :min="0" :precision="2" />
        </el-form-item>
        <el-form-item label="付款方式">
          <el-select v-model="vendorPaymentProofForm.paymentMethod">
            <el-option label="银行转账" value="bank_transfer" />
            <el-option label="微信支付" value="wechat_pay" />
            <el-option label="支付宝" value="alipay" />
            <el-option label="现金" value="cash" />
            <el-option label="其他" value="other" />
          </el-select>
        </el-form-item>
        <el-form-item label="付款流水号">
          <el-input v-model="vendorPaymentProofForm.paymentReferenceNo" />
        </el-form-item>
        <el-form-item label="付款凭证 URL">
          <el-input v-model="vendorPaymentProofForm.attachmentText" type="textarea" :rows="3" />
        </el-form-item>
        <el-form-item label="付款备注">
          <el-input v-model="vendorPaymentProofForm.paymentRemark" type="textarea" :rows="3" />
        </el-form-item>
        <div class="drawer-actions">
          <el-button @click="vendorPaymentProofDrawerVisible = false">取消</el-button>
          <el-button type="primary" :loading="Boolean(activeId)" @click="submitVendorPaymentProof">提交</el-button>
        </div>
      </el-form>
    </el-drawer>
  </div>
</template>

<script setup lang="ts">
import { onMounted, ref } from 'vue'
import {
  ElAlert,
  ElButton,
  ElDatePicker,
  ElDrawer,
  ElForm,
  ElFormItem,
  ElInput,
  ElInputNumber,
  ElMessage,
  ElOption,
  ElSelect,
  ElTabPane,
  ElTable,
  ElTableColumn,
  ElTabs
} from 'element-plus'
import {
  createAdminIncidentExpenseReview,
  createAdminIncidentResolutionLedger,
  createAdminIncidentVendorSettlement,
  exportAdminIncidentReconciliation,
  fetchAdminIncidentReports,
  fetchAdminIncidentExpenseReviews,
  fetchAdminIncidentResolutionLedgers,
  fetchAdminIncidentVendorSettlements,
  fetchAdminRenewalRequests,
  reviewAdminIncidentExpense,
  reviewAdminRenewalRequest,
  updateAdminIncidentExpenseTaxValidation,
  updateAdminIncidentResolutionStatus,
  updateAdminIncidentVendorSettlementPaymentProof,
  updateAdminIncidentVendorSettlementStatus,
  updateAdminIncidentStatus
} from '@/api/aftersale'
import type {
  AdminIncidentExpenseRecord,
  AdminIncidentRecord,
  AdminIncidentResolutionRecord,
  AdminIncidentVendorSettlementRecord,
  AdminRenewalRecord
} from '@/api/types'
import {
  buildIncidentExpenseCreatePlan,
  buildIncidentExpenseReviewPlan,
  buildIncidentExpenseTaxValidationPlan,
  buildIncidentResolutionCreatePlan,
  buildIncidentResolutionStatusPlan,
  buildIncidentReconciliationExportPlan,
  buildIncidentVendorSettlementCreatePlan,
  buildIncidentVendorSettlementPaymentProofPlan,
  buildIncidentVendorSettlementStatusPlan,
  buildIncidentWorkOrderPlan,
  buildIncidentStatusPlan,
  buildRenewalReviewPlan,
  evaluateAftersaleLoad,
  normalizeIncidentExpenseListPayload,
  normalizeIncidentListPayload,
  normalizeIncidentReconciliationExportPayload,
  normalizeIncidentResolutionListPayload,
  normalizeIncidentVendorSettlementListPayload,
  normalizeRenewalListPayload
} from '../aftersale-page-logic'

const renewals = ref<AdminRenewalRecord[]>([])
const incidents = ref<AdminIncidentRecord[]>([])
const resolutions = ref<AdminIncidentResolutionRecord[]>([])
const expenses = ref<AdminIncidentExpenseRecord[]>([])
const vendorSettlements = ref<AdminIncidentVendorSettlementRecord[]>([])
const loading = ref(false)
const exporting = ref(false)
const errorMessage = ref('')
const activeId = ref('')
const renewalPagination = ref({ current: 1, pageSize: 20, total: 0, pages: 0 })
const incidentPagination = ref({ current: 1, pageSize: 20, total: 0, pages: 0 })
const resolutionPagination = ref({ current: 1, pageSize: 20, total: 0, pages: 0 })
const expensePagination = ref({ current: 1, pageSize: 20, total: 0, pages: 0 })
const vendorSettlementPagination = ref({ current: 1, pageSize: 20, total: 0, pages: 0 })
const workOrderDrawerVisible = ref(false)
const resolutionDrawerVisible = ref(false)
const expenseDrawerVisible = ref(false)
const vendorSettlementDrawerVisible = ref(false)
const vendorPaymentProofDrawerVisible = ref(false)
const selectedIncident = ref<AdminIncidentRecord>()
const selectedResolutionIncident = ref<AdminIncidentRecord>()
const selectedExpenseIncident = ref<AdminIncidentRecord>()
const selectedVendorSettlementExpense = ref<AdminIncidentExpenseRecord>()
const selectedVendorPaymentSettlement = ref<AdminIncidentVendorSettlementRecord>()
const incidentWorkOrderForm = ref({
  status: 'processing',
  taskType: 'repair',
  vehicleStatus: 'maintenance',
  dueAt: '',
  remark: '',
  attachmentText: '',
  operationRecord: {
    recordType: 'maintenance',
    title: '',
    status: 'pending',
    cost: 0,
    mileage: undefined as number | undefined,
    handlerName: '',
    description: '',
    attachments: [] as string[]
  }
})
const resolutionForm = ref({
  responsibility: 'unknown',
  claimStatus: 'not_required',
  claimAmount: 0,
  approvedClaimAmount: 0,
  compensationType: 'none',
  compensationAmount: 0,
  deductGuaranteeAmount: 0,
  resolution: '',
  negotiationSummary: '',
  attachmentText: '',
  status: 'draft'
})
const expenseForm = ref({
  operationRecordId: '',
  expenseType: 'repair_invoice',
  vendorName: '',
  invoiceNo: '',
  amount: 0,
  taxAmount: 0,
  description: '',
  attachmentText: ''
})
const vendorSettlementForm = ref({
  payableAmount: 0,
  taxAmount: 0,
  payeeAccountName: '',
  payeeAccountNo: '',
  payeeBankName: '',
  plannedPayAt: '',
  settlementRemark: '',
  attachmentText: '',
  status: 'pending'
})
const vendorPaymentProofForm = ref({
  paidAmount: 0,
  paymentMethod: 'bank_transfer',
  paymentReferenceNo: '',
  attachmentText: '',
  paymentRemark: ''
})

function downloadCsv(csvText: string, filename: string) {
  if (!csvText) {
    ElMessage.warning('暂无可导出的对账数据')
    return
  }

  const blob = new Blob([`\uFEFF${csvText}`], { type: 'text/csv;charset=utf-8;' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.appendChild(link)
  link.click()
  document.body.removeChild(link)
  URL.revokeObjectURL(url)
}

async function handleReconciliationExport() {
  const plan = buildIncidentReconciliationExportPlan({
    loading: exporting.value,
    status: 'all',
    expenseType: 'all'
  })

  if (plan.status !== 'ready') {
    return
  }

  exporting.value = true
  errorMessage.value = ''
  try {
    const payload = await exportAdminIncidentReconciliation(plan.query)
    const normalized = normalizeIncidentReconciliationExportPayload(payload)
    const filename = `${normalized.exportBatchNo || 'aftersale-reconciliation'}.csv`
    downloadCsv(normalized.csvText, filename)
    ElMessage.success('售后对账已导出')
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '售后对账导出失败'
  } finally {
    exporting.value = false
  }
}

async function loadAll() {
  if (evaluateAftersaleLoad({ loading: loading.value }).status === 'busy') {
    return
  }

  loading.value = true
  errorMessage.value = ''
  try {
    const [renewalPayload, incidentPayload, resolutionPayload, expensePayload, vendorSettlementPayload] = await Promise.all([
      fetchAdminRenewalRequests({ page: 1, pageSize: 20 }),
      fetchAdminIncidentReports({ page: 1, pageSize: 20 }),
      fetchAdminIncidentResolutionLedgers({ page: 1, pageSize: 20 }),
      fetchAdminIncidentExpenseReviews({ page: 1, pageSize: 20 }),
      fetchAdminIncidentVendorSettlements({ page: 1, pageSize: 20 })
    ])
    const normalizedRenewals = normalizeRenewalListPayload(renewalPayload, renewalPagination.value)
    const normalizedIncidents = normalizeIncidentListPayload(incidentPayload, incidentPagination.value)
    const normalizedResolutions = normalizeIncidentResolutionListPayload(resolutionPayload, resolutionPagination.value)
    const normalizedExpenses = normalizeIncidentExpenseListPayload(expensePayload, expensePagination.value)
    const normalizedVendorSettlements = normalizeIncidentVendorSettlementListPayload(vendorSettlementPayload, vendorSettlementPagination.value)
    renewals.value = normalizedRenewals.renewals
    incidents.value = normalizedIncidents.incidents
    resolutions.value = normalizedResolutions.resolutions
    expenses.value = normalizedExpenses.expenses
    vendorSettlements.value = normalizedVendorSettlements.settlements
    renewalPagination.value = normalizedRenewals.pagination
    incidentPagination.value = normalizedIncidents.pagination
    resolutionPagination.value = normalizedResolutions.pagination
    expensePagination.value = normalizedExpenses.pagination
    vendorSettlementPagination.value = normalizedVendorSettlements.pagination
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '售后数据加载失败'
  } finally {
    loading.value = false
  }
}

function openVendorSettlementDrawer(expense: AdminIncidentExpenseRecord) {
  selectedVendorSettlementExpense.value = expense
  vendorSettlementForm.value = {
    payableAmount: expense.amount,
    taxAmount: expense.taxAmount,
    payeeAccountName: expense.vendorName,
    payeeAccountNo: '',
    payeeBankName: '',
    plannedPayAt: '',
    settlementRemark: expense.description ?? '',
    attachmentText: Array.isArray(expense.attachments) ? expense.attachments.join('\n') : '',
    status: 'pending'
  }
  vendorSettlementDrawerVisible.value = true
}

async function submitVendorSettlement() {
  const attachments = vendorSettlementForm.value.attachmentText
    .split(/\r?\n/)
    .map((item) => item.trim())
    .filter(Boolean)
  const plan = buildIncidentVendorSettlementCreatePlan({
    activeId: activeId.value,
    expense: selectedVendorSettlementExpense.value,
    form: {
      ...vendorSettlementForm.value,
      attachments
    }
  })

  if (plan.status !== 'ready') {
    ElMessage.warning(plan.status === 'invalid' || plan.status === 'not_reviewable' ? plan.message : '结算信息不完整')
    return
  }

  activeId.value = plan.expenseId
  try {
    await createAdminIncidentVendorSettlement(plan.payload)
    ElMessage.success('供应商结算台账已创建')
    vendorSettlementDrawerVisible.value = false
    await loadAll()
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '供应商结算创建失败'
  } finally {
    activeId.value = ''
  }
}

function isVendorSettlementClosed(settlement: AdminIncidentVendorSettlementRecord) {
  return settlement.status === 'paid' || settlement.status === 'cancelled'
}

function openVendorPaymentProofDrawer(settlement: AdminIncidentVendorSettlementRecord) {
  selectedVendorPaymentSettlement.value = settlement
  vendorPaymentProofForm.value = {
    paidAmount: settlement.payableAmount,
    paymentMethod: settlement.paymentMethod || 'bank_transfer',
    paymentReferenceNo: settlement.paymentReferenceNo || '',
    attachmentText: Array.isArray(settlement.paymentProofAttachments) ? settlement.paymentProofAttachments.join('\n') : '',
    paymentRemark: settlement.paymentRemark || ''
  }
  vendorPaymentProofDrawerVisible.value = true
}

async function submitVendorPaymentProof() {
  const paymentProofAttachments = vendorPaymentProofForm.value.attachmentText
    .split(/\r?\n/)
    .map((item) => item.trim())
    .filter(Boolean)
  const plan = buildIncidentVendorSettlementPaymentProofPlan({
    activeId: activeId.value,
    settlement: selectedVendorPaymentSettlement.value,
    form: {
      paidAmount: vendorPaymentProofForm.value.paidAmount,
      paymentMethod: vendorPaymentProofForm.value.paymentMethod,
      paymentReferenceNo: vendorPaymentProofForm.value.paymentReferenceNo,
      paymentProofAttachments,
      paymentRemark: vendorPaymentProofForm.value.paymentRemark
    }
  })

  if (plan.status !== 'ready') {
    ElMessage.warning('message' in plan ? plan.message : '付款凭证信息不完整')
    return
  }

  activeId.value = plan.settlementId
  try {
    await updateAdminIncidentVendorSettlementPaymentProof(plan.payload)
    ElMessage.success('供应商付款凭证已登记')
    vendorPaymentProofDrawerVisible.value = false
    await loadAll()
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '供应商付款凭证登记失败'
  } finally {
    activeId.value = ''
  }
}

async function handleVendorSettlementStatus(
  settlement: AdminIncidentVendorSettlementRecord,
  status: 'confirmed' | 'paid' | 'cancelled'
) {
  const plan = buildIncidentVendorSettlementStatusPlan({
    activeId: activeId.value,
    settlement,
    status,
    remark: `PC admin marked vendor settlement ${status}`
  })
  if (plan.status !== 'ready') {
    return
  }

  activeId.value = plan.settlementId
  try {
    await updateAdminIncidentVendorSettlementStatus(plan.payload)
    ElMessage.success('供应商结算状态已更新')
    await loadAll()
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '供应商结算状态更新失败'
  } finally {
    activeId.value = ''
  }
}

function openExpenseDrawer(incident: AdminIncidentRecord) {
  selectedExpenseIncident.value = incident
  expenseForm.value = {
    operationRecordId: typeof incident.operationRecord?.id === 'string' ? incident.operationRecord.id : '',
    expenseType: 'repair_invoice',
    vendorName: '',
    invoiceNo: '',
    amount: incident.operationRecord?.cost ?? 0,
    taxAmount: 0,
    description: incident.description,
    attachmentText: Array.isArray(incident.imageUrls) ? incident.imageUrls.filter((item) => typeof item === 'string').join('\n') : ''
  }
  expenseDrawerVisible.value = true
}

async function submitExpense() {
  const attachments = expenseForm.value.attachmentText
    .split(/\r?\n/)
    .map((item) => item.trim())
    .filter(Boolean)
  const plan = buildIncidentExpenseCreatePlan({
    activeId: activeId.value,
    incident: selectedExpenseIncident.value,
    form: {
      ...expenseForm.value,
      attachments
    }
  })

  if (plan.status !== 'ready') {
    ElMessage.warning(plan.status === 'invalid' ? plan.message : '费用凭证信息不完整')
    return
  }

  activeId.value = plan.incidentId
  try {
    await createAdminIncidentExpenseReview(plan.payload)
    ElMessage.success('费用凭证已创建')
    expenseDrawerVisible.value = false
    await loadAll()
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '费用凭证创建失败'
  } finally {
    activeId.value = ''
  }
}

async function handleExpenseReview(expense: AdminIncidentExpenseRecord, action: 'approve' | 'reject') {
  const plan = buildIncidentExpenseReviewPlan({
    activeId: activeId.value,
    expense,
    action,
    remark: action === 'approve' ? 'PC admin approved incident expense' : 'PC admin rejected incident expense'
  })
  if (plan.status !== 'ready') {
    return
  }

  activeId.value = plan.expenseId
  try {
    await reviewAdminIncidentExpense(plan.payload)
    ElMessage.success('费用凭证审核已更新')
    await loadAll()
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '费用凭证审核失败'
  } finally {
    activeId.value = ''
  }
}

async function handleExpenseTaxValidation(
  expense: AdminIncidentExpenseRecord,
  status: 'valid' | 'invalid' | 'not_applicable'
) {
  const remarks = {
    valid: 'PC admin marked tax invoice valid',
    invalid: 'PC admin marked tax invoice invalid',
    not_applicable: 'PC admin marked tax invoice not applicable'
  }
  const plan = buildIncidentExpenseTaxValidationPlan({
    activeId: activeId.value,
    expense,
    status,
    remark: remarks[status]
  })
  if (plan.status !== 'ready') {
    if (plan.status === 'invalid' || plan.status === 'not_reviewable') {
      ElMessage.warning(plan.message)
    }
    return
  }

  activeId.value = plan.expenseId
  try {
    await updateAdminIncidentExpenseTaxValidation(plan.payload)
    ElMessage.success('税票校验状态已更新')
    await loadAll()
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '税票校验状态更新失败'
  } finally {
    activeId.value = ''
  }
}

async function handleRenewal(renewal: AdminRenewalRecord, action: 'approve' | 'reject') {
  const plan = buildRenewalReviewPlan({ activeId: activeId.value, renewal, action })
  if (plan.status !== 'ready') {
    return
  }

  activeId.value = plan.renewalId
  try {
    await reviewAdminRenewalRequest({ renewalId: plan.renewalId, action: plan.action })
    ElMessage.success('续租审核已更新')
    await loadAll()
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '续租审核失败'
  } finally {
    activeId.value = ''
  }
}

async function handleIncident(
  incident: AdminIncidentRecord,
  status: 'processing' | 'resolved' | 'rejected',
  createTask: boolean
) {
  const plan = buildIncidentStatusPlan({ activeId: activeId.value, incident, status })
  if (plan.status !== 'ready') {
    return
  }

  activeId.value = plan.incidentId
  try {
    await updateAdminIncidentStatus({
      incidentId: plan.incidentId,
      status: plan.nextStatus,
      createTask,
      remark: createTask ? 'PC admin dispatched incident follow-up' : undefined
    })
    ElMessage.success('异常单状态已更新')
    await loadAll()
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '异常单处理失败'
  } finally {
    activeId.value = ''
  }
}

function getDefaultRecordType(taskType: string) {
  if (taskType === 'cleaning') {
    return 'cleaning'
  }
  if (taskType === 'inspection') {
    return 'inspection'
  }

  return 'maintenance'
}

function getDefaultVehicleStatus(taskType: string) {
  if (taskType === 'cleaning') {
    return 'cleaning'
  }
  if (taskType === 'inspection') {
    return 'locked'
  }

  return 'maintenance'
}

function openIncidentWorkOrder(incident: AdminIncidentRecord, taskType: string) {
  selectedIncident.value = incident
  incidentWorkOrderForm.value = {
    status: 'processing',
    taskType,
    vehicleStatus: getDefaultVehicleStatus(taskType),
    dueAt: '',
    remark: `${taskType} work order from ${incident.reportNo}`,
    attachmentText: Array.isArray(incident.imageUrls) ? incident.imageUrls.filter((item) => typeof item === 'string').join('\n') : '',
    operationRecord: {
      recordType: getDefaultRecordType(taskType),
      title: `${incident.reportNo} ${taskType} follow-up`,
      status: 'pending',
      cost: 0,
      mileage: undefined,
      handlerName: '',
      description: incident.description,
      attachments: []
    }
  }
  workOrderDrawerVisible.value = true
}

async function submitIncidentWorkOrder() {
  const attachments = incidentWorkOrderForm.value.attachmentText
    .split(/\r?\n/)
    .map((item) => item.trim())
    .filter(Boolean)
  const plan = buildIncidentWorkOrderPlan({
    activeId: activeId.value,
    incident: selectedIncident.value,
    form: {
      ...incidentWorkOrderForm.value,
      operationRecord: {
        ...incidentWorkOrderForm.value.operationRecord,
        attachments
      }
    }
  })

  if (plan.status !== 'ready') {
    ElMessage.warning(plan.status === 'invalid' ? plan.message : '工单信息不完整')
    return
  }

  activeId.value = plan.incidentId
  try {
    await updateAdminIncidentStatus(plan.payload)
    ElMessage.success('异常工单已创建')
    workOrderDrawerVisible.value = false
    await loadAll()
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '异常工单创建失败'
  } finally {
    activeId.value = ''
  }
}

function openResolutionDrawer(incident: AdminIncidentRecord) {
  selectedResolutionIncident.value = incident
  resolutionForm.value = {
    responsibility: 'unknown',
    claimStatus: 'not_required',
    claimAmount: 0,
    approvedClaimAmount: 0,
    compensationType: 'none',
    compensationAmount: 0,
    deductGuaranteeAmount: 0,
    resolution: '',
    negotiationSummary: '',
    attachmentText: Array.isArray(incident.imageUrls) ? incident.imageUrls.filter((item) => typeof item === 'string').join('\n') : '',
    status: 'draft'
  }
  resolutionDrawerVisible.value = true
}

async function submitResolution() {
  const attachments = resolutionForm.value.attachmentText
    .split(/\r?\n/)
    .map((item) => item.trim())
    .filter(Boolean)
  const plan = buildIncidentResolutionCreatePlan({
    activeId: activeId.value,
    incident: selectedResolutionIncident.value,
    form: {
      ...resolutionForm.value,
      attachments
    }
  })

  if (plan.status !== 'ready') {
    ElMessage.warning(plan.status === 'invalid' ? plan.message : '处理方案信息不完整')
    return
  }

  activeId.value = plan.incidentId
  try {
    await createAdminIncidentResolutionLedger(plan.payload)
    ElMessage.success('理赔/赔付台账已创建')
    resolutionDrawerVisible.value = false
    await loadAll()
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '理赔/赔付台账创建失败'
  } finally {
    activeId.value = ''
  }
}

function isResolutionClosed(resolution: AdminIncidentResolutionRecord) {
  return resolution.status === 'settled' || resolution.status === 'cancelled'
}

async function handleResolutionStatus(
  resolution: AdminIncidentResolutionRecord,
  status: 'confirmed' | 'settled' | 'cancelled'
) {
  const plan = buildIncidentResolutionStatusPlan({
    activeId: activeId.value,
    resolution,
    status,
    remark: `PC admin marked resolution ${status}`
  })
  if (plan.status !== 'ready') {
    return
  }

  activeId.value = plan.resolutionId
  try {
    await updateAdminIncidentResolutionStatus(plan.payload)
    ElMessage.success('理赔/赔付台账状态已更新')
    await loadAll()
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '理赔/赔付台账状态更新失败'
  } finally {
    activeId.value = ''
  }
}

onMounted(loadAll)
</script>

<style scoped>
.page,
.toolbar {
  display: grid;
  gap: 16px;
}

.toolbar {
  grid-template-columns: minmax(0, 1fr) auto;
  align-items: end;
}

.eyebrow {
  margin: 0 0 6px;
  color: rgba(22, 33, 47, 0.56);
  font-size: 12px;
}

.toolbar h2 {
  margin: 0;
}

.toolbar-actions {
  display: flex;
  gap: 8px;
  justify-content: flex-end;
}

.drawer-actions {
  display: flex;
  justify-content: flex-end;
  gap: 12px;
}
</style>
