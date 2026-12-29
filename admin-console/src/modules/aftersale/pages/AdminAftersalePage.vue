<template>
  <div class="page">
    <section class="toolbar">
      <div>
        <p class="eyebrow">订单售后</p>
        <h2>续租与异常单</h2>
      </div>
      <div class="toolbar-actions">
        <el-input v-model="orderIdFilter" clearable placeholder="订单 ID" @keyup.enter="loadAll" />
        <el-button :loading="exporting" :disabled="!canRunAftersaleAction('orders.aftersale.reconciliation.export')" @click="handleReconciliationExport">导出对账</el-button>
        <el-button type="primary" plain :disabled="!canRunAftersaleAction('orders.aftersale.incidents.handle')" @click="openIncidentCreateDrawer">新建异常单</el-button>
        <el-button type="primary" @click="loadAll">刷新</el-button>
      </div>
    </section>

    <el-alert v-if="errorMessage" type="error" :closable="false" :title="errorMessage" />

    <el-tabs>
      <el-tab-pane label="续租审批">
        <el-table :scrollbar-tabindex="0" v-loading="loading" :data="renewals" row-key="id" border empty-text="暂无续租申请">
          <el-table-column prop="extensionNo" label="续租单" min-width="140" />
          <el-table-column prop="orderNo" label="订单" min-width="150" />
          <el-table-column prop="requestedDays" label="天数" min-width="80" />
          <el-table-column prop="totalAmount" label="金额" min-width="100" />
          <el-table-column label="状态" min-width="130"><template #default="{ row }">{{ getAftersaleLabel('renewal', row.status) }}</template></el-table-column>
          <el-table-column label="操作" min-width="180">
            <template #default="{ row }">
              <el-button link type="primary" @click="openAftersaleDetail('renewal', row)">详情</el-button>
              <el-button link type="primary" @click="openOrderDetail(row.orderNo)">订单详情</el-button>
              <el-button link type="success" :disabled="!isRenewalReviewable(row.status) || !canRunAftersaleAction('orders.aftersale.renewals.review')" :loading="activeId === row.id" @click="handleRenewal(row, 'approve')">通过</el-button>
              <el-button link type="danger" :disabled="!isRenewalReviewable(row.status) || !canRunAftersaleAction('orders.aftersale.renewals.review')" :loading="activeId === row.id" @click="handleRenewal(row, 'reject')">驳回</el-button>
            </template>
          </el-table-column>
        </el-table>
      </el-tab-pane>

      <el-tab-pane label="异常单处理">
        <el-table :scrollbar-tabindex="0" v-loading="loading" :data="incidents" row-key="id" border empty-text="暂无异常单">
          <el-table-column prop="reportNo" label="异常单" min-width="140" />
          <el-table-column prop="orderNo" label="订单" min-width="150" />
          <el-table-column label="类型" min-width="100"><template #default="{ row }">{{ getAftersaleLabel('reportType', row.reportType) }}</template></el-table-column>
          <el-table-column label="状态" min-width="120"><template #default="{ row }">{{ getAftersaleLabel('incident', row.status) }}</template></el-table-column>
          <el-table-column prop="description" label="描述" min-width="220" />
          <el-table-column label="理赔/供应商" min-width="280">
            <template #default="{ row }">
              <span class="collaboration-summary">{{ getIncidentCollaborationSummaryText(row) }}</span>
            </template>
          </el-table-column>
          <el-table-column label="操作" min-width="240">
            <template #default="{ row }">
              <el-button link type="primary" @click="openAftersaleDetail('incident', row)">详情</el-button>
              <el-button link type="primary" @click="openOrderDetail(row.orderNo)">订单详情</el-button>
              <el-button link type="primary" :disabled="!canChangeIncidentStatus(row.status) || row.status === 'processing' || !canRunAftersaleAction('orders.aftersale.incidents.handle')" :loading="activeId === row.id" @click="handleIncident(row, 'processing', true)">派发跟进</el-button>
              <el-button link type="warning" :disabled="!canChangeIncidentStatus(row.status) || !canRunAftersaleAction('orders.aftersale.work_orders.create')" :loading="activeId === row.id" @click="openIncidentWorkOrder(row, 'repair')">维修工单</el-button>
              <el-button link type="warning" :disabled="!canChangeIncidentStatus(row.status) || !canRunAftersaleAction('orders.aftersale.work_orders.create')" :loading="activeId === row.id" @click="openIncidentWorkOrder(row, 'cleaning')">清洁工单</el-button>
              <el-button link type="warning" :disabled="!canChangeIncidentStatus(row.status) || !canRunAftersaleAction('orders.aftersale.work_orders.create')" :loading="activeId === row.id" @click="openIncidentWorkOrder(row, 'maintenance')">整备工单</el-button>
              <el-button link type="primary" :disabled="!canRunAftersaleAction('orders.aftersale.resolutions.manage')" :loading="activeId === row.id" @click="openResolutionDrawer(row)">理赔/赔付</el-button>
              <el-button link type="primary" :disabled="!canRunAftersaleAction('orders.aftersale.expenses.create')" :loading="activeId === row.id" @click="openExpenseDrawer(row)">费用凭证</el-button>
              <el-button link type="success" :disabled="!canChangeIncidentStatus(row.status) || row.status === 'resolved' || !canRunAftersaleAction('orders.aftersale.incidents.handle')" :loading="activeId === row.id" @click="handleIncident(row, 'resolved', false)">标记解决</el-button>
              <el-button link type="danger" :disabled="!canChangeIncidentStatus(row.status) || row.status === 'rejected' || !canRunAftersaleAction('orders.aftersale.incidents.handle')" :loading="activeId === row.id" @click="handleIncident(row, 'rejected', false)">驳回</el-button>
            </template>
          </el-table-column>
        </el-table>
      </el-tab-pane>

      <el-tab-pane label="理赔/赔付台账">
        <el-table :scrollbar-tabindex="0" v-loading="loading" :data="resolutions" row-key="id" border empty-text="暂无理赔/赔付台账">
          <el-table-column prop="resolutionNo" label="台账号" min-width="150" />
          <el-table-column prop="reportNo" label="异常单" min-width="140" />
          <el-table-column prop="orderNo" label="订单" min-width="150" />
          <el-table-column label="责任" min-width="110">
            <template #default="{ row }">{{ getOwnAftersaleLabel(responsibilityLabels, row.responsibility, '未识别责任') }}</template>
          </el-table-column>
          <el-table-column label="理赔状态" min-width="120">
            <template #default="{ row }">{{ getOwnAftersaleLabel(claimStatusLabels, row.claimStatus, '未知状态') }}</template>
          </el-table-column>
          <el-table-column prop="claimAmount" label="理赔金额" min-width="110" />
          <el-table-column prop="approvedClaimAmount" label="核赔金额" min-width="110" />
          <el-table-column label="赔付方式" min-width="120">
            <template #default="{ row }">{{ getOwnAftersaleLabel(compensationTypeLabels, row.compensationType, '未识别赔付方式') }}</template>
          </el-table-column>
          <el-table-column prop="compensationAmount" label="赔付金额" min-width="110" />
          <el-table-column label="拟扣保证金" min-width="180">
            <template #default="{ row }">
              {{ row.deductGuaranteeAmount }}
              <el-tag v-if="isResolutionAgreementOverdue(row)" type="warning">签署逾期，待人工确认</el-tag>
            </template>
          </el-table-column>
          <el-table-column label="渠道回调" min-width="260">
            <template #default="{ row }">
              <div class="channel-status">
                <el-tag :type="getChannelSignatureTagType(row.channelCallback?.signatureStatus)">
                  {{ getChannelSignatureText(row.channelCallback?.signatureStatus) }}
                </el-tag>
                <el-tag :type="getChannelProcessingTagType(row.channelCallback?.processingStatus)">
                  {{ getChannelProcessingText(row.channelCallback?.processingStatus) }}
                </el-tag>
                <span>{{ getChannelCallbackSummary(row.channelCallback) }}</span>
              </div>
            </template>
          </el-table-column>
          <el-table-column label="状态" min-width="110">
            <template #default="{ row }">{{ formatResolutionStatus(row) }}</template>
          </el-table-column>
          <el-table-column label="操作" min-width="180">
            <template #default="{ row }">
              <div class="resolution-row-actions">
                <el-button link type="primary" @click="openAftersaleDetail('resolution', row)">详情</el-button>
                <el-button link type="primary" @click="openOrderDetail(row.orderNo)">订单详情</el-button>
                <el-button link type="primary" :disabled="!isIncidentResolutionMutable(row.status) || row.hasIssuedTopUp || !canRunAftersaleAction('orders.aftersale.resolutions.manage')" :loading="activeId === row.id" @click="handleResolutionStatus(row, 'confirmed')">确认</el-button>
                <el-button link type="success" :disabled="!isIncidentResolutionMutable(row.status) || row.hasIssuedTopUp || !canRunAftersaleAction('orders.aftersale.resolutions.manage')" :loading="activeId === row.id" @click="handleResolutionStatus(row, 'settled')">确认执行</el-button>
                <el-button link type="warning" :disabled="!isIncidentResolutionMutable(row.status) || row.claimStatus === 'not_required' || row.claimAmount <= 0 || !canRunAftersaleAction('orders.aftersale.claim_callbacks.submit')" :loading="activeId === row.id" @click="openResolutionClaimCallbackDrawer(row)">理赔回调</el-button>
                <el-button v-if="row.status === 'settled'" link type="primary" :disabled="!canRunAftersaleAction('orders.aftersale.resolutions.manage')" @click="correctionResolutionId = row.id">更正退款</el-button>
                <el-button link type="danger" :disabled="!isIncidentResolutionMutable(row.status) || row.hasIssuedTopUp || !canRunAftersaleAction('orders.aftersale.resolutions.manage')" :loading="activeId === row.id" @click="handleResolutionStatus(row, 'cancelled')">取消</el-button>
              </div>
            </template>
          </el-table-column>
        </el-table>
      </el-tab-pane>

      <el-tab-pane label="费用凭证审核">
        <el-table :scrollbar-tabindex="0" v-loading="loading" :data="expenses" row-key="id" border empty-text="暂无费用凭证">
          <el-table-column prop="expenseNo" label="凭证号" min-width="150" />
          <el-table-column prop="reportNo" label="异常单" min-width="140" />
          <el-table-column prop="orderNo" label="订单" min-width="150" />
          <el-table-column label="类型" min-width="130"><template #default="{ row }">{{ getAftersaleLabel('expenseType', row.expenseType) }}</template></el-table-column>
          <el-table-column prop="vendorName" label="供应商" min-width="150" />
          <el-table-column prop="invoiceNo" label="发票号" min-width="140" />
          <el-table-column prop="amount" label="金额" min-width="110" />
          <el-table-column prop="taxAmount" label="税额" min-width="110" />
          <el-table-column label="状态" min-width="110"><template #default="{ row }">{{ getAftersaleLabel('expense', row.status) }}</template></el-table-column>
          <el-table-column label="税票校验" min-width="120"><template #default="{ row }">{{ getAftersaleLabel('taxValidation', row.taxValidationStatus) }}</template></el-table-column>
          <el-table-column label="操作" min-width="320">
            <template #default="{ row }">
              <el-button link type="primary" @click="openAftersaleDetail('expense', row)">详情</el-button>
              <el-button link type="primary" @click="openOrderDetail(row.orderNo)">订单详情</el-button>
              <template v-if="headquarters">
                <el-button link type="success" :disabled="row.status !== 'pending' || !canRunAftersaleAction('orders.aftersale.expenses.review')" :loading="activeId === row.id" @click="handleExpenseReview(row, 'approve')">通过</el-button>
                <el-button link type="danger" :disabled="row.status !== 'pending' || !canRunAftersaleAction('orders.aftersale.expenses.review')" :loading="activeId === row.id" @click="handleExpenseReview(row, 'reject')">驳回</el-button>
                <el-button link type="success" :disabled="row.status !== 'approved' || !row.invoiceNo || !canRunAftersaleAction('orders.aftersale.tax_invoices.validate')" :loading="activeId === row.id" @click="handleExpenseTaxValidation(row, 'valid')">税票有效</el-button>
                <el-button link type="warning" :disabled="row.status !== 'approved' || !canRunAftersaleAction('orders.aftersale.tax_invoices.validate')" :loading="activeId === row.id" @click="handleExpenseTaxValidation(row, 'invalid')">税票异常</el-button>
                <el-button link type="info" :disabled="row.status !== 'approved' || !canRunAftersaleAction('orders.aftersale.tax_invoices.validate')" :loading="activeId === row.id" @click="handleExpenseTaxValidation(row, 'not_applicable')">无需税票</el-button>
                <el-button link type="primary" :disabled="row.status !== 'approved' || !canRunAftersaleAction('orders.aftersale.vendor_settlements.create')" :loading="activeId === row.id" @click="openVendorSettlementDrawer(row)">生成结算</el-button>
              </template>
            </template>
          </el-table-column>
        </el-table>
      </el-tab-pane>

      <el-tab-pane label="供应商结算台账">
        <el-table :scrollbar-tabindex="0" v-loading="loading" :data="vendorSettlements" row-key="id" border empty-text="暂无供应商结算台账">
          <el-table-column prop="settlementNo" label="结算单" min-width="150" />
          <el-table-column prop="expenseNo" label="凭证号" min-width="150" />
          <el-table-column prop="orderNo" label="订单" min-width="150" />
          <el-table-column prop="vendorName" label="供应商" min-width="150" />
          <el-table-column prop="invoiceNo" label="发票号" min-width="140" />
          <el-table-column prop="payableAmount" label="应付金额" min-width="110" />
          <el-table-column prop="taxAmount" label="税额" min-width="110" />
          <el-table-column prop="plannedPayAt" label="计划付款" min-width="180" />
          <el-table-column label="状态" min-width="110">
            <template #default="{ row }">{{ vendorSettlementStatusLabels.get(row.status) ?? '未知状态' }}</template>
          </el-table-column>
          <el-table-column prop="paidAmount" label="实付金额" min-width="110" />
          <el-table-column label="付款方式" min-width="120"><template #default="{ row }">{{ getAftersaleLabel('paymentMethod', row.paymentMethod) }}</template></el-table-column>
          <el-table-column prop="paymentReferenceNo" label="付款流水" min-width="160" />
          <el-table-column prop="paidAt" label="付款时间" min-width="180" />
          <el-table-column label="渠道状态" min-width="300">
            <template #default="{ row }">
              <div class="channel-status">
                <el-tag :type="getChannelSignatureTagType(row.channelCallback?.signatureStatus)">
                  {{ getChannelSignatureText(row.channelCallback?.signatureStatus) }}
                </el-tag>
                <el-tag :type="getChannelProcessingTagType(row.channelCallback?.processingStatus)">
                  {{ getChannelProcessingText(row.channelCallback?.processingStatus) }}
                </el-tag>
                <span>{{ getChannelCallbackSummary(row.channelCallback) }}</span>
              </div>
            </template>
          </el-table-column>
          <el-table-column label="操作" min-width="340">
            <template #default="{ row }">
              <el-button link type="primary" @click="openAftersaleDetail('vendor_settlement', row)">详情</el-button>
              <el-button link type="primary" @click="openOrderDetail(row.orderNo)">订单详情</el-button>
              <template v-if="headquarters">
                <el-button link type="primary" :disabled="row.status !== 'pending' || !canRunAftersaleAction('orders.aftersale.vendor_settlements.manage')" :loading="activeId === row.id" @click="handleVendorSettlementStatus(row, 'confirmed')">确认</el-button>
                <el-button link type="success" :disabled="row.status !== 'confirmed' || !canRunAftersaleAction('orders.aftersale.vendor_payments.proof')" :loading="activeId === row.id" @click="openVendorPaymentProofDrawer(row)">登记付款</el-button>
                <el-button link type="warning" :disabled="row.status !== 'confirmed' || !canRunAftersaleAction('orders.aftersale.vendor_payments.callback')" :loading="activeId === row.id" @click="openVendorPaymentCallbackDrawer(row)">渠道回调</el-button>
                <el-button link type="danger" :disabled="!canRetryChannelCallback(row) || !canRunAftersaleAction('orders.aftersale.vendor_payments.callback')" :loading="activeId === row.channelCallback?.jobId" @click="retryVendorPaymentChannelCallback(row)">失败重试</el-button>
                <el-button link type="danger" :disabled="!canChangeIncidentVendorSettlementStatus(row.status) || !canRunAftersaleAction('orders.aftersale.vendor_settlements.manage')" :loading="activeId === row.id" @click="handleVendorSettlementStatus(row, 'cancelled')">取消</el-button>
              </template>
            </template>
          </el-table-column>
        </el-table>
      </el-tab-pane>
    </el-tabs>

    <RentalIncidentCorrectionDrawer :resolution-id="correctionResolutionId" :can-review="canRunAftersaleAction('finance.refunds.review')" @close="correctionResolutionId = undefined" />
    <el-drawer class="aftersale-drawer" v-model="aftersaleDetailDrawerVisible" :title="aftersaleDetailTitle" size="min(100%, 560px)">
      <div v-if="selectedAftersaleDetail" class="detail-stack">
        <div class="detail-actions">
          <el-button type="primary" plain :disabled="!selectedAftersaleOrderNo" @click="openSelectedAftersaleOrderDetail">
            进入订单详情
          </el-button>
        </div>

        <el-descriptions :column="1" border>
          <el-descriptions-item
            v-for="item in selectedAftersaleDetailRows"
            :key="item.label"
            :label="item.label"
          >
            {{ item.value }}
          </el-descriptions-item>
        </el-descriptions>

        <div v-if="selectedAftersaleDetailDescription" class="detail-block">
          <h3>情况说明</h3>
          <p>{{ selectedAftersaleDetailDescription }}</p>
        </div>

        <div v-if="selectedAftersaleDetailAttachments.length" class="detail-block">
          <h3>附件资产</h3>
          <div class="attachment-list">
            <button
              v-for="assetId in selectedAftersaleDetailAttachments"
              :key="assetId"
              type="button"
              class="attachment-link"
              @click="previewAftersaleAsset(assetId)"
            >
              预览媒体资产 {{ assetId }}
            </button>
          </div>
        </div>
      </div>
    </el-drawer>

    <el-drawer class="aftersale-drawer" v-model="incidentCreateDrawerVisible" title="新建异常单" size="min(100%, 420px)">
      <el-form label-position="top">
        <el-form-item label="订单号或订单 ID">
          <el-input v-model="incidentCreateForm.orderIdOrOrderNo" placeholder="输入订单号或订单 ID" />
        </el-form-item>
        <el-form-item label="异常类型">
          <el-select v-model="incidentCreateForm.reportType">
            <el-option label="事故" value="accident" />
            <el-option label="故障" value="breakdown" />
            <el-option label="救援" value="rescue" />
            <el-option label="违章" value="violation" />
            <el-option label="争议" value="dispute" />
          </el-select>
        </el-form-item>
        <el-form-item label="情况描述">
          <el-input v-model="incidentCreateForm.description" type="textarea" :rows="3" />
        </el-form-item>
        <el-form-item label="联系电话">
          <el-input v-model="incidentCreateForm.contactPhone" />
        </el-form-item>
        <el-form-item label="发生位置">
          <el-input v-model="incidentCreateForm.locationAddress" />
        </el-form-item>
        <el-form-item label="异常现场附件">
          <AftersaleAssetUploader
            :key="incidentCreateUploadKey"
            v-model="incidentCreateForm.imageAssetIds"
            :defer-upload="true"
            label="选择现场图片或视频"
            @deferred-files-change="incidentCreateFiles = $event"
          />
        </el-form-item>
        <div class="drawer-actions">
          <el-button @click="incidentCreateDrawerVisible = false">取消</el-button>
          <el-button type="primary" :loading="Boolean(activeId)" @click="submitIncidentCreate">提交异常单</el-button>
        </div>
      </el-form>
    </el-drawer>

    <el-drawer class="aftersale-drawer" v-model="workOrderDrawerVisible" title="异常工单处理" size="min(100%, 420px)">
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
        <el-form-item label="工单附件">
          <AftersaleAssetUploader
            v-model="incidentWorkOrderForm.assetIds"
            :upload="uploadIncidentWorkOrderAsset"
            label="上传工单附件"
          />
        </el-form-item>
        <div class="drawer-actions">
          <el-button @click="workOrderDrawerVisible = false">取消</el-button>
          <el-button type="primary" :loading="Boolean(activeId)" @click="submitIncidentWorkOrder">提交</el-button>
        </div>
      </el-form>
    </el-drawer>

    <el-drawer class="aftersale-drawer" v-model="resolutionDrawerVisible" title="理赔/赔付处理方案" size="min(100%, 460px)">
      <el-form label-position="top">
        <el-form-item label="责任判断">
          <el-select v-model="resolutionForm.responsibility">
            <el-option v-for="(label, value) in responsibilityLabels" :key="value" :label="label" :value="value" />
          </el-select>
        </el-form-item>
        <el-form-item label="理赔状态">
          <el-select v-model="resolutionForm.claimStatus">
            <el-option v-for="(label, value) in claimStatusLabels" :key="value" :label="label" :value="value" />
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
            <el-option v-for="(label, value) in compensationTypeLabels" :key="value" :label="label" :value="value" />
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
        <el-form-item label="理赔/赔付附件">
          <AftersaleAssetUploader
            v-model="resolutionForm.assetIds"
            :upload="uploadResolutionAsset"
            label="上传理赔附件"
          />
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

    <el-drawer class="aftersale-drawer" v-model="expenseDrawerVisible" title="费用凭证" size="min(100%, 460px)">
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
        <el-form-item label="费用凭证附件">
          <AftersaleAssetUploader
            :key="expenseUploadKey"
            v-model="expenseForm.assetIds"
            :upload="uploadExpenseAsset"
            :pdf-only="true"
            :defer-upload="true"
            label="上传费用凭证 PDF"
            @deferred-files-change="expenseFiles = $event"
          />
        </el-form-item>
        <div class="drawer-actions">
          <el-button @click="expenseDrawerVisible = false">取消</el-button>
          <el-button type="primary" :loading="Boolean(activeId)" @click="submitExpense">提交</el-button>
        </div>
      </el-form>
    </el-drawer>

    <el-drawer class="aftersale-drawer" v-model="vendorSettlementDrawerVisible" title="供应商应付结算" size="min(100%, 460px)">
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
        <el-form-item label="结算附件">
          <AftersaleAssetUploader
            v-model="vendorSettlementForm.assetIds"
            :upload="uploadVendorSettlementAsset"
            label="上传结算附件"
          />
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

    <el-drawer class="aftersale-drawer" v-model="vendorPaymentProofDrawerVisible" title="供应商付款凭证" size="min(100%, 460px)">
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
        <el-form-item label="付款凭证">
          <AftersaleAssetUploader
            v-model="vendorPaymentProofForm.paymentProofAssetIds"
            :upload="uploadVendorPaymentProofAsset"
            accept="image/jpeg,image/png,image/webp,application/pdf"
            label="上传付款凭证"
          />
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

    <el-drawer class="aftersale-drawer" v-model="resolutionClaimCallbackDrawerVisible" title="保险理赔回调" size="min(100%, 460px)">
      <el-form label-position="top">
        <el-form-item label="回调渠道">
          <el-input v-model="resolutionClaimCallbackForm.channel" />
        </el-form-item>
        <el-form-item label="渠道流水号">
          <el-input v-model="resolutionClaimCallbackForm.channelTransactionNo" />
        </el-form-item>
        <el-form-item label="保险公司理赔号">
          <el-input v-model="resolutionClaimCallbackForm.providerClaimNo" />
        </el-form-item>
        <el-form-item label="回调理赔状态">
          <el-select v-model="resolutionClaimCallbackForm.claimStatus">
            <el-option label="已提交" value="submitted" />
            <el-option label="已核赔" value="approved" />
            <el-option label="已拒赔" value="rejected" />
            <el-option label="已结算" value="settled" />
          </el-select>
        </el-form-item>
        <el-form-item label="核赔金额">
          <el-input-number v-model="resolutionClaimCallbackForm.approvedClaimAmount" :min="0" :precision="2" />
        </el-form-item>
        <el-form-item label="回调备注">
          <el-input v-model="resolutionClaimCallbackForm.remark" type="textarea" :rows="3" />
        </el-form-item>
        <el-form-item label="验签时间戳">
          <el-input v-model="resolutionClaimCallbackForm.timestamp" />
        </el-form-item>
        <el-form-item label="验签随机串">
          <el-input v-model="resolutionClaimCallbackForm.nonce" />
        </el-form-item>
        <el-form-item label="渠道签名">
          <el-input v-model="resolutionClaimCallbackForm.signature" type="textarea" :rows="2" />
        </el-form-item>
        <el-form-item label="原始回调 JSON">
          <el-input v-model="resolutionClaimCallbackForm.callbackPayloadText" type="textarea" :rows="4" />
        </el-form-item>
        <div class="drawer-actions">
          <el-button @click="resolutionClaimCallbackDrawerVisible = false">取消</el-button>
          <el-button type="primary" :loading="Boolean(activeId)" @click="submitResolutionClaimCallback">提交回调</el-button>
        </div>
      </el-form>
    </el-drawer>

    <el-drawer class="aftersale-drawer" v-model="vendorPaymentCallbackDrawerVisible" title="供应商付款渠道回调" size="min(100%, 460px)">
      <el-form label-position="top">
        <el-form-item label="实付金额">
          <el-input-number v-model="vendorPaymentCallbackForm.paidAmount" :min="0" :precision="2" />
        </el-form-item>
        <el-form-item label="付款方式">
          <el-select v-model="vendorPaymentCallbackForm.paymentMethod">
            <el-option label="银行转账" value="bank_transfer" />
            <el-option label="微信支付" value="wechat_pay" />
            <el-option label="支付宝" value="alipay" />
            <el-option label="现金" value="cash" />
            <el-option label="其他" value="other" />
          </el-select>
        </el-form-item>
        <el-form-item label="付款流水号">
          <el-input v-model="vendorPaymentCallbackForm.paymentReferenceNo" />
        </el-form-item>
        <el-form-item label="付款凭证">
          <AftersaleAssetUploader
            v-model="vendorPaymentCallbackForm.paymentProofAssetIds"
            :upload="uploadVendorPaymentCallbackAsset"
            accept="image/jpeg,image/png,image/webp,application/pdf"
            label="上传回调付款凭证"
          />
        </el-form-item>
        <el-form-item label="付款备注">
          <el-input v-model="vendorPaymentCallbackForm.paymentRemark" type="textarea" :rows="3" />
        </el-form-item>
        <el-form-item label="回调渠道">
          <el-input v-model="vendorPaymentCallbackForm.channel" />
        </el-form-item>
        <el-form-item label="渠道流水号">
          <el-input v-model="vendorPaymentCallbackForm.channelTransactionNo" />
        </el-form-item>
        <el-form-item label="验签时间戳">
          <el-input v-model="vendorPaymentCallbackForm.timestamp" />
        </el-form-item>
        <el-form-item label="验签随机串">
          <el-input v-model="vendorPaymentCallbackForm.nonce" />
        </el-form-item>
        <el-form-item label="渠道签名">
          <el-input v-model="vendorPaymentCallbackForm.signature" type="textarea" :rows="2" />
        </el-form-item>
        <el-form-item label="原始回调 JSON">
          <el-input v-model="vendorPaymentCallbackForm.callbackPayloadText" type="textarea" :rows="4" />
        </el-form-item>
        <div class="drawer-actions">
          <el-button @click="vendorPaymentCallbackDrawerVisible = false">取消</el-button>
          <el-button type="primary" :loading="Boolean(activeId)" @click="submitVendorPaymentCallback">提交回调</el-button>
        </div>
      </el-form>
    </el-drawer>
  </div>
