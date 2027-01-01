<template>
  <div class="page finance-page">
    <section class="toolbar">
      <div>
        <p class="eyebrow">财务中心</p>
        <h2>支付单、退款单、保证金与钱包流水</h2>
      </div>
      <el-button type="primary" plain :loading="loading" @click="loadAll">刷新</el-button>
    </section>

    <el-alert v-if="errorMessage" type="error" :closable="false" :title="errorMessage" />

    <el-tabs>
      <el-tab-pane label="支付单">
        <el-table :scrollbar-tabindex="0" v-loading="loading" :data="payments" row-key="id" border empty-text="暂无支付单">
          <el-table-column prop="paymentNo" label="支付单" min-width="150" />
          <el-table-column prop="orderNo" label="订单" min-width="150" />
          <el-table-column label="方式" min-width="110"><template #default="{ row }">{{ paymentMethodText(row.paymentMethod) }}</template></el-table-column>
          <el-table-column label="状态" min-width="100">
            <template #default="{ row }">
              <el-tag :type="getStatusTagType(row.status)">{{ statusText(row.status) }}</el-tag>
            </template>
          </el-table-column>
          <el-table-column label="金额" align="right" min-width="100">
            <template #default="{ row }">{{ formatAmount(row.amount) }}</template>
          </el-table-column>
          <el-table-column label="用户" min-width="160">
            <template #default="{ row }">{{ getRecordText(row.customer, 'phone') }}</template>
          </el-table-column>
          <el-table-column label="操作" fixed="right" min-width="180">
            <template #default="{ row }">
              <el-button size="small" @click="loadPaymentDetail(row)">详情</el-button>
              <el-button
                size="small"
                type="warning"
                :disabled="row.status !== 'success' || !canRunFinanceAction('finance.refunds.create')"
                @click="openRefundDialog(row)"
              >
                退款
              </el-button>
            </template>
          </el-table-column>
        </el-table>
      </el-tab-pane>

      <el-tab-pane label="退款单">
        <el-table :scrollbar-tabindex="0" v-loading="loading" :data="refunds" row-key="id" border empty-text="暂无退款单">
          <el-table-column prop="refundNo" label="退款单" min-width="150" />
          <el-table-column prop="paymentNo" label="支付单" min-width="150" />
          <el-table-column prop="orderNo" label="订单" min-width="150" />
          <el-table-column label="金额" align="right" min-width="100">
            <template #default="{ row }">{{ formatAmount(row.amount) }}</template>
          </el-table-column>
          <el-table-column label="退款收费项" min-width="190">
            <template #default="{ row }">
              <div v-for="fee in normalizeRefundFeeItems(row.feeItems)" :key="fee.id">
                {{ fee.name }} {{ formatAmount(fee.orderAmount) }}{{ fee.excludeFromCommission ? ' · 不参与分润' : '' }}
              </div>
            </template>
          </el-table-column>
          <el-table-column label="状态" min-width="110">
            <template #default="{ row }">
              <el-tag :type="getStatusTagType(row.status)">{{ statusText(row.status) }}</el-tag>
            </template>
          </el-table-column>
          <el-table-column label="原因" min-width="220"><template #default="{ row }">{{ getRefundReasonText(row.reason) }}</template></el-table-column>
          <el-table-column label="用户" min-width="150">
            <template #default="{ row }">{{ getRecordText(row.customer, 'phone') }}</template>
          </el-table-column>
          <el-table-column label="操作" fixed="right" min-width="170">
            <template #default="{ row }">
              <el-button
                v-if="row.canRecoverLateReceipt && canRunFinanceAction('finance.refunds.review')"
                size="small"
                :disabled="Boolean(queryingRefundId)"
                :loading="queryingRefundId === row.id"
                @click="recoverLateReceiptRefund(row)"
              >核查并恢复迟到退款</el-button>
              <el-button
                v-else-if="canQueryFinanceRefund(row) && canRunFinanceAction('finance.refunds.review')"
                size="small"
                :disabled="Boolean(queryingRefundId)"
                :loading="queryingRefundId === row.id"
                @click="refreshRefund(row)"
              >查询渠道状态</el-button>
              <template v-else>
              <el-button
                size="small"
                type="success"
                :disabled="row.status !== 'pending' || !canRunFinanceAction('finance.refunds.review')"
                @click="reviewRefund(row, 'approve')"
              >
                通过
              </el-button>
              <el-button
                size="small"
                type="danger"
                :disabled="row.status !== 'pending' || !canRunFinanceAction('finance.refunds.review')"
                @click="reviewRefund(row, 'reject')"
              >
                驳回
              </el-button>
              </template>
            </template>
          </el-table-column>
        </el-table>
      </el-tab-pane>

      <el-tab-pane label="保证金台账">
        <el-table :scrollbar-tabindex="0" v-loading="loading" :data="guarantees" row-key="id" border empty-text="暂无保证金台账">
          <el-table-column type="expand" width="46">
            <template #default="{ row }">
              <div class="guarantee-refund-panel">
                <div class="guarantee-refund-title">原支付渠道退款记录</div>
                <el-empty v-if="!row.refunds.length" description="暂无原路退款记录" :image-size="48" />
                <div v-for="refund in row.refunds" :key="refund.id" class="guarantee-refund-row">
                  <div class="guarantee-refund-meta">
                    <strong>{{ refund.refundNo }}</strong>
                    <span>支付单 {{ refund.paymentNo }}</span>
                    <span>{{ refund.provider === 'wechat' ? '微信支付' : refund.provider === 'alipay' ? '支付宝' : '其他渠道' }}</span>
                    <span>{{ formatAmount(refund.amount) }}</span>
                    <el-tag size="small" :type="getStatusTagType(refund.status)">{{ statusText(refund.status) }}</el-tag>
                  </div>
                  <div class="guarantee-refund-reason">原因：{{ getRefundReasonText(refund.reason) }}</div>
                  <div v-if="refund.failureMessage" class="guarantee-refund-reason">处理说明：{{ refund.failureMessage }}</div>
                  <div class="guarantee-refund-actions">
                    <el-button v-if="refund.status === 'PENDING_REVIEW'" size="small" type="primary" plain @click="reviewGuaranteeRefund(row, refund, 'approve')">同意原路退款</el-button>
                    <el-button v-if="refund.status === 'PENDING_REVIEW'" size="small" type="danger" @click="reviewGuaranteeRefund(row, refund, 'reject')">拒绝并填写原因</el-button>
                    <el-button v-if="['PROCESSING', 'SUBMITTING', 'ABNORMAL'].includes(refund.status)" size="small" @click="refreshGuaranteeRefund(row, refund)">查询渠道状态</el-button>
                  </div>
                </div>
              </div>
            </template>
          </el-table-column>
          <el-table-column prop="guaranteeNo" label="台账号" min-width="160" />
          <el-table-column prop="orderNo" label="订单" min-width="150" />
          <el-table-column label="类型" min-width="130">
            <template #default="{ row }">{{ getGuaranteeTypeText(row.guaranteeType) }}</template>
          </el-table-column>
          <el-table-column label="状态" min-width="120">
            <template #default="{ row }">
              <el-tag :type="getStatusTagType(row.status)">{{ statusText(row.status) }}</el-tag>
            </template>
          </el-table-column>
          <el-table-column label="总金额" align="right" min-width="110">
            <template #default="{ row }">{{ formatAmount(row.amount) }}</template>
          </el-table-column>
          <el-table-column label="冻结余额" min-width="110">
            <template #default="{ row }">{{ formatAmount(row.frozenAmount) }}</template>
          </el-table-column>
          <el-table-column label="已扣减" min-width="110">
            <template #default="{ row }">{{ formatAmount(row.deductedAmount) }}</template>
          </el-table-column>
          <el-table-column label="已释放" min-width="110">
            <template #default="{ row }">{{ formatAmount(row.releasedAmount) }}</template>
          </el-table-column>
          <el-table-column label="原因" min-width="220"><template #default="{ row }">{{ getRefundReasonText(row.reason) }}</template></el-table-column>
          <el-table-column label="用户" min-width="150">
            <template #default="{ row }">{{ getRecordText(row.customer, 'phone') }}</template>
          </el-table-column>
        </el-table>
      </el-tab-pane>

      <el-tab-pane label="邀请奖励结算">
        <el-table :scrollbar-tabindex="0" v-loading="loading" :data="inviteRewards" row-key="id" border empty-text="暂无邀请奖励">
          <el-table-column label="来源" min-width="150"><template #default="{ row }">{{ getInviteRewardSourceText(row.rewardSource) }}</template></el-table-column>
          <el-table-column label="邀请人" min-width="160">
            <template #default="{ row }">{{ getRecordText(row.inviter, 'phone') }}</template>
          </el-table-column>
          <el-table-column label="被邀请人" min-width="160">
            <template #default="{ row }">{{ getRecordText(row.invited, 'phone') }}</template>
          </el-table-column>
          <el-table-column label="奖励金额" align="right" min-width="110">
            <template #default="{ row }">{{ formatAmount(row.rewardAmount) }}</template>
          </el-table-column>
          <el-table-column label="状态" min-width="110">
            <template #default="{ row }">
              <el-tag :type="getStatusTagType(row.rewardStatus)">{{ statusText(row.rewardStatus) }}</el-tag>
            </template>
          </el-table-column>
          <el-table-column prop="rewardType" label="类型" min-width="100" />
          <el-table-column prop="riskStatus" label="风控" min-width="110" />
          <el-table-column label="钱包流水" min-width="180">
            <template #default="{ row }">{{ getInviteRewardWalletText(row) }}</template>
          </el-table-column>
          <el-table-column label="操作" fixed="right" min-width="130">
            <template #default="{ row }">
              <el-button
                size="small"
                type="primary"
                plain
                :disabled="!isInviteRewardSettleable(row) || !canRunFinanceAction('finance.invite_rewards.settle')"
                @click="openInviteRewardDialog(row)"
              >
                结算
              </el-button>
            </template>
          </el-table-column>
        </el-table>
      </el-tab-pane>

      <el-tab-pane label="钱包流水">
        <div class="wallet-adjustment-toolbar">
          <el-button v-if="canRunFinanceAction('finance.wallet.adjust')" type="primary" plain @click="openWalletRecharge">人工充值</el-button>
          <span class="muted">充值与冲正都会写入钱包流水并记录审计；冲正请在原充值流水行点击。</span>
        </div>
        <el-table :scrollbar-tabindex="0" v-loading="loading" :data="transactions" row-key="id" border empty-text="暂无钱包流水">
          <el-table-column label="类型" min-width="100"><template #default="{ row }">{{ transactionTypeText(row.type) }}</template></el-table-column>
          <el-table-column label="来源" min-width="150"><template #default="{ row }">{{ getFinanceWalletSourceText(row.source) }}</template></el-table-column>
          <el-table-column label="状态" min-width="100"><template #default="{ row }">{{ statusText(row.status) }}</template></el-table-column>
          <el-table-column label="金额" align="right" min-width="100">
            <template #default="{ row }">{{ formatAmount(row.amount) }}</template>
          </el-table-column>
          <el-table-column label="余额" align="right" min-width="100">
            <template #default="{ row }">{{ formatAmount(row.balanceAfter) }}</template>
          </el-table-column>
          <el-table-column prop="description" label="说明" min-width="240" />
          <el-table-column label="操作" fixed="right" min-width="100">
            <template #default="{ row }"><el-button v-if="canRunFinanceAction('finance.wallet.adjust') && row.source === 'RECHARGE_ADMIN' && row.status === 'success'" link type="warning" @click="reverseWalletTransaction(row)">冲正</el-button></template>
          </el-table-column>
          <el-table-column label="用户" min-width="150">
            <template #default="{ row }">{{ getRecordText(row.account, 'phone') }}</template>
          </el-table-column>
        </el-table>
      </el-tab-pane>

      <el-tab-pane label="经营报表">
        <section class="export-panel">
          <el-date-picker v-model="operatingReportFilters.from" value-format="YYYY-MM-DD" type="date" placeholder="开始日期" />
          <el-date-picker v-model="operatingReportFilters.to" value-format="YYYY-MM-DD" type="date" placeholder="结束日期" />
          <el-input v-model="operatingReportFilters.storeId" clearable placeholder="门店 ID" />
          <el-input v-model="operatingReportFilters.cityId" clearable placeholder="城市 ID" />
          <el-button type="primary" :loading="loading" @click="refreshOperatingReport">查询</el-button>
        </section>

        <section class="summary-grid">
          <div>
            <span>支付收入</span>
            <strong>{{ formatAmount(operatingReport.summary.grossRevenue) }}</strong>
          </div>
          <div>
            <span>退款金额</span>
            <strong>{{ formatAmount(operatingReport.summary.refundAmount) }}</strong>
          </div>
          <div>
            <span>净收入</span>
            <strong>{{ formatAmount(operatingReport.summary.netRevenue) }}</strong>
          </div>
          <div>
            <span>车主收益</span>
            <strong>{{ formatAmount(operatingReport.summary.ownerIncome) }}</strong>
          </div>
          <div>
            <span>平台毛利</span>
            <strong>{{ formatAmount(operatingReport.summary.platformGrossMargin) }}</strong>
          </div>
          <div>
            <span>毛利率</span>
            <strong>{{ formatPercent(operatingReport.summary.grossMarginRate) }}</strong>
          </div>
          <div>
            <span>渠道数</span>
            <strong>{{ operatingReport.summary.channelCount || 0 }}</strong>
          </div>
          <div>
            <span>取消订单</span>
            <strong>{{ operatingReport.summary.cancelledOrderCount || 0 }}</strong>
          </div>
          <div>
            <span>取消率</span>
            <strong>{{ formatPercent(operatingReport.summary.cancellationRate || 0) }}</strong>
          </div>
          <div>
            <span>异常订单</span>
            <strong>{{ operatingReport.summary.incidentOrderCount || 0 }}</strong>
          </div>
          <div>
            <span>异常率</span>
            <strong>{{ formatPercent(operatingReport.summary.incidentRate || 0) }}</strong>
          </div>
          <div>
            <span>事故订单</span>
            <strong>{{ operatingReport.summary.accidentOrderCount || 0 }}</strong>
          </div>
          <div>
            <span>事故率</span>
            <strong>{{ formatPercent(operatingReport.summary.accidentRate || 0) }}</strong>
          </div>
          <div>
            <span>税务准备</span>
            <strong>{{ operatingReport.taxReadiness.ready ? '就绪' : '待补' }}</strong>
          </div>
          <div>
            <span>税额合计</span>
            <strong>{{ formatAmount(operatingReport.taxReadiness.expenseTaxAmount + operatingReport.taxReadiness.vendorSettlementTaxAmount) }}</strong>
          </div>
        </section>

        <section class="tax-readiness-panel">
          <div class="tax-readiness-header">
            <div>
              <h3>税务准备度</h3>
              <p>基于售后费用税票校验与供应商结算税额汇总</p>
            </div>
            <el-tag :type="operatingReport.taxReadiness.ready ? 'success' : 'warning'">
              {{ operatingReport.taxReadiness.ready ? '就绪' : '待补' }}
            </el-tag>
          </div>
          <div class="tax-readiness-metrics">
            <span>费用 {{ operatingReport.taxReadiness.expenseCount }} 条</span>
            <span>已通过税票 {{ operatingReport.taxReadiness.validTaxExpenseCount }} 条</span>
            <span>待校验 {{ operatingReport.taxReadiness.uncheckedTaxExpenseCount }} 条</span>
            <span>供应商结算 {{ operatingReport.taxReadiness.vendorSettlementCount }} 条</span>
            <span>待付款/确认 {{ operatingReport.taxReadiness.pendingVendorSettlementCount }} 条</span>
          </div>
          <div class="tax-readiness-metrics">
            <span>费用税额 {{ formatAmount(operatingReport.taxReadiness.expenseTaxAmount) }}</span>
            <span>供应商税额 {{ formatAmount(operatingReport.taxReadiness.vendorSettlementTaxAmount) }}</span>
            <span>供应商应付 {{ formatAmount(operatingReport.taxReadiness.vendorSettlementPayableAmount) }}</span>
          </div>
          <div v-if="operatingReport.taxReadiness.missingItems.length" class="tax-readiness-missing">
            <el-tag
              v-for="item in operatingReport.taxReadiness.missingItems"
              :key="item"
              type="warning"
              effect="plain"
            >
              {{ item }}
            </el-tag>
          </div>
        </section>

        <el-table :scrollbar-tabindex="0" v-if="operatingReport.cityRecords.length"
          v-loading="loading"
          :data="operatingReport.cityRecords"
          row-key="cityId"
          border
          empty-text="暂无城市经营数据"
          class="reconciliation-table"
        >
          <el-table-column prop="cityName" label="城市" min-width="120" />
          <el-table-column prop="storeCount" label="门店数" min-width="90" />
          <el-table-column prop="orderCount" label="支付订单" min-width="100" />
          <el-table-column label="净收入" min-width="110">
            <template #default="{ row }">{{ formatAmount(row.netRevenue) }}</template>
          </el-table-column>
          <el-table-column label="平台毛利" min-width="110">
            <template #default="{ row }">{{ formatAmount(row.platformGrossMargin) }}</template>
          </el-table-column>
          <el-table-column label="毛利率" min-width="100">
            <template #default="{ row }">{{ formatPercent(row.grossMarginRate) }}</template>
          </el-table-column>
          <el-table-column prop="cancelledOrderCount" label="取消订单" min-width="100" />
          <el-table-column label="取消率" min-width="100">
            <template #default="{ row }">{{ formatPercent(row.cancellationRate || 0) }}</template>
          </el-table-column>
          <el-table-column prop="incidentOrderCount" label="异常订单" min-width="100" />
          <el-table-column label="异常率" min-width="100">
            <template #default="{ row }">{{ formatPercent(row.incidentRate || 0) }}</template>
          </el-table-column>
          <el-table-column prop="accidentOrderCount" label="事故订单" min-width="100" />
          <el-table-column label="事故率" min-width="100">
            <template #default="{ row }">{{ formatPercent(row.accidentRate || 0) }}</template>
          </el-table-column>
        </el-table>

        <el-table :scrollbar-tabindex="0" v-loading="loading" :data="operatingReport.stores" row-key="storeId" border empty-text="暂无门店账期数据">
          <el-table-column prop="storeName" label="门店" min-width="160" />
          <el-table-column prop="cityName" label="城市" min-width="110" />
          <el-table-column prop="orderCount" label="订单数" min-width="90" />
          <el-table-column label="支付收入" min-width="110">
            <template #default="{ row }">{{ formatAmount(row.grossRevenue) }}</template>
          </el-table-column>
          <el-table-column label="退款" min-width="100">
            <template #default="{ row }">{{ formatAmount(row.refundAmount) }}</template>
          </el-table-column>
          <el-table-column label="净收入" min-width="110">
            <template #default="{ row }">{{ formatAmount(row.netRevenue) }}</template>
          </el-table-column>
          <el-table-column label="车主收益" min-width="110">
            <template #default="{ row }">{{ formatAmount(row.ownerIncome) }}</template>
          </el-table-column>
          <el-table-column label="平台毛利" min-width="110">
            <template #default="{ row }">{{ formatAmount(row.platformGrossMargin) }}</template>
          </el-table-column>
          <el-table-column label="毛利率" min-width="100">
            <template #default="{ row }">{{ formatPercent(row.grossMarginRate) }}</template>
          </el-table-column>
          <el-table-column prop="cancelledOrderCount" label="取消订单" min-width="100" />
          <el-table-column label="取消率" min-width="100">
            <template #default="{ row }">{{ formatPercent(row.cancellationRate || 0) }}</template>
          </el-table-column>
          <el-table-column prop="incidentOrderCount" label="异常订单" min-width="100" />
          <el-table-column label="异常率" min-width="100">
            <template #default="{ row }">{{ formatPercent(row.incidentRate || 0) }}</template>
          </el-table-column>
          <el-table-column prop="accidentOrderCount" label="事故订单" min-width="100" />
          <el-table-column label="事故率" min-width="100">
            <template #default="{ row }">{{ formatPercent(row.accidentRate || 0) }}</template>
          </el-table-column>
        </el-table>

        <el-table :scrollbar-tabindex="0" v-if="operatingReport.incidentTypeRecords.length"
          :data="operatingReport.incidentTypeRecords"
          row-key="reportType"
          border
          empty-text="暂无异常类型数据"
          class="reconciliation-table"
        >
          <el-table-column label="异常类型" min-width="120">
            <template #default="{ row }">{{ getAftersaleLabel('reportType', row.reportType) }}</template>
          </el-table-column>
          <el-table-column prop="incidentCount" label="异常单数" min-width="110" />
          <el-table-column prop="incidentOrderCount" label="涉及订单" min-width="110" />
        </el-table>

        <el-table :scrollbar-tabindex="0" v-if="operatingReport.channelSettlementRecords.length"
          :data="operatingReport.channelSettlementRecords"
          row-key="channel"
          border
          empty-text="暂无渠道账期数据"
          class="reconciliation-table"
        >
          <el-table-column label="渠道" min-width="130">
            <template #default="{ row }">{{ formatPaymentChannel(row.channel) }}</template>
          </el-table-column>
          <el-table-column prop="paymentCount" label="支付笔数" min-width="100" />
          <el-table-column prop="refundCount" label="退款笔数" min-width="100" />
          <el-table-column label="支付收入" min-width="110">
            <template #default="{ row }">{{ formatAmount(row.grossRevenue) }}</template>
          </el-table-column>
          <el-table-column label="退款金额" align="right" min-width="110">
            <template #default="{ row }">{{ formatAmount(row.refundAmount) }}</template>
          </el-table-column>
          <el-table-column label="渠道净额" min-width="110">
            <template #default="{ row }">{{ formatAmount(row.netRevenue) }}</template>
          </el-table-column>
        </el-table>

        <el-table :scrollbar-tabindex="0" v-if="operatingReport.ownerIncomeRecords.length"
          :data="operatingReport.ownerIncomeRecords"
          row-key="id"
          border
          empty-text="暂无车主收益明细"
          class="reconciliation-table"
        >
          <el-table-column prop="orderNo" label="订单" min-width="150" />
          <el-table-column prop="vehicleName" label="车辆" min-width="150" />
          <el-table-column prop="ownerPhone" label="车主" min-width="140" />
          <el-table-column label="分成比例" min-width="100">
            <template #default="{ row }">{{ formatPercent(row.revenueSharePercent) }}</template>
          </el-table-column>
          <el-table-column label="净收入" min-width="110">
            <template #default="{ row }">{{ formatAmount(row.netAmount) }}</template>
          </el-table-column>
          <el-table-column label="车主收益" min-width="110">
            <template #default="{ row }">{{ formatAmount(row.ownerIncome) }}</template>
          </el-table-column>
          <el-table-column label="平台收入" min-width="110">
            <template #default="{ row }">{{ formatAmount(row.platformIncome) }}</template>
          </el-table-column>
          <el-table-column prop="settleDate" label="结算日" min-width="120" />
        </el-table>
      </el-tab-pane>

      <el-tab-pane label="对账导出">
        <section class="export-panel">
          <el-date-picker v-model="exportFilters.from" value-format="YYYY-MM-DD" type="date" placeholder="开始日期" />
          <el-date-picker v-model="exportFilters.to" value-format="YYYY-MM-DD" type="date" placeholder="结束日期" />
          <el-select v-model="exportFilters.status" placeholder="状态">
            <el-option label="全部状态" value="all" />
            <el-option label="成功" value="success" />
            <el-option label="待处理" value="pending" />
            <el-option label="已退款" value="succeeded" />
          </el-select>
          <el-select v-model="exportFilters.paymentMethod" placeholder="支付方式">
            <el-option label="全部方式" value="all" />
            <el-option label="余额" value="balance" />
            <el-option label="微信" value="wechat" />
            <el-option label="支付宝" value="alipay" />
            <el-option label="线下转账" value="bank_transfer" />
          </el-select>
          <el-button type="primary" :loading="exporting" :disabled="!canRunFinanceAction('finance.reconciliation.export')" @click="exportReconciliation">生成</el-button>
        </section>

        <section v-if="canManageDiff" class="diff-panel">
          <el-input v-if="!reconciliationExport?.file" v-model="channelDiffForm.internalCsv" type="textarea" placeholder="粘贴平台对账文件内容（含表头）" />
          <div class="diff-controls">
            <el-select v-model="channelDiffForm.provider" placeholder="渠道">
              <el-option label="余额" value="balance" />
              <el-option label="微信" value="wechat" />
              <el-option label="支付宝" value="alipay" />
              <el-option label="线下转账" value="bank_transfer" />
            </el-select>
            <el-input v-model="channelDiffForm.channelStatementFileName" clearable placeholder="渠道账单文件名" />
            <el-button
              type="warning"
              :loading="channelDiffSubmitting"
              :disabled="!canManageDiff || (!reconciliationExport?.file && !channelDiffForm.internalCsv.trim())"
              @click="submitChannelDiff"
            >差异入库</el-button>
          </div>
          <el-input
            v-model="channelDiffForm.channelStatementCsv"
            type="textarea"
            :rows="5"
            placeholder="粘贴渠道账单 CSV，需包含交易号与金额列"
          />
        </section>

        <section v-if="reconciliationExport" class="summary-grid">
          <div>
            <span>支付金额</span>
            <strong>{{ formatAmount(reconciliationExport.summary.paymentAmount) }}</strong>
          </div>
          <div>
            <span>退款金额</span>
            <strong>{{ formatAmount(reconciliationExport.summary.refundAmount) }}</strong>
          </div>
          <div>
            <span>流水条数</span>
            <strong>{{ reconciliationExport.summary.walletTransactionCount }}</strong>
          </div>
          <div>
            <span>总账分录</span>
            <strong>{{ reconciliationExport.summary.financialPostingCount || 0 }}</strong>
          </div>
          <div>
            <span>总账金额</span>
            <strong>{{ formatAmount(reconciliationExport.summary.postingAmount || 0) }}</strong>
          </div>
          <div>
            <span>记录数</span>
            <strong>{{ reconciliationExport.rows.length }}</strong>
          </div>
        </section>

        <section v-if="reconciliationExport?.file" class="file-panel">
          <div>
            <p class="eyebrow">对账文件</p>
            <h3>{{ reconciliationExport.file.fileNo || reconciliationExport.file.fileName }}</h3>
            <p>
              {{ reconciliationExport.file.fileName }} · {{ reconciliationExport.file.rowCount }} 行 ·
              {{ formatFileSize(reconciliationExport.file.byteSize) }}
            </p>
          </div>
          <el-button
            type="success"
            :loading="reconciliationDownloadId === reconciliationExport.file.id"
            :disabled="!canRunFinanceAction('finance.reconciliation.export')"
            @click="downloadReconciliationFile"
          >下载对账文件</el-button>
        </section>

        <section v-if="channelDiffResult" class="summary-grid">
          <div>
            <span>内部记录</span>
            <strong>{{ channelDiffResult.summary.internalCount }}</strong>
          </div>
          <div>
            <span>渠道记录</span>
            <strong>{{ channelDiffResult.summary.channelCount }}</strong>
          </div>
          <div>
            <span>匹配记录</span>
            <strong>{{ channelDiffResult.summary.matchedCount }}</strong>
          </div>
          <div>
            <span>差异总数</span>
            <strong>{{ channelDiffResult.summary.totalDifferenceCount }}</strong>
          </div>
        </section>

        <el-table :scrollbar-tabindex="0" v-if="channelDiffResult"
          :data="channelDiffResult.differences"
          row-key="id"
          border
          empty-text="暂无渠道账单差异"
          class="reconciliation-table"
        >
          <el-table-column label="差异类型" min-width="170"><template #default="{ row }">{{ getReconciliationDifferenceText(row.type) }}</template></el-table-column>
          <el-table-column prop="transactionId" label="交易号" min-width="170" />
          <el-table-column label="内部金额" align="right" min-width="110">
            <template #default="{ row }">{{ row.internalAmount === null ? '--' : formatAmount(row.internalAmount || 0) }}</template>
          </el-table-column>
          <el-table-column label="渠道金额" align="right" min-width="110">
            <template #default="{ row }">{{ row.channelAmount === null ? '--' : formatAmount(row.channelAmount || 0) }}</template>
          </el-table-column>
          <el-table-column label="处理状态" min-width="120"><template #default="{ row }">{{ statusText(row.status) }}</template></el-table-column>
          <el-table-column prop="reviewAction" label="处理建议" min-width="260" />
          <el-table-column label="调整凭证" min-width="190">
            <template #default="{ row }">
              <span v-if="row.adjustmentPostingNo">{{ row.adjustmentPostingNo }}</span>
              <span v-else>--</span>
            </template>
          </el-table-column>
          <el-table-column label="操作" fixed="right" min-width="300">
            <template #default="{ row }">
              <el-button
                size="small"
                type="success"
                :loading="channelDiffReviewingId === row.id"
                :disabled="Boolean(channelDiffAdjustingId) || row.status !== 'pending_review' || !canManageDiff"
                @click="reviewChannelDifference(row, 'resolve')"
              >确认处理</el-button>
              <el-button
                size="small"
                :loading="channelDiffReviewingId === row.id"
                :disabled="Boolean(channelDiffAdjustingId) || row.status !== 'pending_review' || !canManageDiff"
                @click="reviewChannelDifference(row, 'ignore')"
              >忽略</el-button>
              <el-button
                size="small"
                type="warning"
                :loading="channelDiffAdjustingId === row.id"
                :disabled="Boolean(channelDiffReviewingId) || row.status !== 'resolved' || Boolean(row.adjustmentPostingNo) || !canRunFinanceAction('finance.reconciliation.adjust')"
                @click="createChannelDifferenceAdjustment(row)"
              >生成调整凭证</el-button>
            </template>
          </el-table-column>
        </el-table>

        <el-table :scrollbar-tabindex="0" v-if="reconciliationExport"
          :data="reconciliationExport.rows"
          row-key="recordKey"
          border
          empty-text="暂无对账明细"
          class="reconciliation-table"
        >
          <el-table-column label="类别" min-width="140"><template #default="{ row }">{{ getReconciliationCategoryText(row.category) }}</template></el-table-column>
          <el-table-column prop="paymentNo" label="支付单" min-width="150" />
          <el-table-column prop="postingNo" label="总账单" min-width="150" />
          <el-table-column label="总账类型" min-width="150"><template #default="{ row }">{{ getReconciliationPostingText(row.postingType) }}</template></el-table-column>
          <el-table-column label="渠道" min-width="130"><template #default="{ row }">{{ getReconciliationSourceText(row.source) }}</template></el-table-column>
          <el-table-column label="状态" min-width="110"><template #default="{ row }">{{ statusText(row.status) }}</template></el-table-column>
          <el-table-column label="金额" align="right" min-width="110">
            <template #default="{ row }">{{ formatAmount(row.amount) }}</template>
          </el-table-column>
          <el-table-column label="总账科目" min-width="260">
            <template #default="{ row }">
              <span>{{ formatLedgerAccounts(row) }}</span>
            </template>
          </el-table-column>
          <el-table-column prop="occurredAt" label="发生时间" min-width="180" />
        </el-table>

        <el-input
          v-if="reconciliationExport"
          :model-value="reconciliationExport.csvText"
          type="textarea"
          :rows="8"
          readonly
        />
      </el-tab-pane>
    </el-tabs>

    <el-drawer v-model="detailDrawerVisible" title="支付详情" size="min(100vw, max(48vw, 560px))">
      <div v-if="paymentDetail" class="detail-body">
        <el-descriptions :column="2" border>
          <el-descriptions-item label="支付单">{{ paymentDetail.payment.paymentNo }}</el-descriptions-item>
          <el-descriptions-item label="订单">{{ paymentDetail.payment.orderNo }}</el-descriptions-item>
          <el-descriptions-item label="金额">{{ formatAmount(paymentDetail.payment.amount) }}</el-descriptions-item>
          <el-descriptions-item label="状态">{{ statusText(paymentDetail.payment.status) }}</el-descriptions-item>
          <el-descriptions-item label="用户">{{ getRecordText(paymentDetail.customer, 'phone') }}</el-descriptions-item>
          <el-descriptions-item label="车辆">{{ getRecordText(paymentDetail.vehicle, 'name') }}</el-descriptions-item>
        </el-descriptions>

        <h3>退款追溯</h3>
        <el-table :scrollbar-tabindex="0" :data="paymentDetail.refunds" row-key="id" border empty-text="暂无退款">
          <el-table-column prop="refundNo" label="退款单" min-width="150" />
          <el-table-column label="状态" min-width="100"><template #default="{ row }">{{ statusText(row.status) }}</template></el-table-column>
          <el-table-column label="金额" align="right" min-width="100">
            <template #default="{ row }">{{ formatAmount(row.amount) }}</template>
          </el-table-column>
          <el-table-column label="原因" min-width="180"><template #default="{ row }">{{ getRefundReasonText(row.reason) }}</template></el-table-column>
        </el-table>

        <h3>钱包流水追踪</h3>
        <el-table :scrollbar-tabindex="0" :data="paymentDetail.walletTransactions" row-key="id" border empty-text="暂无流水">
          <el-table-column label="来源" min-width="130"><template #default="{ row }">{{ getFinanceWalletSourceText(row.source) }}</template></el-table-column>
          <el-table-column label="状态" min-width="100"><template #default="{ row }">{{ statusText(row.status) }}</template></el-table-column>
          <el-table-column label="金额" align="right" min-width="100">
            <template #default="{ row }">{{ formatAmount(row.amount) }}</template>
          </el-table-column>
          <el-table-column prop="description" label="说明" min-width="220" />
        </el-table>
      </div>
    </el-drawer>

    <el-dialog v-model="refundDialogVisible" title="发起退款" width="min(420px, calc(100vw - 24px))">
      <div class="form-grid">
        <el-input v-model="refundForm.paymentNo" placeholder="支付单号" readonly />
        <el-input-number v-model="refundForm.amount" aria-label="退款金额" :min="0" :precision="2" :step="10" />
        <el-input v-model="refundForm.reason" type="textarea" :rows="3" placeholder="退款原因" />
        <el-alert v-if="refundForm.feeItems.length" title="请按原订单收费项填写本次退款金额；不参与分润项目不会冲减分润。" type="info" :closable="false" />
        <div v-if="refundForm.feeItems.length" class="refund-fee-items">
          <div v-for="item in refundForm.feeItems" :key="item.id" class="refund-fee-row">
            <span>{{ item.name }}（{{ item.excludeFromCommission ? '不参与分润' : '参与分润' }}）</span>
            <el-input-number v-model="item.refundAmount" :aria-label="`${item.name}退款金额`" :min="0" :max="item.orderAmount" :precision="2" :step="1" />
          </div>
          <div class="refund-fee-total">收费项退款合计：¥{{ refundFeeTotal.toFixed(2) }} / 退款金额：¥{{ Number(refundForm.amount || 0).toFixed(2) }}</div>
        </div>
      </div>
      <template #footer>
        <el-button @click="refundDialogVisible = false">取消</el-button>
        <el-button type="primary" :loading="refundSubmitting" @click="submitRefund">提交</el-button>
      </template>
    </el-dialog>

    <el-dialog v-model="inviteRewardDialogVisible" title="邀请奖励结算" width="min(420px, calc(100vw - 24px))">
      <div class="form-grid">
        <el-input :model-value="selectedInviteReward?.id || ''" readonly placeholder="奖励记录" />
        <el-input :model-value="formatAmount(selectedInviteReward?.rewardAmount || 0)" readonly placeholder="奖励金额" />
        <el-input v-model="inviteRewardSettleReason" type="textarea" :rows="3" placeholder="结算原因" />
      </div>
      <template #footer>
        <el-button @click="inviteRewardDialogVisible = false">取消</el-button>
        <el-button type="primary" :loading="inviteRewardSubmitting" @click="submitInviteRewardSettlement">确认结算</el-button>
      </template>
    </el-dialog>
    <el-dialog v-model="walletRechargeDialogVisible" title="人工钱包充值" width="min(420px, calc(100vw - 24px))">
      <div class="form-grid"><el-input v-model="walletRechargeForm.accountId" placeholder="用户账号 ID" /><el-input-number v-model="walletRechargeForm.amount" :min="0.01" :precision="2" :step="10" /><el-input v-model="walletRechargeForm.reason" type="textarea" :rows="3" placeholder="充值原因" /></div>
      <template #footer><el-button @click="walletRechargeDialogVisible = false">取消</el-button><el-button type="primary" :loading="walletAdjustmentSubmitting" @click="submitWalletRecharge">确认充值</el-button></template>
    </el-dialog>
  </div>
