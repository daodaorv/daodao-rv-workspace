<template>
  <div class="page">
    <input
      ref="fulfillmentEvidenceInput"
      class="hidden-file-input"
      type="file"
      accept="image/*"
      multiple
      @change="handleFulfillmentEvidenceSelected"
    />
    <section class="hero-card">
      <div>
        <p class="eyebrow">{{ detail?.isSpecialOffer || detail?.specialOfferId ? '特惠租车订单' : '订单详情' }}</p>
        <h2>{{ detail?.orderNo || orderIdOrOrderNo }}</h2>
        <p class="hero-copy">订单、支付摘要和转账凭证都来自同一个真实后端详情接口。</p>
      </div>

      <div class="hero-actions">
        <VehicleAcceptanceDraft v-if="currentHandover && unifiedAcceptanceEnabled && currentHandover.canOperate !== false && detail?.cancellationRequestStatus !== 'pending'" :key="currentHandover.id" :task-id="currentHandover.id" :button-label="currentHandover.taskType === 'return' ? '办理还车' : '办理交车'" primary><template v-if="detail" #fees="{ editable, refreshFees }"><el-button v-if="currentHandover.taskType === 'pickup' && editable && canCreateAdditionalCharge(detail, 'ready')" @click="openDeliveryCharge(refreshFees)">登记交车附加费用</el-button><ReturnChargePanel v-if="currentHandover.taskType === 'return'" :editable="editable" :order-id="detail.id" :task-id="currentHandover.id" :vehicle-id="detail.vehicleId || undefined" @changed="refreshFees(); loadDetail({force:true})" /></template></VehicleAcceptanceDraft>
        <span v-else-if="currentHandover">{{ detail?.cancellationRequestStatus === 'pending' ? '取消审核中，暂停交接' : !unifiedAcceptanceEnabled ? '验收功能尚未启用' : '请由该节点的经办门店办理' }}</span>
        <HandoffDelegationRequest v-if="currentHandover && unifiedAcceptanceEnabled && detail?.cancellationRequestStatus !== 'pending' && auth.hasPermission('rental.handoff.delegation.request')" :key="currentHandover.id" :task-id="currentHandover.id" @signed="loadDetail({ force: true })" />
        <el-button @click="goBack">返回列表</el-button>
        <HandoffDelegationReview v-if="currentHandover && unifiedAcceptanceEnabled && auth.hasPermission('rental.handoff.delegation.review')" :key="'review-' + currentHandover.id" :task-id="currentHandover.id" />
        <el-button v-if="detail && canAdjustOrderAmount(detail)" :loading="busy" @click="handleAdjustOrderAmount">
          修改订单价格
        </el-button>
        <el-button v-if="detail && canCreateAdditionalCharge(detail, 'ready')" :loading="busy" @click="openDeliveryCharge()">交车附加费用</el-button>
        <el-button v-if="detail && canCreateAdditionalCharge(detail)" :loading="busy" @click="handleCreateAdditionalCharge">
          新增附加费用
        </el-button>
        <el-button
          v-if="detail && canReviewOrderDecision(detail)"
          type="primary"
          :loading="busy"
          @click="handleOrderDecision('approve')"
        >
          确认订单
        </el-button>
        <el-button
          v-if="detail && canReviewOrderDecision(detail)"
          type="danger"
          plain
          :loading="busy"
          @click="handleOrderDecision('reject')"
        >
          拒绝订单
        </el-button>
        <el-button v-if="detail && canCancelOrder(detail)" type="warning" :loading="busy" @click="handleCancel">
          {{ detail.cancellationRequestStatus === 'pending' ? '同意取消并退款' : '取消订单' }}
        </el-button>
        <el-button v-if="detail?.cancellationRequestStatus === 'pending'" plain :disabled="busy" @click="handleRejectCancellation">
          驳回取消申请
        </el-button>
        <el-button v-if="detail && canArchiveOrder(detail)" class="archive-action-button" type="warning" plain :loading="busy" @click="handleArchive">
          <el-icon><FolderOpened /></el-icon>
          <span>归档订单</span>
        </el-button>
        <el-button v-if="detail && canUnarchiveOrder(detail)" class="archive-action-button" type="primary" plain :loading="busy" @click="handleUnarchive">
          <el-icon><RefreshLeft /></el-icon>
          <span>恢复订单</span>
        </el-button>
      </div>
    </section>

    <el-alert v-if="errorMessage" type="error" :closable="false" :title="errorMessage" />

    <el-card v-loading="loading">
      <template v-if="detail">
        <section v-if="detail.additionalCharges?.length" class="content-card">
          <h3>租赁附加费用</h3>
          <div class="additional-charge-table-scroll" role="region" aria-label="租赁附加费用表格" tabindex="0">
            <el-table :data="detail.additionalCharges" row-key="id">
              <el-table-column prop="reason" label="费用事项" min-width="220" />
              <el-table-column label="金额" width="110">
                <template #default="{ row }">{{ formatAmount(row.amount / 100) }}</template>
              </el-table-column>
              <el-table-column label="状态" width="120">
                <template #default="{ row }">{{ getAdditionalChargeStatusName(row.status) }}</template>
              </el-table-column>
              <el-table-column v-if="auth.hasPermission('orders.amount.adjust') || auth.hasPermission('orders.aftersale.expenses.review')" label="操作" width="110">
                <template #default="{ row }">
                  <el-button v-if="row.status === 'pending_review' && auth.hasPermission('orders.aftersale.expenses.review')" link @click="reviewCharge(row.id,true)">通过</el-button><el-button v-if="row.status === 'pending_review' && auth.hasPermission('orders.aftersale.expenses.review')" link @click="reviewCharge(row.id,false)">驳回</el-button><el-button v-if="auth.hasPermission('orders.amount.adjust') && row.id !== detail.specialOfferReturnSettlement?.additionalChargeId && ['pending_confirmation', 'pending_payment'].includes(row.status)" link type="danger" :disabled="busy" @click="handleCancelAdditionalCharge(row.id)">撤销费用</el-button>
                </template>
              </el-table-column>
            </el-table>
          </div>
        </section>
        <OrderSummaryPanel
          @plate-saved="loadDetail({ force: true })"
          :detail="detail"
          :format-amount="summaryFormatAmount"
          :format-date-time="summaryFormatDateTime"
          :format-booking-extras="formatOrderBookingExtras"
          :status-tag-type="summaryStatusTagType"
          :status-name="summaryStatusName"
        />
        <section v-if="detail.isSpecialOffer || detail.specialOfferId" class="detail-section">
          <div class="section-header">
            <h3>特惠还车结算</h3>
            <SpecialOfferWrongReturnActions :order="detail" :return-task-id="specialOfferReturnTaskId" @saved="loadDetail({ force: true })" />
          </div>
          <el-descriptions :column="2" border>
            <el-descriptions-item label="指定还车门店">{{ detail.returnStoreName || detail.returnStore?.name || '待核查' }}</el-descriptions-item>
            <el-descriptions-item label="约定还车时间">{{ formatDateTime(detail.returnTime) }}</el-descriptions-item>
            <template v-if="detail.specialOfferWrongReturn">
              <el-descriptions-item label="实际错还门店">{{ detail.specialOfferWrongReturn.actualReturnStoreName || detail.specialOfferWrongReturn.actualReturnStoreId }}</el-descriptions-item>
              <el-descriptions-item label="交接时间">{{ formatDateTime(detail.specialOfferWrongReturn.actualReturnedAt) }}</el-descriptions-item>
              <el-descriptions-item label="调拨状态">{{ detail.specialOfferWrongReturn.transferCompletedAt ? '已调回指定门店' : '待调回指定门店' }}</el-descriptions-item>
              <el-descriptions-item label="错还说明">{{ detail.specialOfferWrongReturn.note || '—' }}</el-descriptions-item>
              <el-descriptions-item v-if="detail.specialOfferWrongReturn.transferNote" label="调回说明">{{ detail.specialOfferWrongReturn.transferNote }}</el-descriptions-item>
              <el-descriptions-item v-if="detail.specialOfferWrongReturn.transportEvidenceAssetIds.length" label="调拨运输凭证" :span="2">
                <div class="proof-images">
                  <PrivateAssetImage v-for="assetId in detail.specialOfferWrongReturn.transportEvidenceAssetIds" :key="assetId" :asset-id="assetId" alt="调拨运输凭证" />
                </div>
              </el-descriptions-item>
            </template>
            <template v-if="detail.specialOfferReturnSettlement">
              <el-descriptions-item label="重算原因">{{ detail.specialOfferReturnSettlement.reason === 'wrong_store' ? '错还门店' : '逾期未还' }}</el-descriptions-item>
              <el-descriptions-item label="结算还车时间">{{ formatDateTime(detail.specialOfferReturnSettlement.actualReturnedAt) }}</el-descriptions-item>
              <el-descriptions-item label="普通租金">{{ formatAmount(detail.specialOfferReturnSettlement.rentalCents / 100) }}</el-descriptions-item>
              <el-descriptions-item label="已抵扣套餐费">{{ formatAmount(detail.specialOfferReturnSettlement.rentalCreditCents / 100) }}</el-descriptions-item>
              <el-descriptions-item label="原约定路线异地还车费">{{ formatAmount(detail.specialOfferReturnSettlement.scheduledRouteCents / 100) }}</el-descriptions-item>
              <template v-if="detail.specialOfferReturnSettlement.reason === 'wrong_store'">
                <el-descriptions-item label="错还路线异地还车费">{{ formatAmount(detail.specialOfferReturnSettlement.wrongRouteCents / 100) }}</el-descriptions-item>
                <el-descriptions-item label="车辆调拨运输费">{{ formatAmount(detail.specialOfferReturnSettlement.transportCents / 100) }}</el-descriptions-item>
              </template>
              <el-descriptions-item label="应补款">{{ formatAmount(detail.specialOfferReturnSettlement.amountDueCents / 100) }}</el-descriptions-item>
            </template>
          </el-descriptions>
          <details v-if="detail.specialOfferReturnSettlement?.rentalQuote?.days.length">
            <summary>逐日历史租金</summary>
            <el-table :data="detail.specialOfferReturnSettlement.rentalQuote.days" row-key="date" max-height="320" border>
              <el-table-column prop="date" label="计费日期" />
              <el-table-column label="历史日租金" align="right">
                <template #default="{ row }">{{ formatAmount(row.finalDailyPriceCents / 100) }}</template>
              </el-table-column>
            </el-table>
          </details>
        </section>
        <section v-if="detail.driverLicenseSnapshot" class="detail-section">
          <div class="section-header">
            <h3>本次租车人驾驶证</h3>
            <el-button v-if="hasDriverLicensePhotos" size="small" @click="driverLicensePhotosVisible = !driverLicensePhotosVisible">
              {{ driverLicensePhotosVisible ? '收起证件照片' : '授权查看证件照片' }}
            </el-button>
          </div>
          <el-descriptions :column="2" border>
            <el-descriptions-item label="姓名">{{ detail.driverLicenseSnapshot.name || '--' }}</el-descriptions-item>
            <el-descriptions-item label="驾驶证号">{{ maskedDriverLicenseNo }}</el-descriptions-item>
            <el-descriptions-item label="准驾车型">{{ detail.driverLicenseSnapshot.carClass || '--' }}</el-descriptions-item>
            <el-descriptions-item label="有效期">{{ detail.driverLicenseSnapshot.validTo || '--' }}</el-descriptions-item>
            <el-descriptions-item label="识别时间" :span="2">{{ formatDateTime(detail.driverLicenseSnapshot.verifiedAt) }}</el-descriptions-item>
          </el-descriptions>
          <div v-if="driverLicensePhotosVisible" class="proof-images driver-license-photos">
            <PrivateAssetImage v-if="detail.driverLicenseSnapshot.frontAssetId" :asset-id="detail.driverLicenseSnapshot.frontAssetId" alt="驾驶证正面" />
            <PrivateAssetImage v-if="detail.driverLicenseSnapshot.backAssetId" :asset-id="detail.driverLicenseSnapshot.backAssetId" alt="驾驶证反面" />
          </div>
        </section>
        <!-- 订单摘要组件继续展示归档时间、归档原因和归档人，字段契约由 OrderSummaryPanel 负责。 -->

        <section v-if="detail.aftersaleSummary" class="detail-section">
          <div class="section-header">
            <h3>售后摘要</h3>
            <span class="section-copy">续租、异常、理赔、费用与保证金都在这里汇总。</span>
          </div>

          <el-descriptions :column="3" border>
            <el-descriptions-item label="是否有售后">{{ detail.aftersaleSummary.hasAftersale ? '是' : '否' }}</el-descriptions-item>
            <el-descriptions-item label="续租">{{ detail.aftersaleSummary.renewals.total }}</el-descriptions-item>
            <el-descriptions-item label="异常">{{ detail.aftersaleSummary.incidents.total }}</el-descriptions-item>
            <el-descriptions-item label="理赔">{{ detail.aftersaleSummary.resolutions.total }}</el-descriptions-item>
            <el-descriptions-item label="费用审核">{{ detail.aftersaleSummary.expenses.total }}</el-descriptions-item>
            <el-descriptions-item label="保证金">{{ detail.aftersaleSummary.guarantees.total }}</el-descriptions-item>
            <el-descriptions-item label="供应商结算">{{ detail.aftersaleSummary.vendorSettlements.total }}</el-descriptions-item>
          </el-descriptions>
        </section>

        <section class="detail-section">
          <div class="section-header">
            <h3>保证金明细</h3>
            <span class="section-copy">保证金不使用钱包余额，按订单快照通过微信或支付宝处理。</span>
          </div>
          <el-descriptions :column="3" border>
            <el-descriptions-item label="车辆保证金">{{ formatAmount(detail.vehicleDepositAmount ?? detail.paymentReconciliation?.depositAmount ?? 0) }}</el-descriptions-item>
            <el-descriptions-item label="违章保证金">{{ formatAmount(detail.violationDepositAmount ?? detail.paymentReconciliation?.violationDepositAmount ?? 0) }}</el-descriptions-item>
            <el-descriptions-item label="快照状态">{{ detail.guaranteeSnapshotStatus ?? '待核查' }}</el-descriptions-item>
          </el-descriptions>
          <el-descriptions v-for="item in detail.guaranteeDetails" :key="item.guaranteeType" :column="2" border
            :title="getGuaranteeLedgerTitle(item.guaranteeType)">
            <el-descriptions-item label="应缴">{{ item.requiredAmount === null ? '待核查' : formatAmount(item.requiredAmount) }}</el-descriptions-item>
            <el-descriptions-item label="已缴">{{ formatAmount(item.paidAmount) }}</el-descriptions-item>
            <el-descriptions-item label="冻结中">{{ formatAmount(item.frozenAmount) }}</el-descriptions-item>
            <el-descriptions-item label="已释放">{{ formatAmount(item.releasedAmount) }}</el-descriptions-item>
            <el-descriptions-item label="已扣减">{{ formatAmount(item.deductedAmount) }}</el-descriptions-item>
            <el-descriptions-item label="待补缴">{{ item.outstandingAmount === null ? '待核查' : formatAmount(item.outstandingAmount) }}</el-descriptions-item>
          </el-descriptions>
          <p v-if="typeof detail.outstandingIncidentTopUpAmount === 'number' && detail.outstandingIncidentTopUpAmount > 0">
            异常结算待补款：{{ formatAmount(detail.outstandingIncidentTopUpAmount) }}
          </p>
        </section>

        <el-alert v-if="detail.cancellationRequestStatus === 'pending'" type="warning" :closable="false" title="客户申请取消，审核期间暂停取车交付" :description="detail.cancellationRequestReason || undefined" />
        <section v-if="detail.refundSummary && (detail.refundSummary.items.length || detail.refundSummary.settlement)" class="detail-section">
          <div class="section-header">
            <h3>退款摘要</h3>
            <el-tag v-if="detail.refundSummary.latestStatus" type="warning">{{ getRefundStatusName(detail.refundSummary.latestStatus) }}</el-tag>
          </div>
          <el-descriptions :column="3" border>
            <el-descriptions-item label="退款总额">{{ formatAmount(detail.refundSummary.totalAmount) }}</el-descriptions-item>
            <el-descriptions-item label="已退款">{{ formatAmount(detail.refundSummary.succeededAmount) }}</el-descriptions-item>
            <el-descriptions-item label="处理中">{{ formatAmount(detail.refundSummary.processingAmount) }}</el-descriptions-item>
            <el-descriptions-item v-if="detail.refundSummary.settlement" label="押金退款">{{ formatAmount(detail.refundSummary.settlement.depositAmount) }}</el-descriptions-item>
            <el-descriptions-item v-if="detail.refundSummary.settlement" label="优惠权益返还">{{ formatAmount(detail.refundSummary.settlement.benefitRefundAmount) }}</el-descriptions-item>
            <el-descriptions-item v-if="detail.refundSummary.settlement" label="权益返还状态">{{ getBenefitRefundStatusName(detail.refundSummary.settlement.benefitRefundStatus) }}</el-descriptions-item>
            <el-descriptions-item v-if="detail.refundSummary.settlement" label="结算状态">{{ getRefundSettlementStatusName(detail.refundSummary.settlement.settlementStatus) }}</el-descriptions-item>
          </el-descriptions>
          <el-table v-if="detail.refundSummary.items.length" :data="detail.refundSummary.items" size="small" class="mt-3">
            <el-table-column prop="refundNo" label="退款单号" min-width="180" />
            <el-table-column label="金额" width="110"><template #default="scope">{{ formatAmount(scope.row.amount) }}</template></el-table-column>
            <el-table-column label="状态" width="110"><template #default="scope">{{ getRefundStatusName(scope.row.status) }}</template></el-table-column>
            <el-table-column label="原因" min-width="180"><template #default="scope">{{ getRefundReasonText(scope.row.reason) }}</template></el-table-column>
            <el-table-column label="创建时间" width="180"><template #default="scope">{{ formatDateTime(scope.row.createdAt) }}</template></el-table-column>
            <el-table-column v-if="auth.hasPermission('finance.refunds.review')" label="退款操作" min-width="145">
              <template #default="{ row }">
                <el-button v-if="row.settlementId && row.status === 'pending'" link :disabled="busy" @click="handleCancellationRefund(row)">
                  {{ row.payment?.paymentMethod === 'bank_transfer' ? '确认银行退款' : '提交退款' }}
                </el-button>
                <el-button v-if="row.settlementId && row.provider && row.status === 'processing'" link :disabled="busy" @click="handleCancellationRefund(row)">查询渠道结果</el-button>
              </template>
            </el-table-column>
          </el-table>
        </section>

        <section class="detail-section">
          <div class="section-header">
            <div>
              <h3>订单流转</h3>
              <p class="section-copy">
                租赁订单由库存确认、用户支付、取车交付和还车回收等业务节点推进，用户支付与后台库存确认可以先后发生。
              </p>
              <p v-if="detail && canReviewOrderDecision(detail)" class="section-copy section-copy--warning">
                <template v-if="lifecycleStep.currentStatus === 'paid'">
                  当前订单已付款，请先核实车辆库存；有库存请确认订单，无库存请拒绝订单并按已支付金额进入退款待处理。
                </template>
                <template v-else>
                  请先核实车辆库存；库存确认与用户支付可先后进行。有库存请确认订单，无库存请拒绝订单。
                </template>
              </p>
            </div>
            <div v-if="fulfillmentQueryPlan.status === 'ready'" class="section-actions">
              <el-button size="small" :loading="fulfillmentLoading" @click="loadFulfillmentPanel">刷新流转记录</el-button>
            </div>
          </div>

          <div class="lifecycle-card">
            <div>
              <span class="lifecycle-card__label">当前状态</span>
              <strong>{{ lifecycleStep.currentLabel }}</strong>
            </div>
            <div>
              <span class="lifecycle-card__label">下一步业务节点</span>
              <strong>{{ lifecycleStep.nextLabel }}</strong>
            </div>
            <el-tag :type="lifecycleStep.severity" effect="plain">{{ lifecycleStep.currentStatus ? lifecycleStep.currentLabel : '待加载' }}</el-tag>
            <p>{{ lifecycleStep.helper }}</p>
          </div>

          <el-alert
            v-if="fulfillmentMessage"
            :type="fulfillmentMessageType"
            :closable="false"
            :title="fulfillmentMessage"
          />

          <template v-if="fulfillmentQueryPlan.status === 'ready'">
            <div class="fulfillment-panel">
              <article v-if="canChangeDeliveryVehicle" class="fulfillment-form-card">
                <div class="fulfillment-form-card__header">
                  <h4>{{ duringRental ? '租期中换车' : '更换交付车辆' }}</h4>
                  <el-button v-if="!deliveryVehicleEditorVisible" size="small" @click="openDeliveryVehicleEditor">选择车辆</el-button>
                </div>
                <template v-if="deliveryVehicleEditorVisible">
                  <el-form label-position="top" class="fulfillment-form-grid">
                    <el-form-item label="交付车辆">
                      <el-select v-model="deliveryVehicleId" aria-label="交付车辆" fit-input-width popper-class="rental-fulfillment-select-popper" filterable :loading="deliveryVehicleLoading" :disabled="deliveryVehicleSaving" placeholder="选择取车门店可用车辆" no-data-text="取车门店暂无其他可选车辆" @change="deliveryVehicleQuote = null">
                        <el-option v-for="vehicle in deliveryVehicles" :key="vehicle.id" :label="vehicle.licensePlate ? vehicle.licensePlate + ' / ' + vehicle.name : vehicle.name" :value="vehicle.id" />
                      </el-select>
                    </el-form-item>
                    <el-form-item label="更换原因">
                      <el-input v-model="deliveryVehicleReason" maxlength="300" />
                    </el-form-item>
                  </el-form>
                  <p v-if="duringRental">请在实际交接时确认，系统将按确认时间切换车辆分润。</p>
                  <div class="fulfillment-form-actions">
                    <el-button v-if="!duringRental" :disabled="!deliveryVehicleId || deliveryVehicleSaving" :loading="deliveryVehicleQuoting" @click="previewDeliveryVehicle">核算差价</el-button>
                    <el-button type="primary" :disabled="(duringRental ? !deliveryVehicleId || !deliveryVehicleReason.trim() : !deliveryVehicleQuote) || deliveryVehicleQuoting" :loading="deliveryVehicleSaving" @click="saveDeliveryVehicle">确认更换</el-button>
                    <el-button :disabled="deliveryVehicleSaving" @click="deliveryVehicleEditorVisible = false">取消</el-button>
                  </div>
                  <el-descriptions v-if="deliveryVehicleQuote" :column="1" border>
                    <el-descriptions-item label="原订单应付">{{ formatAmount(deliveryVehicleQuote.oldAmount) }}</el-descriptions-item>
                    <el-descriptions-item label="租金变化">{{ formatAmount(deliveryVehicleQuote.originalRentalAmount) }} → {{ formatAmount(deliveryVehicleQuote.newRentalAmount) }}</el-descriptions-item>
                    <el-descriptions-item label="沿用费用">{{ formatAmount(deliveryVehicleQuote.unchangedFeesAmount) }}</el-descriptions-item>
                    <el-descriptions-item label="优惠抵扣">{{ formatAmount(deliveryVehicleQuote.couponDiscount) }}</el-descriptions-item>
                    <el-descriptions-item label="换车后应付">{{ formatAmount(deliveryVehicleQuote.newAmount) }}</el-descriptions-item>
                    <el-descriptions-item label="补退差额">{{ deliveryVehicleQuote.topUpAmount > 0 ? '待补 ' + formatAmount(deliveryVehicleQuote.topUpAmount) : deliveryVehicleQuote.refundAmount > 0 ? '待退 ' + formatAmount(deliveryVehicleQuote.refundAmount) : '无需补退' }}</el-descriptions-item>
                  </el-descriptions>
                </template>
              </article>

              <article v-if="showFulfillmentSupplementForm" class="fulfillment-form-card">
                <div class="fulfillment-form-card__header">
                  <div>
                    <p class="eyebrow">{{ fulfillmentEditingTaskId ? '调整现场人员' : '异常补录' }}</p>
                    <h4>{{ fulfillmentEditingTaskId ? '补录或改派执行人' : '补录现场执行记录' }}</h4>
                  </div>
                </div>

                <el-form :model="fulfillmentDraftTask" label-position="top" class="fulfillment-form-grid">
                  <el-form-item label="订单号">
                    <el-input
                      v-model="fulfillmentDraftTask.orderNo"
                      :disabled="Boolean(fulfillmentEditingTaskId)"
                      placeholder="订单号"
                    />
                  </el-form-item>
                  <el-form-item label="记录类型">
                    <el-select
                      v-model="fulfillmentDraftTask.taskType"
                      :disabled="Boolean(fulfillmentEditingTaskId)"
                      placeholder="选择记录类型"
                    >
                      <el-option label="异常跟进记录" value="incident_followup" />
                      <el-option label="维修处理记录" value="repair" />
                      <el-option label="整备清洁" value="cleaning" />
                      <el-option label="维修保养" value="maintenance" />
                      <el-option label="巡检记录" value="inspection" />
                    </el-select>
                  </el-form-item>
                  <el-form-item label="执行人">
                    <el-select v-model="fulfillmentDraftTask.assigneeId" fit-input-width popper-class="rental-fulfillment-select-popper" clearable filterable placeholder="选择执行人">
                      <el-option
                        v-for="assignee in fulfillmentAssignees"
                        :key="assignee.id"
                        :label="`${assignee.nickname} / ${assignee.phone}`"
                        :value="assignee.id"
                      />
                    </el-select>
                  </el-form-item>
                  <el-form-item label="截止时间">
                    <el-date-picker
                      v-model="fulfillmentDraftTask.dueAt"
                      type="datetime"
                      value-format="YYYY-MM-DD HH:mm:ss"
                      placeholder="选填"
                    />
                  </el-form-item>
                </el-form>

                <div class="fulfillment-form-actions">
                  <el-button type="primary" :loading="fulfillmentSaving" @click="handleSubmitFulfillmentTask">
                    {{ fulfillmentEditingTaskId ? '保存调整' : '补录记录' }}
                  </el-button>
                  <el-button v-if="fulfillmentEditingTaskId" @click="resetFulfillmentDraft">取消</el-button>
                </div>
              </article>

              <article class="fulfillment-task-card">
                <div class="fulfillment-task-card__toolbar">
                  <span>系统自动生成取车和还车记录。补录用于记录现场异常。</span>
                  <el-button size="small" @click="toggleFulfillmentSupplementForm">
                    {{ showFulfillmentSupplementForm ? '收起补录' : '异常补录' }}
                  </el-button>
                </div>
                <div v-if="fulfillmentTasks.length" class="fulfillment-task-list">
                  <section
                    v-for="row in fulfillmentTaskRows"
                    :key="row.display.rowKey"
                    class="fulfillment-task-item"
                  >
                    <div class="fulfillment-task-item__head">
                      <div class="fulfillment-task-title">
                        <strong>{{ row.display.title }}</strong>
                        <span>{{ row.task.taskNo || '--' }}</span>
                      </div>
                      <div class="fulfillment-task-tags">
                        <el-tag>{{ row.isHandover && ['pending', 'accepted'].includes(row.task.status.code) ? '待办理' : row.display.statusName }}</el-tag>
                        <el-tag type="info">{{ row.display.orderStatusName }}</el-tag>
                      </div>
                    </div>

                    <div class="fulfillment-task-meta">
                      <span v-if="!row.isHandover">执行人：{{ row.display.assigneeName }} / {{ row.display.assigneePhone }}</span>
                      <span v-if="row.isHandover && row.task.completedAt">实际办理时间：{{ formatDateTime(row.task.completedAt) }}</span>
                      <span>车辆 / 门店：{{ row.display.vehicleStoreSummary }}</span>
                      <span>截止：{{ formatFulfillmentDateTime(row.task.dueAt) }}</span>
                      <span>更新：{{ formatDateTime(row.task.updatedAt || row.task.createdAt) }}</span>
                    </div>

                    <div class="fulfillment-task-actions">
                      <VehicleAcceptanceDraft
                        v-if="unifiedAcceptanceEnabled && row.isHandover && row.task.canOperate !== false"
                        :task-id="row.task.id"
                      >
                        <template v-if="row.task.taskType === 'pickup' && detail" #pickup-summary>
                          <h3>订单详情</h3>
                          <dl class="pickup-acceptance-summary">
                            <dt>订单号</dt><dd>{{ detail.orderNo }}</dd>
                            <dt>车辆</dt><dd>{{ detail.vehicleName || detail.vehicle?.name || '--' }}</dd>
                            <dt>联系客户</dt><dd>{{ detail.contactName || '--' }}</dd>
                            <dt>约定取车</dt><dd>{{ formatDateTime(detail.pickupTime) }}</dd>
                            <dt>取车门店</dt><dd>{{ detail.pickupStoreName || detail.pickupStore?.name || '--' }}</dd>
                            <dt>订单金额</dt><dd>{{ formatAmount(detail.actualAmount) }}</dd>
                          </dl>
                        </template>
                        <template v-if="detail" #fees="{ editable, refreshFees }"><el-button v-if="row.task.taskType === 'pickup' && editable && canCreateAdditionalCharge(detail, 'ready')" @click="openDeliveryCharge(refreshFees)">登记交车附加费用</el-button><ReturnChargePanel v-if="row.task.taskType === 'return'" :editable="editable" :order-id="detail.id" :task-id="row.task.id" :vehicle-id="detail.vehicleId || undefined" @changed="refreshFees(); loadDetail({force:true})" /></template></VehicleAcceptanceDraft>
                      <el-button
                        v-if="!row.isHandover && row.task.canOperate !== false && row.display.canAssign"
                        link
                        type="primary"
                        @click="startFulfillmentAssignTask(row.task)"
                      >
                        {{ row.task.assigneeId ? '调整人员' : '补录人员' }}
                      </el-button>
                      <el-button
                        v-if="!row.isHandover && row.task.canOperate !== false && row.display.canAdvance && row.display.nextStatus"
                        link
                        type="warning"
                        :loading="fulfillmentActingTaskId === row.task.id && fulfillmentActionKind === 'advance'"
                        @click="handleAdvanceFulfillmentTask(row.task, row.display.nextStatus)"
                      >
                        {{ row.display.nextActionLabel }}
                      </el-button>
                      <el-button
                        v-if="!row.isHandover && row.task.canOperate !== false && row.display.canComplete"
                        link
                        type="success"
                        :loading="fulfillmentActingTaskId === row.task.id && fulfillmentActionKind === 'complete'"
                        @click="toggleFulfillmentActionEditor(row.task)"
                      >
                        {{ isEditingFulfillmentAction(row.task.id) ? '继续填写资料' : '录入交付资料' }}
                      </el-button>
                    </div>
                  </section>
                </div>
                <el-empty v-else description="暂无现场执行记录，支付与库存确认完成后生成取车记录。" />
              </article>
            </div>
          </template>
        </section>

        <section class="detail-section">
          <div class="section-header">
            <h3>支付摘要</h3>
            <el-tag :type="getPaymentStatusTagType(detail.paymentSummary?.paymentStatus, detail.transferProofSubmitted)">
              {{ getPaymentStatusName(detail.paymentSummary?.paymentStatus, detail.transferProofSubmitted) }}
            </el-tag>
          </div>

          <el-descriptions :column="2" border>
            <el-descriptions-item label="支付方式">
              {{ getPaymentMethodName(detail.paymentSummary?.paymentMethod, detail.transferProofSubmitted) }}
            </el-descriptions-item>
            <el-descriptions-item label="支付单号">
              {{ detail.paymentSummary?.paymentNo || '--' }}
            </el-descriptions-item>
            <el-descriptions-item label="支付状态">
              {{ getPaymentStatusName(detail.paymentSummary?.paymentStatus, detail.transferProofSubmitted) }}
            </el-descriptions-item>
            <el-descriptions-item label="支付金额">
              {{ detail.paymentSummary ? formatAmount(detail.paymentSummary.amount) : formatAmount(detail.actualAmount) }}
            </el-descriptions-item>
          <el-descriptions-item label="支付时间">
              {{ formatDateTime(detail.paymentSummary?.paidAt || detail.latestTransferProofSubmittedAt || undefined) }}
            </el-descriptions-item>
            <el-descriptions-item label="凭证数量">
              {{ detail.transferProofCount || detail.paymentSummary?.proofCount || 0 }}
            </el-descriptions-item>
            <el-descriptions-item label="审核结果">
              {{ getProofReviewStatusName(detail) }}
            </el-descriptions-item>
            <el-descriptions-item label="审核时间">
              {{ formatDateTime(detail.paymentSummary?.reviewedAt || detail.latestTransferProofReviewedAt || undefined) }}
            </el-descriptions-item>
            <el-descriptions-item label="审核备注" :span="2">
              {{ detail.paymentSummary?.reviewRemark || detail.latestTransferProofReviewRemark || '无' }}
            </el-descriptions-item>
          </el-descriptions>
        </section>

        <section class="detail-section">
          <div class="section-header">
            <h3>转账凭证</h3>
            <span class="section-copy">仅当用户走线下转账时才会出现凭证。</span>
          </div>

          <div v-if="detail.transferProofs?.length" class="proof-grid">
            <article v-for="proof in detail.transferProofs" :key="proof.id" class="proof-card">
              <div class="proof-meta">
                <span>{{ formatDateTime(proof.createdAt) }}</span>
                <span>{{ proof.remark || '无备注' }}</span>
                <span>{{ getSingleProofReviewStatusName(proof.reviewStatus) }}</span>
              </div>
              <div class="proof-images">
                <PrivateProofImage
                  v-for="assetId in proof.assetIds || []"
                  :key="`asset-${assetId}`"
                  :asset-id="assetId"
                />
              </div>
            </article>
          </div>
          <el-empty v-else description="当前订单暂无转账凭证" />
        </section>

        <section v-if="detail.aftersaleTimeline?.length" class="detail-section">
          <div class="section-header">
            <h3>售后时间线</h3>
            <span class="section-copy">订单、任务、理赔与结算按时间倒序展示。</span>
          </div>

          <el-timeline>
            <el-timeline-item
              v-for="item in detail.aftersaleTimeline"
              :key="item.id"
              :timestamp="formatDateTime(item.occurredAt)"
              :type="getTimelineType(item.category)"
            >
              <div class="timeline-item">
                <strong>{{ item.title }}</strong>
                <span>{{ item.description }}</span>
                <small v-if="formatTimelineAmount(item.amount)">{{ formatTimelineAmount(item.amount) }}</small>
              </div>
            </el-timeline-item>
          </el-timeline>
        </section>
      </template>
    </el-card>

    <el-dialog v-model="deliveryChargeOpen" title="交车附加费用" width="min(520px, 92vw)" :close-on-click-modal="false">
      <el-form label-position="top">
        <el-form-item label="收费项目">
          <el-select v-model="deliveryChargeId" placeholder="请选择收费项目" @change="deliveryChargeQuantity = 1">
            <el-option v-for="option in deliveryChargeOptions" :key="option.feeId" :label="option.name" :value="option.feeId" />
          </el-select>
        </el-form-item>
        <el-form-item v-if="deliveryChargeOption" label="数量">
          <el-input-number v-model="deliveryChargeQuantity" :min="1" :max="deliveryChargeOption.pricingUnit === 'per_order' ? 1 : deliveryChargeOption.maxQuantity ?? 100" :precision="0" />
        </el-form-item>
        <p v-if="deliveryChargeOption">预计费用 {{ formatAmount(deliveryChargeOption.amountCents * (deliveryChargeQuantity ?? 1) / 100) }}。客户须在30分钟内确认并支付。</p>
      </el-form>
      <template #footer>
        <el-button :disabled="busy" @click="deliveryChargeOpen = false">取消</el-button>
        <el-button type="primary" :loading="busy" :disabled="!deliveryChargeOption || !deliveryChargeQuantity" @click="submitDeliveryCharge">提交客户确认</el-button>
      </template>
    </el-dialog>

    <el-dialog
      v-model="fulfillmentEvidenceDialogVisible"
      :title="activeFulfillmentActionTask ? `${getFulfillmentDialogTitle(activeFulfillmentActionTask)}资料填报` : '交付资料填报'"
      width="min(960px, 94vw)"
      class="fulfillment-evidence-dialog"
      destroy-on-close
    >
      <template v-if="activeFulfillmentActionTask && activeFulfillmentActionDraft">
        <div
          class="handover-page"
          :class="{ 'handover-page--pickup': activeFulfillmentActionTask.taskType === 'pickup' }"
        >
          <section class="handover-brief">
            <div>
              <p class="eyebrow">履约节点</p>
              <h3>{{ getFulfillmentDialogTitle(activeFulfillmentActionTask) }}</h3>
              <span>{{ activeFulfillmentActionTask.taskNo || '--' }}</span>
            </div>
            <div v-if="!isRentalHandover(activeFulfillmentActionTask)">
              <span>执行人</span>
              <strong>{{ activeFulfillmentActionTask.assigneeName || '--' }}</strong>
              <small>{{ activeFulfillmentActionTask.assigneePhone || '--' }}</small>
            </div>
            <div>
              <span>车辆 / 门店</span>
              <strong>{{ activeFulfillmentActionTask.vehicleName || detail?.vehicleName || '--' }}</strong>
              <small>{{ activeFulfillmentActionTask.storeName || detail?.pickupStoreName || detail?.returnStoreName || '--' }}</small>
            </div>
          </section>

          <el-form label-position="top" class="handover-form">
            <section class="handover-section">
              <div class="handover-section__header">
                <h4>基础读数</h4>
                <p>交接时先确认仪表盘与能源状态，避免后续里程、油电水争议。</p>
              </div>
              <div class="handover-grid handover-grid--four">
                <el-form-item :label="activeFulfillmentActionTask.taskType === 'return' ? '还车里程' : activeFulfillmentActionTask.taskType === 'cleaning' ? '整备里程' : '交付里程'">
                  <el-input v-model="activeFulfillmentActionDraft.mileage" placeholder="公里数" />
                </el-form-item>
                <el-form-item label="油量">
                  <el-radio-group v-model="activeFulfillmentActionDraft.fuelLevel" class="choice-row">
                    <el-radio label="满油">满油</el-radio>
                    <el-radio label="80%以上">80%以上</el-radio>
                    <el-radio label="50%-80%">50%-80%</el-radio>
                    <el-radio label="不足50%">不足50%</el-radio>
                  </el-radio-group>
                </el-form-item>
                <el-form-item label="电量">
                  <el-radio-group v-model="activeFulfillmentActionDraft.batteryLevel" class="choice-row">
                    <el-radio label="满电">满电</el-radio>
                    <el-radio label="80%以上">80%以上</el-radio>
                    <el-radio label="50%-80%">50%-80%</el-radio>
                    <el-radio label="不足50%">不足50%</el-radio>
                  </el-radio-group>
                </el-form-item>
                <el-form-item label="水量">
                  <el-radio-group v-model="activeFulfillmentActionDraft.waterLevel" class="choice-row">
                    <el-radio label="满水">满水</el-radio>
                    <el-radio label="半水">半水</el-radio>
                    <el-radio label="少量">少量</el-radio>
                    <el-radio label="空水">空水</el-radio>
                  </el-radio-group>
                </el-form-item>
              </div>
            </section>

            <section class="handover-section">
              <div class="handover-section__header">
                <h4>车辆验收</h4>
                <p>按外观、内饰、轮胎、仪表分区记录，新损伤需在异常说明里单独写明。</p>
              </div>
              <div class="handover-grid">
                <el-form-item label="外观与车身">
                  <el-checkbox-group v-model="activeFulfillmentActionDraft.exteriorIssues" class="choice-grid">
                    <el-checkbox label="车身四周正常">车身四周正常</el-checkbox>
                    <el-checkbox label="玻璃正常">玻璃正常</el-checkbox>
                    <el-checkbox label="灯具正常">灯具正常</el-checkbox>
                    <el-checkbox label="后视镜正常">后视镜正常</el-checkbox>
                    <el-checkbox label="有已有划痕">有已有划痕</el-checkbox>
                    <el-checkbox label="有新增损伤">有新增损伤</el-checkbox>
                  </el-checkbox-group>
                  <el-input v-model="activeFulfillmentActionDraft.exteriorStatus" placeholder="补充说明，可选" />
                </el-form-item>
                <el-form-item label="内饰与卫生">
                  <el-checkbox-group v-model="activeFulfillmentActionDraft.interiorIssues" class="choice-grid">
                    <el-checkbox label="座椅正常">座椅正常</el-checkbox>
                    <el-checkbox label="地板正常">地板正常</el-checkbox>
                    <el-checkbox label="厨卫正常">厨卫正常</el-checkbox>
                    <el-checkbox label="无明显异味">无明显异味</el-checkbox>
                    <el-checkbox label="有污渍">有污渍</el-checkbox>
                    <el-checkbox label="有内饰破损">有内饰破损</el-checkbox>
                  </el-checkbox-group>
                  <el-input v-model="activeFulfillmentActionDraft.interiorStatus" placeholder="补充说明，可选" />
                </el-form-item>
                <el-form-item label="轮胎与底盘可视项">
                  <el-radio-group v-model="activeFulfillmentActionDraft.tireStatusOption" class="choice-row">
                    <el-radio label="轮胎正常">轮胎正常</el-radio>
                    <el-radio label="胎压需复核">胎压需复核</el-radio>
                    <el-radio label="轮胎/底盘异常">轮胎/底盘异常</el-radio>
                  </el-radio-group>
                  <el-input v-model="activeFulfillmentActionDraft.tireStatus" placeholder="补充说明，可选" />
                </el-form-item>
                <el-form-item label="仪表与告警">
                  <el-radio-group v-model="activeFulfillmentActionDraft.dashboardStatusOption" class="choice-row">
                    <el-radio label="仪表正常">仪表正常</el-radio>
                    <el-radio label="有告警待确认">有告警待确认</el-radio>
                    <el-radio label="设备未通电">设备未通电</el-radio>
                  </el-radio-group>
                  <el-input v-model="activeFulfillmentActionDraft.dashboardStatus" placeholder="补充说明，可选" />
                </el-form-item>
              </div>
            </section>

            <section class="handover-section">
              <div class="handover-section__header">
                <h4>房车系统与随车物品</h4>
                <p>房车交付要额外确认生活系统、钥匙证件和随车设备。</p>
              </div>
              <div class="handover-grid">
                <el-form-item label="生活系统">
                  <el-checkbox-group v-model="activeFulfillmentActionDraft.rvLivingSystemItems" class="choice-grid">
                    <el-checkbox label="清水正常">清水正常</el-checkbox>
                    <el-checkbox label="灰黑水已确认">灰黑水已确认</el-checkbox>
                    <el-checkbox label="电源正常">电源正常</el-checkbox>
                    <el-checkbox label="空调正常">空调正常</el-checkbox>
                    <el-checkbox label="冰箱正常">冰箱正常</el-checkbox>
                    <el-checkbox label="炉具/热水正常">炉具/热水正常</el-checkbox>
                    <el-checkbox label="发电机/外接电正常">发电机/外接电正常</el-checkbox>
                  </el-checkbox-group>
                  <el-input v-model="activeFulfillmentActionDraft.rvLivingSystemStatus" placeholder="补充说明，可选" />
                </el-form-item>
                <el-form-item label="随车设备">
                  <el-checkbox-group v-model="activeFulfillmentActionDraft.equipmentItems" class="choice-grid">
                    <el-checkbox label="钥匙齐全">钥匙齐全</el-checkbox>
                    <el-checkbox label="充电线齐全">充电线齐全</el-checkbox>
                    <el-checkbox label="遮阳棚正常">遮阳棚正常</el-checkbox>
                    <el-checkbox label="桌椅齐全">桌椅齐全</el-checkbox>
                    <el-checkbox label="床品齐全">床品齐全</el-checkbox>
                    <el-checkbox label="厨具齐全">厨具齐全</el-checkbox>
                    <el-checkbox label="灭火器有效">灭火器有效</el-checkbox>
                  </el-checkbox-group>
                  <el-input v-model="activeFulfillmentActionDraft.equipmentStatus" placeholder="缺失或异常说明，可选" />
                </el-form-item>
                <el-form-item label="资料证件">
                  <el-checkbox-group v-model="activeFulfillmentActionDraft.documentItems" class="choice-grid">
                    <el-checkbox label="行驶证已核对">行驶证已核对</el-checkbox>
                    <el-checkbox label="保单已核对">保单已核对</el-checkbox>
                    <el-checkbox label="租赁协议已确认">租赁协议已确认</el-checkbox>
                    <el-checkbox label="救援电话已告知">救援电话已告知</el-checkbox>
                    <el-checkbox label="交接单已确认">交接单已确认</el-checkbox>
                  </el-checkbox-group>
                  <el-input v-model="activeFulfillmentActionDraft.documentStatus" placeholder="补充说明，可选" />
                </el-form-item>
                <el-form-item label="客户确认">
                  <el-radio-group v-model="activeFulfillmentActionDraft.customerConfirmationOption" class="choice-row">
                    <el-radio label="客户已讲解并签收">客户已讲解并签收</el-radio>
                    <el-radio label="客户已签收但有备注">客户已签收但有备注</el-radio>
                    <el-radio label="客户有异议待处理">客户有异议待处理</el-radio>
                  </el-radio-group>
                  <el-input v-model="activeFulfillmentActionDraft.customerConfirmation" placeholder="补充说明，可选" />
                </el-form-item>
              </div>
            </section>

            <section class="handover-section">
              <div class="handover-section__header">
                <h4>照片与签收</h4>
                <p>建议上传整车四角、内饰、仪表里程/油电水、房车生活系统、损伤近照和客户签收凭证。</p>
              </div>
              <div class="evidence-upload-grid">
                <div class="evidence-upload-card">
                  <div class="evidence-upload-card__head">
                    <strong>现场照片</strong>
                    <el-button
                      size="small"
                      :loading="fulfillmentEvidenceUploadingTaskId === activeFulfillmentActionTask.id && fulfillmentEvidenceUploadKind === 'photos'"
                      @click="openFulfillmentEvidenceUpload(activeFulfillmentActionTask, 'photos')"
                    >
                      上传现场照片
                    </el-button>
                  </div>
                  <div v-if="activeFulfillmentActionDraft.photoAssetIds?.length" class="evidence-preview-grid">
                    <PrivateAssetImage
                      v-for="assetId in activeFulfillmentActionDraft.photoAssetIds"
                      :key="assetId"
                      :asset-id="assetId"
                      alt="现场照片"
                    />
                  </div>
                  <p v-else class="empty-hint">上传后会直接显示缩略图。</p>
                </div>

                <div class="evidence-upload-card">
                  <div class="evidence-upload-card__head">
                    <strong>签收凭证</strong>
                    <el-button
                      size="small"
                      :loading="fulfillmentEvidenceUploadingTaskId === activeFulfillmentActionTask.id && fulfillmentEvidenceUploadKind === 'signature'"
                      @click="openFulfillmentEvidenceUpload(activeFulfillmentActionTask, 'signature')"
                    >
                      上传签收凭证
                    </el-button>
                  </div>
                  <div v-if="activeFulfillmentActionDraft.signatureAssetId" class="evidence-preview-grid">
                    <PrivateAssetImage
                      :asset-id="activeFulfillmentActionDraft.signatureAssetId"
                      alt="签收凭证"
                    />
                  </div>
                  <p v-else class="empty-hint">签名、客户确认单或交接单照片会显示在这里。</p>
                </div>
              </div>
            </section>

            <section class="handover-section">
              <div class="handover-section__header">
                <h4>结论与异常</h4>
              </div>
              <div class="handover-grid">
                <el-form-item label="处理备注">
                  <el-input v-model="activeFulfillmentActionDraft.note" placeholder="用于同步现场说明，可选" />
                </el-form-item>
                <el-form-item label="费用金额">
                  <el-input v-model="activeFulfillmentActionDraft.costYuan" placeholder="元，选填" />
                </el-form-item>
                <el-form-item v-if="activeFulfillmentActionTask.taskType === 'return'" label="损伤摘要">
                  <el-input v-model="activeFulfillmentActionDraft.damageSummary" placeholder="无损伤或填写损伤情况" />
                </el-form-item>
                <el-form-item v-if="activeFulfillmentActionTask.taskType === 'return'" label="超时分钟">
                  <el-input v-model="activeFulfillmentActionDraft.overtimeMinutes" placeholder="选填" />
                </el-form-item>
                <el-form-item
                  v-if="activeFulfillmentActionTask.taskType === 'return' || activeFulfillmentActionTask.taskType === 'cleaning'"
                  :label="activeFulfillmentActionTask.taskType === 'cleaning' ? '整备结论' : '清洁状态'"
                >
                  <el-input v-model="activeFulfillmentActionDraft.cleaningStatus" placeholder="例如 已清洁入库" />
                </el-form-item>
                <el-form-item label="异常说明">
                  <el-input v-model="activeFulfillmentActionDraft.issueSummary" type="textarea" :rows="3" placeholder="无异常可留空；有异常请说明责任、处理方案和是否影响交付" />
                </el-form-item>
                <el-form-item label="交付/验车结论" class="handover-grid__wide">
                  <el-input
                    v-model="activeFulfillmentActionDraft.summary"
                    type="textarea"
                    :rows="3"
                    placeholder="例如车辆外观正常、油电水已确认、资料已核对、客户已签收"
                  />
                </el-form-item>
              </div>
            </section>
          </el-form>
        </div>
      </template>

      <template #footer>
        <el-button @click="closeFulfillmentEvidenceDialog">取消</el-button>
        <el-button
          v-if="activeFulfillmentActionTask"
          :type="activeFulfillmentActionTask.taskType === 'pickup' ? 'primary' : 'success'"
          :loading="fulfillmentActingTaskId === activeFulfillmentActionTask.id && fulfillmentActionKind === 'complete'"
          @click="confirmCompleteFulfillmentTask(activeFulfillmentActionTask)"
        >
          提交资料并完成
        </el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup lang="ts">