</template>

<script setup lang="ts">
import { getAftersaleLabel } from '../aftersale-labels'
import RentalIncidentCorrectionDrawer from './RentalIncidentCorrectionDrawer.vue'
import { computed, onMounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import {
  ElAlert,
  ElButton,
  ElDatePicker,
  ElDescriptions,
  ElDescriptionsItem,
  ElDrawer,
  ElForm,
  ElFormItem,
  ElInput,
  ElInputNumber,
  ElMessage,
  ElMessageBox,
  ElOption,
  ElSelect,
  ElTabPane,
  ElTable,
  ElTableColumn,
  ElTabs,
  ElTag
} from 'element-plus'
import {
  createAdminIncidentReport,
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
  retryAdminIncidentVendorPaymentCallback,
  submitAdminIncidentResolutionClaimCallback,
  submitAdminIncidentVendorSettlementPaymentCallback,
  updateAdminIncidentExpenseTaxValidation,
  updateAdminIncidentResolutionStatus,
  updateAdminIncidentVendorSettlementPaymentProof,
  updateAdminIncidentVendorSettlementStatus,
  updateAdminIncidentStatus,
  uploadAdminIncidentAsset,
  uploadAdminIncidentExpenseAsset,
  uploadAdminIncidentVendorSettlementAsset,
  bindAdminIncidentAssets,
  readAdminAftersaleAsset
} from '@/api/aftersale'
import AftersaleAssetUploader from '../components/AftersaleAssetUploader.vue'
import type { AdminIncidentExpenseRecord, AdminIncidentRecord, AdminIncidentResolutionRecord, AdminIncidentVendorSettlementRecord, AdminRenewalRecord } from '@/api/types/aftersale'
import type { AdminChannelCallbackStatus } from '@/api/types/shared'
import { fetchWorkspace } from '@/api/auth'
import { useAuthStore } from '@/stores/auth'
import {
  buildIncidentCreatePlan,
  buildIncidentExpenseCreatePlan,
  buildIncidentExpenseReviewPlan,
  buildIncidentExpenseTaxValidationPlan,
  buildIncidentResolutionClaimCallbackPlan,
  buildIncidentResolutionCreatePlan,
  buildIncidentResolutionStatusPlan,
  isIncidentResolutionMutable,
  buildIncidentReconciliationExportPlan,
  buildIncidentVendorSettlementCreatePlan,
  buildIncidentVendorSettlementPaymentCallbackPlan,
  buildIncidentVendorSettlementPaymentProofPlan,
  buildIncidentVendorSettlementStatusPlan,
  canChangeIncidentVendorSettlementStatus,
  buildIncidentWorkOrderDraft,
  buildIncidentWorkOrderPlan,
  buildIncidentStatusPlan,
  canChangeIncidentStatus,
  buildAftersaleDetailTitle,
  buildRenewalReviewPlan,
  isRenewalReviewable,
  evaluateAftersaleLoad,
  getAftersaleDetailOrderNo,
  getIncidentCollaborationSummaryText,
  normalizeIncidentExpenseListPayload,
  normalizeIncidentListPayload,
  normalizeIncidentReconciliationExportPayload,
  normalizeIncidentResolutionListPayload,
  normalizeIncidentVendorSettlementListPayload,
  normalizeRenewalListPayload,
  isResolutionAgreementOverdue,
  type AftersaleDetailKind,
  type AftersaleDetailRecord
} from '../aftersale-page-logic'

const renewals = ref<AdminRenewalRecord[]>([])
const orderIdFilter = ref('')
const route = useRoute()
const router = useRouter()
const authStore = useAuthStore()
const headquarters = ref(false)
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
const incidentCreateDrawerVisible = ref(false)
const workOrderDrawerVisible = ref(false)
const resolutionDrawerVisible = ref(false)
const correctionResolutionId = ref<string>()
const expenseDrawerVisible = ref(false)
const vendorSettlementDrawerVisible = ref(false)
const vendorPaymentProofDrawerVisible = ref(false)
const resolutionClaimCallbackDrawerVisible = ref(false)
const vendorPaymentCallbackDrawerVisible = ref(false)
const aftersaleDetailDrawerVisible = ref(false)
const selectedAftersaleDetail = ref<{ kind: AftersaleDetailKind; record: AftersaleDetailRecord }>()
const selectedIncident = ref<AdminIncidentRecord>()
const selectedResolutionIncident = ref<AdminIncidentRecord>()
const selectedResolutionClaimCallback = ref<AdminIncidentResolutionRecord>()
const selectedExpenseIncident = ref<AdminIncidentRecord>()
const selectedVendorSettlementExpense = ref<AdminIncidentExpenseRecord>()
const selectedVendorPaymentSettlement = ref<AdminIncidentVendorSettlementRecord>()
const selectedVendorPaymentCallbackSettlement = ref<AdminIncidentVendorSettlementRecord>()
const incidentCreateFiles = ref<File[]>([])
const incidentCreateUploadKey = ref(0)
const expenseFiles = ref<File[]>([])
const expenseUploadKey = ref(0)
const incidentCreateForm = ref({
  orderIdOrOrderNo: '',
  reportType: 'rescue',
  description: '',
  contactPhone: '',
  locationAddress: '',
  imageAssetIds: [] as string[]
})
const incidentWorkOrderForm = ref({
  status: 'processing',
  taskType: 'repair',
  vehicleStatus: 'maintenance',
  dueAt: '',
  remark: '',
  assetIds: [] as string[],
  assetIdText: '',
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
const vendorSettlementStatusLabels = new Map([
  ['pending', '待确认'],
  ['confirmed', '已确认'],
  ['paid', '已付款'],
  ['cancelled', '已取消']
])

function getOwnAftersaleLabel(labels: Record<string, string>, code: string, fallback: string) {
  return Object.hasOwn(labels, code) ? labels[code] ?? fallback : fallback
}

const responsibilityLabels: Record<string, string> = {
  customer: '客户责任', platform: '平台责任', vehicle_owner: '车主责任',
  third_party: '第三方责任', shared: '共同责任', unknown: '待确认'
}
const compensationTypeLabels: Record<string, string> = {
  none: '无', refund: '退款', coupon: '优惠券', wallet_credit: '钱包补偿', offline: '线下处理'
}
const resolutionStatusLabels: Record<string, string> = {
  draft: '草稿', confirmed: '已确认', settled: '已结清', cancelled: '已取消'
}
function formatResolutionStatus(resolution: AdminIncidentResolutionRecord) {
  if (resolution.status === 'confirmed' && resolution.hasIssuedTopUp) return '待补款'
  return getOwnAftersaleLabel(resolutionStatusLabels, resolution.status, '未知状态')
}
const claimStatusLabels: Record<string, string> = {
  not_required: '无需理赔',
  pending: '待提交',
  submitted: '已提交',
  approved: '已核赔',
  rejected: '已拒赔',
  settled: '已结清'
}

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
  assetIds: [] as string[],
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
  assetIds: [] as string[]
})
const vendorSettlementForm = ref({
  payableAmount: 0,
  taxAmount: 0,
  payeeAccountName: '',
  payeeAccountNo: '',
  payeeBankName: '',
  plannedPayAt: '',
  settlementRemark: '',
  assetIds: [] as string[],
  status: 'pending'
})
const vendorPaymentProofForm = ref({
  paidAmount: 0,
  paymentMethod: 'bank_transfer',
  paymentReferenceNo: '',
  paymentProofAssetIds: [] as string[],
  paymentRemark: ''
})
const resolutionClaimCallbackForm = ref({
  channel: 'insurance_channel',
  channelTransactionNo: '',
  providerClaimNo: '',
  claimStatus: 'approved',
  approvedClaimAmount: 0,
  remark: '',
  timestamp: '',
  nonce: '',
  signature: '',
  callbackPayloadText: ''
})
const vendorPaymentCallbackForm = ref({
  paidAmount: 0,
  paymentMethod: 'bank_transfer',
  paymentReferenceNo: '',
  paymentProofAssetIds: [] as string[],
  paymentRemark: '',
  channel: 'bank_channel',
  channelTransactionNo: '',
  timestamp: '',
  nonce: '',
  signature: '',
  callbackPayloadText: ''
})

function parseCallbackPayload(text: string) {
  const normalized = text.trim()
  if (!normalized) {
    return undefined
  }

  try {
    const parsed = JSON.parse(normalized)
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed as Record<string, unknown> : undefined
  } catch {
    return undefined
  }
}

function canRunAftersaleAction(actionCode: string) {
  return authStore.hasPermission(actionCode)
}

function getAftersalePlanWarning(plan: { status: string; message?: string }, fallback?: string) {
  return plan.status === 'forbidden' && plan.message ? plan.message : fallback ?? '当前操作不可用'
}

const aftersaleDetailTitle = computed(() =>
  selectedAftersaleDetail.value
    ? buildAftersaleDetailTitle(selectedAftersaleDetail.value.kind, selectedAftersaleDetail.value.record)
    : '售后详情'
)
const selectedAftersaleOrderNo = computed(() =>
  selectedAftersaleDetail.value ? getAftersaleDetailOrderNo(selectedAftersaleDetail.value.record) : ''
)
const selectedAftersaleDetailRows = computed(() =>
  selectedAftersaleDetail.value
    ? buildAftersaleDetailRows(selectedAftersaleDetail.value.kind, selectedAftersaleDetail.value.record)
    : []
)
const selectedAftersaleDetailDescription = computed(() =>
  selectedAftersaleDetail.value ? getAftersaleDetailDescription(selectedAftersaleDetail.value.record) : ''
)
const selectedAftersaleDetailAttachments = computed(() =>
  selectedAftersaleDetail.value ? getAftersaleDetailAttachments(selectedAftersaleDetail.value.record) : []
)

function formatDetailValue(value: unknown) {
  if (value === null || value === undefined || value === '') {
    return '--'
  }

  return String(value)
}

function formatDetailAmount(value: unknown) {
  return typeof value === 'number' && Number.isFinite(value) ? `¥${value.toFixed(2)}` : '--'
}

function formatDetailTime(value: unknown) {
  return typeof value === 'string' && value.trim()
    ? value.trim().replace('T', ' ').replace('Z', '').slice(0, 16)
    : '--'
}

function formatLooseName(value: unknown, keys: string[]) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return '--'
  }

  const source = value as Record<string, unknown>
  const parts = keys
    .map((key) => source[key])
    .filter((item): item is string | number => typeof item === 'string' || typeof item === 'number')
    .map((item) => String(item).trim())
    .filter(Boolean)

  return parts.length ? parts.join(' / ') : '--'
}