</template>

<script setup lang="ts">
import { getRefundReasonText } from '../../orders/rental-refund-display'
import { getAftersaleLabel } from '../../aftersale/aftersale-labels'
import { computed, onMounted, ref, watch } from 'vue'
import {
  ElAlert,
  ElButton,
  ElDatePicker,
  ElDescriptions,
  ElDescriptionsItem,
  ElDialog,
  ElDrawer,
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
  createAdminFinanceChannelReconciliationAdjustment,
  createAdminFinanceChannelReconciliationDiff,
  createAdminFinanceRefund,
  downloadAdminFinanceReconciliationFile,
  exportAdminFinanceReconciliation,
  fetchAdminFinanceOperatingReport,
  fetchAdminFinanceGuarantees,
  refreshAdminFinanceGuaranteeRefund,
  fetchAdminFinanceInviteRewards,
  fetchAdminFinancePaymentDetail,
  fetchAdminFinancePayments,
  fetchAdminFinanceRefunds,
  fetchAdminWalletTransactions,
  createAdminWalletRecharge,
  createAdminWalletReversal,
  reviewAdminFinanceChannelReconciliationDifference,
  reviewAdminFinanceGuaranteeRefund,
  reviewAdminFinanceRefund,
  queryAdminFinanceRefund,
  recoverAdminLateReceiptRefund,
  settleAdminFinanceInviteReward
} from '@/api/finance'
import type { AdminFinanceGuaranteeRecord, AdminFinanceGuaranteeRefundRecord, AdminFinanceChannelReconciliationDiffPayload, AdminFinanceChannelReconciliationDifference, AdminFinanceOperatingReportPayload, AdminFinancePaymentDetailPayload, AdminFinancePaymentRecord, AdminFinanceReconciliationExportPayload, AdminFinanceReconciliationRow, AdminFinanceRefundRecord, AdminWalletTransactionRecord } from '@/api/types/finance'
import type { AdminInviteRewardRecord } from '@/api/types/marketing'
import { useAuthStore } from '@/stores/auth'
import {
  buildFinanceInviteRewardSettlementPlan,
  buildFinanceOperatingReportQueryPlan,
  buildFinanceRefundCreatePlan,
  buildFinanceRefundReviewPlan,
  canQueryFinanceRefund,
  buildChannelReconciliationAdjustmentPlan,
  buildChannelReconciliationDiffCreatePlan,
  buildChannelReconciliationDifferenceReviewPlan,
  CHANNEL_RECONCILIATION_ADJUSTMENT_SECOND_CONFIRM_TEXT,
  FINANCE_REFUND_CREATE_SECOND_CONFIRM_TEXT,
  FINANCE_REFUND_APPROVE_SECOND_CONFIRM_TEXT,
  FINANCE_REFUND_REJECT_SECOND_CONFIRM_TEXT,
  buildReconciliationExportPlan,
  evaluateFinanceLoad,
  normalizeFinanceGuaranteeListPayload,
  normalizeFinanceInviteRewardListPayload,
  normalizeFinanceOperatingReportPayload,
  normalizeFinancePaymentDetailPayload,
  normalizeFinancePaymentListPayload,
  normalizeFinanceChannelReconciliationDiffPayload,
  normalizeFinanceReconciliationExportPayload,
  normalizeFinanceRefundListPayload,
  normalizeWalletTransactionListPayload,
  getReconciliationCategoryText,
  getReconciliationDifferenceText,
  getReconciliationPostingText,
  getReconciliationSourceText,
  getFinanceWalletSourceText,
  getInviteRewardSourceText
} from '../finance-page-logic'