import { queryAdminFinanceRefund, reviewAdminFinanceRefund } from '@/api/finance'
import type { RefundSummaryItem } from '@/api/types/orders'
import { FINANCE_REFUND_APPROVE_SECOND_CONFIRM_TEXT } from '../../finance/finance-page-logic'
import ReturnChargePanel from '../../fulfillment/ReturnChargePanel.vue'
import { request as requestAcceptance } from '../../../api/http'
import VehicleAcceptanceDraft from '../../fulfillment/VehicleAcceptanceDraft.vue'
import HandoffDelegationRequest from '../../fulfillment/HandoffDelegationRequest.vue'
import HandoffDelegationReview from '../../fulfillment/HandoffDelegationReview.vue'
const unifiedAcceptanceEnabled = import.meta.env.VITE_UNIFIED_ACCEPTANCE_ENABLED === 'true'
import { computed, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import {
  ElAlert,
  ElButton,
  ElCard,
  ElCheckbox,
  ElCheckboxGroup,
  ElDatePicker,
  ElDescriptions,
  ElDescriptionsItem,
  ElDialog,
  ElEmpty,
  ElForm,
  ElFormItem,
  ElIcon,
  ElInput,
  ElMessage,
  ElMessageBox,
  ElOption,
  ElRadio,
  ElRadioGroup,
  ElSelect,
  ElTimeline,
  ElTimelineItem,
  ElTag
} from 'element-plus'
import { FolderOpened, RefreshLeft } from '@element-plus/icons-vue'
import {
  assignFulfillmentTask,
  createFulfillmentTask,
  fetchFulfillmentAssignees,
  fetchFulfillmentTasks,
  updateFulfillmentTaskStatus,
  uploadFulfillmentTaskEvidence
} from '@/api/fulfillment'
import { fetchAdminVehicles } from '@/api/vehicles'
import type { AdminVehicleRecord } from '@/api/types/vehicles'
import {
  archiveOrder,
  changeOrderFulfillmentVehicle,
  replaceVehicleDuringRental,
  previewOrderFulfillmentVehicle,
  adjustAdminOrderAmount,
  createRentalAdditionalCharge,
  cancelRentalAdditionalCharge,
  createDeliveryCharge,
  getDeliveryChargeOptions,
  type DeliveryChargeOption,
  cancelOrder,
  rejectOrderCancellation,
  fetchOrderDetail,
  reviewAdminOrderDecision,
  unarchiveOrder
} from '@/api/order'
import type { FulfillmentAssignee, FulfillmentTaskRecord, FulfillmentTaskStatus } from '@/api/types/fulfillment'
import type { ReviewAdminOrderDecisionResult, OrderRecord } from '@/api/types/orders'
import OrderSummaryPanel from '../components/OrderSummaryPanel.vue'
import SpecialOfferWrongReturnActions from '../components/SpecialOfferWrongReturnActions.vue'
import PrivateProofImage from '../components/PrivateProofImage.vue'
import PrivateAssetImage from '../../hosting/components/PrivateAssetImage.vue'
import {
  buildFulfillmentTaskActionPlan,
  buildFulfillmentTaskSubmitPlan,
  createFulfillmentTaskCardDisplay,
  normalizeFulfillmentTaskListPayload,
  type FulfillmentTaskActionDraft,
  type FulfillmentTaskDraft
} from '@/modules/fulfillment/task-page-logic'
import { buildTaskFocusNotice, parseTaskFocusQuery } from '@/modules/fulfillment/task-focus'
import {
  buildOrderDetailActionPlan,
  buildOrderLifecycleStep,
  buildOrderDecisionPlan,
  buildOrderDetailFulfillmentQuery,
  buildOrderDetailRouteChangePlan,
  canReviewOrderDecision,
  createOrderDetailActionCoordinator,
  createOrderDetailActionSnapshot,
  createOrderDetailFulfillmentLoadCoordinator,
  createOrderDetailFulfillmentSnapshot,
  evaluateOrderDetailLoad,
  normalizeOrderDetailPayload,
  normalizeOrderDetailTarget
} from '../order-detail-page-logic'
import { formatOrderBookingExtras } from '../order-list-page-logic'
import { getAdditionalChargeStatusName, getBenefitRefundStatusName, getGuaranteeLedgerTitle, getRefundReasonText, getRefundSettlementStatusName, getRefundStatusName } from '../rental-refund-display'
import {
  buildOrderArchiveReasonPlan,
  canArchiveOrder,
  canCancelOrder,
  canUnarchiveOrder,
  formatAmount,
  formatDateTime,
  getOrderStatusName,
  getOrderStatusTagType
} from '../order-utils'

import { useAuthStore } from '@/stores/auth'

const auth = useAuthStore()
const route = useRoute()
const router = useRouter()

const detail = ref<OrderRecord | null>(null)
const driverLicensePhotosVisible = ref(false)
const hasDriverLicensePhotos = computed(() => Boolean(detail.value?.driverLicenseSnapshot?.frontAssetId || detail.value?.driverLicenseSnapshot?.backAssetId))
const maskedDriverLicenseNo = computed(() => {
  const value = detail.value?.driverLicenseSnapshot?.licenseNo || ''
  if (!value) return '--'
  if (value.includes('*')) return value
  return value.length <= 4 ? '****' : `${value.slice(0, 2)}****${value.slice(-2)}`
})
const summaryFormatAmount = (value: unknown) => formatAmount(typeof value === 'number' ? value : undefined)
const summaryFormatDateTime = (value: unknown) => formatDateTime(typeof value === 'string' ? value : undefined)
const summaryStatusTagType = (value: string | Pick<OrderRecord, 'status'>) => getOrderStatusTagType(value) ?? 'info'
const summaryStatusName = (value: string | Pick<OrderRecord, 'status'>) => getOrderStatusName(value)
const loading = ref(false)
const busy = ref(false)
const errorMessage = ref('')
const fulfillmentLoading = ref(false)
const deliveryVehicles = ref<AdminVehicleRecord[]>([])
const deliveryVehicleEditorVisible = ref(false)
const deliveryVehicleLoading = ref(false)
const deliveryVehicleSaving = ref(false)
const deliveryVehicleQuoting = ref(false)
const deliveryVehicleQuote = ref<Awaited<ReturnType<typeof previewOrderFulfillmentVehicle>> | null>(null)
const deliveryVehicleId = ref('')
const deliveryVehicleReason = ref('')
const fulfillmentSaving = ref(false)
const fulfillmentActingTaskId = ref('')
const fulfillmentActionKind = ref<'advance' | 'complete' | ''>('')
const fulfillmentMessage = ref('')
const fulfillmentMessageType = ref<'success' | 'warning'>('success')
const fulfillmentTasks = ref<FulfillmentTaskRecord[]>([])
const fulfillmentAssignees = ref<FulfillmentAssignee[]>([])
const fulfillmentEditingTaskId = ref('')
const fulfillmentEditingActionTaskId = ref('')
const fulfillmentEvidenceDialogVisible = ref(false)
const fulfillmentEvidenceInput = ref<HTMLInputElement | null>(null)
const fulfillmentEvidenceUploadTaskId = ref('')
const fulfillmentEvidenceUploadKind = ref<'photos' | 'signature' | ''>('')
const fulfillmentEvidenceUploadingTaskId = ref('')
const showFulfillmentSupplementForm = ref(false)
const fulfillmentActionDrafts = ref<Record<string, FulfillmentTaskActionDraft>>({})
const fulfillmentDraftTask = ref<FulfillmentTaskDraft>({
  orderNo: '',
  taskType: 'incident_followup',
  assigneeId: '',
  dueAt: ''
})

const orderDetailTarget = computed(() =>
  normalizeOrderDetailTarget(route.params.orderIdOrOrderNo as string | string[] | undefined)
)
const orderIdOrOrderNo = computed(() =>
  orderDetailTarget.value.status === 'ready' ? orderDetailTarget.value.target : ''
)
const fulfillmentQueryPlan = computed(() => buildOrderDetailFulfillmentQuery(detail.value))
const lifecycleStep = computed(() => buildOrderLifecycleStep(detail.value))
const specialOfferReturnTaskId = computed(() => fulfillmentTasks.value.find(task => task.taskType === 'return')?.id)
const duringRental = computed(() => detail.value?.status === 'in_use')
const canChangeDeliveryVehicle = computed(() => Boolean(
  detail.value && !detail.value.isSpecialOffer && !detail.value.specialOfferId && (duringRental.value || ['paid', 'ready'].includes(lifecycleStep.value.currentStatus)) &&
  detail.value.canChangeDeliveryVehicle !== false && detail.value.cancellationRequestStatus !== 'pending' &&
  auth.hasPermission('fulfillment.dispatch')
))
const activeFulfillmentTaskFocus = computed(() => parseTaskFocusQuery(route.query))
const fulfillmentTaskRows = computed(() =>
  fulfillmentTasks.value.map((task) => ({
    task,
    isHandover: isRentalHandover(task),
    display: createFulfillmentTaskCardDisplay(task)
  }))
)
const currentHandover = computed(() => fulfillmentTasks.value.find(task =>
  isRentalHandover(task) && ['pending', 'accepted', 'in_progress'].includes(task.status.code)
))
const activeFulfillmentActionTask = computed(() =>
  fulfillmentTasks.value.find((task) => task.id === fulfillmentEditingActionTaskId.value) ?? null
)
const activeFulfillmentActionDraft = computed(() => {
  const taskId = activeFulfillmentActionTask.value?.id
  return taskId ? fulfillmentActionDrafts.value[taskId] : undefined
})
const fulfillmentLoadCoordinator = createOrderDetailFulfillmentLoadCoordinator()
const detailActionCoordinator = createOrderDetailActionCoordinator()
let detailLoadSequence = 0

async function runOrderDetailAction<T>(options: {
  action: 'cancel' | 'archive' | 'unarchive'
  orderId: string
  orderNo: string
  execute: (snapshot: Readonly<{ action: 'cancel' | 'archive' | 'unarchive'; orderId: string; orderNo: string }>) => Promise<T>
  successMessage: string
  errorMessage: string
}) {
  const snapshot = createOrderDetailActionSnapshot(options)
  busy.value = true
  return detailActionCoordinator.run({
    snapshot,
    execute: () => options.execute(snapshot),
    onSuccess: async () => {
      ElMessage.success(options.successMessage)
      await loadDetail({ force: true })
    },
    onError: (error) => {
      errorMessage.value = error instanceof Error ? error.message : options.errorMessage
    },
    onFinally: () => {
      busy.value = false
    }
  })
}

function getPaymentMethodName(paymentMethod?: string, transferProofSubmitted?: boolean) {
  if (!paymentMethod && transferProofSubmitted) {
    return '线下转账'
  }

  return (
    {
      bank_transfer: '线下转账',
      balance: '余额支付',
      wechat: '微信支付',
      alipay: '支付宝支付'
    }[paymentMethod || ''] || '--'
  )
}

function getPaymentStatusName(paymentStatus?: string, transferProofSubmitted?: boolean) {
  if (paymentMethodIsBankTransfer(paymentStatus, transferProofSubmitted, detail.value?.paymentSummary?.paymentMethod)) {
    return (
      {
        pending: '待审核',
        success: '审核通过',
        failed: '审核驳回',
        cancelled: '已取消'
      }[paymentStatus || ''] || '待审核'
    )
  }

  if (!paymentStatus && transferProofSubmitted) {
    return '已提交凭证'
  }

  return (
    {
      pending: '待支付 / 待回查',
      success: '支付成功',
      failed: '支付失败',
      cancelled: '支付取消'
    }[paymentStatus || ''] || '暂无支付记录'
  )
}

function getPaymentStatusTagType(paymentStatus?: string, transferProofSubmitted?: boolean) {
  if (paymentMethodIsBankTransfer(paymentStatus, transferProofSubmitted, detail.value?.paymentSummary?.paymentMethod)) {
    return (
      {
        pending: 'warning',
        success: 'success',
        failed: 'danger',
        cancelled: 'info'
      }[paymentStatus || ''] || 'warning'
    ) as 'success' | 'warning' | 'danger' | 'info'
  }

  if (!paymentStatus && transferProofSubmitted) {
    return 'warning'
  }

  return (
    {
      pending: 'warning',
      success: 'success',
      failed: 'danger',
      cancelled: 'info'
    }[paymentStatus || ''] || 'info'
  ) as 'success' | 'warning' | 'danger' | 'info'
}

function paymentMethodIsBankTransfer(
  paymentStatus?: string,
  transferProofSubmitted?: boolean,
  paymentMethod?: string
) {
  return paymentMethod === 'bank_transfer' || (!paymentStatus && transferProofSubmitted)
}

function getProofReviewStatusName(order: OrderRecord) {
  const reviewStatus = order.latestTransferProofReviewStatus || order.paymentSummary?.reviewStatus
  return getSingleProofReviewStatusName(reviewStatus)
}

function getSingleProofReviewStatusName(reviewStatus?: string | null) {
  return (
    {
      pending: '待审核',
      approved: '已通过',
      rejected: '已驳回'
    }[reviewStatus || ''] || '--'
  )
}

function getTimelineType(category: string) {
  if (['payment', 'renewal'].includes(category)) {
    return 'warning'
  }

  if (['incident', 'resolution', 'expense', 'guarantee', 'vendor_settlement'].includes(category)) {
    return 'success'
  }

  if (category === 'fulfillment') {
    return 'primary'
  }

  return 'info'
}

function formatTimelineAmount(amount?: number) {
  return typeof amount === 'number' && Number.isFinite(amount) && amount > 0 ? formatAmount(amount) : ''
}

function formatFulfillmentDateTime(value?: string | null) {
  return formatDateTime(value || undefined)
}

function ensureFulfillmentActionDraft(taskId: string) {
  const currentDrafts = fulfillmentActionDrafts.value
  if (!currentDrafts[taskId]) {
    fulfillmentActionDrafts.value = {
      ...currentDrafts,
      [taskId]: {
        note: '',
        summary: '',
        mileage: '',
        fuelLevel: '',
        batteryLevel: '',
        waterLevel: '',
        equipmentStatus: '',
        equipmentItems: [],
        exteriorStatus: '',
        exteriorIssues: [],
        interiorStatus: '',
        interiorIssues: [],
        tireStatus: '',
        tireStatusOption: '轮胎正常',
        dashboardStatus: '',
        dashboardStatusOption: '仪表正常',
        rvLivingSystemStatus: '',
        rvLivingSystemItems: [],
        documentStatus: '',
        documentItems: [],
        customerConfirmation: '',
        customerConfirmationOption: '',
        photoAssetIds: [],
        signatureAssetId: '',
        costYuan: '',
        issueSummary: '',
        damageSummary: '',
        overtimeMinutes: '',
        cleaningStatus: ''
      }
    }
  }

  return fulfillmentActionDrafts.value[taskId]
}

function clearFulfillmentActionEditor(taskId: string) {
  if (!taskId) {
    return
  }

  const nextDrafts = { ...fulfillmentActionDrafts.value }
  delete nextDrafts[taskId]
  fulfillmentActionDrafts.value = nextDrafts
  fulfillmentEditingActionTaskId.value = ''
  fulfillmentEvidenceDialogVisible.value = false
}

function isEditingFulfillmentAction(taskId?: string | null) {
  return Boolean(taskId && fulfillmentEditingActionTaskId.value === taskId)
}

function toggleFulfillmentActionEditor(task: FulfillmentTaskRecord) {
  const taskId = typeof task.id === 'string' ? task.id.trim() : ''
  if (!taskId) {
    return
  }

  if (fulfillmentEditingActionTaskId.value === taskId) {
    clearFulfillmentActionEditor(taskId)
    return
  }

  ensureFulfillmentActionDraft(taskId)
  fulfillmentEditingActionTaskId.value = taskId
  fulfillmentEvidenceDialogVisible.value = true
}

function closeFulfillmentEvidenceDialog() {
  fulfillmentEvidenceDialogVisible.value = false
}

function getFulfillmentDialogTitle(task: FulfillmentTaskRecord) {
  if (task.taskType === 'return') {
    return '还车回收'
  }

  if (task.taskType === 'cleaning') {
    return '售后整备'
  }

  if (task.taskType === 'maintenance') {
    return '维修保养'
  }

  return '取车交付'
}

function appendFulfillmentDraftAssetIds(taskId: string, kind: 'photos' | 'signature', assetIds: string[]) {
  if (!taskId || assetIds.length === 0) {
    return
  }

  const draft = ensureFulfillmentActionDraft(taskId)
  if (kind === 'signature') {
    draft.signatureAssetId = assetIds[0]?.trim() || ''
    return
  }
  draft.photoAssetIds = Array.from(new Set([
    ...(draft.photoAssetIds ?? []),
    ...assetIds.map((item) => item.trim()).filter(Boolean)
  ]))
}

function openFulfillmentEvidenceUpload(task: FulfillmentTaskRecord, kind: 'photos' | 'signature') {
  const taskId = typeof task.id === 'string' ? task.id.trim() : ''
  if (!taskId) {
    fulfillmentMessage.value = '缺少现场执行记录 ID'
    fulfillmentMessageType.value = 'warning'
    return
  }

  ensureFulfillmentActionDraft(taskId)
  fulfillmentEditingActionTaskId.value = taskId
  fulfillmentEvidenceUploadTaskId.value = taskId
  fulfillmentEvidenceUploadKind.value = kind

  if (fulfillmentEvidenceInput.value) {
    fulfillmentEvidenceInput.value.value = ''
    fulfillmentEvidenceInput.value.click()
  }
}

async function handleFulfillmentEvidenceSelected(event: Event) {
  const input = event.target as HTMLInputElement
  const files = Array.from(input.files ?? [])
  const taskId = fulfillmentEvidenceUploadTaskId.value
  const kind = fulfillmentEvidenceUploadKind.value

  if (!taskId || !kind || files.length === 0) {
    return
  }

  fulfillmentEvidenceUploadingTaskId.value = taskId
  fulfillmentMessage.value = ''

  try {
    const uploaded = await Promise.all(files.map((file) => uploadFulfillmentTaskEvidence(taskId, file)))
    appendFulfillmentDraftAssetIds(taskId, kind, uploaded.map((item) => item.id))
    ElMessage.success(kind === 'signature' ? '签收凭证已上传' : '现场照片已上传')
  } catch (error) {
    fulfillmentMessage.value = error instanceof Error ? error.message : '现场资料上传失败'
    fulfillmentMessageType.value = 'warning'
  } finally {
    fulfillmentEvidenceUploadingTaskId.value = ''
    fulfillmentEvidenceUploadTaskId.value = ''
    fulfillmentEvidenceUploadKind.value = ''
    input.value = ''
  }
}

function resetFulfillmentDraftForOrder(orderNo: string) {
  fulfillmentEditingTaskId.value = ''
  fulfillmentDraftTask.value = {
    orderNo,
    taskType: 'incident_followup',
    assigneeId: '',
    dueAt: ''
  }
}

function resetFulfillmentDraft() {
  resetFulfillmentDraftForOrder(detail.value?.orderNo || '')
}

function isRentalHandover(task: FulfillmentTaskRecord) {
  return task.taskType === 'pickup' || task.taskType === 'return'
}

function clearFulfillmentPanelData() {
  fulfillmentTasks.value = []
  fulfillmentAssignees.value = []
}

function startFulfillmentAssignTask(task: FulfillmentTaskRecord) {
  if (isRentalHandover(task)) return
  showFulfillmentSupplementForm.value = true
  fulfillmentEditingTaskId.value = task.id || ''
  fulfillmentDraftTask.value = {
    orderNo: task.orderNo || detail.value?.orderNo || '',
    taskType: task.taskType,
    assigneeId: task.assigneeId || '',
    dueAt: task.dueAt ? task.dueAt.replace('T', ' ').replace('Z', '').slice(0, 19) : ''
  }
}

function toggleFulfillmentSupplementForm() {
  showFulfillmentSupplementForm.value = !showFulfillmentSupplementForm.value
  if (!showFulfillmentSupplementForm.value) {
    resetFulfillmentDraft()
  }
}

function applyFulfillmentTaskFocus() {
  const focus = activeFulfillmentTaskFocus.value

  if (!focus) {
    if (String(route.query.tab || '') === 'fulfillment') {
      fulfillmentMessage.value = '已切换到订单流转记录，可回看现场节点或补录异常处理。'
      fulfillmentMessageType.value = 'success'
    } else {
      fulfillmentMessage.value = ''
    }
    return
  }

  const matchedTask = fulfillmentTasks.value.find((task) => task.id === focus.taskId) ?? null
  if (matchedTask && isRentalHandover(matchedTask)) {
    fulfillmentMessage.value = `已定位${matchedTask.taskType === 'pickup' ? '取车交付记录' : '还车回收记录'} ${matchedTask.taskNo}`
    fulfillmentMessageType.value = 'success'
    return
  }
  const notice = buildTaskFocusNotice(focus, matchedTask)

  if (!notice) {
    fulfillmentMessage.value = ''
    return
  }

  fulfillmentMessage.value = notice.message
  fulfillmentMessageType.value = notice.type

  if (matchedTask && notice.shouldStartAssign) {
    startFulfillmentAssignTask(matchedTask)
  }
}

async function loadFulfillmentPanel() {
  const currentDetail = detail.value
  if (!currentDetail) {
    fulfillmentLoadCoordinator.invalidate()
    fulfillmentLoading.value = false
    clearFulfillmentPanelData()
    fulfillmentMessage.value = '缺少订单详情'
    fulfillmentMessageType.value = 'warning'
    return 'invalid'
  }

  const queryPlan = buildOrderDetailFulfillmentQuery(currentDetail)

  if (queryPlan.status === 'invalid') {
    fulfillmentLoadCoordinator.invalidate()
    fulfillmentLoading.value = false
    clearFulfillmentPanelData()
    fulfillmentMessage.value = queryPlan.message
    fulfillmentMessageType.value = 'warning'
    return 'invalid'
  }

  const snapshot = createOrderDetailFulfillmentSnapshot(currentDetail)
  fulfillmentLoading.value = true
  fulfillmentMessage.value = ''

  return fulfillmentLoadCoordinator.run({
    snapshot,
    load: (loadSnapshot) => Promise.all([
      fetchFulfillmentTasks({ ...loadSnapshot.query! }),
      fetchFulfillmentAssignees().catch(() => [])
    ]),
    onSuccess: ([taskPayload, assigneePayload], loadSnapshot) => {
      fulfillmentTasks.value = normalizeFulfillmentTaskListPayload(taskPayload).tasks
      fulfillmentAssignees.value = Array.isArray(assigneePayload) ? assigneePayload : []
      resetFulfillmentDraftForOrder(loadSnapshot.orderNo)
      applyFulfillmentTaskFocus()
    },
    onError: (error) => {
      clearFulfillmentPanelData()
      fulfillmentMessage.value = error instanceof Error ? error.message : '订单流转记录加载失败'
      fulfillmentMessageType.value = 'warning'
    },
    onFinally: () => {
      fulfillmentLoading.value = false
    }
  })
}

async function openDeliveryVehicleEditor() {
  const order = detail.value
  const storeId = order?.pickupStoreId || order?.pickupStore?.id
  if (!order || !storeId) return

  deliveryVehicleEditorVisible.value = true
  deliveryVehicleLoading.value = true
  deliveryVehicles.value = []
  deliveryVehicleId.value = ''
  deliveryVehicleReason.value = ''
  deliveryVehicleQuote.value = null
  try {
    const { vehicles } = await fetchAdminVehicles({ storeId, status: 'available', businessForm: 'rental', page: 1, pageSize: 50 })
    if (detail.value?.id === order.id && deliveryVehicleEditorVisible.value) {
      deliveryVehicles.value = vehicles.filter((vehicle) => vehicle.id !== (order.vehicleId || order.vehicle?.id))
    }
  } catch (error) {
    if (detail.value?.id === order.id) ElMessage.error(error instanceof Error ? error.message : '可用车辆加载失败')
  } finally {
    deliveryVehicleLoading.value = false
  }
}

async function previewDeliveryVehicle() {
  const order = detail.value
  const vehicleId = deliveryVehicleId.value
  if (!order || !vehicleId || deliveryVehicleQuoting.value) return
  deliveryVehicleQuoting.value = true
  deliveryVehicleQuote.value = null
  try {
    const quote = await previewOrderFulfillmentVehicle(order.orderNo, vehicleId)
    if (detail.value?.id === order.id && deliveryVehicleId.value === vehicleId && deliveryVehicleEditorVisible.value) {
      deliveryVehicleQuote.value = quote
    }
  } catch (error) {
    if (detail.value?.id === order.id) ElMessage.error(error instanceof Error ? error.message : '核算换车差价失败')
  } finally {
    deliveryVehicleQuoting.value = false
  }
}

async function saveDeliveryVehicle() {
  const order = detail.value
  const vehicleId = deliveryVehicleId.value
  const quote = deliveryVehicleQuote.value
  if (!order || !vehicleId || (!duringRental.value && !quote) || deliveryVehicleSaving.value || !canChangeDeliveryVehicle.value) return

  deliveryVehicleSaving.value = true
  try {
    if (duringRental.value) {
      const previousVehicleId = order.vehicleId || order.vehicle?.id
      if (!previousVehicleId || !deliveryVehicleReason.value.trim()) return
      await replaceVehicleDuringRental(order.orderNo, previousVehicleId, vehicleId, deliveryVehicleReason.value.trim())
    } else if (quote) {
      await changeOrderFulfillmentVehicle({ orderIdOrOrderNo: order.orderNo, vehicleId, reason: deliveryVehicleReason.value, quoteVersion: quote.quoteVersion })
    }
    if (detail.value?.id === order.id) {
      deliveryVehicleEditorVisible.value = false
      ElMessage.success('交付车辆已更换')
      await loadDetail({ force: true })
    }
  } catch (error) {
    if (detail.value?.id === order.id) ElMessage.error(error instanceof Error ? error.message : '更换交付车辆失败')
  } finally {
    deliveryVehicleSaving.value = false
  }
}

async function handleSubmitFulfillmentTask() {
  const submitPlan = buildFulfillmentTaskSubmitPlan({
    creating: fulfillmentSaving.value,
    editingTaskId: fulfillmentEditingTaskId.value,
    draftTask: fulfillmentDraftTask.value
  })

  if (submitPlan.status === 'busy') {
    return 'busy'
  }

  if (submitPlan.status === 'invalid') {
    fulfillmentMessage.value = submitPlan.message
    fulfillmentMessageType.value = 'warning'
    return submitPlan.reason
  }

  fulfillmentSaving.value = true
  fulfillmentMessage.value = ''

  try {
    if (submitPlan.status === 'assign') {
      await assignFulfillmentTask(submitPlan.taskId, submitPlan.payload)
      ElMessage.success('现场执行记录已完成调整')
    } else {
      await createFulfillmentTask(submitPlan.payload)
      ElMessage.success('现场执行记录已补录')
    }

    await loadFulfillmentPanel()
    resetFulfillmentDraft()
    return 'saved'
  } catch (error) {
    fulfillmentMessage.value = error instanceof Error ? error.message : '现场执行记录保存失败'
    fulfillmentMessageType.value = 'warning'
    return 'error'
  } finally {
    fulfillmentSaving.value = false
  }
}

async function runFulfillmentTaskAction(
  task: FulfillmentTaskRecord,
  nextStatus: Exclude<FulfillmentTaskStatus, 'pending'>,
  kind: 'advance' | 'complete'
) {
  const taskId = typeof task.id === 'string' ? task.id.trim() : ''
  const draft = taskId ? ensureFulfillmentActionDraft(taskId) : undefined
  const actionPlan = buildFulfillmentTaskActionPlan({
    task,
    nextStatus,
    draft,
    acting: Boolean(fulfillmentActingTaskId.value)
  })

  if (actionPlan.status === 'busy') {
    return 'busy'
  }

  if (actionPlan.status === 'invalid') {
    fulfillmentMessage.value = actionPlan.message
    fulfillmentMessageType.value = 'warning'
    return actionPlan.reason
  }

  fulfillmentActingTaskId.value = actionPlan.taskId
  fulfillmentActionKind.value = kind
  fulfillmentMessage.value = ''

  try {
    await updateFulfillmentTaskStatus(actionPlan.taskId, actionPlan.payload)
    ElMessage.success(actionPlan.successMessage)
    if (kind === 'complete') {
      clearFulfillmentActionEditor(actionPlan.taskId)
    }
    await loadFulfillmentPanel()
    return 'saved'
  } catch (error) {
    fulfillmentMessage.value = error instanceof Error ? error.message : '现场执行记录状态更新失败'
    fulfillmentMessageType.value = 'warning'
    return 'error'
  } finally {
    fulfillmentActingTaskId.value = ''
    fulfillmentActionKind.value = ''
  }
}

function handleAdvanceFulfillmentTask(
  task: FulfillmentTaskRecord,
  nextStatus: Exclude<FulfillmentTaskStatus, 'pending' | 'completed' | 'cancelled'>
) {
  return runFulfillmentTaskAction(task, nextStatus, 'advance')
}

function confirmCompleteFulfillmentTask(task: FulfillmentTaskRecord) {
  return runFulfillmentTaskAction(task, 'completed', 'complete')
}

function buildOrderDecisionFollowUp(result: ReviewAdminOrderDecisionResult) {
  if (result.action !== 'approve') {
    return null
  }

  if (!result.fulfillmentTaskId) {
    return {
      message: '订单已确认，等待系统生成取车交付记录。',
      route: null
    } as const
  }

  return {
    message: result.fulfillmentTaskCreated
      ? '订单已确认，系统已生成取车交付记录。'
      : '订单已确认，系统已衔接现有取车交付记录。',
    route: {
      name: 'order-detail',
      params: {
        orderIdOrOrderNo: result.orderNo
      },
      query: {
        ...route.query,
        taskId: result.fulfillmentTaskId,
        taskNo: result.fulfillmentTaskNo || undefined,
        taskType: 'pickup',
        orderNo: result.orderNo,
        tab: 'fulfillment'
      }
    }
  } as const
}

async function loadDetail(options: { force?: boolean } = {}) {
  const loadPlan = evaluateOrderDetailLoad({ loading: loading.value })
  if (loadPlan.status === 'busy' && !options.force) {
    return
  }

  const loadSequence = ++detailLoadSequence
  fulfillmentLoadCoordinator.invalidate()
  fulfillmentLoading.value = false
  clearFulfillmentPanelData()
  const targetPlan = orderDetailTarget.value
  if (targetPlan.status !== 'ready') {
    detail.value = null
    errorMessage.value = targetPlan.message
    loading.value = false
    return
  }

  if (!orderIdOrOrderNo.value) {
    detail.value = null
    loading.value = false
    errorMessage.value = '缺少订单标识'
    return
  }

  loading.value = true
  errorMessage.value = ''

  try {
    const payload = await fetchOrderDetail(targetPlan.target)
    const nextDetail = normalizeOrderDetailPayload(payload)
    if (loadSequence !== detailLoadSequence) {
      return
    }

    if (!nextDetail) {
      detail.value = null
      errorMessage.value = '订单详情数据异常'
      return
    }

    deliveryVehicleEditorVisible.value = false
    detail.value = nextDetail
    driverLicensePhotosVisible.value = false
    await loadFulfillmentPanel()
  } catch (error) {
    if (loadSequence !== detailLoadSequence) {
      return
    }

    detail.value = null
    clearFulfillmentPanelData()
    errorMessage.value = error instanceof Error ? error.message : '订单详情加载失败'
  } finally {
    if (loadSequence === detailLoadSequence) {
      loading.value = false
    }
  }
}

function goBack() {
  if (route.query.fromSpecialOffers === '1') {
    const { specialOffersTab, tab, keyword, status, page, schedule, scope } = route.query
    router.push({ name: 'special-offers', query: { tab: specialOffersTab ?? (tab === 'fulfillment' ? 'schedule' : tab), keyword, status, page, schedule, scope } })
    return
  }
  router.push({ name: 'orders' })
}

async function handleCancel() {
  const actionPlan = buildOrderDetailActionPlan({
    busy: busy.value,
    detail: detail.value,
    action: 'cancel'
  })

  if (actionPlan.status === 'busy') {
    return
  }

  if (actionPlan.status !== 'ready') {
    ElMessage.warning(actionPlan.message)
    return
  }

  const confirmed = await ElMessageBox.confirm(
    `确认取消订单 ${actionPlan.orderNo || actionPlan.orderId} 吗？`,
    '确认取消并处理退款',
    { type: 'warning', confirmButtonText: '确认取消', cancelButtonText: '暂不处理' }
  ).catch(() => false)

  if (!confirmed) {
    return
  }

  await runOrderDetailAction({
    ...actionPlan,
    execute: (snapshot) => cancelOrder(snapshot.orderId, '管理端取消租赁订单'),
    successMessage: '订单已取消，请在详情查看退款进度',
    errorMessage: '取消订单失败'
  })
}

async function handleRejectCancellation() {
  const orderId = detail.value?.id
  if (!orderId || busy.value || detail.value?.cancellationRequestStatus !== 'pending') return
  const decision = await ElMessageBox.prompt('请填写驳回原因', '驳回取消申请', {
    confirmButtonText: '确认驳回',
    cancelButtonText: '暂不处理',
    inputValidator: value => Boolean(value?.trim()) || '请填写驳回原因'
  }).catch(() => null)
  if (!decision?.value?.trim() || busy.value || detail.value?.id !== orderId) return
  busy.value = true
  try {
    await rejectOrderCancellation(orderId, decision.value.trim())
    ElMessage.success('已驳回取消申请')
    await loadDetail({ force: true })
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '驳回取消申请失败'
  } finally {
    busy.value = false
  }
}

async function handleCancellationRefund(item: RefundSummaryItem) {
  const orderId = detail.value?.id
  if (!item.id || !orderId || busy.value) return
  let bankRefundReference: string | undefined
  if (item.status === 'pending') {
    const bank = item.payment?.paymentMethod === 'bank_transfer'
    const confirmOptions = { confirmButtonText: '确认', cancelButtonText: '取消' }
    if (bank) {
      const decision = await ElMessageBox.prompt('请先完成银行原路退款，再填写银行退款流水号。', '确认银行退款', {
        ...confirmOptions,
        inputValidator: value => Boolean(value?.trim() && value.trim().length <= 100) || '请输入有效银行退款流水号'
      }).catch(() => null)
      if (!decision?.value?.trim()) return
      bankRefundReference = decision.value.trim()
    } else {
      const confirmed = await ElMessageBox.confirm(`提交退款单 ${item.refundNo}，金额 ${formatAmount(item.amount)}？`, '提交退款', confirmOptions).catch(() => null)
      if (!confirmed) return
    }
  }
  if (busy.value || detail.value?.id !== orderId) return
  busy.value = true
  try {
    if (item.status === 'processing') await queryAdminFinanceRefund(item.id)
    else await reviewAdminFinanceRefund({ id: item.id, action: 'approve', secondConfirmText: FINANCE_REFUND_APPROVE_SECOND_CONFIRM_TEXT, bankRefundReference })
    await loadDetail({ force: true })
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '退款处理失败'
  } finally {
    busy.value = false
  }
}

async function handleArchive() {
  const actionPlan = buildOrderDetailActionPlan({
    busy: busy.value,
    detail: detail.value,
    action: 'archive'
  })

  if (actionPlan.status === 'busy') {
    return
  }

  if (actionPlan.status !== 'ready') {
    ElMessage.warning(actionPlan.message)
    return
  }

  const promptResult = await ElMessageBox.prompt(
    `请填写订单 ${actionPlan.orderNo || actionPlan.orderId} 的归档原因`,
    '归档订单',
    {
      type: 'warning',
      inputType: 'textarea',
      inputPlaceholder: '例如：订单已闭环，转入历史记录',
      inputPattern: /\S+/,
      inputErrorMessage: '请填写归档原因',
      inputValidator: (value) => {
        const reasonPlan = buildOrderArchiveReasonPlan(value)
        return reasonPlan.status === 'ready' || reasonPlan.message
      }
    }
  ).catch(() => null)

  if (!promptResult) {
    return
  }

  const reasonPlan = buildOrderArchiveReasonPlan(promptResult.value)
  if (reasonPlan.status !== 'ready') {
    ElMessage.warning(reasonPlan.message)
    return
  }

  await runOrderDetailAction({
    ...actionPlan,
    execute: (snapshot) => archiveOrder({ id: snapshot.orderId, reason: reasonPlan.reason }),
    successMessage: '订单已归档',
    errorMessage: '归档订单失败'
  })
}

async function handleUnarchive() {
  const actionPlan = buildOrderDetailActionPlan({
    busy: busy.value,
    detail: detail.value,
    action: 'unarchive'
  })

  if (actionPlan.status === 'busy') {
    return
  }

  if (actionPlan.status !== 'ready') {
    ElMessage.warning(actionPlan.message)
    return
  }

  const confirmed = await ElMessageBox.confirm(
    `确认恢复订单 ${actionPlan.orderNo || actionPlan.orderId} 吗？`,
    '恢复订单',
    { type: 'warning' }
  ).catch(() => false)

  if (!confirmed) {
    return
  }

  await runOrderDetailAction({
    ...actionPlan,
    execute: (snapshot) => unarchiveOrder(snapshot.orderId),
    successMessage: '订单已恢复',
    errorMessage: '恢复订单失败'
  })
}

async function handleOrderDecision(action: 'approve' | 'reject') {
  const reason =
    action === 'reject'
      ? await ElMessageBox.prompt(
          `请填写订单 ${detail.value?.orderNo || ''} 的拒单原因`,
          '拒绝订单',
          {
            inputPlaceholder: '例如：车辆库存不足、证件不符合要求',
            inputPattern: /\S+/,
            inputErrorMessage: '请填写拒单原因'
          }
        )
          .then((result) => result.value.trim())
          .catch(() => '')
      : ''

  if (action === 'reject' && !reason) {
    return 'cancelled'
  }

  const decisionPlan = buildOrderDecisionPlan({
    busy: busy.value,
    detail: detail.value,
    action,
    reason
  })

  if (decisionPlan.status === 'busy') {
    return 'busy'
  }

  if (decisionPlan.status !== 'ready') {
    ElMessage.warning(decisionPlan.message)
    return decisionPlan.status
  }

  if (action === 'approve') {
    const confirmed = await ElMessageBox.confirm(
      `确认订单 ${decisionPlan.orderNo} 并生成取车交付记录吗？`,
      '确认订单',
      { type: 'warning' }
    ).catch(() => false)

    if (!confirmed) {
      return 'cancelled'
    }
  }

  busy.value = true
  try {
    const result = await reviewAdminOrderDecision({
      orderIdOrOrderNo: decisionPlan.orderIdOrOrderNo,
      action: decisionPlan.action,
      reason: decisionPlan.reason
    })

    if (action === 'reject') {
      ElMessage.success('订单已拒绝')
      await loadDetail({ force: true })
      return 'rejected'
    }

    const followUp = buildOrderDecisionFollowUp(result)
    if (followUp?.route) {
      ElMessage.success(followUp.message)
      await router.push(followUp.route)
      await loadDetail({ force: true })
      return 'approved'
    }

    ElMessage.success(followUp?.message || '订单已确认')
    await loadDetail({ force: true })
    return 'approved'
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '订单确认操作失败'
    return 'error'
  } finally {
    busy.value = false
  }
}

function canAdjustOrderAmount(order: OrderRecord) {
  const status = typeof order.status === 'string' ? order.status : order.status.code
  return !order.isSpecialOffer && !order.specialOfferId && auth.hasPermission('orders.amount.adjust') && ['pending', 'paid'].includes(status) && order.inventoryDecisionStatus !== 'rejected'
}

function canCreateAdditionalCharge(order: OrderRecord, requiredStatus = 'in_use') {
  const status = typeof order.status === 'string' ? order.status : order.status.code
  return auth.hasPermission('orders.amount.adjust') && status === requiredStatus
}

const deliveryChargeOpen = ref(false)
const deliveryChargeOptions = ref<DeliveryChargeOption[]>([])
const deliveryChargeId = ref('')
const deliveryChargeQuantity = ref<number | undefined>(1)
const deliveryChargeOption = computed(() => deliveryChargeOptions.value.find(option => option.feeId === deliveryChargeId.value))

let refreshAcceptanceFees: (() => Promise<void>) | undefined
async function openDeliveryCharge(refreshFees?: () => Promise<void>) {
  const order = detail.value
  if (!order?.id || busy.value) return
  busy.value = true
  try {
    const options = await getDeliveryChargeOptions(order.id)
    if (!options.length) {
      ElMessage.info('当前订单暂无可追加的费用项目')
      return
    }
    refreshAcceptanceFees = refreshFees
    deliveryChargeOptions.value = options
    deliveryChargeId.value = ''
    deliveryChargeQuantity.value = 1
    deliveryChargeOpen.value = true
  } catch (error) {
    ElMessage.error(error instanceof Error ? error.message : '费用项目加载失败')
  } finally {
    busy.value = false
  }
}

async function submitDeliveryCharge() {
  const orderId = detail.value?.id
  const option = deliveryChargeOption.value
  const quantity = deliveryChargeQuantity.value
  if (!orderId || !option || !quantity || busy.value) return
  busy.value = true
  try {
    await createDeliveryCharge(orderId, { feeId: option.feeId, version: option.version, quantity })
    deliveryChargeOpen.value = false
    await refreshAcceptanceFees?.()
    ElMessage.success('费用单已创建，等待客户确认')
    await loadDetail({ force: true })
  } catch (error) {
    ElMessage.error(error instanceof Error ? error.message : '交车附加费用创建失败')
  } finally {
    busy.value = false
  }
}

async function reviewCharge(chargeId:string,approve:boolean){
  try{const {value}=await ElMessageBox.prompt('请输入审核意见','还车费用复核',{inputValidator:v=>Boolean(v&&v.trim().length>=2)||'请填写审核意见'})
    await requestAcceptance(`/admin/v1/orders/${encodeURIComponent(detail.value!.id)}/return-charges/${encodeURIComponent(chargeId)}/review`,{method:'POST',body:JSON.stringify({approve,reason:value})});await loadDetail({force:true})
  }catch(e){if(e instanceof Error)ElMessage.error(e.message)}
}
async function handleCancelAdditionalCharge(chargeId: string) {
  const orderId = detail.value?.id
  if (!orderId || busy.value || !auth.hasPermission('orders.amount.adjust')) return
  busy.value = true
  try {
    const confirmed = await ElMessageBox.confirm('撤销后客户无法继续支付该费用。', '撤销附加费用').catch(() => null)
    if (!confirmed) return
    await cancelRentalAdditionalCharge(orderId, chargeId)
    ElMessage.success('附加费用已撤销')
    await loadDetail({ force: true })
  } catch (error) {
    ElMessage.error(error instanceof Error ? error.message : '附加费用撤销失败')
  } finally {
    busy.value = false
  }
}

async function handleCreateAdditionalCharge() {
  const order = detail.value
  if (!order?.id || busy.value || !canCreateAdditionalCharge(order)) return
  busy.value = true
  try {
    const amount = await ElMessageBox.prompt('请输入已实际发生的附加费用金额（元）', '新增附加费用', {
      inputValidator: value => /^(?:0|[1-9]\d*)(?:\.\d{1,2})?$/.test(value ?? '') && Number(value) > 0 && Number(value) <= 21474836.47 || '请输入有效金额'
    }).catch(() => null)
    if (!amount) return
    const reason = await ElMessageBox.prompt('请填写费用事项和发生原因，供客户确认', '附加费用说明', {
      inputValidator: value => (value?.trim().length ?? 0) >= 5 && (value?.trim().length ?? 0) <= 500 || '请填写5至500字的说明'
    }).catch(() => null)
    if (!reason) return
    await createRentalAdditionalCharge(order.id, { amountCents: Math.round(Number(amount.value) * 100), reason: reason.value.trim() })
    await refreshAcceptanceFees?.()
    ElMessage.success('费用单已创建，等待客户确认')
    await loadDetail({ force: true })
  } catch (error) {
    ElMessage.error(error instanceof Error ? error.message : '附加费用创建失败')
  } finally {
    busy.value = false
  }
}

async function handleAdjustOrderAmount() {
  const order = detail.value
  if (!order) return
  const result = await ElMessageBox.prompt(
    `当前应付金额：${formatAmount(order.actualAmount)}。请输入新的应付金额和改价原因。`,
    '修改订单价格',
    {
      inputValue: String(order.actualAmount ?? ''),
      inputPlaceholder: '新的应付金额（元）',
      inputPattern: /^(?:0|[1-9]\d*)(?:\.\d{1,2})?$/,
      inputErrorMessage: '请输入有效的元金额',
      distinguishCancelAndClose: true
    }
  ).catch(() => null)
  if (!result) return
  const reason = await ElMessageBox.prompt('请填写改价原因', '改价原因', {
    inputPlaceholder: '例如：调整租金或保险方案',
    inputPattern: /\S+/,
    inputErrorMessage: '请填写改价原因'
  }).then((item) => item.value.trim()).catch(() => '')
  if (!reason) return
  const nextAmount = Number(result.value)
  busy.value = true
  try {
    const response = await adjustAdminOrderAmount(order.id || order.orderNo, { actualAmount: nextAmount, reason })
    ElMessage.success(response.refundAmount > 0 ? `改价完成，待退款 ${formatAmount(response.refundAmount)}` : response.topUpAmount > 0 ? `改价完成，待补款 ${formatAmount(response.topUpAmount)}` : '订单价格已更新')
    await loadDetail({ force: true })
  } catch (error) {
    ElMessage.error(error instanceof Error ? error.message : '订单改价失败')
  } finally {
    busy.value = false
  }
}

onMounted(() => {
  void loadDetail()
})

watch(
  () => route.params.orderIdOrOrderNo as string | string[] | undefined,
  (nextTarget, previousTarget) => {
    detailActionCoordinator.invalidate()
    busy.value = false
    const routeChangePlan = buildOrderDetailRouteChangePlan({
      previousTarget,
      nextTarget
    })

    if (routeChangePlan.status === 'unchanged') {
      return
    }

    deliveryVehicleEditorVisible.value = false
    void loadDetail({ force: true })
  }
)

watch(
  () => route.query,
  () => {
    if (fulfillmentQueryPlan.value.status === 'ready') {
      applyFulfillmentTaskFocus()
    }
  }
)
</script>

<style scoped>
.pickup-acceptance-summary {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr);
  gap: 12px;
  margin: 12px 0 0;
  font-size: var(--dd-pc-body);
}