function buildAftersaleDetailRows(kind: AftersaleDetailKind, record: AftersaleDetailRecord) {
  const commonRows = [
    { label: '订单号', value: formatDetailValue(getAftersaleDetailOrderNo(record)) },
    { label: '当前状态', value: getAftersaleLabel(kind, record.status) },
    { label: '创建时间', value: formatDetailTime(record.createdAt) },
    { label: '更新时间', value: formatDetailTime(record.updatedAt) }
  ]

  if (kind === 'renewal') {
    const renewal = record as AdminRenewalRecord
    return [
      { label: '续租单号', value: formatDetailValue(renewal.extensionNo) },
      ...commonRows,
      { label: '续租天数', value: formatDetailValue(renewal.requestedDays) },
      { label: '日租金', value: formatDetailAmount(renewal.dailyPrice) },
      { label: '续租金额', value: formatDetailAmount(renewal.totalAmount) },
      { label: '原还车时间', value: formatDetailTime(renewal.originalReturnTime) },
      { label: '新还车时间', value: formatDetailTime(renewal.newReturnTime) },
      { label: '客户', value: formatLooseName(renewal.customer, ['name', 'nickname', 'phone']) },
      { label: '车辆', value: formatLooseName(renewal.vehicle, ['name', 'licensePlate', 'model']) },
      { label: '取车门店', value: formatDetailValue(renewal.pickupStore) },
      { label: '还车门店', value: formatDetailValue(renewal.returnStore) }
    ]
  }

  if (kind === 'incident') {
    const incident = record as AdminIncidentRecord
    return [
      { label: '异常单号', value: formatDetailValue(incident.reportNo) },
      ...commonRows,
      { label: '异常类型', value: getAftersaleLabel('reportType', incident.reportType) },
      { label: '联系电话', value: formatDetailValue(incident.contactPhone) },
      { label: '位置', value: formatLooseName(incident.location, ['address', 'latitude', 'longitude']) },
      { label: '客户', value: formatLooseName(incident.customer, ['name', 'nickname', 'phone']) },
      { label: '车辆', value: formatLooseName(incident.vehicle, ['name', 'licensePlate', 'model']) },
      { label: '协同进度', value: getIncidentCollaborationSummaryText(incident) }
    ]
  }

  if (kind === 'resolution') {
    const resolution = record as AdminIncidentResolutionRecord
    return [
      { label: '台账号', value: formatDetailValue(resolution.resolutionNo) },
      { label: '异常单号', value: formatDetailValue(resolution.reportNo) },
      ...commonRows,
      { label: '责任归属', value: getOwnAftersaleLabel(responsibilityLabels, resolution.responsibility, '未识别责任') },
      { label: '理赔状态', value: getOwnAftersaleLabel(claimStatusLabels, resolution.claimStatus, '未知状态') },
      { label: '理赔金额', value: formatDetailAmount(resolution.claimAmount) },
      { label: '核赔金额', value: formatDetailAmount(resolution.approvedClaimAmount) },
      { label: '赔付方式', value: getOwnAftersaleLabel(compensationTypeLabels, resolution.compensationType, '未识别赔付方式') },
      { label: '赔付金额', value: formatDetailAmount(resolution.compensationAmount) },
      { label: '扣保证金', value: formatDetailAmount(resolution.deductGuaranteeAmount) },
      { label: '结算状态', value: formatResolutionStatus(resolution) },
      { label: '结清时间', value: formatDetailTime(resolution.settledAt) }
    ]
  }

  if (kind === 'expense') {
    const expense = record as AdminIncidentExpenseRecord
    return [
      { label: '凭证号', value: formatDetailValue(expense.expenseNo) },
      { label: '异常单号', value: formatDetailValue(expense.reportNo) },
      ...commonRows,
      { label: '费用类型', value: getAftersaleLabel('expenseType', expense.expenseType) },
      { label: '供应商', value: formatDetailValue(expense.vendorName) },
      { label: '发票号', value: formatDetailValue(expense.invoiceNo) },
      { label: '费用金额', value: formatDetailAmount(expense.amount) },
      { label: '税额', value: formatDetailAmount(expense.taxAmount) },
      { label: '税票校验', value: getAftersaleLabel('taxValidation', expense.taxValidationStatus) },
      { label: '审核备注', value: formatDetailValue(expense.reviewRemark) }
    ]
  }

  const settlement = record as AdminIncidentVendorSettlementRecord
  return [
    { label: '结算单号', value: formatDetailValue(settlement.settlementNo) },
    { label: '凭证号', value: formatDetailValue(settlement.expenseNo) },
    { label: '异常单号', value: formatDetailValue(settlement.reportNo) },
    ...commonRows,
    { label: '供应商', value: formatDetailValue(settlement.vendorName) },
    { label: '应付金额', value: formatDetailAmount(settlement.payableAmount) },
    { label: '实付金额', value: formatDetailAmount(settlement.paidAmount) },
    { label: '付款方式', value: getAftersaleLabel('paymentMethod', settlement.paymentMethod) },
    { label: '付款流水', value: formatDetailValue(settlement.paymentReferenceNo) },
    { label: '付款时间', value: formatDetailTime(settlement.paidAt) },
    { label: '计划付款', value: formatDetailTime(settlement.plannedPayAt) },
    { label: '收款账户', value: [settlement.payeeAccountName, settlement.payeeBankName, settlement.payeeAccountNo].filter(Boolean).join(' / ') || '--' }
  ]
}

