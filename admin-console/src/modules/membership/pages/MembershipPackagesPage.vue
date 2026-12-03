<template>
  <div class="page membership-workspace">
    <header class="workspace-header"><div><p class="eyebrow">用户与会员</p><h1>会员中心</h1><p class="muted">配置会员方案，追踪权益使用与运营记录</p></div><el-tag effect="plain">{{ workspaceTitle }}</el-tag></header>
    <el-alert v-if="!can('membership.view')" title="暂无会员中心查看权限" type="info" :closable="false" />
    <template v-else>
    <el-tabs v-model="workspace" class="workspace-tabs" aria-label="会员中心工作区">
      <el-tab-pane label="配置中心" name="config" />
      <el-tab-pane label="用户权益" name="entitlements" />
      <el-tab-pane label="会员订单" name="orders" />
      <el-tab-pane label="会员退款" name="refunds" />
      <el-tab-pane label="成长值台账" name="growth" />
    </el-tabs>
    <div v-if="workspace === 'config'" class="configuration-switch">
      <el-button type="primary" plain :aria-pressed="configSection === 'packages'" @click="configSection = 'packages'">会员套餐</el-button>
      <el-button type="primary" plain :aria-pressed="configSection === 'benefits'" @click="configSection = 'benefits'">权益模板</el-button>
    </div>
    <div v-if="errorMessage" role="alert" class="workspace-error"><el-alert type="error" :closable="false" :title="errorMessage" /><el-button type="primary" plain @click="loadActiveWorkspace">重试</el-button></div>
    <section v-if="workspace === 'config' && configSection === 'packages'" class="section workspace-card">
      <div class="toolbar">
        <div>
          <p class="eyebrow">会员中心</p>
          <h2>会员套餐与权益配置</h2>
        </div>
        <div class="toolbar__actions toolbar__actions--packages">
          <el-input v-model="packageKeyword" clearable placeholder="套餐名称 / 编号" @keyup.enter="loadMembershipData" />
          <el-select v-model="packageStatusFilter" placeholder="套餐状态" @change="loadMembershipData">
            <el-option label="全部状态" value="all" />
            <el-option label="启用" value="active" />
            <el-option label="停用" value="inactive" />
          </el-select>
          <el-button v-if="can('membership.packages.manage')" type="primary" @click="openNewPackage">新增套餐</el-button>
          <el-button type="primary" plain @click="loadMembershipData">刷新</el-button>
        </div>
      </div>


      <el-table v-loading="loading" :data="packages" row-key="id" border empty-text="暂无会员套餐数据">
        <el-table-column label="套餐" min-width="220">
          <template #default="{ row }">
            <strong>{{ row.name }}</strong>
            <small class="muted">{{ row.id }}</small>
          </template>
        </el-table-column>
        <el-table-column label="价格" min-width="130">
          <template #default="{ row }">
            {{ formatPrice(row.price) }}
            <small class="muted">原价 {{ formatPrice(row.originalPrice) }}</small>
          </template>
        </el-table-column>
        <el-table-column label="时长" min-width="90">
          <template #default="{ row }">{{ row.durationMonths }} 个月</template>
        </el-table-column>
        <el-table-column label="权益组合" min-width="260">
          <template #default="{ row }">
            <span class="tag-list">
              <el-tag v-for="benefit in row.benefits" :key="benefit.id" effect="plain">
                {{ benefit.name }}
              </el-tag>
            </span>
          </template>
        </el-table-column>
        <el-table-column label="策略" min-width="180">
          <template #default="{ row }">
            <el-tag :type="row.autoRenewEnabled ? 'success' : 'info'" effect="plain">
              {{ row.autoRenewEnabled ? '支持自动续费' : '不支持自动续费' }}
            </el-tag>
            <small class="muted">{{ row.autoRenewDescription }}</small>
          </template>
        </el-table-column>
        <el-table-column label="状态" min-width="130">
          <template #default="{ row }">
            <span class="tag-list">
              <el-tag :type="row.active ? 'success' : 'info'">{{ row.active ? '启用' : '停用' }}</el-tag>
              <el-tag v-if="row.isRecommended" type="warning" effect="plain">推荐</el-tag>
            </span>
          </template>
        </el-table-column>
        <el-table-column label="操作" min-width="120">
          <template #default="{ row }">
            <el-button v-if="can('membership.packages.manage')" link type="primary" @click="openPackageEditor(row)">编辑</el-button>
          </template>
        </el-table-column>
      </el-table>
    </section>

    <section v-if="workspace === 'config' && configSection === 'benefits'" class="section workspace-card">
      <div class="toolbar">
        <div>
          <p class="eyebrow">权益模板</p>
          <h2>会员权益</h2>
        </div>
        <div class="toolbar__actions toolbar__actions--benefits">
          <el-input v-model="benefitKeyword" clearable placeholder="权益名称 / 说明" @keyup.enter="loadMembershipData" />
          <el-select v-model="benefitTypeFilter" placeholder="类型" @change="loadMembershipData">
            <el-option label="全部类型" value="all" />
            <el-option label="折扣" value="DISCOUNT" />
            <el-option label="优惠券" value="COUPON" />
            <el-option label="免费服务" value="FREE_SERVICE" />
            <el-option label="优先预约" value="PRIORITY_BOOKING" />
            <el-option label="专属客服" value="DEDICATED_SUPPORT" />
          </el-select>
          <el-select v-model="benefitStatusFilter" placeholder="状态" @change="loadMembershipData">
            <el-option label="全部状态" value="all" />
            <el-option label="启用" value="active" />
            <el-option label="停用" value="inactive" />
          </el-select>
          <el-button v-if="can('membership.benefits.manage')" type="primary" @click="openNewBenefit">新增权益</el-button>
          <el-button type="primary" plain @click="loadMembershipData">刷新</el-button>
        </div>
      </div>

      <el-table v-loading="loading" :data="benefits" row-key="id" border empty-text="暂无会员权益数据">
        <el-table-column label="权益" min-width="200">
          <template #default="{ row }">
            <strong>{{ row.name }}</strong>
            <small class="muted">{{ row.id }}</small>
          </template>
        </el-table-column>
        <el-table-column label="类型" min-width="120">
          <template #default="{ row }">
            <el-tag effect="plain">{{ benefitTypeLabel(row.type) }}</el-tag>
          </template>
        </el-table-column>
        <el-table-column label="说明" min-width="240">
          <template #default="{ row }">
            {{ row.description }}
            <small v-if="row.value" class="muted">{{ row.value }}</small>
          </template>
        </el-table-column>
        <el-table-column label="发放规则" min-width="140">
          <template #default="{ row }">
            {{ row.grantQuantity }} 次
            <small class="muted">{{ row.validityDays ? `${row.validityDays} 天有效` : '跟随会员期' }}</small>
          </template>
        </el-table-column>
        <el-table-column label="关联" min-width="100">
          <template #default="{ row }">{{ row.packageCount }} 个套餐</template>
        </el-table-column>
        <el-table-column label="状态" min-width="100">
          <template #default="{ row }">
            <el-tag :type="row.active ? 'success' : 'info'">{{ row.active ? '启用' : '停用' }}</el-tag>
          </template>
        </el-table-column>
        <el-table-column label="操作" min-width="120">
          <template #default="{ row }">
            <el-button v-if="can('membership.benefits.manage')" link type="primary" @click="openBenefitEditor(row)">编辑</el-button>
          </template>
        </el-table-column>
      </el-table>
    </section>


    <section v-if="['orders', 'refunds', 'growth'].includes(workspace)" class="section workspace-card">
      <div class="toolbar">
        <div>
          <p class="eyebrow">会员运营台账</p>
          <h2>{{ workspaceTitle }}</h2>
        </div>
        <div class="toolbar__actions toolbar__actions--operations">
          <el-input v-model="operationKeyword" clearable placeholder="订单号 / 退款号 / 用户" @keyup.enter="resetAndLoadOperations" />
          <el-select v-if="workspace === 'orders'" v-model="orderStatusFilter" placeholder="订单状态" @change="resetAndLoadOperations">
            <el-option label="全部订单" value="all" />
            <el-option label="待支付" value="pending" />
            <el-option label="已支付" value="paid" />
            <el-option label="已生效" value="active" />
            <el-option label="已退款" value="refunded" />
          </el-select>
          <el-select v-if="workspace === 'refunds'" v-model="refundStatusFilter" placeholder="退款状态" @change="resetAndLoadOperations">
            <el-option label="全部退款" value="all" />
            <el-option label="待审核" value="pending" />
            <el-option label="已通过" value="approved" />
            <el-option label="已拒绝" value="rejected" />
          </el-select>
          <el-button type="primary" plain :loading="operationLoading" @click="loadMembershipOperations">刷新台账</el-button>
          <el-button v-if="workspace === 'refunds' && can('membership.refunds.create')" type="primary" @click="openRefundDrawer()">新建退款</el-button>
          <el-button type="primary" v-if="workspace === 'growth' && can('membership.growth.adjust')" @click="openGrowthDrawer()">调整成长值</el-button>
        </div>
      </div>

      <el-table v-if="workspace === 'orders'" v-loading="operationLoading" :data="membershipOrders" row-key="id" border empty-text="暂无会员订单数据">
        <el-table-column label="订单" min-width="210">
          <template #default="{ row }">
            <strong>{{ row.orderNo }}</strong>
            <small class="muted">{{ row.orderTypeText || row.orderType }} · {{ row.source }}</small>
          </template>
        </el-table-column>
        <el-table-column label="会员与套餐" min-width="220">
          <template #default="{ row }">
            {{ row.account.nickname || row.account.phone }}
            <small class="muted">{{ row.package.name }} · {{ row.package.durationMonths }} 个月</small>
          </template>
        </el-table-column>
        <el-table-column label="金额" min-width="110">
          <template #default="{ row }">{{ formatPrice(row.amount) }}</template>
        </el-table-column>
        <el-table-column label="状态" min-width="120">
          <template #default="{ row }">
            <el-tag :type="orderStatusTagType(row.status)">{{ row.statusText || operationStatusLabel(row.status, orderStatusMap) }}</el-tag>
          </template>
        </el-table-column>
        <el-table-column label="时间" min-width="210">
          <template #default="{ row }">
            创建 {{ formatDateTime(row.createdAt) }}
            <small class="muted">支付 {{ formatDateTime(row.paidAt) }}</small>
          </template>
        </el-table-column>
        <el-table-column label="操作" min-width="110">
          <template #default="{ row }">
            <el-button v-if="can('membership.refunds.create')" link type="primary" @click="openRefundDrawer(row)">发起退款</el-button>
          </template>
        </el-table-column>
      </el-table>

      <el-table v-if="workspace === 'refunds'" v-loading="operationLoading" :data="membershipRefunds" row-key="id" border empty-text="暂无会员退款审核记录">
        <el-table-column label="退款" min-width="210">
          <template #default="{ row }">
            <strong>{{ row.refundNo }}</strong>
            <small class="muted">订单 {{ row.orderNo }}</small>
          </template>
        </el-table-column>
        <el-table-column label="会员与套餐" min-width="220">
          <template #default="{ row }">
            {{ row.account.nickname || row.account.phone }}
            <small class="muted">{{ row.order.packageName }}</small>
          </template>
        </el-table-column>
        <el-table-column label="金额与原因" min-width="220">
          <template #default="{ row }">
            {{ formatPrice(row.amount) }}
            <small class="muted">{{ row.reason }}</small>
          </template>
        </el-table-column>
        <el-table-column label="审核" min-width="190">
          <template #default="{ row }">
            <el-tag :type="refundStatusTagType(row.status)">{{ row.statusText || operationStatusLabel(row.status, refundStatusMap) }}</el-tag>
            <small class="muted">{{ row.reviewRemark || '等待审核备注' }}</small>
          </template>
        </el-table-column>
        <el-table-column label="操作" min-width="150">
          <template #default="{ row }">
            <el-button v-if="can('membership.refunds.review')" link type="success" :disabled="row.status !== 'pending'" :loading="activeRefundId === row.id" @click="runRefundReview(row, 'approve')">通过</el-button>
            <el-button v-if="can('membership.refunds.review')" link type="danger" :disabled="row.status !== 'pending'" :loading="activeRefundId === row.id" @click="runRefundReview(row, 'reject')">拒绝</el-button>
          </template>
        </el-table-column>
      </el-table>

      <div v-if="workspace === 'growth'" class="toolbar toolbar--subtle">
        <div>
          <p class="eyebrow">成长值流水</p>
          <h2>变更来源、余额与操作人</h2>
        </div>
        <div class="toolbar__actions toolbar__actions--growth">
          <el-select v-model="growthEventTypeFilter" placeholder="事件类型" @change="resetAndLoadOperations">
            <el-option label="全部类型" value="all" />
            <el-option label="购买奖励" value="purchase_reward" />
            <el-option label="退款扣回" value="refund_reversal" />
            <el-option label="后台调整" value="manual_adjust" />
          </el-select>
        </div>
      </div>

      <el-table v-if="workspace === 'growth'" v-loading="operationLoading" :data="growthLedgers" row-key="id" border empty-text="暂无成长值变更记录">
        <el-table-column label="会员" min-width="190">
          <template #default="{ row }">
            {{ row.account.nickname || row.account.phone }}
            <small class="muted">{{ row.accountId }}</small>
          </template>
        </el-table-column>
        <el-table-column label="变更" min-width="150">
          <template #default="{ row }">
            <strong>{{ formatSignedNumber(row.points) }}</strong>
            <small class="muted">余额 {{ row.balanceAfter }}</small>
          </template>
        </el-table-column>
        <el-table-column label="来源" min-width="220">
          <template #default="{ row }">
            {{ operationStatusLabel(row.eventType, growthEventTypeMap) }}
            <small class="muted">{{ row.sourceType }} {{ row.sourceId || '' }}</small>
          </template>
        </el-table-column>
        <el-table-column label="原因与操作" min-width="260">
          <template #default="{ row }">
            {{ row.reason }}
            <small class="muted">操作人 {{ row.operator?.nickname || row.operator?.phone || row.operatorId || '系统' }}</small>
          </template>
        </el-table-column>
        <el-table-column label="时间" min-width="170">
          <template #default="{ row }">{{ formatDateTime(row.createdAt) }}</template>
        </el-table-column>
      </el-table>
      <div class="workspace-pagination"><el-button :disabled="operationLoading || operationPage <= 1" @click="changeOperationPage(-1)">上一页</el-button><span>第 {{ operationPage }} 页 · 共 {{ operationTotal }} 条</span><el-button :disabled="operationLoading || operationPage * 20 >= operationTotal" @click="changeOperationPage(1)">下一页</el-button></div>
    </section>


    <section v-if="workspace === 'entitlements'" class="section workspace-card">
      <div class="toolbar">
        <div>
          <p class="eyebrow">用户权益台账</p>
          <h2>为什么有权益、还能用几次、什么时候过期</h2>
        </div>
        <div class="toolbar__actions toolbar__actions--ledger">
          <el-input
            v-model="entitlementKeyword"
            clearable
            placeholder="用户 ID / 手机号 / 昵称"
            @keyup.enter="loadUserEntitlements"
          />
          <el-button type="primary" plain v-if="can('membership.entitlements.view')" :loading="entitlementLoading" @click="loadUserEntitlements">查询权益</el-button>
        </div>
      </div>

      <el-alert v-if="!can('membership.entitlements.view')" title="暂无用户权益查看权限" type="info" :closable="false" />
      <div v-if="can('membership.entitlements.view')" class="entitlement-filters">
        <el-select v-model="entitlementStatus" aria-label="权益状态"><el-option label="全部状态" value="all" /><el-option v-for="item in ['active','reserved','consumed','frozen','revoked','expired']" :key="item" :label="entitlementStatusLabel(item)" :value="item" /></el-select>
        <el-select v-model="entitlementType" aria-label="权益类型"><el-option label="全部权益类型" value="all" /><el-option v-for="(label, value) in benefitTypeMap" :key="value" :label="label" :value="value" /></el-select>
        <el-switch v-model="onlyExpiring" active-text="7 天内到期" />
      </div>
      <div v-if="userEntitlementLedger" class="ledger-summary">
        <div>
          <small class="muted">用户</small>
          <strong>{{ userEntitlementLedger.account.nickname || userEntitlementLedger.account.phone }}</strong>
          <span class="muted">{{ userEntitlementLedger.account.phone }}</span>
        </div>
        <div>
          <small class="muted">会员</small>
          <strong>{{ userEntitlementLedger.membership.tagName }}</strong>
          <span class="muted">{{ userEntitlementLedger.membership.packageName || '未绑定套餐' }}</span>
        </div>
        <div>
          <small class="muted">有效期</small>
          <strong>{{ formatDateTime(userEntitlementLedger.membership.endDate) }}</strong>
          <span class="muted">{{ userEntitlementLedger.membership.autoRenew ? '自动续费已开' : '未开自动续费' }}</span>
        </div>
      </div>

      <el-table
        v-loading="entitlementLoading"
        :data="filteredEntitlements"
        row-key="id"
        border
        :empty-text="userEntitlementLedger ? '该用户暂无符合条件的权益' : '请输入用户信息查询权益'"
      >
        <el-table-column label="权益" min-width="190">
          <template #default="{ row }">
            <strong>{{ row.benefitName }}</strong>
            <small class="muted">{{ benefitTypeLabel(row.benefitType) }} · {{ row.benefitId }}</small>
          </template>
        </el-table-column>
        <el-table-column label="来源与原因" min-width="220">
          <template #default="{ row }">
            {{ row.sourcePackageName || row.sourcePackageId || '手工发放' }}
            <small class="muted">{{ row.reason }}</small>
            <small v-if="row.sourceId" class="muted">来源单号 {{ row.sourceId }}</small>
          </template>
        </el-table-column>
        <el-table-column label="可用次数" min-width="120">
          <template #default="{ row }">
            <strong>{{ row.remainingQuantity }}</strong> / {{ row.totalQuantity }}
            <small class="muted">已用 {{ row.usedQuantity }}</small>
          </template>
        </el-table-column>
        <el-table-column label="有效期" min-width="170">
          <template #default="{ row }">
            {{ formatDateTime(row.expiresAt) }}
            <small class="muted">发放 {{ formatDateTime(row.issuedAt) }}</small>
          </template>
        </el-table-column>
        <el-table-column label="状态" min-width="100">
          <template #default="{ row }">
            <el-tag :type="entitlementStatusTagType(row.status)">{{ entitlementStatusLabel(row.status) }}</el-tag>
          </template>
        </el-table-column>
        <el-table-column label="最近记录" min-width="240">
          <template #default="{ row }">
            <div v-if="row.events.length" class="event-list">
              <span v-for="event in row.events.slice(0, 3)" :key="event.id">
                {{ entitlementEventLabel(event.action) }}：{{ event.reason }}
              </span>
            </div>
            <span v-else class="muted">暂无记录</span>
          </template>
        </el-table-column>
        <el-table-column label="操作" min-width="180" fixed="right">
          <template #default="{ row }">
            <el-button v-if="can('membership.entitlements.consume')" link type="primary" :loading="activeEntitlementId === row.id" @click="consumeEntitlement(row)">消耗</el-button>
            <el-button v-if="can('membership.entitlements.freeze')" link type="warning" :loading="activeEntitlementId === row.id" @click="freezeEntitlement(row)">冻结</el-button>
            <el-button v-if="can('membership.entitlements.revoke')" link type="danger" :loading="activeEntitlementId === row.id" @click="revokeEntitlement(row)">撤销</el-button>
          </template>
        </el-table-column>
      </el-table>
    </section>

    <el-drawer class="direction-b-drawer" v-model="refundDrawerVisible" size="min(520px, 100vw)" title="新建会员退款申请">
      <el-form label-width="110px" class="editor-form">
        <el-form-item label="会员订单号">
          <el-input v-model="newRefundOrderNo" placeholder="MB202605100001" />
        </el-form-item>
        <el-form-item label="退款金额">
          <el-input-number v-model="newRefundAmount" :min="0.01" :precision="2" />
          <small class="muted">金额单位为元，以原支付凭证为准</small>
        </el-form-item>
        <el-form-item label="退款原因">
          <el-input v-model="newRefundReason" type="textarea" :rows="3" />
        </el-form-item>
        <div class="drawer-actions">
          <el-button @click="refundDrawerVisible = false">取消</el-button>
          <el-button v-if="can('membership.refunds.create')" type="primary" :loading="operationLoading" @click="submitMembershipRefund">提交退款申请</el-button>
        </div>
      </el-form>
    </el-drawer>

    <el-drawer class="direction-b-drawer" v-model="growthDrawerVisible" size="min(520px, 100vw)" title="调整会员成长值">
      <el-form label-width="110px" class="editor-form">
        <el-form-item label="会员账号 ID">
          <el-input v-model="growthAccountId" placeholder="account id" />
        </el-form-item>
        <el-form-item label="调整值">
          <el-input-number v-model="growthPoints" />
          <small class="muted">正数增加、负数扣减，后端会阻止负余额</small>
        </el-form-item>
        <el-form-item label="来源单号">
          <el-input v-model="growthSourceId" placeholder="可选：订单号/退款号/活动号" />
        </el-form-item>
        <el-form-item label="调整原因">
          <el-input v-model="growthReason" type="textarea" :rows="3" />
        </el-form-item>
        <div class="drawer-actions">
          <el-button @click="growthDrawerVisible = false">取消</el-button>
          <el-button v-if="can('membership.growth.adjust')" type="primary" :loading="operationLoading" @click="submitGrowthAdjustment">提交成长值调整</el-button>
        </div>
      </el-form>
    </el-drawer>

    <el-drawer class="direction-b-drawer" v-model="packageDrawerVisible" size="min(520px, 100vw)" :title="editingPackageId ? '编辑会员套餐' : '新增会员套餐'">
      <el-form label-width="110px" class="editor-form">
        <el-form-item label="套餐编号">
          <strong>{{ editingPackageId }}</strong>
        </el-form-item>
        <el-form-item label="套餐名称">
          <el-input v-model="packageDraft.name" />
        </el-form-item>
        <el-form-item label="价格">
          <el-input-number v-model="packageDraft.price" :min="0" />
        </el-form-item>
        <el-form-item label="原价">
          <el-input-number v-model="packageDraft.originalPrice" :min="0" />
        </el-form-item>
        <el-form-item label="时长">
          <el-input-number v-model="packageDraft.durationMonths" :min="1" />
        </el-form-item>
        <el-form-item label="权益组合">
          <el-select v-model="packageDraft.benefitIds" multiple collapse-tags collapse-tags-tooltip placeholder="选择权益">
            <el-option
              v-for="benefit in benefitCatalog"
              :key="benefit.id"
              :label="`${benefit.name} · ${benefitTypeLabel(benefit.type)}`"
              :value="benefit.id"
            />
          </el-select>
        </el-form-item>
        <el-form-item label="自动续费">
          <el-switch v-model="packageDraft.autoRenewEnabled" />
        </el-form-item>
        <el-form-item label="续费说明">
          <el-input v-model="packageDraft.autoRenewDescription" type="textarea" :rows="3" />
        </el-form-item>
        <el-form-item label="推荐">
          <el-switch v-model="packageDraft.isRecommended" />
        </el-form-item>
        <el-form-item label="启用">
          <el-switch v-model="packageDraft.active" />
        </el-form-item>
        <el-form-item label="排序">
          <el-input-number v-model="packageDraft.sort" :min="0" />
        </el-form-item>
        <div class="drawer-actions">
          <el-button @click="packageDrawerVisible = false">取消</el-button>
          <el-button v-if="can('membership.packages.manage')" type="primary" :loading="activePackageId === editingPackageId" @click="savePackage">
            保存套餐
          </el-button>
        </div>
      </el-form>
    </el-drawer>

    <el-drawer class="direction-b-drawer" v-model="benefitDrawerVisible" size="min(520px, 100vw)" :title="editingBenefitId ? '编辑会员权益' : '新增会员权益'">
      <el-form label-width="110px" class="editor-form">
        <el-form-item label="权益编号">
          <strong>{{ editingBenefitId }}</strong>
        </el-form-item>
        <el-form-item label="权益名称">
          <el-input v-model="benefitDraft.name" />
        </el-form-item>
        <el-form-item label="说明">
          <el-input v-model="benefitDraft.description" type="textarea" :rows="3" />
        </el-form-item>
        <el-form-item label="图标">
          <el-input v-model="benefitDraft.icon" />
        </el-form-item>
        <el-form-item label="类型">
          <el-select v-model="benefitDraft.type">
            <el-option label="折扣" value="DISCOUNT" />
            <el-option label="优惠券" value="COUPON" />
            <el-option label="免费服务" value="FREE_SERVICE" />
            <el-option label="优先预约" value="PRIORITY_BOOKING" />
            <el-option label="专属客服" value="DEDICATED_SUPPORT" />
          </el-select>
        </el-form-item>
        <el-form-item label="值">
          <el-input v-model="benefitDraft.value" />
        </el-form-item>
        <el-form-item label="发放次数">
          <el-input-number v-model="benefitDraft.grantQuantity" :min="1" />
        </el-form-item>
        <el-form-item label="有效天数">
          <el-input-number v-model="benefitDraft.validityDays" :min="0" />
          <small class="muted">填 0 表示跟随会员套餐有效期</small>
        </el-form-item>
        <el-form-item label="启用">
          <el-switch v-model="benefitDraft.active" />
        </el-form-item>
        <el-form-item label="排序">
          <el-input-number v-model="benefitDraft.sort" :min="0" />
        </el-form-item>
        <div class="drawer-actions">
          <el-button @click="benefitDrawerVisible = false">取消</el-button>
          <el-button v-if="can('membership.benefits.manage')" type="primary" :loading="activeBenefitId === editingBenefitId" @click="saveBenefit">
            保存权益
          </el-button>
        </div>
      </el-form>
    </el-drawer>
    </template>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { useAuthStore } from '@/stores/auth'