.pickup-acceptance-summary dt {
  color: var(--dd-text-secondary);
}

.pickup-acceptance-summary dd {
  margin: 0;
  color: var(--dd-ink);
  overflow-wrap: anywhere;
}

.additional-charge-table-scroll {
  max-width: 100%;
  overflow-x: auto;
}

.additional-charge-table-scroll :deep(.el-table) {
  min-width: 450px;
}

.page {
  display: grid;
  gap: 20px;
  grid-template-columns: minmax(0, 1fr);
}

.hidden-file-input {
  display: none;
}

.hero-card {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding: 24px;
  border: 1px solid var(--dd-line);
  border-radius: 24px;
  background: var(--dd-card);
}

.eyebrow {
  margin: 0 0 8px;
  letter-spacing: 0.16em;
  text-transform: uppercase;
  font-size: 12px;
  color: rgba(22, 33, 47, 0.56);
}

.hero-card h2,
.hero-copy {
  margin: 0;
}

.hero-copy {
  margin-top: 10px;
  color: rgba(22, 33, 47, 0.72);
  line-height: 1.6;
}

.hero-actions {
  display: flex;
  gap: 12px;
  flex-wrap: wrap;
}

.archive-action-button {
  min-width: 112px;
  justify-content: center;
}

.summary-row {
  display: flex;
  align-items: center;
  gap: 16px;
  margin-bottom: 20px;
}