const payments = ref<AdminFinancePaymentRecord[]>([])
const authStore = useAuthStore()
const refunds = ref<AdminFinanceRefundRecord[]>([])
const guarantees = ref<AdminFinanceGuaranteeRecord[]>([])
const inviteRewards = ref<AdminInviteRewardRecord[]>([])
const transactions = ref<AdminWalletTransactionRecord[]>([])
const paymentDetail = ref<AdminFinancePaymentDetailPayload | null>(null)
const reconciliationExport = ref<AdminFinanceReconciliationExportPayload | null>(null)
const channelDiffResult = ref<AdminFinanceChannelReconciliationDiffPayload | null>(null)
const loading = ref(false)
const detailDrawerVisible = ref(false)
const refundDialogVisible = ref(false)
const inviteRewardDialogVisible = ref(false)
const refundSubmitting = ref(false)
const queryingRefundId = ref<string | null>(null)
const inviteRewardSubmitting = ref(false)
const walletAdjustmentSubmitting = ref(false)
const walletRechargeDialogVisible = ref(false)
const walletRechargeForm = ref({ accountId: '', amount: 0, reason: '' })
const exporting = ref(false)
const channelDiffSubmitting = ref(false)
const channelDiffReviewingId = ref('')
const channelDiffAdjustingId = ref('')
const reconciliationDownloadId = ref('')
const errorMessage = ref('')
const paymentPagination = ref({ current: 1, pageSize: 20, total: 0, pages: 0 })
const refundPagination = ref({ current: 1, pageSize: 20, total: 0, pages: 0 })
const guaranteePagination = ref({ current: 1, pageSize: 20, total: 0, pages: 0 })
const inviteRewardPagination = ref({ current: 1, pageSize: 20, total: 0, pages: 0 })
const transactionPagination = ref({ current: 1, pageSize: 20, total: 0, pages: 0 })
const emptyOperatingReport: AdminFinanceOperatingReportPayload = {
  period: {
    from: '',
    to: ''
  },
  filters: {
    cityId: null,
    storeId: null
  },
  summary: {
    storeCount: 0,
    orderCount: 0,
    paymentCount: 0,
    refundCount: 0,
    grossRevenue: 0,
    refundAmount: 0,
    netRevenue: 0,
    ownerIncome: 0,
    platformGrossMargin: 0,
    grossMarginRate: 0,
    channelCount: 0,
    totalOrderCount: 0,
    cancelledOrderCount: 0,
    cancellationRate: 0,
    incidentCount: 0,
    incidentOrderCount: 0,
    incidentRate: 0,
    accidentIncidentCount: 0,
    accidentOrderCount: 0,
    accidentRate: 0,
    taxReadiness: {
      expenseCount: 0,
      approvedExpenseCount: 0,
      expenseAmount: 0,
      expenseTaxAmount: 0,
      validTaxExpenseCount: 0,
      invalidTaxExpenseCount: 0,
      uncheckedTaxExpenseCount: 0,
      notApplicableTaxExpenseCount: 0,
      invoiceMissingCount: 0,
      vendorSettlementCount: 0,
      pendingVendorSettlementCount: 0,
      vendorSettlementPayableAmount: 0,
      vendorSettlementTaxAmount: 0,
      requiredTaxExpenseCount: 0,
      readyExpenseCount: 0,
      missingTaxValidationCount: 0,
      ready: true,
      missingItems: []
    }
  },
  cityRecords: [],
  stores: [],
  channelSettlementRecords: [],
  incidentTypeRecords: [],
  taxReadiness: {
    expenseCount: 0,
    approvedExpenseCount: 0,
    expenseAmount: 0,
    expenseTaxAmount: 0,
    validTaxExpenseCount: 0,
    invalidTaxExpenseCount: 0,
    uncheckedTaxExpenseCount: 0,
    notApplicableTaxExpenseCount: 0,
    invoiceMissingCount: 0,
    vendorSettlementCount: 0,
    pendingVendorSettlementCount: 0,
    vendorSettlementPayableAmount: 0,
    vendorSettlementTaxAmount: 0,
    requiredTaxExpenseCount: 0,
    readyExpenseCount: 0,
    missingTaxValidationCount: 0,
    ready: true,
    missingItems: []
  },
  ownerIncomeRecords: []
}
const operatingReport = ref<AdminFinanceOperatingReportPayload>(normalizeFinanceOperatingReportPayload(emptyOperatingReport))
const refundForm = ref<{ paymentNo: string; amount: number; reason: string; feeItems: Array<{ id: string; feeType: string; name: string; orderAmount: number; refundAmount: number; excludeFromCommission: boolean }> }>({ paymentNo: '', amount: 0, reason: '', feeItems: [] })
const refundFeeTotal = computed(() => refundForm.value.feeItems.reduce((sum, item) => sum + Number(item.refundAmount || 0), 0))
const selectedInviteReward = ref<AdminInviteRewardRecord | null>(null)
const inviteRewardSettleReason = ref('')
const exportFilters = ref({ from: '', to: '', status: 'all', paymentMethod: 'all' })
const canManageDiff = computed(() => canRunFinanceAction('finance.reconciliation.channel_diff.manage'))
const channelDiffForm = ref({
  internalCsv: '',
  provider: 'balance',
  channelStatementFileName: 'channel-statement.csv',
  channelStatementCsv: ''
})
const operatingReportFilters = ref(createDefaultOperatingReportFilters())