import {
  ElAlert,
  ElButton,
  ElDrawer,
  ElForm,
  ElFormItem,
  ElInput,
  ElInputNumber,
  ElMessage,
  ElMessageBox,
  ElTabs,
  ElTabPane,
  ElOption,
  ElSelect,
  ElSwitch,
  ElTable,
  ElTableColumn,
  ElTag
} from 'element-plus'
import {
  adjustAdminMembershipGrowth,
  createAdminMembershipBenefit,
  createAdminMembershipPackage,
  consumeAdminMembershipEntitlement,
  createAdminMembershipRefund,
  fetchAdminMembershipBenefits,
  fetchAdminMembershipGrowthLedgers,
  fetchAdminMembershipOrders,
  fetchAdminMembershipPackages,
  fetchAdminMembershipRefunds,
  fetchAdminMembershipUserEntitlements,
  freezeAdminMembershipEntitlement,
  reviewAdminMembershipRefund,
  revokeAdminMembershipEntitlement,
  updateAdminMembershipBenefit,
  updateAdminMembershipPackage
} from '@/api/membership'
import type { AdminMembershipBenefitRecord, AdminMembershipEntitlementRecord, AdminMembershipGrowthLedgerRecord, AdminMembershipOrderRecord, AdminMembershipPackageRecord, AdminMembershipRefundRecord, AdminMembershipUserEntitlementsPayload } from '@/api/types/membership'
import {
  filterMembershipEntitlements,
  buildAdminMembershipGrowthAdjustmentPlan,
  buildAdminMembershipBenefitUpdatePlan,
  buildAdminMembershipEntitlementActionPlan,
  buildAdminMembershipPackageUpdatePlan,
  buildAdminMembershipRefundReviewPlan,
  buildAdminMembershipUserEntitlementSearchPlan,
  createEditableAdminMembershipBenefitDraft,
  createEditableAdminMembershipPackageDraft,
  normalizeAdminMembershipBenefitListPayload,
  normalizeAdminMembershipBenefitTypeFilter,
  normalizeAdminMembershipEntitlementPayload,
  normalizeAdminMembershipPackageListPayload,
  normalizeAdminMembershipStatusFilter,
  normalizeAdminMembershipUserEntitlementsPayload,
  type EditableAdminMembershipBenefitDraft,
  type EditableAdminMembershipPackageDraft
} from '../membership-page-logic'