.summary-row strong {
  font-size: 20px;
}

.summary-row span {
  color: rgba(22, 33, 47, 0.72);
}

.detail-section {
  margin-top: 28px;
  min-width: 0;
}

.section-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  margin-bottom: 16px;
}

.section-actions {
  display: flex;
  align-items: center;
  gap: 12px;
}

.section-header h3,
.section-copy {
  margin: 0;
}

.section-copy {
  color: rgba(22, 33, 47, 0.64);
  font-size: 13px;
}

.section-copy--warning {
  margin-top: 6px;
  color: #b45309;
}

.lifecycle-card {
  display: grid;
  grid-template-columns: minmax(140px, 1fr) minmax(220px, 1.4fr) auto;
  gap: 14px;
  align-items: center;
  padding: 16px;
  border: 1px solid #bfdbfe;
  border-radius: 16px;
  background: #eff6ff;
}

.lifecycle-card p {
  grid-column: 1 / -1;
  margin: 0;
  color: rgba(22, 33, 47, 0.72);
  line-height: 1.6;
}

.lifecycle-card__label {
  display: block;
  margin-bottom: 4px;
  color: rgba(22, 33, 47, 0.56);
  font-size: 12px;
}

.fulfillment-panel {
  display: grid;
  grid-template-columns: minmax(320px, 360px) minmax(0, 1fr);
  gap: 16px;
  margin-top: 16px;
}