function getAftersaleDetailDescription(record: AftersaleDetailRecord) {
  const source = record as unknown as Record<string, unknown>
  const value = source.description || source.resolution || source.negotiationSummary || source.settlementRemark || source.paymentRemark
  return typeof value === 'string' ? value.trim() : ''
}

function getAftersaleDetailAttachments(record: AftersaleDetailRecord) {
  const source = record as unknown as Record<string, unknown>
  return ['imageAssetIds', 'assetIds', 'taxValidationAssetIds', 'paymentProofAssetIds']
    .flatMap((key) => source[key])
    .filter((item): item is string[] => Array.isArray(item))
    .flat()
    .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
    .map((item) => item.trim())
}

function openAftersaleDetail(kind: AftersaleDetailKind, record: AftersaleDetailRecord) {
  selectedAftersaleDetail.value = { kind, record }
  aftersaleDetailDrawerVisible.value = true
}

function openOrderDetail(orderNo?: string | null) {
  const normalized = typeof orderNo === 'string' ? orderNo.trim() : ''
  if (!normalized) {
    ElMessage.warning('缺少订单号，无法进入订单详情')
    return
  }

  return router.push({
    name: 'order-detail',
    params: {
      orderIdOrOrderNo: normalized
    }
  })
}

function openSelectedAftersaleOrderDetail() {
  return openOrderDetail(selectedAftersaleOrderNo.value)
}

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