const auth = useAuthStore()
const can = (action: string) => auth.hasPermission(action)
function requireMembershipPermission(action: string) {
  if (can(action)) return true
  ElMessage.warning('当前账号无权执行此操作')
  return false
}

type Workspace = 'config' | 'entitlements' | 'orders' | 'refunds' | 'growth'
const workspace = ref<Workspace>('config')
const configSection = ref<'packages' | 'benefits'>('packages')
const workspaceTitle = computed(() => ({ config: '配置中心', entitlements: '用户权益', orders: '会员订单', refunds: '会员退款', growth: '成长值台账' })[workspace.value])
const operationPage = ref(1)
const operationTotal = ref(0)
const entitlementStatus = ref('all')
const entitlementType = ref('all')
const onlyExpiring = ref(false)
let loadSerial = 0
let entitlementRequestSerial = 0
const filteredEntitlements = computed(() => filterMembershipEntitlements(userEntitlementLedger.value?.entitlements ?? [], { status: entitlementStatus.value, type: entitlementType.value, onlyExpiring: onlyExpiring.value }))
const packages = ref<AdminMembershipPackageRecord[]>([])
const benefits = ref<AdminMembershipBenefitRecord[]>([])
const benefitCatalog = ref<AdminMembershipBenefitRecord[]>([])
const membershipOrders = ref<AdminMembershipOrderRecord[]>([])
const membershipRefunds = ref<AdminMembershipRefundRecord[]>([])
const growthLedgers = ref<AdminMembershipGrowthLedgerRecord[]>([])
const packageKeyword = ref('')
const packageStatusFilter = ref('all')
const benefitKeyword = ref('')
const benefitStatusFilter = ref('all')
const benefitTypeFilter = ref('all')
const operationKeyword = ref('')
const orderStatusFilter = ref('all')
const refundStatusFilter = ref('pending')
const growthEventTypeFilter = ref('all')
const loading = ref(false)
const operationLoading = ref(false)
const errorMessage = ref('')
const packageDrawerVisible = ref(false)
const benefitDrawerVisible = ref(false)
const refundDrawerVisible = ref(false)
const growthDrawerVisible = ref(false)
const activePackageId = ref('')
const activeBenefitId = ref('')
const activeRefundId = ref('')
const editingPackageId = ref('')
const editingBenefitId = ref('')
const entitlementKeyword = ref('')
const entitlementLoading = ref(false)
const activeEntitlementId = ref('')
const userEntitlementLedger = ref<AdminMembershipUserEntitlementsPayload | null>(null)