.fulfillment-form-card,
.fulfillment-task-card,
.hosting-handoff-card {
  min-width: 0;
  padding: 18px;
  border: 1px solid var(--dd-line);
  border-radius: 18px;
  background: rgba(255, 255, 255, 0.82);
}

.fulfillment-task-card:only-child {
  grid-column: 1 / -1;
}

.fulfillment-task-card__toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 14px;
  color: rgba(22, 33, 47, 0.64);
  font-size: 13px;
}

.hosting-handoff-card {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
}

.hosting-handoff-card p {
  margin: 8px 0 0;
  color: rgba(22, 33, 47, 0.68);
  line-height: 1.6;
}

.fulfillment-form-card__header h4 {
  margin: 0;
}

.fulfillment-form-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 14px;
  margin-top: 16px;
}

.fulfillment-form-actions,
.fulfillment-task-actions,
.fulfillment-action-editor__footer {
  display: flex;
  gap: 12px;
  flex-wrap: wrap;
}

.fulfillment-form-actions {
  margin-top: 8px;
}

.fulfillment-task-list,
.fulfillment-task-item,
.fulfillment-action-editor {
  display: grid;
  gap: 12px;
}

.fulfillment-task-item + .fulfillment-task-item {
  padding-top: 16px;
  border-top: 1px solid var(--dd-line);
}