function canRunFinanceAction(actionCode: string) {
  return authStore.hasPermission(actionCode)
}

function openWalletRecharge() { walletRechargeForm.value = { accountId: '', amount: 0, reason: '后台人工钱包充值' }; walletRechargeDialogVisible.value = true }
async function submitWalletRecharge() {
  if (!canRunFinanceAction('finance.wallet.adjust')) return
  if (!walletRechargeForm.value.accountId.trim() || walletRechargeForm.value.amount <= 0 || !walletRechargeForm.value.reason.trim()) { ElMessage.warning('请填写用户、正数金额和充值原因'); return }
  walletAdjustmentSubmitting.value = true
  try { await createAdminWalletRecharge({ ...walletRechargeForm.value, idempotencyKey: crypto.randomUUID() }); ElMessage.success('钱包充值已入账'); walletRechargeDialogVisible.value = false; await loadAll() }
  catch (error) { errorMessage.value = error instanceof Error ? error.message : '钱包充值失败' }
  finally { walletAdjustmentSubmitting.value = false }
}
async function reverseWalletTransaction(row: AdminWalletTransactionRecord) {
  const reason = globalThis.prompt('请输入充值冲正原因', '充值误入账冲正')
  if (!reason?.trim()) return
  try { await ElMessageBox.confirm('将冲正 ' + formatAmount(row.amount) + '，并从用户 ' + (getRecordText(row.account, 'phone') || row.accountId) + ' 余额扣回，是否继续？', '确认充值冲正', { type: 'warning', confirmButtonType: 'warning', confirmButtonText: '确认冲正', cancelButtonText: '取消' }) }
  catch { return }
  walletAdjustmentSubmitting.value = true
  try { await createAdminWalletReversal({ transactionId: row.id, reason: reason.trim(), idempotencyKey: crypto.randomUUID() }); ElMessage.success('充值冲正已完成'); await loadAll() }
  catch (error) { errorMessage.value = error instanceof Error ? error.message : '充值冲正失败' }
  finally { walletAdjustmentSubmitting.value = false }
}