const newRefundOrderNo = ref('')
const newRefundAmount = ref(0)
const newRefundReason = ref('后台会员退款申请')
const growthAccountId = ref('')
const growthPoints = ref(0)
const growthReason = ref('后台成长值调整')
const growthSourceId = ref('')

function createEmptyPackageDraft(): EditableAdminMembershipPackageDraft {
  return {
    name: '',
    price: 0,
    originalPrice: 0,
    durationMonths: 1,
    isRecommended: false,
    active: true,
    autoRenewEnabled: true,
    autoRenewDescription: '',
    sort: 0,
    benefitIds: []
  }
}

function createEmptyBenefitDraft(): EditableAdminMembershipBenefitDraft {
  return {
    name: '',
    description: '',
    icon: '',
    type: 'DISCOUNT',
    value: '',
    grantQuantity: 1,
    validityDays: 0,
    active: true,
    sort: 0
  }
}

const packageDraft = ref<EditableAdminMembershipPackageDraft>(createEmptyPackageDraft())
const benefitDraft = ref<EditableAdminMembershipBenefitDraft>(createEmptyBenefitDraft())

const benefitTypeMap: Record<string, string> = {
  DISCOUNT: '折扣',
  COUPON: '优惠券',
  FREE_SERVICE: '免费服务',
  PRIORITY_BOOKING: '优先预约',
  DEDICATED_SUPPORT: '专属客服'
}