.fulfillment-task-item__head {
  display: flex;
  align-items: start;
  justify-content: space-between;
  gap: 16px;
}

.fulfillment-task-title,
.fulfillment-task-meta {
  display: grid;
  gap: 6px;
}

.fulfillment-task-title span,
.fulfillment-task-meta span {
  color: rgba(22, 33, 47, 0.68);
  font-size: 13px;
}

.fulfillment-task-tags {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
}

.fulfillment-action-editor {
  padding: 12px;
  border: 1px solid var(--dd-line);
  border-radius: 14px;
  background: rgba(248, 250, 252, 0.95);
}

.structured-action-form {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
}

.structured-action-form__item {
  display: grid;
  gap: 6px;
  color: rgba(22, 33, 47, 0.68);
  font-size: 13px;
}

.structured-action-form__item .el-button {
  justify-self: start;
}

.structured-action-form__item--wide {
  grid-column: 1 / -1;
}

.fulfillment-evidence-dialog :deep(.el-dialog__body) {
  max-height: calc(100vh - 180px);
  overflow-y: auto;
}

.handover-page {
  display: grid;
  gap: 18px;
}

.handover-brief {
  display: grid;
  grid-template-columns: minmax(220px, 1.2fr) repeat(2, minmax(180px, 1fr));
  gap: 14px;
  padding: 16px;
  border: 1px solid #bfdbfe;
  border-radius: 12px;
  background: #eff6ff;
}