function getFocusedIncidentId() {
  const value = route.query.incidentId
  return typeof value === 'string' ? value.trim() : ''
}

function uploadIncidentAssetFor(incidentId: string | undefined, file: File, purpose: 'evidence' | 'attachment' = 'attachment') {
  if (!incidentId) {
    return Promise.reject(new Error('缺少异常单 ID，无法上传售后附件'))
  }
  return uploadAdminIncidentAsset(incidentId, file, purpose)
}

function uploadIncidentWorkOrderAsset(file: File) {
  return uploadIncidentAssetFor(selectedIncident.value?.id, file, 'attachment')
}

function uploadResolutionAsset(file: File) {
  return uploadIncidentAssetFor(selectedResolutionIncident.value?.id, file, 'attachment')
}

function uploadExpenseAsset(file: File) {
  return selectedExpenseIncident.value
    ? uploadAdminIncidentExpenseAsset(selectedExpenseIncident.value.id, file, 'invoice')
    : Promise.reject(new Error('缺少异常单 ID，无法上传费用凭证'))
}

function uploadVendorSettlementAsset(file: File) {
  if (!headquarters.value) return Promise.reject(new Error('请切换至总部工作区'))
  return uploadIncidentAssetFor(selectedVendorSettlementExpense.value?.incidentId, file, 'attachment')
}