const orderStatusMap: Record<string, string> = {
  pending: '待支付',
  active: '已生效',
  paid: '已支付',
  refunded: '已退款',
  cancelled: '已取消',
  failed: '失败'
}

const refundStatusMap: Record<string, string> = {
  pending: '待审核',
  approved: '已通过',
  rejected: '已拒绝'
}

const growthEventTypeMap: Record<string, string> = {
  purchase_reward: '购买奖励',
  refund_reversal: '退款扣回',
  manual_adjust: '后台调整'
}

const entitlementStatusMap: Record<string, string> = {
  active: '可用',
  frozen: '冻结',
  consumed: '已用完',
  expired: '已过期',
  revoked: '已撤销'
}

const entitlementEventMap: Record<string, string> = {
  issue: '发放',
  consume: '消耗',
  freeze: '冻结',
  expire: '过期',
  revoke: '撤销'
}

function benefitTypeLabel(type: string) {
  return benefitTypeMap[type] ?? type
}

function formatPrice(value: number) {
  return `¥${value}`
}

function formatSignedNumber(value: number) {
  return value > 0 ? `+${value}` : `${value}`
}

function formatDateTime(value?: string | null) {
  if (!value) return '未设置'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  return date.toLocaleString('zh-CN', { hour12: false })
}

function entitlementStatusLabel(status: string) {
  return entitlementStatusMap[status] ?? status
}

function entitlementEventLabel(action: string) {
  return entitlementEventMap[action] ?? action
}

function entitlementStatusTagType(status: string) {
  if (status === 'active') return 'success'
  if (status === 'frozen') return 'warning'
  if (status === 'revoked') return 'danger'
  return 'info'
}

function operationStatusLabel(status: string, map: Record<string, string>) {
  return map[status] ?? status
}

function refundStatusTagType(status: string) {
  if (status === 'approved') return 'success'
  if (status === 'rejected') return 'danger'
  return 'warning'
}