.handover-page--pickup .handover-brief {
  border-color: var(--dd-teal-100);
  border-radius: var(--dd-radius);
  background: var(--dd-teal-50);
  color: var(--dd-nav);
}

.handover-page--pickup .handover-section {
  border-radius: var(--dd-radius);
  background: var(--dd-surface);
  box-shadow: var(--dd-shadow-card);
}

.handover-page--pickup .handover-section__header h4 {
  font-size: var(--dd-pc-section);
}

.handover-page--pickup .evidence-upload-card {
  border-radius: var(--dd-radius);
  background: var(--dd-bg);
}

.handover-brief h3,
.handover-brief p {
  margin: 0;
}

.handover-brief span,
.handover-brief small,
.empty-hint {
  color: rgba(22, 33, 47, 0.62);
}

.handover-brief strong {
  display: block;
  margin: 6px 0 2px;
}

.handover-form,
.handover-section,
.handover-section__header,
.evidence-upload-card {
  display: grid;
  gap: 12px;
}

.handover-section {
  padding: 16px;
  border: 1px solid var(--dd-line);
  border-radius: 12px;
  background: rgba(255, 255, 255, 0.9);
}

.handover-section__header h4,
.handover-section__header p,
.empty-hint {
  margin: 0;
}

.handover-section__header p {
  color: rgba(22, 33, 47, 0.66);
  line-height: 1.6;
}