function getFinancePlanWarning(plan: { status: string; message?: string }, fallback: string) {
  return plan.status === 'forbidden' && plan.message ? plan.message : fallback
}

function createDefaultOperatingReportFilters() {
  const now = new Date()
  const year = now.getFullYear()
  const month = now.getMonth()
  const from = new Date(Date.UTC(year, month, 1)).toISOString().slice(0, 10)
  const to = new Date(Date.UTC(year, month + 1, 0)).toISOString().slice(0, 10)

  return {
    from,
    to,
    cityId: 'all',
    storeId: 'all'
  }
}

async function reviewGuaranteeRefund(row: AdminFinanceGuaranteeRecord, refund: AdminFinanceGuaranteeRefundRecord, action: 'approve' | 'reject') {
  let remark = action === 'approve' ? '财务确认保证金原路退款' : ''
  if (action === 'reject') {
    try {
      const result = await ElMessageBox.prompt('请输入拒绝原因', '拒绝保证金退款', {
        inputPattern: /\S+/,
        inputErrorMessage: '拒绝原因不能为空',
        confirmButtonText: '确认拒绝',
        cancelButtonText: '取消'
      })
      remark = result.value.trim()
    } catch {
      return
    }
  } else {
    try {
      await ElMessageBox.confirm(`确认同意保证金退款 ${formatAmount(refund.amount)}？`, '同意原路退款', { confirmButtonText: '同意退款', cancelButtonText: '取消', type: 'warning' })
    } catch {
      return
    }
  }
  try {
    await reviewAdminFinanceGuaranteeRefund({ guaranteeId: row.id, refundNo: refund.refundNo, action, remark })
    ElMessage.success(action === 'approve' ? '已同意原路退款' : '已拒绝保证金退款')
    await loadAll()
  } catch (error) {
    ElMessage.error(error instanceof Error ? error.message : '保证金退款审核失败')
  }
}