function orderStatusTagType(status: string) {
  if (status === 'paid' || status === 'active') return 'success'
  if (status === 'refunded') return 'warning'
  if (status === 'cancelled' || status === 'failed') return 'danger'
  return 'info'
}

async function loadMembershipData() {
  if (!can('membership.view')) return
  const serial = ++loadSerial
  const section = configSection.value
  loading.value = true; errorMessage.value = ''
  try {
    if (section === 'packages') {
      const result = await fetchAdminMembershipPackages({ keyword: packageKeyword.value, status: normalizeAdminMembershipStatusFilter(packageStatusFilter.value) })
      if (serial === loadSerial) packages.value = normalizeAdminMembershipPackageListPayload(result).packages
    } else {
      const result = await fetchAdminMembershipBenefits({ keyword: benefitKeyword.value, status: normalizeAdminMembershipStatusFilter(benefitStatusFilter.value), type: normalizeAdminMembershipBenefitTypeFilter(benefitTypeFilter.value) })
      if (serial === loadSerial) benefits.value = normalizeAdminMembershipBenefitListPayload(result).benefits
    }
  } catch (error) { if (serial === loadSerial) errorMessage.value = error instanceof Error ? error.message : '会员配置加载失败' }
  finally { if (serial === loadSerial) loading.value = false }
}

async function loadMembershipOperations() {
  if (!can('membership.view')) return
  const selected = workspace.value
  if (!['orders', 'refunds', 'growth'].includes(selected)) return
  const serial = ++loadSerial
  operationLoading.value = true; errorMessage.value = ''
  const query = { keyword: operationKeyword.value, page: operationPage.value, pageSize: 20 }
  try {
    if (selected === 'orders') {
      const result = await fetchAdminMembershipOrders({ ...query, status: normalizeAdminMembershipStatusFilter(orderStatusFilter.value) })
      if (serial === loadSerial) { membershipOrders.value = result.orders ?? []; operationTotal.value = result.pagination.total }
    } else if (selected === 'refunds') {
      const result = await fetchAdminMembershipRefunds({ ...query, status: normalizeAdminMembershipStatusFilter(refundStatusFilter.value) })
      if (serial === loadSerial) { membershipRefunds.value = result.refunds ?? []; operationTotal.value = result.pagination.total }
    } else {
      const result = await fetchAdminMembershipGrowthLedgers({ ...query, eventType: normalizeAdminMembershipStatusFilter(growthEventTypeFilter.value) })
      if (serial === loadSerial) { growthLedgers.value = result.ledgers ?? []; operationTotal.value = result.pagination.total }
    }
  } catch (error) { if (serial === loadSerial) errorMessage.value = error instanceof Error ? error.message : '会员运营台账加载失败' }
  finally { if (serial === loadSerial) operationLoading.value = false }
}

async function loadActiveWorkspace() {
  if (!can('membership.view')) return
  if (workspace.value === 'config') await loadMembershipData()
  else if (workspace.value === 'entitlements') { if (entitlementKeyword.value.trim() && can('membership.entitlements.view')) await loadUserEntitlements() }
  else await loadMembershipOperations()
}
function resetAndLoadOperations() { operationPage.value = 1; void loadMembershipOperations() }
function changeOperationPage(delta: number) { operationPage.value += delta; void loadMembershipOperations() }
watch(workspace, () => { ++loadSerial; ++entitlementRequestSerial; entitlementLoading.value = false; loading.value = false; operationLoading.value = false; errorMessage.value = ''; operationPage.value = 1; operationTotal.value = 0; void loadActiveWorkspace() })
watch(configSection, () => { if (workspace.value === 'config') void loadMembershipData() })

async function openPackageEditor(packageRecord: AdminMembershipPackageRecord) {
  if (!requireMembershipPermission('membership.packages.manage')) return
  try { benefitCatalog.value = normalizeAdminMembershipBenefitListPayload(await fetchAdminMembershipBenefits()).benefits }
  catch (error) { errorMessage.value = error instanceof Error ? error.message : '权益选项加载失败'; return }
  editingPackageId.value = packageRecord.id
  packageDraft.value = createEditableAdminMembershipPackageDraft(packageRecord)
  packageDrawerVisible.value = true
}

async function openNewPackage() {
  if (!requireMembershipPermission('membership.packages.manage')) return
  try { benefitCatalog.value = normalizeAdminMembershipBenefitListPayload(await fetchAdminMembershipBenefits()).benefits }
  catch (error) { errorMessage.value = error instanceof Error ? error.message : '权益选项加载失败'; return }
  editingPackageId.value = ''
  packageDraft.value = createEmptyPackageDraft()
  packageDrawerVisible.value = true
}

function openBenefitEditor(benefitRecord: AdminMembershipBenefitRecord) {
  if (!requireMembershipPermission('membership.benefits.manage')) return
  editingBenefitId.value = benefitRecord.id
  benefitDraft.value = createEditableAdminMembershipBenefitDraft(benefitRecord)
  benefitDrawerVisible.value = true
}

function openNewBenefit() {
  if (!requireMembershipPermission('membership.benefits.manage')) return
  editingBenefitId.value = ''
  benefitDraft.value = createEmptyBenefitDraft()
  benefitDrawerVisible.value = true
}

async function savePackage() {
  if (!requireMembershipPermission('membership.packages.manage')) return
  if (!editingPackageId.value) {
    if (!packageDraft.value.name.trim() || !packageDraft.value.autoRenewDescription.trim() || packageDraft.value.benefitIds.length === 0) {
      ElMessage.warning('请填写套餐名称、续费说明并选择权益')
      return
    }
    activePackageId.value = 'creating'
    try {
      await createAdminMembershipPackage(packageDraft.value)
      ElMessage.success('会员套餐已创建')
      packageDrawerVisible.value = false
      await loadMembershipData()
    } catch (error) {
      errorMessage.value = error instanceof Error ? error.message : '会员套餐创建失败'
    } finally {
      activePackageId.value = ''
    }
    return
  }
  const plan = buildAdminMembershipPackageUpdatePlan({
    activePackageId: activePackageId.value,
    packageId: editingPackageId.value,
    ...packageDraft.value
  })

  if (plan.status !== 'ready') {
    if (plan.status === 'invalid') ElMessage.warning(plan.message)
    return
  }

  activePackageId.value = plan.packageId
  try {
    await updateAdminMembershipPackage(plan.packageId, plan.payload)
    ElMessage.success('会员套餐已更新')
    packageDrawerVisible.value = false
    await loadMembershipData()
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '会员套餐更新失败'
  } finally {
    activePackageId.value = ''
  }
}