function uploadVendorPaymentProofAsset(file: File) {
  if (!headquarters.value) return Promise.reject(new Error('请切换至总部工作区'))
  return selectedVendorPaymentSettlement.value
    ? uploadAdminIncidentVendorSettlementAsset(selectedVendorPaymentSettlement.value.id, file, 'transfer-proof')
    : Promise.reject(new Error('缺少供应商结算单 ID，无法上传付款凭证'))
}

function uploadVendorPaymentCallbackAsset(file: File) {
  if (!headquarters.value) return Promise.reject(new Error('请切换至总部工作区'))
  return selectedVendorPaymentCallbackSettlement.value
    ? uploadAdminIncidentVendorSettlementAsset(selectedVendorPaymentCallbackSettlement.value.id, file, 'transfer-proof')
    : Promise.reject(new Error('缺少供应商结算单 ID，无法上传付款凭证'))
}

async function previewAftersaleAsset(assetId: string) {
  try {
    const blob = await readAdminAftersaleAsset(assetId)
    const url = URL.createObjectURL(blob)
    window.open(url, '_blank', 'noopener,noreferrer')
    window.setTimeout(() => URL.revokeObjectURL(url), 60_000)
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '媒体预览失败'
  }
}

function resetIncidentCreateForm() {
  incidentCreateForm.value = {
    orderIdOrOrderNo: '',
    reportType: 'rescue',
    description: '',
    contactPhone: '',
    locationAddress: '',
    imageAssetIds: []
  }
  incidentCreateFiles.value = []
  incidentCreateUploadKey.value += 1
}

function openIncidentCreateDrawer() {
  if (!canRunAftersaleAction('orders.aftersale.incidents.handle')) {
    ElMessage.warning('缺少异常单处理权限')
    return
  }

  resetIncidentCreateForm()
  incidentCreateDrawerVisible.value = true
}

async function submitIncidentCreate() {
  const plan = buildIncidentCreatePlan({
    activeId: activeId.value,
    form: incidentCreateForm.value,
    permissionSet: authStore.permissionSet
  })

  if (plan.status !== 'ready') {
    ElMessage.warning(getAftersalePlanWarning(plan, '异常单信息不完整'))
    return
  }

  activeId.value = `create-incident:${plan.orderIdOrOrderNo}`
  errorMessage.value = ''
  try {
    const created = await createAdminIncidentReport(plan.payload)
    if (incidentCreateFiles.value.length) {
      const uploaded = await Promise.all(incidentCreateFiles.value.map((file) => uploadAdminIncidentAsset(created.id, file, 'evidence')))
      await bindAdminIncidentAssets(created.id, uploaded.map((item) => item.id))
    }
    ElMessage.success('异常单已创建')
    incidentCreateDrawerVisible.value = false
    await loadAll()
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '异常单创建失败'
  } finally {
    activeId.value = ''
  }
}