async function refreshGuaranteeRefund(row: AdminFinanceGuaranteeRecord, refund: AdminFinanceGuaranteeRefundRecord) {
  try {
    await refreshAdminFinanceGuaranteeRefund({ guaranteeId: row.id, refundNo: refund.refundNo })
    ElMessage.success('渠道退款状态已刷新')
    await loadAll()
  } catch (error) {
    ElMessage.error(error instanceof Error ? error.message : '渠道退款状态查询失败')
  }
}

async function loadAll() {
  if (evaluateFinanceLoad({ loading: loading.value }).status === 'busy') {
    return
  }

  loading.value = true
  errorMessage.value = ''
  try {
    const operatingPlan = buildFinanceOperatingReportQueryPlan(operatingReportFilters.value)
    const operatingReportPromise =
      operatingPlan.status === 'ready'
        ? fetchAdminFinanceOperatingReport(operatingPlan.query)
        : Promise.resolve(emptyOperatingReport)
    const [paymentPayload, refundPayload, guaranteePayload, inviteRewardPayload, transactionPayload, operatingPayload] = await Promise.all([
      fetchAdminFinancePayments({ page: 1, pageSize: 20 }),
      fetchAdminFinanceRefunds({ page: 1, pageSize: 20 }),
      fetchAdminFinanceGuarantees({ page: 1, pageSize: 20 }),
      fetchAdminFinanceInviteRewards({ page: 1, pageSize: 20 }),
      fetchAdminWalletTransactions({ page: 1, pageSize: 20 }),
      operatingReportPromise
    ])
    const normalizedPayments = normalizeFinancePaymentListPayload(paymentPayload, paymentPagination.value)
    const normalizedRefunds = normalizeFinanceRefundListPayload(refundPayload, refundPagination.value)
    const normalizedGuarantees = normalizeFinanceGuaranteeListPayload(guaranteePayload, guaranteePagination.value)
    const normalizedInviteRewards = normalizeFinanceInviteRewardListPayload(inviteRewardPayload, inviteRewardPagination.value)
    const normalizedTransactions = normalizeWalletTransactionListPayload(transactionPayload, transactionPagination.value)
    payments.value = normalizedPayments.payments
    refunds.value = normalizedRefunds.refunds
    guarantees.value = normalizedGuarantees.guarantees
    inviteRewards.value = normalizedInviteRewards.rewards
    transactions.value = normalizedTransactions.transactions
    operatingReport.value = normalizeFinanceOperatingReportPayload(operatingPayload)
    paymentPagination.value = normalizedPayments.pagination
    refundPagination.value = normalizedRefunds.pagination
    guaranteePagination.value = normalizedGuarantees.pagination
    inviteRewardPagination.value = normalizedInviteRewards.pagination
    transactionPagination.value = normalizedTransactions.pagination
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '财务数据加载失败'
  } finally {
    loading.value = false
  }
}

let queuedRecoveryReload: Promise<void> | undefined
function reloadAfterRefundRecovery() {
  if (!loading.value) return loadAll()
  queuedRecoveryReload ??= new Promise<void>(resolve => {
    const stop = watch(loading, busy => {
      if (busy) return
      stop()
      queuedRecoveryReload = undefined
      resolve(loadAll())
    })
  })
  return queuedRecoveryReload
}

async function refreshOperatingReport() {
  if (loading.value) return
  const plan = buildFinanceOperatingReportQueryPlan(operatingReportFilters.value)
  if (plan.status !== 'ready') {
    ElMessage.warning('请选择经营报表账期')
    return
  }

  loading.value = true
  try {
    const payload = await fetchAdminFinanceOperatingReport(plan.query)
    operatingReport.value = normalizeFinanceOperatingReportPayload(payload)
  } catch (error) {
    ElMessage.error(error instanceof Error ? error.message : '经营报表加载失败')
  } finally {
    loading.value = false
  }
}

async function loadPaymentDetail(row: AdminFinancePaymentRecord) {
  try {
    const payload = await fetchAdminFinancePaymentDetail(row.paymentNo || row.id)
    paymentDetail.value = normalizeFinancePaymentDetailPayload(payload)
    detailDrawerVisible.value = true
  } catch (error) {
    ElMessage.error(error instanceof Error ? error.message : '支付详情加载失败')
  }
}

function openRefundDialog(row: AdminFinancePaymentRecord) {
  if (!canRunFinanceAction('finance.refunds.create')) {
    ElMessage.warning('缺少退款创建权限')
    return
  }

  refundForm.value = {
    paymentNo: row.paymentNo,
    amount: row.amount,
    reason: '',
    feeItems: normalizeRefundFeeItems(row.order?.commissionFeeSnapshot)
  }
  refundDialogVisible.value = true
}

function normalizeRefundFeeItems(snapshot: unknown) {
  if (!Array.isArray(snapshot)) return []
  return snapshot.flatMap((item, index) => {
    if (!item || typeof item !== 'object') return []
    const value = item as Record<string, unknown>
    const amountCents = typeof value.amountCents === 'number' ? value.amountCents : 0
    if (!String(value.id ?? '').trim() || amountCents < 0) return []
    return [{ id: String(value.id), feeType: String(value.feeType ?? `fee_${index}`), name: String(value.name ?? value.feeType ?? '收费项'), orderAmount: amountCents / 100, refundAmount: 0, excludeFromCommission: value.excludeFromCommission === true }]
  })
}

async function submitRefund() {
  if (refundForm.value.feeItems.length && Math.abs(refundFeeTotal.value - Number(refundForm.value.amount || 0)) > 0.001) {
    ElMessage.warning('收费项退款合计必须等于退款金额')
    return
  }
  const basePlan = buildFinanceRefundCreatePlan({
    loading: refundSubmitting.value,
    ...refundForm.value,
    feeItems: refundForm.value.feeItems.length ? refundForm.value.feeItems.map(item => ({ id: item.id, feeType: item.feeType, name: item.name, amountCents: Math.round(item.refundAmount * 100), excludeFromCommission: item.excludeFromCommission })) : undefined,
    secondConfirmText: FINANCE_REFUND_CREATE_SECOND_CONFIRM_TEXT,
    permissionSet: authStore.permissionSet
  })

  if (basePlan.status !== 'ready') {
    ElMessage.warning(getFinancePlanWarning(basePlan, '请填写完整退款信息'))
    return
  }

  let confirmed = false
  try {
    await ElMessageBox.confirm(
      `该操作会创建退款单 ${refundForm.value.amount || 0} 元。请确认支付单 ${refundForm.value.paymentNo || '-'} 的退款依据已核对。`,
      '创建退款单二次确认',
      {
        type: 'warning',
        confirmButtonType: 'warning',
        confirmButtonText: '确认创建',
        cancelButtonText: '取消'
      }
    )
    confirmed = true
  } catch {
    return
  }

  const plan = buildFinanceRefundCreatePlan({
    loading: refundSubmitting.value,
    ...refundForm.value,
    feeItems: refundForm.value.feeItems.length ? refundForm.value.feeItems.map(item => ({ id: item.id, feeType: item.feeType, name: item.name, amountCents: Math.round(item.refundAmount * 100), excludeFromCommission: item.excludeFromCommission })) : undefined,
    secondConfirmText: confirmed ? FINANCE_REFUND_CREATE_SECOND_CONFIRM_TEXT : '',
    permissionSet: authStore.permissionSet
  })

  if (plan.status !== 'ready') {
    ElMessage.warning(getFinancePlanWarning(plan, '请填写完整退款信息'))
    return
  }

  refundSubmitting.value = true
  try {
    await createAdminFinanceRefund(plan.payload)
    refundDialogVisible.value = false
    ElMessage.success('退款单已创建')
    await loadAll()
  } catch (error) {
    ElMessage.error(error instanceof Error ? error.message : '退款单创建失败')
  } finally {
    refundSubmitting.value = false
  }
}