async function saveBenefit() {
  if (!requireMembershipPermission('membership.benefits.manage')) return
  if (!editingBenefitId.value) {
    if (!benefitDraft.value.name.trim() || !benefitDraft.value.description.trim() || !benefitDraft.value.icon.trim()) {
      ElMessage.warning('请填写权益名称、说明和图标')
      return
    }
    activeBenefitId.value = 'creating'
    try {
      await createAdminMembershipBenefit({ ...benefitDraft.value, ...(benefitDraft.value.validityDays > 0 ? { validityDays: benefitDraft.value.validityDays } : {}) })
      ElMessage.success('会员权益已创建')
      benefitDrawerVisible.value = false
      await loadMembershipData()
    } catch (error) {
      errorMessage.value = error instanceof Error ? error.message : '会员权益创建失败'
    } finally {
      activeBenefitId.value = ''
    }
    return
  }
  const plan = buildAdminMembershipBenefitUpdatePlan({
    activeBenefitId: activeBenefitId.value,
    benefitId: editingBenefitId.value,
    ...benefitDraft.value
  })

  if (plan.status !== 'ready') {
    if (plan.status === 'invalid') ElMessage.warning(plan.message)
    return
  }

  activeBenefitId.value = plan.benefitId
  try {
    await updateAdminMembershipBenefit(plan.benefitId, plan.payload)
    ElMessage.success('会员权益已更新')
    benefitDrawerVisible.value = false
    await loadMembershipData()
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '会员权益更新失败'
  } finally {
    activeBenefitId.value = ''
  }
}


async function loadUserEntitlements() {
  if (!requireMembershipPermission('membership.entitlements.view')) return
  const plan = buildAdminMembershipUserEntitlementSearchPlan({
    loading: entitlementLoading.value,
    keyword: entitlementKeyword.value
  })

  if (plan.status !== 'ready') {
    if (plan.status === 'invalid') ElMessage.warning(plan.message)
    return
  }

  const requestId = ++entitlementRequestSerial
  entitlementLoading.value = true
  errorMessage.value = ''
  try {
    const payload = await fetchAdminMembershipUserEntitlements({ keyword: plan.keyword })
    if (requestId !== entitlementRequestSerial || workspace.value !== 'entitlements') return
    userEntitlementLedger.value = normalizeAdminMembershipUserEntitlementsPayload(payload)
  } catch (error) {
    if (requestId === entitlementRequestSerial && workspace.value === 'entitlements') errorMessage.value = error instanceof Error ? error.message : '用户权益台账加载失败'
  } finally {
    if (requestId === entitlementRequestSerial) entitlementLoading.value = false
  }
}

function openRefundDrawer(order?: AdminMembershipOrderRecord) {
  if (!requireMembershipPermission('membership.refunds.create')) return
  newRefundOrderNo.value = order?.orderNo ?? ''
  newRefundAmount.value = order?.amount ?? 0
  newRefundReason.value = '后台会员退款申请'
  refundDrawerVisible.value = true
}

async function submitMembershipRefund() {
  if (!requireMembershipPermission('membership.refunds.create')) return
  if (!newRefundOrderNo.value.trim()) {
    ElMessage.warning('请输入会员订单号')
    return
  }
  if (!Number.isFinite(newRefundAmount.value) || newRefundAmount.value <= 0) {
    ElMessage.warning('请输入大于零的退款金额')
    return
  }
  if (!newRefundReason.value.trim()) {
    ElMessage.warning('请输入退款原因')
    return
  }

  operationLoading.value = true
  errorMessage.value = ''
  try {
    await createAdminMembershipRefund({
      orderNo: newRefundOrderNo.value.trim(),
      amount: newRefundAmount.value,
      reason: newRefundReason.value.trim()
    })
    ElMessage.success('会员退款申请已创建，操作审计由后端记录')
    refundDrawerVisible.value = false
    await loadMembershipOperations()
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '会员退款申请创建失败'
  } finally {
    operationLoading.value = false
  }
}

async function runRefundReview(refund: AdminMembershipRefundRecord, action: 'approve' | 'reject') {
  if (!requireMembershipPermission('membership.refunds.review')) return
  const defaultRemark = action === 'approve' ? '同意会员退款并回收权益' : '拒绝会员退款申请'
  const remark = globalThis.prompt('请输入退款审核备注', defaultRemark)
  if (remark === null) return

  const plan = buildAdminMembershipRefundReviewPlan({
    activeRefundId: activeRefundId.value,
    refundId: refund.id,
    action,
    remark
  })

  if (plan.status !== 'ready') {
    if (plan.status === 'invalid') ElMessage.warning(plan.message)
    return
  }

  activeRefundId.value = plan.refundId
  try {
    await reviewAdminMembershipRefund(plan.refundId, plan.payload)
    ElMessage.success('会员退款审核已提交，操作审计由后端记录')
    await loadMembershipOperations()
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '会员退款审核失败'
  } finally {
    activeRefundId.value = ''
  }
}

function openGrowthDrawer(accountId = '') {
  if (!requireMembershipPermission('membership.growth.adjust')) return
  growthAccountId.value = accountId
  growthPoints.value = 0
  growthReason.value = '后台成长值调整'
  growthSourceId.value = ''
  growthDrawerVisible.value = true
}

async function submitGrowthAdjustment() {
  if (!requireMembershipPermission('membership.growth.adjust')) return
  const plan = buildAdminMembershipGrowthAdjustmentPlan({
    loading: operationLoading.value,
    accountId: growthAccountId.value,
    points: growthPoints.value,
    reason: growthReason.value
  })

  if (plan.status !== 'ready') {
    if (plan.status === 'invalid') ElMessage.warning(plan.message)
    return
  }

  operationLoading.value = true
  errorMessage.value = ''
  try {
    await adjustAdminMembershipGrowth({
      ...plan.payload,
      sourceId: growthSourceId.value.trim() || undefined
    })
    ElMessage.success('成长值已调整，操作审计由后端记录')
    growthDrawerVisible.value = false
    await loadMembershipOperations()
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '成长值调整失败'
  } finally {
    operationLoading.value = false
  }
}

function replaceEntitlement(updated: unknown) {
  if (!userEntitlementLedger.value) return
  const normalized = normalizeAdminMembershipEntitlementPayload(updated)
  userEntitlementLedger.value = {
    ...userEntitlementLedger.value,
    entitlements: userEntitlementLedger.value.entitlements.map((item) =>
      item.id === normalized.id ? normalized : item
    )
  }
}