async function handleReconciliationExport() {
  const plan = buildIncidentReconciliationExportPlan({
    loading: exporting.value,
    status: 'all',
    expenseType: 'all',
    permissionSet: authStore.permissionSet
  })

  if (plan.status !== 'ready') {
    ElMessage.warning(getAftersalePlanWarning(plan, '售后对账导出参数不完整'))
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
    const focusedIncidentId = getFocusedIncidentId()
    const orderId = orderIdFilter.value.trim() || undefined
    const [renewalPayload, incidentPayload, resolutionPayload, expensePayload, vendorSettlementPayload] = await Promise.all([
      fetchAdminRenewalRequests({ page: 1, pageSize: 20 }),
      fetchAdminIncidentReports({ incidentId: focusedIncidentId || undefined, orderId, page: 1, pageSize: 20 }),
      fetchAdminIncidentResolutionLedgers({ incidentId: focusedIncidentId || undefined, orderId, page: 1, pageSize: 20 }),
      fetchAdminIncidentExpenseReviews({ incidentId: focusedIncidentId || undefined, orderId, page: 1, pageSize: 20 }),
      fetchAdminIncidentVendorSettlements({ incidentId: focusedIncidentId || undefined, orderId, page: 1, pageSize: 20 })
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
  if (!headquarters.value) return
  if (!canRunAftersaleAction('orders.aftersale.vendor_settlements.create')) {
    ElMessage.warning('缺少供应商结算创建权限')
    return
  }

  selectedVendorSettlementExpense.value = expense
  vendorSettlementForm.value = {
    payableAmount: expense.amount,
    taxAmount: expense.taxAmount,
    payeeAccountName: expense.vendorName,
    payeeAccountNo: '',
    payeeBankName: '',
    plannedPayAt: '',
    settlementRemark: expense.description ?? '',
    assetIds: Array.isArray(expense.assetIds) ? expense.assetIds : [],
    status: 'pending'
  }
  vendorSettlementDrawerVisible.value = true
}

async function submitVendorSettlement() {
  if (!headquarters.value) return
  const plan = buildIncidentVendorSettlementCreatePlan({
    activeId: activeId.value,
    expense: selectedVendorSettlementExpense.value,
    form: {
      ...vendorSettlementForm.value,
      assetIds: vendorSettlementForm.value.assetIds
    },
    permissionSet: authStore.permissionSet
  })

  if (plan.status !== 'ready') {
    ElMessage.warning(getAftersalePlanWarning(plan, 'message' in plan ? plan.message : '结算信息不完整'))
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

function openVendorPaymentProofDrawer(settlement: AdminIncidentVendorSettlementRecord) {
  if (!headquarters.value) return
  if (!canRunAftersaleAction('orders.aftersale.vendor_payments.proof')) {
    ElMessage.warning('缺少供应商付款登记权限')
    return
  }

  selectedVendorPaymentSettlement.value = settlement
  vendorPaymentProofForm.value = {
    paidAmount: settlement.payableAmount,
    paymentMethod: settlement.paymentMethod || 'bank_transfer',
    paymentReferenceNo: settlement.paymentReferenceNo || '',
    paymentProofAssetIds: Array.isArray(settlement.paymentProofAssetIds) ? settlement.paymentProofAssetIds : [],
    paymentRemark: settlement.paymentRemark || ''
  }
  vendorPaymentProofDrawerVisible.value = true
}

function openVendorPaymentCallbackDrawer(settlement: AdminIncidentVendorSettlementRecord) {
  if (!headquarters.value) return
  if (!canRunAftersaleAction('orders.aftersale.vendor_payments.callback')) {
    ElMessage.warning('缺少供应商付款回调权限')
    return
  }

  selectedVendorPaymentCallbackSettlement.value = settlement
  vendorPaymentCallbackForm.value = {
    paidAmount: settlement.payableAmount,
    paymentMethod: settlement.paymentMethod || 'bank_transfer',
    paymentReferenceNo: settlement.paymentReferenceNo || `PAY-${settlement.settlementNo || settlement.id}`,
    paymentProofAssetIds: Array.isArray(settlement.paymentProofAssetIds) ? settlement.paymentProofAssetIds : [],
    paymentRemark: settlement.paymentRemark || '银行渠道回调已付款',
    channel: 'bank_channel',
    channelTransactionNo: `BANK-${settlement.settlementNo || settlement.id}`,
    timestamp: new Date().toISOString(),
    nonce: `nonce-${settlement.settlementNo || settlement.id}`,
    signature: '',
    callbackPayloadText: JSON.stringify({ source: 'pc-admin', settlementNo: settlement.settlementNo }, null, 2)
  }
  vendorPaymentCallbackDrawerVisible.value = true
}

async function submitVendorPaymentProof() {
  if (!headquarters.value) return
  const plan = buildIncidentVendorSettlementPaymentProofPlan({
    activeId: activeId.value,
    settlement: selectedVendorPaymentSettlement.value,
    form: {
      paidAmount: vendorPaymentProofForm.value.paidAmount,
      paymentMethod: vendorPaymentProofForm.value.paymentMethod,
      paymentReferenceNo: vendorPaymentProofForm.value.paymentReferenceNo,
      paymentProofAssetIds: vendorPaymentProofForm.value.paymentProofAssetIds,
      paymentRemark: vendorPaymentProofForm.value.paymentRemark
    },
    permissionSet: authStore.permissionSet
  })

  if (plan.status !== 'ready') {
    ElMessage.warning(getAftersalePlanWarning(plan, 'message' in plan ? plan.message : '付款凭证信息不完整'))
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

async function submitVendorPaymentCallback() {
  if (!headquarters.value) return
  const plan = buildIncidentVendorSettlementPaymentCallbackPlan({
    activeId: activeId.value,
    settlement: selectedVendorPaymentCallbackSettlement.value,
    form: {
      paidAmount: vendorPaymentCallbackForm.value.paidAmount,
      paymentMethod: vendorPaymentCallbackForm.value.paymentMethod,
      paymentReferenceNo: vendorPaymentCallbackForm.value.paymentReferenceNo,
      paymentProofAssetIds: vendorPaymentCallbackForm.value.paymentProofAssetIds,
      paymentRemark: vendorPaymentCallbackForm.value.paymentRemark,
      channel: vendorPaymentCallbackForm.value.channel,
      channelTransactionNo: vendorPaymentCallbackForm.value.channelTransactionNo,
      timestamp: vendorPaymentCallbackForm.value.timestamp,
      nonce: vendorPaymentCallbackForm.value.nonce,
      signature: vendorPaymentCallbackForm.value.signature,
      callbackPayload: parseCallbackPayload(vendorPaymentCallbackForm.value.callbackPayloadText)
    },
    permissionSet: authStore.permissionSet
  })

  if (plan.status !== 'ready') {
    ElMessage.warning(getAftersalePlanWarning(plan, 'message' in plan ? plan.message : '付款回调信息不完整'))
    return
  }

  activeId.value = plan.settlementId
  try {
    await submitAdminIncidentVendorSettlementPaymentCallback(plan.payload)
    ElMessage.success('供应商付款渠道回调已登记')
    vendorPaymentCallbackDrawerVisible.value = false
    await loadAll()
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '供应商付款渠道回调失败'
  } finally {
    activeId.value = ''
  }
}

function getChannelSignatureText(status?: string | null) {
  if (status === 'verified') {
    return '验签通过'
  }
  if (status === 'invalid') {
    return '验签失败'
  }
  if (status === 'missing_secret') {
    return '缺少密钥'
  }
  return '未验签'
}

function getChannelSignatureTagType(status?: string | null) {
  if (status === 'verified') {
    return 'success'
  }
  if (status === 'invalid' || status === 'missing_secret') {
    return 'danger'
  }
  return 'info'
}

function getChannelProcessingText(status?: string | null) {
  if (status === 'processed') {
    return '处理成功'
  }
  if (status === 'retry_scheduled') {
    return '等待重试'
  }
  if (status === 'failed') {
    return '处理失败'
  }
  return '未处理'
}

function getChannelProcessingTagType(status?: string | null) {
  if (status === 'processed') {
    return 'success'
  }
  if (status === 'retry_scheduled') {
    return 'warning'
  }
  if (status === 'failed') {
    return 'danger'
  }
  return 'info'
}

function getChannelCallbackSummary(callback?: AdminChannelCallbackStatus | null) {
  if (!callback) {
    return '暂无渠道通知'
  }

  const channel = callback.channel || '--'
  const transactionNo = callback.channelTransactionNo || '--'
  const retryText = typeof callback.retryCount === 'number'
    ? `重试 ${callback.retryCount}/${callback.maxRetryCount || 3}`
    : '未重试'
  const nextRetryText = callback.nextRetryAt ? `，下次 ${callback.nextRetryAt}` : ''
  const errorText = callback.errorMessage ? `，失败原因：${callback.errorMessage}` : ''
  return `${channel} / ${transactionNo}，${retryText}${nextRetryText}${errorText}`
}

function canRetryChannelCallback(settlement: AdminIncidentVendorSettlementRecord) {
  const callback = settlement.channelCallback
  return Boolean(
    callback?.jobId &&
    callback.signatureStatus === 'verified' &&
    (callback.processingStatus === 'failed' || callback.processingStatus === 'retry_scheduled')
  )
}

async function retryVendorPaymentChannelCallback(settlement: AdminIncidentVendorSettlementRecord) {
  if (!headquarters.value) return
  if (!canRunAftersaleAction('orders.aftersale.vendor_payments.callback')) {
    ElMessage.warning('缺少供应商付款回调权限')
    return
  }

  const jobId = settlement.channelCallback?.jobId || ''
  if (!jobId || !canRetryChannelCallback(settlement)) {
    ElMessage.warning('仅已验签且待重试的供应商付款回调可重试')
    return
  }

  activeId.value = jobId
  try {
    await retryAdminIncidentVendorPaymentCallback(jobId)
    ElMessage.success('渠道回调重试已提交')
    await loadAll()
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '渠道回调重试失败，请稍后重试'
  } finally {
    activeId.value = ''
  }
}

async function handleVendorSettlementStatus(
  settlement: AdminIncidentVendorSettlementRecord,
  status: 'confirmed' | 'paid' | 'cancelled'
) {
  if (!headquarters.value) return
  const plan = buildIncidentVendorSettlementStatusPlan({
    activeId: activeId.value,
    settlement,
    status,
    remark: `供应商结算状态更新为${vendorSettlementStatusLabels.get(status)}`,
    permissionSet: authStore.permissionSet
  })
  if (plan.status !== 'ready') {
    ElMessage.warning(getAftersalePlanWarning(plan, 'message' in plan ? plan.message : '供应商结算状态不可更新'))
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
  if (!canRunAftersaleAction('orders.aftersale.expenses.create')) {
    ElMessage.warning('缺少费用凭证创建权限')
    return
  }

  selectedExpenseIncident.value = incident
  expenseForm.value = {
    operationRecordId: typeof incident.operationRecord?.id === 'string' ? incident.operationRecord.id : '',
    expenseType: 'repair_invoice',
    vendorName: '',
    invoiceNo: '',
    amount: incident.operationRecord?.cost ?? 0,
    taxAmount: 0,
    description: incident.description,
    assetIds: []
  }
  expenseFiles.value = []
  expenseUploadKey.value += 1
  expenseDrawerVisible.value = true
}

async function submitExpense() {
  const plan = buildIncidentExpenseCreatePlan({
    activeId: activeId.value,
    incident: selectedExpenseIncident.value,
    form: {
      ...expenseForm.value,
      assetIds: expenseForm.value.assetIds
    },
    permissionSet: authStore.permissionSet
  })

  if (plan.status !== 'ready') {
    ElMessage.warning(getAftersalePlanWarning(plan, 'message' in plan ? plan.message : '费用凭证信息不完整'))
    return
  }

  activeId.value = plan.incidentId
  try {
    const created = await createAdminIncidentExpenseReview(plan.payload)
    if (expenseFiles.value.length) {
      const uploaded = await Promise.all(expenseFiles.value.map((file) => uploadAdminIncidentExpenseAsset(created.id, file, 'invoice')))
      expenseForm.value.assetIds = uploaded.map((item) => item.id)
    }
    ElMessage.success('费用凭证已创建')
    expenseDrawerVisible.value = false
    expenseFiles.value = []
    expenseUploadKey.value += 1
    await loadAll()
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '费用凭证创建失败'
  } finally {
    activeId.value = ''
  }
}

async function handleExpenseReview(expense: AdminIncidentExpenseRecord, action: 'approve' | 'reject') {
  if (!headquarters.value) return
  const plan = buildIncidentExpenseReviewPlan({
    activeId: activeId.value,
    expense,
    action,
    remark: action === 'approve' ? '费用凭证审核通过' : '费用凭证审核驳回',
    permissionSet: authStore.permissionSet
  })
  if (plan.status !== 'ready') {
    ElMessage.warning(getAftersalePlanWarning(plan, 'message' in plan ? plan.message : '当前费用凭证不可审核'))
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
  if (!headquarters.value) return
  const remarks = {
    valid: '税票校验为有效',
    invalid: '税票校验为异常',
    not_applicable: '税票校验为无需税票'
  }
  const plan = buildIncidentExpenseTaxValidationPlan({
    activeId: activeId.value,
    expense,
    status,
    remark: remarks[status],
    permissionSet: authStore.permissionSet
  })
  if (plan.status !== 'ready') {
    if (plan.status === 'forbidden' || plan.status === 'invalid' || plan.status === 'not_reviewable') {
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
  const plan = buildRenewalReviewPlan({ activeId: activeId.value, renewal, action, permissionSet: authStore.permissionSet })
  if (plan.status !== 'ready') {
    ElMessage.warning(getAftersalePlanWarning(plan, 'message' in plan ? plan.message : '续租申请不可审核'))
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
  const plan = buildIncidentStatusPlan({ activeId: activeId.value, incident, status, permissionSet: authStore.permissionSet })
  if (plan.status !== 'ready') {
    ElMessage.warning(getAftersalePlanWarning(plan, 'message' in plan ? plan.message : '异常单状态不可更新'))
    return
  }

  activeId.value = plan.incidentId
  try {
    await updateAdminIncidentStatus({
      incidentId: plan.incidentId,
      status: plan.nextStatus,
      createTask,
      remark: createTask ? '已生成异常跟进记录' : undefined
    })
    ElMessage.success('异常单状态已更新')
    await loadAll()
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '异常单处理失败'
  } finally {
    activeId.value = ''
  }
}

function openIncidentWorkOrder(incident: AdminIncidentRecord, taskType: string) {
  if (!canRunAftersaleAction('orders.aftersale.work_orders.create')) {
    ElMessage.warning('缺少售后工单创建权限')
    return
  }

  selectedIncident.value = incident
  const draft = buildIncidentWorkOrderDraft(incident, taskType)
  incidentWorkOrderForm.value = {
    ...draft,
    assetIds: draft.assetIdText.split(/\r?\n/).map((item) => item.trim()).filter(Boolean)
  }
  workOrderDrawerVisible.value = true
}

async function submitIncidentWorkOrder() {
  const plan = buildIncidentWorkOrderPlan({
    activeId: activeId.value,
    incident: selectedIncident.value,
    form: {
      ...incidentWorkOrderForm.value,
      operationRecord: {
        ...incidentWorkOrderForm.value.operationRecord,
        attachments: incidentWorkOrderForm.value.assetIds
      }
    },
    permissionSet: authStore.permissionSet
  })

  if (plan.status !== 'ready') {
    ElMessage.warning(getAftersalePlanWarning(plan, 'message' in plan ? plan.message : '工单信息不完整'))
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
  if (!canRunAftersaleAction('orders.aftersale.resolutions.manage')) {
    ElMessage.warning('缺少理赔赔付处理权限')
    return
  }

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
    assetIds: Array.isArray(incident.imageAssetIds) ? incident.imageAssetIds : [],
    status: 'draft'
  }
  resolutionDrawerVisible.value = true
}

async function submitResolution() {
  const plan = buildIncidentResolutionCreatePlan({
    activeId: activeId.value,
    incident: selectedResolutionIncident.value,
    form: {
      ...resolutionForm.value,
      assetIds: resolutionForm.value.assetIds
    },
    permissionSet: authStore.permissionSet
  })

  if (plan.status !== 'ready') {
    ElMessage.warning(getAftersalePlanWarning(plan, 'message' in plan ? plan.message : '处理方案信息不完整'))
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

function openResolutionClaimCallbackDrawer(resolution: AdminIncidentResolutionRecord) {
  if (!canRunAftersaleAction('orders.aftersale.claim_callbacks.submit')) {
    ElMessage.warning('缺少理赔回调登记权限')
    return
  }

  selectedResolutionClaimCallback.value = resolution
  resolutionClaimCallbackForm.value = {
    channel: 'insurance_channel',
    channelTransactionNo: `CLAIM-${resolution.resolutionNo || resolution.id}`,
    providerClaimNo: resolution.resolutionNo ? `INS-${resolution.resolutionNo}` : '',
    claimStatus: resolution.claimStatus === 'settled' ? 'settled' : 'approved',
    approvedClaimAmount: resolution.approvedClaimAmount || resolution.claimAmount,
    remark: '保险理赔回调通过',
    timestamp: new Date().toISOString(),
    nonce: `nonce-${resolution.resolutionNo || resolution.id}`,
    signature: '',
    callbackPayloadText: JSON.stringify({ source: 'pc-admin', resolutionNo: resolution.resolutionNo }, null, 2)
  }
  resolutionClaimCallbackDrawerVisible.value = true
}

async function handleResolutionStatus(
  resolution: AdminIncidentResolutionRecord,
  status: 'confirmed' | 'settled' | 'cancelled'
) {
  const plan = buildIncidentResolutionStatusPlan({
    activeId: activeId.value,
    resolution,
    status,
    remark: `理赔赔付状态更新为${resolutionStatusLabels[status]}`,
    permissionSet: authStore.permissionSet
  })
  if (plan.status !== 'ready') {
    ElMessage.warning(getAftersalePlanWarning(plan, 'message' in plan ? plan.message : '理赔赔付状态不可更新'))
    return
  }

  activeId.value = plan.resolutionId
  try {
    if (status === 'settled') {
      const cap = resolution.approvedClaimAmount > 0 ? resolution.approvedClaimAmount : resolution.claimAmount
      const adjustment = await ElMessageBox.prompt(`责任金额上限：${cap.toFixed(2)} 元`, '确认拟扣保证金', {
        inputValue: resolution.deductGuaranteeAmount.toFixed(2),
        inputValidator: value => /^\d+(\.\d{1,2})?$/.test(value.trim()) && Number(value) <= cap || '请输入上限内的金额，最多两位小数',
        confirmButtonText: '继续',
        cancelButtonText: '取消'
      }).catch(() => null)
      if (!adjustment) return
      const amount = Number(adjustment.value)
      if (amount !== resolution.deductGuaranteeAmount) {
        const reason = await ElMessageBox.prompt('调整后将按新金额执行结算', '填写调整原因', {
          inputValidator: value => (value.trim().length > 0 && value.trim().length <= 300) || '请输入 1 至 300 字的调整原因',
          confirmButtonText: '确认执行',
          cancelButtonText: '取消'
        }).catch(() => null)
        if (!reason) return
        plan.payload.deductGuaranteeAmount = amount
        plan.payload.remark = reason.value.trim()
      }
    }
    await updateAdminIncidentResolutionStatus(plan.payload)
    ElMessage.success('理赔/赔付台账状态已更新')
    await loadAll()
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '理赔/赔付台账状态更新失败'
  } finally {
    activeId.value = ''
  }
}

async function submitResolutionClaimCallback() {
  const plan = buildIncidentResolutionClaimCallbackPlan({
    activeId: activeId.value,
    resolution: selectedResolutionClaimCallback.value,
    form: {
      channel: resolutionClaimCallbackForm.value.channel,
      channelTransactionNo: resolutionClaimCallbackForm.value.channelTransactionNo,
      providerClaimNo: resolutionClaimCallbackForm.value.providerClaimNo,
      claimStatus: resolutionClaimCallbackForm.value.claimStatus,
      approvedClaimAmount: resolutionClaimCallbackForm.value.approvedClaimAmount,
      remark: resolutionClaimCallbackForm.value.remark,
      timestamp: resolutionClaimCallbackForm.value.timestamp,
      nonce: resolutionClaimCallbackForm.value.nonce,
      signature: resolutionClaimCallbackForm.value.signature,
      callbackPayload: parseCallbackPayload(resolutionClaimCallbackForm.value.callbackPayloadText)
    },
    permissionSet: authStore.permissionSet
  })

  if (plan.status !== 'ready') {
    ElMessage.warning(getAftersalePlanWarning(plan, 'message' in plan ? plan.message : '理赔回调信息不完整'))
    return
  }

  activeId.value = plan.resolutionId
  try {
    await submitAdminIncidentResolutionClaimCallback(plan.payload)
    ElMessage.success('保险理赔回调已登记')
    resolutionClaimCallbackDrawerVisible.value = false
    await loadAll()
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '保险理赔回调登记失败'
  } finally {
    activeId.value = ''
  }
}

onMounted(() => {
  void fetchWorkspace().then(workspace => {
    headquarters.value = workspace.scope === 'headquarters' && !workspace.currentStoreId
  }).catch(() => { headquarters.value = false })
  void loadAll()
})
</script>

<style scoped>
:deep(.el-table__body-wrapper .el-scrollbar__wrap:focus-visible) {
  outline: 2px solid var(--el-color-primary);
  outline-offset: -2px;
}
.resolution-row-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 8px;
}

.resolution-row-actions :deep(.el-button + .el-button) {
  margin-left: 0;
}

.page,
.toolbar {
  display: grid;
  gap: 16px;
}

.page {
  grid-template-columns: minmax(0, 1fr);
  min-width: 0;
  color: var(--dd-ink);
  background: var(--dd-bg);
}

.page :deep(.el-table) {
  --el-table-border-color: var(--dd-line);
  --el-table-header-bg-color: var(--dd-line-soft);
  --el-table-header-text-color: var(--dd-text-secondary);
  --el-table-text-color: var(--dd-ink);
  min-width: 0;
  width: 100%;
  border-radius: var(--dd-radius);
}

.page :deep(.el-table th) {
  font-size: var(--dd-pc-support);
}

.page :deep(.el-tabs__item.is-active) {
  color: var(--dd-nav);
}

.toolbar {
  grid-template-columns: minmax(0, 1fr) auto;
  align-items: end;
}

@media (max-width: 720px) {
  .toolbar {
    grid-template-columns: minmax(0, 1fr);
  }

  .toolbar-actions {
    flex-wrap: wrap;
    justify-content: flex-start;
  }
}

.eyebrow {
  margin: 0 0 6px;
  color: var(--dd-nav);
  font-size: 12px;
}

.toolbar h2 {
  margin: 0;
  font-size: var(--dd-pc-title);
  line-height: var(--dd-leading-title);
}

.toolbar-actions {
  display: flex;
  gap: 8px;
  justify-content: flex-end;
}

.drawer-actions {
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: 12px;
}

.drawer-actions :deep(.el-button + .el-button) {
  margin-left: 0;
}

.detail-stack,
.detail-block,
.attachment-list {
  display: grid;
  gap: 12px;
}

.detail-actions {
  display: flex;
  justify-content: flex-end;
}

.detail-block {
  padding: 14px;
  border: 1px solid var(--dd-line);
  border-radius: 8px;
  background: var(--dd-teal-50);
}

.detail-block h3,
.detail-block p {
  margin: 0;
}

.detail-block h3 {
  font-size: 14px;
}

.detail-block p,
.attachment-list a {
  color: var(--dd-text-secondary);
  line-height: 1.6;
}

.attachment-list a {
  word-break: break-all;
}

.channel-status {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  color: var(--dd-text-secondary);
  font-size: 12px;
  line-height: 1.5;
}

.collaboration-summary {
  color: var(--dd-text-secondary);
  font-size: 12px;
  line-height: 1.5;
  white-space: normal;
}
.toolbar-actions {
  flex-wrap: wrap;
}

.toolbar-actions :deep(.el-input) {
  width: min(180px, 100%);
}

.toolbar-actions :deep(.el-button + .el-button) {
  margin-left: 0;
}

.attachment-link {
  text-align: left;
  color: var(--dd-link);
  background: var(--dd-surface);
  border: 1px solid var(--dd-line);
  border-radius: var(--dd-radius);
  padding: 8px 12px;
  cursor: pointer;
  overflow-wrap: anywhere;
}

.attachment-link:hover {
  color: var(--dd-teal-800);
  border-color: var(--dd-link);
}

:global(.aftersale-drawer.el-drawer) {
  --el-drawer-bg-color: var(--dd-surface);
  --el-drawer-padding-primary: 24px;
  color: var(--dd-ink);
}

:global(.aftersale-drawer .el-drawer__header) {
  border-bottom: 1px solid var(--dd-line);
  color: var(--dd-ink);
  padding-bottom: 12px;
  margin-bottom: 0;
}
</style>