.handover-grid,
.evidence-upload-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 14px;
}

.handover-grid--four {
  grid-template-columns: repeat(4, minmax(0, 1fr));
}

.handover-grid__wide {
  grid-column: 1 / -1;
}

.choice-grid,
.choice-row {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.choice-grid :deep(.el-checkbox),
.choice-row :deep(.el-radio) {
  min-height: 32px;
  margin-right: 0;
  padding: 6px 10px;
  border: 1px solid var(--dd-line);
  border-radius: 8px;
  background: #fff;
}

.choice-grid :deep(.el-checkbox.is-checked),
.choice-row :deep(.el-radio.is-checked) {
  border-color: #0f766e;
  background: #eefcf8;
}

.evidence-upload-card {
  padding: 14px;
  border: 1px solid var(--dd-line);
  border-radius: 10px;
  background: rgba(248, 250, 252, 0.82);
}

.evidence-upload-card__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.evidence-preview-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(112px, 1fr));
  gap: 10px;
}

.evidence-preview {
  aspect-ratio: 4 / 3;
  overflow: hidden;
  border: 1px solid var(--dd-line);
  border-radius: 8px;
  background: #f8fafc;
}

.evidence-preview img {
  width: 100%;
  height: 100%;
  display: block;
  object-fit: cover;
}

.proof-grid {
  display: grid;
  gap: 16px;
}

.proof-card {
  padding: 16px;
  border: 1px solid var(--dd-line);
  border-radius: 18px;
  background: rgba(255, 255, 255, 0.72);
}

.proof-meta {
  display: flex;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 16px;
  margin-bottom: 12px;
  color: rgba(22, 33, 47, 0.68);
  font-size: 13px;
}

.proof-images {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
}

.driver-license-photos {
  margin-top: 16px;
}

.driver-license-photos :deep(.private-asset-image) {
  width: min(100%, 200px);
}

.proof-image {
  width: 148px;
  height: 108px;
  overflow: hidden;
  border-radius: 14px;
  border: 1px solid var(--dd-line);
  background: #f4f6fb;
}

.proof-image img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}

.timeline-item {
  display: grid;
  gap: 4px;
}

.timeline-item span,
.timeline-item small {
  color: rgba(22, 33, 47, 0.68);
}

@media (max-width: 1100px) {
  .fulfillment-panel {
    grid-template-columns: minmax(0, 1fr);
  }

  .fulfillment-form-grid {
    grid-template-columns: minmax(0, 1fr);
  }

  .structured-action-form {
    grid-template-columns: 1fr;
  }

  .handover-brief,
  .handover-grid,
  .handover-grid--four,
  .evidence-upload-grid {
    grid-template-columns: 1fr;
  }

  .hosting-handoff-card {
    flex-direction: column;
    align-items: flex-start;
  }

  .lifecycle-card {
    grid-template-columns: 1fr;
  }

  .fulfillment-task-card__toolbar {
    align-items: flex-start;
    flex-direction: column;
  }
}

@media (max-width: 768px) {
  .hero-card,
  .section-header,
  .summary-row {
    flex-direction: column;
    align-items: flex-start;
  }

  .hero-card {
    padding: 16px;
    overflow-wrap: anywhere;
  }

  .detail-section :deep(.el-descriptions__body) {
    max-width: 100%;
    overflow-x: auto;
  }
}
</style>

<style>
.rental-fulfillment-select-popper { max-width: calc(100vw - 16px); }
.rental-fulfillment-select-popper .el-select-dropdown__item { overflow: hidden; text-overflow: ellipsis; }
</style>