async function reviewRefund(row: AdminFinanceRefundRecord, action: 'approve' | 'reject') {
  const isApprove = action === 'approve'
  const expectedSecondConfirmText = isApprove
    ? FINANCE_REFUND_APPROVE_SECOND_CONFIRM_TEXT
    : FINANCE_REFUND_REJECT_SECOND_CONFIRM_TEXT
  const basePlan = buildFinanceRefundReviewPlan({
    loading: refundSubmitting.value,
    refund: row,
    action,
    remark: isApprove ? '财务审核通过' : '财务审核驳回',
    secondConfirmText: expectedSecondConfirmText,
    permissionSet: authStore.permissionSet
  })

  if (basePlan.status !== 'ready') {
    ElMessage.warning(getFinancePlanWarning(basePlan, '当前退款单不可审核'))
    return
  }

  let confirmed = false
  let bankRefundReference: string | undefined
  try {
    if (isApprove && row.payment?.paymentMethod === 'bank_transfer') {
      const proof = await ElMessageBox.prompt('请先完成银行原路退款，再填写银行退款流水号。', '确认银行退款', {
        confirmButtonText: '确认已退款', cancelButtonText: '取消',
        inputValidator: value => Boolean(value?.trim() && value.trim().length <= 100) || '请输入 1 至 100 字的银行退款流水号'
      })
      bankRefundReference = proof.value.trim()
    } else await ElMessageBox.confirm(
      `该操作会${isApprove ? '同意' : '拒绝'}退款单 ${row.refundNo || row.id || '-'}，金额 ${row.amount || 0} 元。请确认退款审核材料已复核。`,
      `${isApprove ? '同意退款' : '拒绝退款'}二次确认`,
      {
        type: 'warning',
        confirmButtonText: isApprove ? '同意退款' : '拒绝退款',
        cancelButtonText: '取消'
      }
    )
    confirmed = true
  } catch {
    return
  }

  const plan = buildFinanceRefundReviewPlan({
    loading: refundSubmitting.value,
    refund: row,
    action,
    remark: isApprove ? '财务审核通过' : '财务审核驳回',
    secondConfirmText: confirmed ? expectedSecondConfirmText : '',
    permissionSet: authStore.permissionSet
  })

  if (plan.status !== 'ready') {
    ElMessage.warning(getFinancePlanWarning(plan, '当前退款单不可审核'))
    return
  }

  refundSubmitting.value = true
  try {
    await reviewAdminFinanceRefund({ ...plan.payload, bankRefundReference })
    ElMessage.success(isApprove ? '已同意退款' : '已拒绝退款')
    await loadAll()
  } catch (error) {
    ElMessage.error(error instanceof Error ? error.message : '退款审核失败')
    await loadAll()
  } finally {
    refundSubmitting.value = false
  }
}

async function recoverLateReceiptRefund(row: AdminFinanceRefundRecord) {
  if (queryingRefundId.value || !row.canRecoverLateReceipt || !canRunFinanceAction('finance.refunds.review')) return
  queryingRefundId.value = row.id
  const confirmText = '确认核查并恢复迟到退款'
  try {
    try {
      await ElMessageBox.confirm(`将核查退款单 ${row.refundNo}。渠道确认未收到时按原退款单号重提，确认关闭时生成新的待审核退款单。`, '核查迟到退款', {
        confirmButtonText: confirmText, cancelButtonText: '取消', type: 'warning'
      })
    } catch { return }
    await recoverAdminLateReceiptRefund(row.id, confirmText)
    await reloadAfterRefundRecovery()
    ElMessage.success('已核查迟到退款')
  } catch (error) {
    ElMessage.error(error instanceof Error ? error.message : '迟到退款核查失败')
  } finally {
    queryingRefundId.value = null
  }
}

async function refreshRefund(row: AdminFinanceRefundRecord) {
  if (queryingRefundId.value || !canQueryFinanceRefund(row) || !canRunFinanceAction('finance.refunds.review')) return
  queryingRefundId.value = row.id
  try {
    await queryAdminFinanceRefund(row.id)
    await loadAll()
    ElMessage.success('已查询渠道退款状态')
  } catch (error) {
    ElMessage.error(error instanceof Error ? error.message : '渠道退款状态查询失败')
  } finally {
    queryingRefundId.value = null
  }
}

function isInviteRewardSettleable(row: AdminInviteRewardRecord) {
  return buildFinanceInviteRewardSettlementPlan({
    loading: false,
    reward: row,
    reason: '结算',
    permissionSet: authStore.permissionSet
  }).status === 'ready'
}

function openInviteRewardDialog(row: AdminInviteRewardRecord) {
  if (!canRunFinanceAction('finance.invite_rewards.settle')) {
    ElMessage.warning('缺少邀请奖励结算权限')
    return
  }

  selectedInviteReward.value = row
  inviteRewardSettleReason.value = '财务邀请奖励结算'
  inviteRewardDialogVisible.value = true
}

async function submitInviteRewardSettlement() {
  const plan = buildFinanceInviteRewardSettlementPlan({
    loading: inviteRewardSubmitting.value,
    reward: selectedInviteReward.value,
    reason: inviteRewardSettleReason.value,
    permissionSet: authStore.permissionSet
  })

  if (plan.status !== 'ready') {
    ElMessage.warning(getFinancePlanWarning(plan, '当前邀请奖励不可结算'))
    return
  }

  inviteRewardSubmitting.value = true
  try {
    await settleAdminFinanceInviteReward(plan.payload)
    inviteRewardDialogVisible.value = false
    ElMessage.success('邀请奖励已结算')
    await loadAll()
  } catch (error) {
    ElMessage.error(error instanceof Error ? error.message : '邀请奖励结算失败')
  } finally {
    inviteRewardSubmitting.value = false
  }
}

async function exportReconciliation() {
  const plan = buildReconciliationExportPlan({
    ...exportFilters.value,
    permissionSet: authStore.permissionSet
  })
  if (plan.status !== 'ready') {
    ElMessage.warning(getFinancePlanWarning(plan, '对账导出参数不完整'))
    return
  }

  exporting.value = true
  try {
    const payload = await exportAdminFinanceReconciliation(plan.query)
    reconciliationExport.value = normalizeFinanceReconciliationExportPayload(payload)
    channelDiffResult.value = null
  } catch (error) {
    ElMessage.error(error instanceof Error ? error.message : '对账导出失败')
  } finally {
    exporting.value = false
  }
}

async function submitChannelDiff() {
  const plan = buildChannelReconciliationDiffCreatePlan({
    loading: channelDiffSubmitting.value,
    provider: channelDiffForm.value.provider,
    internalFileId: reconciliationExport.value?.file?.id,
    internalCsv: reconciliationExport.value?.file?.id ? undefined : channelDiffForm.value.internalCsv || reconciliationExport.value?.csvText,
    internalFileName: reconciliationExport.value?.file?.fileName,
    channelStatementCsv: channelDiffForm.value.channelStatementCsv,
    channelStatementFileName: channelDiffForm.value.channelStatementFileName,
    permissionSet: authStore.permissionSet
  })

  if (plan.status !== 'ready') {
    ElMessage.warning(getFinancePlanWarning(plan, '请提供平台对账文件并粘贴渠道账单'))
    return
  }

  channelDiffSubmitting.value = true
  try {
    const payload = await createAdminFinanceChannelReconciliationDiff(plan.payload)
    channelDiffResult.value = normalizeFinanceChannelReconciliationDiffPayload(payload)
    ElMessage.success(`渠道差异已入库：${channelDiffResult.value.batch.batchNo}`)
  } catch (error) {
    ElMessage.error(error instanceof Error ? error.message : '渠道差异入库失败')
  } finally {
    channelDiffSubmitting.value = false
  }
}

async function reviewChannelDifference(
  difference: AdminFinanceChannelReconciliationDifference,
  action: 'resolve' | 'ignore'
) {
  const plan = buildChannelReconciliationDifferenceReviewPlan({
    loading: Boolean(channelDiffReviewingId.value),
    difference,
    action,
    remark: action === 'resolve' ? '财务已确认并处理该渠道差异' : '财务确认无需调整，忽略该渠道差异',
    permissionSet: authStore.permissionSet
  })

  if (plan.status !== 'ready') {
    ElMessage.warning(getFinancePlanWarning(plan, '当前渠道差异不可处理'))
    return
  }

  channelDiffReviewingId.value = plan.payload.id
  try {
    const payload = await reviewAdminFinanceChannelReconciliationDifference(plan.payload)
    if (channelDiffResult.value) {
      channelDiffResult.value = {
        ...channelDiffResult.value,
        batch: payload.batch,
        differences: channelDiffResult.value.differences.map((item) =>
          item.id === payload.difference.id ? payload.difference : item
        )
      }
    }
    ElMessage.success(action === 'resolve' ? '渠道差异已确认处理' : '渠道差异已忽略')
  } catch (error) {
    ElMessage.error(error instanceof Error ? error.message : '渠道差异处理失败')
  } finally {
    channelDiffReviewingId.value = ''
  }
}

async function createChannelDifferenceAdjustment(difference: AdminFinanceChannelReconciliationDifference) {
  if (!canRunFinanceAction('finance.reconciliation.adjust')) return ElMessage.warning('缺少渠道对账调整权限')
  let confirmed = false
  try {
    await ElMessageBox.confirm(
      `该操作会生成正式财务调整凭证。请确认已完成复核：${difference.transactionId || difference.id}`,
      '生成渠道对账调整凭证',
      {
        type: 'warning',
        confirmButtonText: '确认生成',
        cancelButtonText: '取消'
      }
    )
    confirmed = true
  } catch {
    return
  }

  const plan = buildChannelReconciliationAdjustmentPlan({
    loading: Boolean(channelDiffAdjustingId.value),
    difference,
    remark: '财务已按渠道对账差异生成调整凭证',
    secondConfirmText: confirmed ? CHANNEL_RECONCILIATION_ADJUSTMENT_SECOND_CONFIRM_TEXT : '',
    permissionSet: authStore.permissionSet
  })

  if (plan.status !== 'ready') {
    ElMessage.warning(getFinancePlanWarning(plan, '当前渠道差异不可生成调整凭证'))
    return
  }

  channelDiffAdjustingId.value = plan.payload.id
  try {
    const payload = await createAdminFinanceChannelReconciliationAdjustment(plan.payload)
    if (channelDiffResult.value) {
      channelDiffResult.value = {
        ...channelDiffResult.value,
        differences: channelDiffResult.value.differences.map((item) =>
          item.id === payload.difference.id ? payload.difference : item
        )
      }
    }
    ElMessage.success(`调整凭证已生成：${payload.posting.postingNo}`)
  } catch (error) {
    ElMessage.error(error instanceof Error ? error.message : '调整凭证生成失败')
  } finally {
    channelDiffAdjustingId.value = ''
  }
}