async function runEntitlementAction(
  entitlement: AdminMembershipEntitlementRecord,
  action: 'consume' | 'freeze' | 'revoke'
) {
  if (!requireMembershipPermission(`membership.entitlements.${action}`)) return
  const quantityText = action === 'consume' ? globalThis.prompt('请输入要消耗的权益次数', '1') : undefined
  if (action === 'consume' && quantityText === null) return

  const defaultReason = action === 'consume' ? '后台核销权益' : action === 'freeze' ? '后台冻结权益' : '后台撤销权益'
  const reason = globalThis.prompt('请输入权益操作原因', defaultReason)
  if (reason === null) return

  const plan = buildAdminMembershipEntitlementActionPlan({
    activeEntitlementId: activeEntitlementId.value,
    entitlementId: entitlement.id,
    action,
    quantity: quantityText,
    reason
  })

  if (plan.status !== 'ready') {
    if (plan.status === 'invalid') ElMessage.warning(plan.message)
    return
  }

  if (action === 'revoke') {
    try { await ElMessageBox.confirm(`确认撤销「${entitlement.benefitName}」并清零剩余次数？`, '再次确认撤销', { type: 'warning', confirmButtonText: '确认撤销', cancelButtonText: '取消' }) }
    catch { return }
  }
  activeEntitlementId.value = plan.entitlementId
  try {
    if (plan.action === 'consume') {
      const updated = await consumeAdminMembershipEntitlement(plan.entitlementId, plan.payload)
      replaceEntitlement(updated)
    } else if (plan.action === 'freeze') {
      const updated = await freezeAdminMembershipEntitlement(plan.entitlementId, plan.payload)
      replaceEntitlement(updated)
    } else {
      const updated = await revokeAdminMembershipEntitlement(plan.entitlementId, plan.payload)
      replaceEntitlement(updated)
    }
    ElMessage.success('权益台账已更新')
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '权益台账操作失败'
  } finally {
    activeEntitlementId.value = ''
  }
}

function consumeEntitlement(entitlement: AdminMembershipEntitlementRecord) {
  return runEntitlementAction(entitlement, 'consume')
}

function freezeEntitlement(entitlement: AdminMembershipEntitlementRecord) {
  return runEntitlementAction(entitlement, 'freeze')
}

function revokeEntitlement(entitlement: AdminMembershipEntitlementRecord) {
  return runEntitlementAction(entitlement, 'revoke')
}

onMounted(loadActiveWorkspace)
</script>

<style scoped>
.page {
  min-width: 0;
  background: var(--dd-bg);
  color: var(--dd-ink);
}

.page :deep(.el-table) {
  --el-table-bg-color: var(--dd-surface);
  --el-table-tr-bg-color: var(--dd-surface);
  --el-table-header-bg-color: var(--dd-line-soft);
  --el-table-header-text-color: var(--dd-text-secondary);
  --el-table-border-color: var(--dd-line);
  --el-table-row-hover-bg-color: var(--dd-teal-50);
  border-radius: var(--dd-radius);
}

.page :deep(.el-tabs__header),
.page :deep(.el-pagination) {
  --el-color-primary: var(--dd-nav);
}

.direction-b-drawer {
  --el-drawer-bg-color: var(--dd-surface);
  max-width: 100vw;
}

.direction-b-drawer :deep(.el-drawer__header) {
  margin-bottom: 0;
  padding-bottom: 16px;
  border-bottom: 1px solid var(--dd-line);
  color: var(--dd-ink);
}

.direction-b-drawer :deep(.el-drawer__title) {
  font-size: var(--dd-pc-section);
  font-weight: 600;
}

.page,
.section {
  display: grid;
  gap: 16px;
}

.section + .section {
  border-top: 1px solid var(--dd-line);
  padding-top: 20px;
}

.toolbar {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  gap: 16px;
  align-items: end;
}

.toolbar__actions {
  display: grid;
  gap: 10px;
}

.toolbar__actions--packages {
  grid-template-columns: minmax(160px, 220px) 130px auto auto;
}

.toolbar__actions--benefits {
  grid-template-columns: minmax(160px, 220px) 120px 130px auto auto;
}

.toolbar__actions--ledger {
  grid-template-columns: 260px auto;
}

.toolbar__actions--operations {
  grid-template-columns: 220px 120px 120px repeat(3, auto);
}

.toolbar__actions--growth {
  grid-template-columns: 160px;
}

.toolbar--subtle {
  align-items: center;
  padding-top: 4px;
}

.eyebrow {
  margin: 0 0 6px;
  color: var(--dd-nav);
  font-size: var(--dd-pc-support);
}

.toolbar h2 {
  margin: 0;
  font-size: var(--dd-pc-title);
}

.muted {
  display: block;
  color: var(--dd-text-secondary);
}

.tag-list,
.event-list {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.event-list {
  flex-direction: column;
}

.ledger-summary {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 12px;
  padding: 14px;
  border: 1px solid var(--dd-line);
  border-radius: 12px;
  background: var(--dd-teal-50);
}

.operation-stats {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 12px;
}

.operation-stats > div {
  display: grid;
  gap: 4px;
  padding: 14px;
  border: 1px solid var(--dd-line);
  border-radius: 12px;
  background: var(--dd-surface);
}

.operation-stats strong {
  font-size: 20px;
}

.ledger-summary > div {
  display: grid;
  gap: 4px;
}

.editor-form {
  display: grid;
  gap: 4px;
}

.drawer-actions {
  display: flex;
  justify-content: flex-end;
  gap: 10px;
  padding-top: 8px;
}

@media (max-width: 900px) {
  .toolbar {
    grid-template-columns: 1fr;
  }

  .toolbar__actions,
  .toolbar__actions--packages,
  .toolbar__actions--benefits,
  .toolbar__actions--ledger,
  .toolbar__actions--operations,
  .toolbar__actions--growth {
    grid-template-columns: 1fr;
  }

  .ledger-summary,
  .operation-stats {
    grid-template-columns: 1fr;
  }
}

.workspace-header { display: flex; justify-content: space-between; align-items: center; gap: 16px; padding: 22px; background: var(--dd-surface); border: 1px solid var(--dd-line); border-radius: 16px; }
.workspace-header h1 { margin: 6px 0; font-size: var(--dd-pc-title); }
.workspace-tabs { min-width: 0; background: var(--dd-surface); border-radius: 12px; padding: 0 16px; }
.workspace-card { min-width: 0; padding: 20px; background: var(--dd-surface); border: 1px solid var(--dd-line); border-radius: 12px; }
.section + .section { margin-top: 0; padding-top: 20px; }
.workspace-error, .configuration-switch, .workspace-pagination, .entitlement-filters { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
.configuration-switch :deep(.el-button[aria-pressed='true']) {
  --el-button-text-color: var(--dd-nav);
  --el-button-border-color: var(--dd-nav);
  --el-button-bg-color: var(--dd-teal-50);
}

.toolbar__actions :deep(.el-button + .el-button),
.configuration-switch :deep(.el-button + .el-button) {
  margin-left: 0;
}

.workspace-pagination { justify-content: flex-end; margin-top: 16px; }
.entitlement-filters { margin: 12px 0; }
.entitlement-filters :deep(.el-select) { width: 160px; }
.membership-workspace :deep(.el-table) { max-width: 100%; }
.workspace-tabs :deep(.el-tabs__nav-wrap) { overflow: auto; }
@media (max-width: 600px) { .workspace-header { padding: 14px; flex-direction: column; align-items: flex-start; } .workspace-card { padding: 12px; } .workspace-tabs { padding: 0 6px; } .entitlement-filters { display: grid; grid-template-columns: minmax(0, 1fr); } .entitlement-filters :deep(.el-select) { width: 100%; } .workspace-pagination { justify-content: center; } }
</style>