function downloadCsv(csvText: string, filename: string) {
  if (!csvText) {
    ElMessage.warning('暂无可下载的对账文件')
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

async function downloadReconciliationFile() {
  if (!canRunFinanceAction('finance.reconciliation.export')) {
    ElMessage.warning('缺少财务对账导出权限')
    return
  }
  const file = reconciliationExport.value?.file
  if (!file?.id) {
    ElMessage.warning('暂无可下载的对账文件')
    return
  }

  reconciliationDownloadId.value = file.id
  try {
    const payload = await downloadAdminFinanceReconciliationFile(file.id)
    downloadCsv(payload.csvText, payload.fileName || file.fileName || `${file.fileNo || 'finance-reconciliation'}.csv`)
    ElMessage.success(`对账文件已下载：${payload.fileName || file.fileName || file.fileNo}`)
  } catch (error) {
    ElMessage.error(error instanceof Error ? error.message : '对账文件下载失败，请稍后重试')
  } finally {
    reconciliationDownloadId.value = ''
  }
}

function formatAmount(value: number) {
  return `¥${Number.isFinite(value) ? value.toFixed(2) : '0.00'}`
}

function formatPercent(value: number) {
  return `${Number.isFinite(value) ? value.toFixed(2) : '0.00'}%`
}

function formatPaymentChannel(channel: string) {
  const labels: Record<string, string> = {
    balance: '余额',
    wechat: '微信',
    alipay: '支付宝',
    bank_transfer: '线下转账',
    manual_review: '人工审核',
    supplier_payout: '供应商付款'
  }
  return labels[channel] ?? (channel || '--')
}

function paymentMethodText(value?: string) {
  return ({ balance: '钱包余额', wechat: '微信支付', alipay: '支付宝', bank_transfer: '银行转账', manual_review: '人工审核' } as Record<string, string>)[String(value)] || '其他方式'
}

function transactionTypeText(value?: string) {
  return ({ INCOME: '收入', EXPENSE: '支出' } as Record<string, string>)[String(value)] || '其他流水'
}


function statusText(value?: string) {
  const normalized = value?.trim().toLowerCase()
  if (!normalized) return '--'
  return new Map(Object.entries({ success: '成功', succeeded: '已成功', failed: '失败', pending: '待处理', approved: '已同意', rejected: '已拒绝', processing: '处理中', submitting: '提交中', frozen: '冻结中', released: '已释放', deducted: '已扣减', partially_deducted: '部分扣减', cancelled: '已取消', pending_review: '待审核', resolved: '已处理', closed: '已关闭', abnormal: '异常', posted: '已入账' })).get(normalized) ?? '状态待核查'
}


function formatFileSize(value: number) {
  if (!Number.isFinite(value) || value <= 0) {
    return '0 B'
  }
  if (value < 1024) {
    return `${value} B`
  }
  return `${(value / 1024).toFixed(1)} KB`
}

function formatLedgerAccounts(row: AdminFinanceReconciliationRow) {
  const debit = [row.debitAccountCode, row.debitAccountName].filter(Boolean).join(' ')
  const credit = [row.creditAccountCode, row.creditAccountName].filter(Boolean).join(' ')
  if (!debit && !credit) {
    return '--'
  }
  return `${debit || '--'} → ${credit || '--'}`
}

function getRecordText(record: Record<string, unknown> | null | undefined, key: string) {
  const value = record?.[key]
  return typeof value === 'string' && value.trim() ? value.trim() : '--'
}

function getInviteRewardWalletText(row: AdminInviteRewardRecord) {
  const walletTransaction = row.walletTransaction
  if (!walletTransaction || typeof walletTransaction !== 'object') {
    return '--'
  }

  const source = getRecordText(walletTransaction as Record<string, unknown>, 'source')
  const id = getRecordText(walletTransaction as Record<string, unknown>, 'id')
  return source === '--' && id === '--' ? '--' : `${source} ${id}`
}

function getGuaranteeTypeText(type?: string) {
  if (type === 'rental_deposit') {
    return '租车押金'
  }
  if (type === 'violation_deposit') {
    return '违章保证金'
  }
  return type || '--'
}

function getStatusTagType(status?: string) {
  if (status === 'success' || status === 'succeeded' || status === 'approved' || status === 'released') {
    return 'success'
  }
  if (status === 'pending' || status === 'frozen' || status === 'partially_deducted') {
    return 'warning'
  }
  if (status === 'failed' || status === 'rejected') {
    return 'danger'
  }
  return 'info'
}

onMounted(loadAll)
</script>

<style scoped>
.page,
.detail-body,
.form-grid {
  display: grid;
  gap: 16px;
}

.finance-page { min-width: 0; grid-template-columns: minmax(0, 1fr); }
.finance-page :deep(.el-tabs),
.finance-page :deep(.el-tabs__content),
.finance-page :deep(.el-tab-pane) { min-width: 0; max-width: 100%; }
.finance-page :deep(.el-tabs__header) {
  --el-color-primary: var(--dd-nav);
}

.finance-page :deep(.el-table),
.detail-body :deep(.el-table) {
  --el-table-border-color: var(--dd-line);
  --el-table-header-bg-color: var(--dd-line-soft);
  --el-table-header-text-color: var(--dd-text-secondary);
  --el-table-text-color: var(--dd-ink);
  width: 100%;
  min-width: 0;
  border-radius: var(--dd-radius);
}

.finance-page :deep(.el-table th),
.detail-body :deep(.el-table th) {
  font-size: var(--dd-pc-support);
}
.finance-page :deep(.el-table__body-wrapper .el-scrollbar__wrap:focus-visible) { outline: 2px solid var(--el-color-primary); outline-offset: -2px; }
.detail-body, .form-grid { min-width: 0; grid-template-columns: minmax(0, 1fr); }
.guarantee-refund-panel { display: grid; gap: 10px; padding: 12px 18px; background: var(--dd-teal-50); }
.guarantee-refund-title { font-weight: 600; color: var(--dd-ink); }
.guarantee-refund-row { display: grid; gap: 6px; padding: 10px 12px; border: 1px solid var(--dd-line); border-radius: var(--dd-radius); background: var(--dd-surface); }
.guarantee-refund-meta, .guarantee-refund-actions { display: flex; flex-wrap: wrap; gap: 10px; align-items: center; }
.guarantee-refund-meta { color: var(--dd-text-secondary); font-size: 13px; }
.guarantee-refund-reason { color: var(--dd-text-secondary); font-size: 13px; }

@media (max-width: 900px) {
  .finance-page .toolbar { grid-template-columns: 1fr; }
  .finance-page .toolbar > .el-button { width: 100%; }
}

@media (max-width: 560px) {
  .finance-page .summary-grid { grid-template-columns: 1fr; }
  .tax-readiness-header { flex-wrap: wrap; }
}

.toolbar {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  align-items: end;
  gap: 16px;
  padding: 24px;
  border: 1px solid var(--dd-line);
  border-radius: var(--dd-radius);
  background: var(--dd-surface);
}

.eyebrow {
  margin: 0 0 6px;
  color: var(--dd-nav);
  font-size: var(--dd-pc-support);
}

.toolbar h2,
.detail-body h3 {
  margin: 0;
}

.toolbar h2 {
  font-size: var(--dd-pc-title);
  line-height: var(--dd-leading-title);
}

.detail-body h3 {
  color: var(--dd-nav);
  font-size: var(--dd-pc-section);
}

.wallet-adjustment-toolbar,
.file-panel {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 12px;
  margin-bottom: 16px;
}

.file-panel {
  justify-content: space-between;
}

.file-panel h3,
.file-panel p:not(.eyebrow) {
  margin: 0;
}

.export-panel,
.diff-panel,
.file-panel {
  padding: 16px;
  border: 1px solid var(--dd-line);
  border-radius: var(--dd-radius);
  background: var(--dd-surface);
}

.export-panel {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 150px), 1fr));
  gap: 12px;
  align-items: center;
  margin-bottom: 16px;
}

.diff-panel {
  display: grid;
  gap: 12px;
  margin-bottom: 16px;
}

.diff-controls {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 150px), 1fr));
  gap: 12px;
  align-items: center;
}

.summary-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 160px), 1fr));
  gap: 12px;
  margin-bottom: 16px;
}

.summary-grid div {
  display: grid;
  gap: 6px;
  padding: 12px;
  border: 1px solid var(--dd-line);
  border-radius: 8px;
  background: var(--dd-surface);
}

.summary-grid strong {
  color: var(--dd-ink);
  font-size: var(--dd-pc-kpi);
  font-variant-numeric: tabular-nums;
  overflow-wrap: anywhere;
}

.summary-grid span {
  color: var(--dd-text-secondary);
  font-size: var(--dd-pc-support);
}

.tax-readiness-panel {
  display: grid;
  gap: 12px;
  padding: 14px;
  margin-bottom: 16px;
  border: 1px solid var(--dd-line);
  border-radius: 8px;
  background: var(--dd-surface);
}

.tax-readiness-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.tax-readiness-header h3,
.tax-readiness-header p {
  margin: 0;
}

.tax-readiness-header p {
  color: var(--dd-text-secondary);
  font-size: var(--dd-pc-support);
}

.tax-readiness-metrics,
.tax-readiness-missing {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.tax-readiness-metrics span {
  padding: 6px 10px;
  border-radius: 8px;
  background: var(--dd-teal-50);
  color: var(--dd-nav);
  font-size: var(--dd-pc-support);
}

.export-panel :deep(.el-date-editor) {
  width: 100%;
}
</style>
