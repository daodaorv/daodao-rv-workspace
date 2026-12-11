<template>
  <div class="page">
    <section class="toolbar">
      <div>
        <p class="eyebrow">营销中心</p>
        <h2>分享推广与邀请奖励</h2>
      </div>
      <div class="toolbar__actions">
        <el-input v-model="keyword" clearable placeholder="手机号 / 昵称 / 邀请码" @keyup.enter="loadShareInviteData" />
        <el-button type="primary" plain @click="loadShareInviteData">刷新</el-button>
      </div>
    </section>

    <el-alert v-if="errorMessage" type="error" :closable="false" :title="errorMessage" />

    <section class="metric-grid">
      <div class="metric">
        <span>分享次数</span>
        <strong>{{ summary.totalShares }}</strong>
      </div>
      <div class="metric">
        <span>浏览次数</span>
        <strong>{{ summary.totalViews }}</strong>
      </div>
      <div class="metric">
        <span>点击转化率</span>
        <strong>{{ summary.totalConversions }}</strong>
        <small>{{ formatRate(summary.clickConversionRate) }}</small>
      </div>
      <div class="metric">
        <span>注册 / 下单</span>
        <strong>{{ summary.totalRegistrations }} / {{ summary.totalOrders }}</strong>
        <small>注册率 {{ formatRate(summary.registrationConversionRate) }}</small>
      </div>
      <div class="metric">
        <span>支付 / 完成</span>
        <strong>{{ summary.totalPaidOrders }} / {{ summary.totalCompletedOrders }}</strong>
        <small>完成率 {{ formatRate(summary.completedOrderConversionRate) }}</small>
      </div>
      <div class="metric">
        <span>待确认 / 可发放</span>
        <strong>{{ summary.pendingRewardCount }} / {{ summary.approvedRewardCount }}</strong>
        <small>待确认 ¥{{ summary.pendingRewardAmount }}，可发放 ¥{{ summary.approvedRewardAmount }}</small>
      </div>
      <div class="metric">
        <span>归因净收入</span>
        <strong>¥{{ summary.attributionSummary?.attributedNetRevenue || 0 }}</strong>
        <small>支付 ¥{{ summary.attributionSummary?.attributedGrossRevenue || 0 }}，退款 ¥{{ summary.attributionSummary?.attributedRefundAmount || 0 }}</small>
      </div>
      <div class="metric">
        <span>奖励池 ROI</span>
        <strong>{{ formatMultiplier(summary.attributionSummary?.rewardPoolRoi) }}</strong>
        <small>奖励池 ¥{{ summary.attributionSummary?.rewardPoolAmount || 0 }}，成本率 {{ formatRate(summary.attributionSummary?.rewardPoolCostRate) }}</small>
      </div>
    </section>

    <section class="quality-strip">
      <div>
        <span>浏览转注册</span>
        <strong>{{ formatRate(summary.conversionQualitySummary?.viewToRegistrationRate) }}</strong>
      </div>
      <div>
        <span>注册转支付</span>
        <strong>{{ formatRate(summary.conversionQualitySummary?.registrationToPaidRate) }}</strong>
      </div>
      <div>
        <span>支付转完成</span>
        <strong>{{ formatRate(summary.conversionQualitySummary?.paidToCompletedRate) }}</strong>
      </div>
      <div>
        <span>每注册奖励成本</span>
        <strong>¥{{ summary.conversionQualitySummary?.rewardCostPerRegistration || 0 }}</strong>
      </div>
      <div>
        <span>每支付奖励成本</span>
        <strong>¥{{ summary.conversionQualitySummary?.rewardCostPerPaidAccount || 0 }}</strong>
      </div>
      <div>
        <span>每完成净收入</span>
        <strong>¥{{ summary.conversionQualitySummary?.netRevenuePerCompletedAccount || 0 }}</strong>
      </div>
    </section>

    <section class="insight-grid">
      <div class="insight-panel">
        <header>
          <h3>场景漏斗</h3>
        </header>
        <el-table :data="summary.shareSceneFunnels || []" row-key="scene" border empty-text="暂无场景漏斗">
          <el-table-column label="场景" min-width="120">
            <template #default="{ row }">{{ sceneLabel(row.scene) }}</template>
          </el-table-column>
          <el-table-column label="分享 / 浏览 / 转化" min-width="170">
            <template #default="{ row }">{{ row.shareCount }} / {{ row.viewCount }} / {{ row.conversionCount }}</template>
          </el-table-column>
          <el-table-column label="点击转化率" min-width="120">
            <template #default="{ row }">{{ formatRate(row.clickConversionRate) }}</template>
          </el-table-column>
          <el-table-column label="分享转化率" min-width="120">
            <template #default="{ row }">{{ formatRate(row.shareConversionRate) }}</template>
          </el-table-column>
        </el-table>
      </div>

      <div class="insight-panel">
        <header>
          <h3>邀请人 ROI 排名</h3>
        </header>
        <el-table :data="summary.topInviters || []" row-key="accountId" border empty-text="暂无邀请 ROI 数据">
          <el-table-column label="邀请人" min-width="170">
            <template #default="{ row }">
              <strong>{{ row.account?.nickname || row.account?.phone || row.accountId }}</strong>
              <small class="muted">{{ row.account?.phone || row.accountId }}</small>
            </template>
          </el-table-column>
          <el-table-column label="注册 / 支付 / 完成" min-width="150">
            <template #default="{ row }">{{ row.registrationCount }} / {{ row.paidOrderCount }} / {{ row.completedOrderCount }}</template>
          </el-table-column>
          <el-table-column label="净收入" min-width="100">
            <template #default="{ row }">¥{{ row.netRevenue }}</template>
          </el-table-column>
          <el-table-column label="奖励池" min-width="100">
            <template #default="{ row }">¥{{ row.rewardPoolAmount }}</template>
          </el-table-column>
          <el-table-column label="ROI / 成本率" min-width="130">
            <template #default="{ row }">
              <strong>{{ formatMultiplier(row.rewardPoolRoi) }}</strong>
              <small class="muted">{{ formatRate(row.rewardPoolCostRate) }}</small>
            </template>
          </el-table-column>
        </el-table>
      </div>
    </section>

    <el-tabs v-model="activeTab">
      <el-tab-pane label="邀请奖励台账" name="rewards">
        <section class="table-toolbar">
          <el-select v-model="rewardStatusFilter" placeholder="奖励状态" @change="loadRewards">
            <el-option label="全部状态" value="all" />
            <el-option label="待确认" value="pending" />
            <el-option label="可发放" value="approved" />
            <el-option label="已发放" value="granted" />
            <el-option label="已撤销" value="revoked" />
            <el-option label="已冻结" value="frozen" />
          </el-select>
          <el-button type="primary" plain @click="loadRewards">查询奖励</el-button>
        </section>

        <el-table v-loading="loading" :data="inviteRewards" row-key="id" border empty-text="暂无邀请奖励">
          <el-table-column label="邀请人" min-width="180">
            <template #default="{ row }">
              <strong>{{ row.inviter?.nickname || row.inviter?.phone || row.inviterAccountId }}</strong>
              <small class="muted">{{ row.inviter?.phone || row.inviterAccountId }}</small>
            </template>
          </el-table-column>
          <el-table-column label="被邀请人" min-width="180">
            <template #default="{ row }">
              <strong>{{ row.invited?.nickname || row.invited?.phone || row.invitedAccountId }}</strong>
              <small class="muted">{{ row.invited?.phone || row.invitedAccountId }}</small>
            </template>
          </el-table-column>
          <el-table-column label="来源" min-width="120" prop="rewardSource" />
          <el-table-column label="链路状态" min-width="120" prop="lifecycleStatus" />
          <el-table-column label="风控" min-width="150">
            <template #default="{ row }">
              <el-tag :type="row.riskStatus && row.riskStatus !== 'clear' ? 'warning' : 'success'">
                {{ row.riskStatus || 'clear' }}
              </el-tag>
              <small v-if="row.riskReasons?.length" class="muted">{{ row.riskReasons.join(' / ') }}</small>
            </template>
          </el-table-column>
          <el-table-column label="奖励" min-width="100">
            <template #default="{ row }">¥{{ row.rewardAmount }}</template>
          </el-table-column>
          <el-table-column label="状态" min-width="110">
            <template #default="{ row }">
              <el-tag :type="rewardTagType(row.rewardStatus)">{{ rewardStatusLabel(row.rewardStatus) }}</el-tag>
            </template>
          </el-table-column>
          <el-table-column label="创建时间" min-width="180">
            <template #default="{ row }">{{ formatDate(row.createdAt) }}</template>
          </el-table-column>
          <el-table-column label="操作" min-width="220">
            <template #default="{ row }">
              <el-button link type="primary" :disabled="row.rewardStatus === 'approved'" @click="openRewardStatus(row, 'approved')">
                通过
              </el-button>
              <el-button link type="success" :disabled="row.rewardStatus === 'granted'" @click="openRewardStatus(row, 'granted')">
                发放
              </el-button>
              <el-button link type="warning" :disabled="row.rewardStatus === 'frozen'" @click="openRewardStatus(row, 'frozen')">
                冻结
              </el-button>
              <el-button link type="danger" :disabled="row.rewardStatus === 'revoked'" @click="openRewardStatus(row, 'revoked')">
                撤销
              </el-button>
            </template>
          </el-table-column>
        </el-table>
      </el-tab-pane>

      <el-tab-pane label="分享记录" name="records">
        <section class="table-toolbar">
          <el-select v-model="shareSceneFilter" placeholder="场景" @change="loadShareRecords">
            <el-option label="全部场景" value="all" />
            <el-option label="邀请" value="invite" />
            <el-option label="车辆" value="vehicle" />
            <el-option label="特惠" value="special_offer" />
            <el-option label="社区" value="community" />
            <el-option label="营地" value="campsite" />
            <el-option label="旅游" value="tour" />
            <el-option label="托管" value="hosting" />
          </el-select>
          <el-button type="primary" plain @click="loadShareRecords">查询分享</el-button>
        </section>

        <el-table v-loading="loading" :data="shareRecords" row-key="id" border empty-text="暂无分享记录">
          <el-table-column label="用户" min-width="180">
            <template #default="{ row }">
              <strong>{{ row.account?.nickname || row.account?.phone || row.accountId }}</strong>
              <small class="muted">{{ row.account?.phone || row.accountId }}</small>
            </template>
          </el-table-column>
          <el-table-column label="场景" min-width="120"><template #default="{ row }">{{ sceneLabel(row.scene) }}</template></el-table-column>
          <el-table-column label="方式" min-width="120"><template #default="{ row }">{{ methodLabel(row.method) }}</template></el-table-column>
          <el-table-column label="业务ID" min-width="180" prop="businessId" />
          <el-table-column label="浏览/转化" min-width="120">
            <template #default="{ row }">{{ row.viewCount }} / {{ row.conversionCount }}</template>
          </el-table-column>
          <el-table-column label="分享时间" min-width="180">
            <template #default="{ row }">{{ formatDate(row.shareTime) }}</template>
          </el-table-column>
        </el-table>
      </el-tab-pane>

      <el-tab-pane label="邀请奖励规则" name="rules">
        <section class="table-toolbar">
          <el-button type="primary" @click="openInviteRewardRuleEditor()">新建规则</el-button>
          <el-button type="primary" plain @click="loadInviteRewardRules">刷新规则</el-button>
        </section>

        <el-table v-loading="loading" :data="inviteRewardRules" row-key="id" border empty-text="暂无邀请奖励规则">
          <el-table-column label="规则" min-width="220">
            <template #default="{ row }">
              <strong>{{ row.name }}</strong>
              <small class="muted">{{ row.id }}</small>
            </template>
          </el-table-column>
          <el-table-column label="触发事件" min-width="150"><template #default="{ row }">{{ row.triggerEvent === 'hosting_rental_shared_order' ? '租赁订单分享' : row.triggerEvent === 'first_order_completed' ? '首单完成' : '注册绑定' }}</template></el-table-column>
          <el-table-column label="奖励" min-width="150">
            <template #default="{ row }">
              <strong>{{ row.rewardType }}</strong>
              <small class="muted">{{ row.rewardType === 'coupon' ? row.couponId || '-' : `¥${row.rewardAmount}` }}</small>
            </template>
          </el-table-column>
          <el-table-column label="每人上限" min-width="110">
            <template #default="{ row }">{{ row.limitPerInviter || '-' }}</template>
          </el-table-column>
          <el-table-column label="活动时间" min-width="220">
            <template #default="{ row }">
              <span>{{ formatDate(row.startsAt) }}</span>
              <small class="muted">至 {{ formatDate(row.endsAt) }}</small>
            </template>
          </el-table-column>
          <el-table-column label="人群/渠道" min-width="180">
            <template #default="{ row }">
              <strong>{{ row.audienceType || 'all' }}</strong>
              <small class="muted">{{ JSON.stringify(row.channelParams || {}) }}</small>
            </template>
          </el-table-column>
          <el-table-column label="排序" min-width="90" prop="sort" />
          <el-table-column label="状态" min-width="100">
            <template #default="{ row }">
              <el-tag :type="row.active ? 'success' : 'info'">{{ row.campaignStatus || (row.active ? 'active' : 'inactive') }}</el-tag>
            </template>
          </el-table-column>
          <el-table-column label="更新时间" min-width="180">
            <template #default="{ row }">{{ formatDate(row.updatedAt) }}</template>
          </el-table-column>
          <el-table-column label="操作" min-width="120">
            <template #default="{ row }">
              <el-button link type="primary" @click="openInviteRewardRuleEditor(row)">编辑</el-button>
            </template>
          </el-table-column>
        </el-table>
      </el-tab-pane>

      <el-tab-pane label="操作日志" name="logs">
        <section class="table-toolbar">
          <el-button type="primary" plain @click="loadOperationLogs">刷新日志</el-button>
        </section>
        <el-table v-loading="loading" :data="operationLogs" row-key="id" border empty-text="暂无分享推广操作日志">
          <el-table-column label="动作" min-width="220" prop="action" />
          <el-table-column label="对象" min-width="180">
            <template #default="{ row }">
              <strong>{{ row.targetType }}</strong>
              <small class="muted">{{ row.targetId }}</small>
            </template>
          </el-table-column>
          <el-table-column label="操作人" min-width="160">
            <template #default="{ row }">{{ row.actorName || row.actorPhone || row.actorId }}</template>
          </el-table-column>
          <el-table-column label="原因" min-width="220" prop="reason" />
          <el-table-column label="时间" min-width="180">
            <template #default="{ row }">{{ formatDate(row.createdAt) }}</template>
          </el-table-column>
        </el-table>
      </el-tab-pane>

      <el-tab-pane label="成就规则" name="achievements">
        <el-table v-loading="loading" :data="achievements" row-key="id" border empty-text="暂无成就规则">
          <el-table-column label="规则" min-width="220">
            <template #default="{ row }">
              <strong>{{ row.name }}</strong>
              <small class="muted">{{ row.description }}</small>
            </template>
          </el-table-column>
          <el-table-column label="图标" min-width="110" prop="icon" />
          <el-table-column label="目标" min-width="90" prop="target" />
          <el-table-column label="排序" min-width="90" prop="sort" />
          <el-table-column label="更新时间" min-width="180">
            <template #default="{ row }">{{ formatDate(row.updatedAt) }}</template>
          </el-table-column>
          <el-table-column label="操作" min-width="120">
            <template #default="{ row }">
              <el-button link type="primary" @click="openAchievementEditor(row)">编辑</el-button>
            </template>
          </el-table-column>
        </el-table>
      </el-tab-pane>
    </el-tabs>

    <el-dialog class="direction-b-dialog" v-model="rewardDialogVisible" title="更新邀请奖励状态" width="420px">
      <el-form label-width="90px">
        <el-form-item label="状态">
          <el-select v-model="rewardDraft.status">
            <el-option label="待确认" value="pending" />
            <el-option label="可发放" value="approved" />
            <el-option label="已发放" value="granted" />
            <el-option label="已撤销" value="revoked" />
            <el-option label="已冻结" value="frozen" />
          </el-select>
        </el-form-item>
        <el-form-item label="原因">
          <el-input v-model="rewardDraft.reason" type="textarea" :rows="3" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="rewardDialogVisible = false">取消</el-button>
        <el-button type="primary" :loading="activeRewardId === editingRewardId" @click="saveRewardStatus">保存</el-button>
      </template>
    </el-dialog>

    <el-drawer class="direction-b-drawer" v-model="achievementDrawerVisible" size="460px" title="编辑分享成就规则">
      <el-form label-width="90px" class="editor-form">
        <el-form-item label="规则ID">
          <strong>{{ editingAchievementId }}</strong>
        </el-form-item>
        <el-form-item label="名称">
          <el-input v-model="achievementDraft.name" />
        </el-form-item>
        <el-form-item label="说明">
          <el-input v-model="achievementDraft.description" type="textarea" :rows="3" />
        </el-form-item>
        <el-form-item label="图标">
          <el-input v-model="achievementDraft.icon" />
        </el-form-item>
        <el-form-item label="目标">
          <el-input-number v-model="achievementDraft.target" :min="1" />
        </el-form-item>
        <el-form-item label="排序">
          <el-input-number v-model="achievementDraft.sort" :min="0" />
        </el-form-item>
        <el-form-item label="原因">
          <el-input v-model="achievementDraft.reason" type="textarea" :rows="3" />
        </el-form-item>
        <div class="drawer-actions">
          <el-button @click="achievementDrawerVisible = false">取消</el-button>
          <el-button type="primary" :loading="activeAchievementId === editingAchievementId" @click="saveAchievement">
            保存规则
          </el-button>
        </div>
      </el-form>
    </el-drawer>

    <el-drawer class="direction-b-drawer" v-model="ruleDrawerVisible" size="520px" :title="editingRuleId ? '编辑邀请奖励规则' : '新建邀请奖励规则'">
      <el-form label-width="120px" class="editor-form">
        <el-form-item label="规则ID">
          <el-input v-if="!editingRuleId" v-model="ruleDraft.id" />
          <strong v-else>{{ editingRuleId }}</strong>
        </el-form-item>
        <el-form-item label="名称">
          <el-input v-model="ruleDraft.name" />
        </el-form-item>
        <el-form-item label="触发事件">
          <el-select v-model="ruleDraft.triggerEvent" @change="applyRentalShareDefaults">
            <el-option label="注册绑定" value="register" />
            <el-option label="租赁订单分享" value="hosting_rental_shared_order" />
            <el-option label="首单完成" value="first_order_completed" />
          </el-select>
        </el-form-item>
        <el-form-item v-if="ruleDraft.triggerEvent !== 'hosting_rental_shared_order'" label="奖励类型">
          <el-select v-model="ruleDraft.rewardType">
            <el-option label="现金" value="cash" />
            <el-option label="优惠券" value="coupon" />
          </el-select>
        </el-form-item>
        <el-form-item v-if="ruleDraft.triggerEvent !== 'hosting_rental_shared_order'" label="奖励方式">
          <el-select v-model="ruleDraft.rewardMode"><el-option label="固定金额" value="fixed"/><el-option label="按首单金额比例" value="order_rate"/></el-select>
        </el-form-item>
        <el-form-item label="奖励金额">
          <el-input-number v-model="ruleDraft.rewardAmount" :min="0" :disabled="ruleDraft.rewardMode === 'order_rate'" />
        </el-form-item>
        <el-form-item v-if="ruleDraft.rewardMode === 'order_rate'" label="订单奖励比例（%）"><el-input-number v-model="ruleDraft.orderRatePercent" :min="0" :max="100" :precision="2" /></el-form-item>
        <el-form-item v-if="ruleDraft.rewardType === 'coupon'" label="优惠券ID">
          <el-input v-model="ruleDraft.couponId" />
        </el-form-item>
        <el-form-item label="启用">
          <el-switch v-model="ruleDraft.active" />
        </el-form-item>
        <el-form-item label="活动开始">
          <el-input v-model="ruleDraft.startsAt" placeholder="2026-05-10T00:00:00.000Z，留空表示立即开始" />
        </el-form-item>
        <el-form-item label="活动结束">
          <el-input v-model="ruleDraft.endsAt" placeholder="2026-06-10T23:59:59.000Z，留空表示长期有效" />
        </el-form-item>
        <el-form-item v-if="ruleDraft.triggerEvent !== 'hosting_rental_shared_order'" label="适用人群">
          <el-input v-model="ruleDraft.audienceType" placeholder="all / new_user / member 等" />
        </el-form-item>
        <el-form-item v-if="ruleDraft.triggerEvent !== 'hosting_rental_shared_order'" label="渠道参数">
          <el-input v-model="ruleDraft.channelParamsText" type="textarea" :rows="4" placeholder='{ "channel": "wechat", "campaign": "spring" }' />
        </el-form-item>
        <el-form-item v-if="ruleDraft.triggerEvent !== 'hosting_rental_shared_order'" label="每人上限">
          <el-input-number v-model="ruleDraft.limitPerInviter" :min="1" />
        </el-form-item>
        <el-form-item label="排序">
          <el-input-number v-model="ruleDraft.sort" :min="0" />
        </el-form-item>
        <el-form-item label="原因">
          <el-input v-model="ruleDraft.reason" type="textarea" :rows="3" />
        </el-form-item>
        <div class="drawer-actions">
          <el-button @click="ruleDrawerVisible = false">取消</el-button>
          <el-button type="primary" :loading="activeRuleId === (editingRuleId || ruleDraft.id)" @click="saveInviteRewardRule">
            保存规则
          </el-button>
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
  ElDialog,
  ElDrawer,
  ElForm,
  ElFormItem,
  ElInput,
  ElInputNumber,
  ElMessage,
  ElOption,
  ElSelect,
  ElSwitch,
  ElTabPane,
  ElTable,
  ElTableColumn,
  ElTabs,
  ElTag
} from 'element-plus'
import {
  createAdminInviteRewardRule,
  fetchAdminInviteRewards,
  fetchAdminInviteRewardRules,
  fetchAdminMarketingShareInviteOperationLogs,
  fetchAdminShareAchievements,
  fetchAdminShareInviteSummary,
  fetchAdminShareRecords,
  updateAdminInviteRewardRule,
  updateAdminInviteRewardStatus,
  updateAdminShareAchievement
} from '@/api/share-invite'
import type { AdminInviteRewardRecord, AdminInviteRewardRuleRecord, AdminInviteRewardRuleRewardType, AdminInviteRewardRuleTriggerEvent, AdminInviteRewardStatus, AdminMarketingShareInviteOperationLogRecord, AdminShareAchievementRecord, AdminShareInviteSummaryPayload, AdminShareRecord } from '@/api/types/marketing'
import type { PaginationPayload } from '@/api/types/shared'
import {
  buildAdminInviteRewardRuleCreatePlan,
  buildAdminInviteRewardRuleUpdatePlan,
  buildAdminInviteRewardStatusPlan,
  buildAdminShareAchievementUpdatePlan,
  evaluateAdminShareInviteLoad,
  normalizeAdminInviteRewardListPayload,
  normalizeAdminInviteRewardRuleListPayload,
  normalizeAdminMarketingShareInviteOperationLogListPayload,
  normalizeAdminShareAchievementListPayload,
  normalizeAdminShareInviteFilter,
  normalizeAdminShareInviteSummaryPayload,
  normalizeAdminShareRecordListPayload
} from '../share-invite-page-logic'

const emptyPagination: PaginationPayload = { current: 1, pageSize: 20, total: 0, pages: 0 }
const emptySummary: AdminShareInviteSummaryPayload = {
  totalShares: 0,
  totalViews: 0,
  totalConversions: 0,
  totalRegistrations: 0,
  totalOrders: 0,
  totalPaidOrders: 0,
  totalCompletedOrders: 0,
  clickConversionRate: 0,
  registrationConversionRate: 0,
  paidOrderConversionRate: 0,
  completedOrderConversionRate: 0,
  inviteRewardCount: 0,
  pendingRewardCount: 0,
  approvedRewardCount: 0,
  grantedRewardCount: 0,
  revokedRewardCount: 0,
  frozenRewardCount: 0,
  pendingRewardAmount: 0,
  approvedRewardAmount: 0,
  grantedRewardAmount: 0,
  attributionSummary: {
    attributedGrossRevenue: 0,
    attributedRefundAmount: 0,
    attributedNetRevenue: 0,
    rewardPoolAmount: 0,
    rewardPoolRoi: 0,
    rewardPoolCostRate: 0
  },
  conversionQualitySummary: {
    viewToRegistrationRate: 0,
    registrationToPaidRate: 0,
    paidToCompletedRate: 0,
    rewardCostPerRegistration: 0,
    rewardCostPerPaidAccount: 0,
    rewardCostPerCompletedAccount: 0,
    netRevenuePerRegistration: 0,
    netRevenuePerPaidAccount: 0,
    netRevenuePerCompletedAccount: 0
  },
  shareSceneFunnels: [],
  topInviters: []
}

const activeTab = ref('rewards')
const keyword = ref('')
const shareSceneFilter = ref('all')
const rewardStatusFilter = ref('all')
const loading = ref(false)
const errorMessage = ref('')
const summary = ref<AdminShareInviteSummaryPayload>({ ...emptySummary })
const shareRecords = ref<AdminShareRecord[]>([])
const inviteRewards = ref<AdminInviteRewardRecord[]>([])
const inviteRewardRules = ref<AdminInviteRewardRuleRecord[]>([])
const operationLogs = ref<AdminMarketingShareInviteOperationLogRecord[]>([])
const achievements = ref<AdminShareAchievementRecord[]>([])
const sharePagination = ref<PaginationPayload>({ ...emptyPagination })
const rewardPagination = ref<PaginationPayload>({ ...emptyPagination })
const operationLogPagination = ref<PaginationPayload>({ ...emptyPagination })
const rewardDialogVisible = ref(false)
const activeRewardId = ref('')
const editingRewardId = ref('')
const rewardDraft = ref<{ status: string; reason: string }>({ status: 'granted', reason: '' })
const achievementDrawerVisible = ref(false)
const activeAchievementId = ref('')
const editingAchievementId = ref('')
const achievementDraft = ref({
  name: '',
  description: '',
  icon: '',
  target: 1,
  sort: 0,
  reason: ''
})
const ruleDrawerVisible = ref(false)
const activeRuleId = ref('')
const editingRuleId = ref('')
const ruleDraft = ref({
  id: '',
  name: '',
  triggerEvent: 'register' as AdminInviteRewardRuleTriggerEvent,
  rewardType: 'cash' as AdminInviteRewardRuleRewardType,
  rewardAmount: 0,
  rewardMode: 'fixed' as 'fixed' | 'order_rate',
  orderRatePercent: undefined as number | undefined,
  couponId: '',
  startsAt: '',
  endsAt: '',
  audienceType: 'all',
  channelParamsText: '{}',
  active: true,
  limitPerInviter: 100 as number | undefined,
  sort: 0,
  reason: ''
})

function rewardStatusLabel(status: string) {
  const labels: Record<string, string> = {
    pending: '待处理',
    approved: '可发放',
    granted: '已发放',
    revoked: '已撤销',
    frozen: '已冻结'
  }
  return labels[status] ?? status
}

function rewardTagType(status: string) {
  if (status === 'granted') return 'success'
  if (status === 'approved') return 'primary'
  if (status === 'revoked') return 'danger'
  if (status === 'frozen') return 'warning'
  return 'info'
}

function formatDate(value: string) {
  return value ? value.replace('T', ' ').slice(0, 19) : '-'
}

function formatRate(value: unknown) {
  const rate = typeof value === 'number' && Number.isFinite(value) ? value : 0
  return `${(rate * 100).toFixed(1)}%`
}

function formatMultiplier(value: unknown) {
  const multiplier = typeof value === 'number' && Number.isFinite(value) ? value : 0
  return `${multiplier.toFixed(2)}x`
}

function methodLabel(value: string) {
  return ({ mini_program: '打开好友分享', poster: '生成海报', link: '生成链接', moments: '朋友圈' } as Record<string, string>)[value] || '其他分享方式'
}

function sceneLabel(value: string) {
  const labels: Record<string, string> = {
    invite: '邀请',
    vehicle: '车辆',
    special_offer: '特惠',
    community: '社区',
    campsite: '营地',
    tour: '旅游',
    hosting: '托管'
  }
  return labels[value] ?? value
}

function parseChannelParams(text: string) {
  const trimmed = text.trim()
  if (!trimmed) return {}
  const parsed = JSON.parse(trimmed) as unknown
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('渠道参数必须是 JSON 对象')
  }
  return parsed as Record<string, unknown>
}

async function loadSummary() {
  summary.value = normalizeAdminShareInviteSummaryPayload(await fetchAdminShareInviteSummary())
}

async function loadShareRecords() {
  const payload = await fetchAdminShareRecords({
    scene: normalizeAdminShareInviteFilter(shareSceneFilter.value),
    keyword: keyword.value,
    page: sharePagination.value.current,
    pageSize: sharePagination.value.pageSize
  })
  const normalized = normalizeAdminShareRecordListPayload(payload, sharePagination.value)
  shareRecords.value = normalized.records
  sharePagination.value = normalized.pagination
}

async function loadRewards() {
  const payload = await fetchAdminInviteRewards({
    status: normalizeAdminShareInviteFilter(rewardStatusFilter.value),
    keyword: keyword.value,
    page: rewardPagination.value.current,
    pageSize: rewardPagination.value.pageSize
  })
  const normalized = normalizeAdminInviteRewardListPayload(payload, rewardPagination.value)
  inviteRewards.value = normalized.rewards
  rewardPagination.value = normalized.pagination
}

async function loadAchievements() {
  achievements.value = normalizeAdminShareAchievementListPayload(await fetchAdminShareAchievements()).achievements
}

async function loadInviteRewardRules() {
  inviteRewardRules.value = normalizeAdminInviteRewardRuleListPayload(await fetchAdminInviteRewardRules()).rules
}

async function loadOperationLogs() {
  const payload = await fetchAdminMarketingShareInviteOperationLogs({
    page: operationLogPagination.value.current,
    pageSize: operationLogPagination.value.pageSize
  })
  const normalized = normalizeAdminMarketingShareInviteOperationLogListPayload(payload, operationLogPagination.value)
  operationLogs.value = normalized.logs
  operationLogPagination.value = normalized.pagination
}

async function loadShareInviteData() {
  if (evaluateAdminShareInviteLoad({ loading: loading.value }).status === 'busy') {
    return
  }

  loading.value = true
  errorMessage.value = ''
  try {
    await Promise.all([loadSummary(), loadShareRecords(), loadRewards(), loadInviteRewardRules(), loadAchievements(), loadOperationLogs()])
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '分享推广数据加载失败'
  } finally {
    loading.value = false
  }
}

function openRewardStatus(reward: AdminInviteRewardRecord, status: AdminInviteRewardStatus) {
  editingRewardId.value = reward.id
  rewardDraft.value = {
    status,
    reason: ''
  }
  rewardDialogVisible.value = true
}

async function saveRewardStatus() {
  const plan = buildAdminInviteRewardStatusPlan({
    activeRewardId: activeRewardId.value,
    rewardId: editingRewardId.value,
    status: rewardDraft.value.status,
    reason: rewardDraft.value.reason
  })

  if (plan.status !== 'ready') {
    if (plan.status === 'invalid') ElMessage.warning(plan.message)
    return
  }

  activeRewardId.value = plan.rewardId
  try {
    await updateAdminInviteRewardStatus({
      rewardId: plan.rewardId,
      status: plan.payload.status,
      reason: plan.payload.reason
    })
    ElMessage.success('邀请奖励状态已更新')
    rewardDialogVisible.value = false
    await Promise.all([loadSummary(), loadRewards(), loadOperationLogs()])
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '邀请奖励状态更新失败'
  } finally {
    activeRewardId.value = ''
  }
}

function openAchievementEditor(achievement: AdminShareAchievementRecord) {
  editingAchievementId.value = achievement.id
  achievementDraft.value = {
    name: achievement.name,
    description: achievement.description,
    icon: achievement.icon,
    target: achievement.target,
    sort: achievement.sort,
    reason: ''
  }
  achievementDrawerVisible.value = true
}

async function saveAchievement() {
  const plan = buildAdminShareAchievementUpdatePlan({
    activeAchievementId: activeAchievementId.value,
    achievementId: editingAchievementId.value,
    ...achievementDraft.value
  })

  if (plan.status !== 'ready') {
    if (plan.status === 'invalid') ElMessage.warning(plan.message)
    return
  }

  activeAchievementId.value = plan.achievementId
  try {
    await updateAdminShareAchievement(plan.achievementId, plan.payload)
    ElMessage.success('分享成就规则已更新')
    achievementDrawerVisible.value = false
    await loadAchievements()
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '分享成就规则更新失败'
  } finally {
    activeAchievementId.value = ''
  }
}

function applyRentalShareDefaults() {
  if (ruleDraft.value.triggerEvent !== 'hosting_rental_shared_order') return
  Object.assign(ruleDraft.value, { rewardMode: 'order_rate', rewardType: 'cash', limitPerInviter: undefined, audienceType: 'all', channelParamsText: '{}', rewardAmount: 0, couponId: '' })
}

function openInviteRewardRuleEditor(rule?: AdminInviteRewardRuleRecord) {
  editingRuleId.value = rule?.id ?? ''
  ruleDraft.value = {
    id: rule?.id ?? '',
    name: rule?.name ?? '',
    triggerEvent: rule?.triggerEvent ?? 'register',
    rewardType: rule?.rewardType ?? 'cash',
    rewardAmount: rule?.rewardAmount ?? 0,
    rewardMode: rule?.rewardMode ?? 'fixed', orderRatePercent: rule?.orderRateBps == null ? undefined : rule.orderRateBps / 100,
    couponId: rule?.couponId ?? '',
    startsAt: rule?.startsAt ?? '',
    endsAt: rule?.endsAt ?? '',
    audienceType: rule?.audienceType ?? 'all',
    channelParamsText: JSON.stringify(rule?.channelParams ?? {}, null, 2),
    active: rule?.active ?? true,
    limitPerInviter: rule ? rule.limitPerInviter ?? undefined : 100,
    sort: rule?.sort ?? 0,
    reason: ''
  }
  ruleDrawerVisible.value = true
}

async function saveInviteRewardRule() {
  const targetRuleId = editingRuleId.value || ruleDraft.value.id
  let channelParams: Record<string, unknown>
  try {
    channelParams = parseChannelParams(ruleDraft.value.channelParamsText)
  } catch (error) {
    ElMessage.warning(error instanceof Error ? error.message : '渠道参数格式错误')
    return
  }
  const plan = editingRuleId.value
    ? buildAdminInviteRewardRuleUpdatePlan({
        activeRuleId: activeRuleId.value,
        ruleId: editingRuleId.value,
        name: ruleDraft.value.name,
        triggerEvent: ruleDraft.value.triggerEvent,
        rewardType: ruleDraft.value.rewardType,
        rewardAmount: ruleDraft.value.rewardAmount,
        rewardMode: ruleDraft.value.rewardMode, orderRateBps: ruleDraft.value.orderRatePercent == null ? null : Math.round(ruleDraft.value.orderRatePercent * 100),
        couponId: ruleDraft.value.couponId,
        startsAt: ruleDraft.value.startsAt,
        endsAt: ruleDraft.value.endsAt,
        audienceType: ruleDraft.value.audienceType,
        channelParams,
        active: ruleDraft.value.active,
        limitPerInviter: ruleDraft.value.triggerEvent === 'hosting_rental_shared_order' ? null : ruleDraft.value.limitPerInviter,
        sort: ruleDraft.value.sort,
        reason: ruleDraft.value.reason
      })
    : buildAdminInviteRewardRuleCreatePlan({
        activeRuleId: activeRuleId.value,
        ...ruleDraft.value,
        orderRateBps: ruleDraft.value.orderRatePercent == null ? null : Math.round(ruleDraft.value.orderRatePercent * 100),
        channelParams
      })

  if (plan.status !== 'ready') {
    if (plan.status === 'invalid') ElMessage.warning(plan.message)
    return
  }

  activeRuleId.value = targetRuleId
  try {
    if ('ruleId' in plan) {
      await updateAdminInviteRewardRule(plan.ruleId, plan.payload)
    } else {
      await createAdminInviteRewardRule(plan.payload)
    }
    ElMessage.success('邀请奖励规则已保存')
    ruleDrawerVisible.value = false
    await Promise.all([loadInviteRewardRules(), loadOperationLogs()])
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '邀请奖励规则保存失败'
  } finally {
    activeRuleId.value = ''
  }
}

onMounted(loadShareInviteData)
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

.direction-b-dialog {
  --el-dialog-bg-color: var(--dd-surface);
  --el-dialog-border-radius: var(--dd-radius-lg);
  max-width: calc(100vw - 32px);
}

.direction-b-dialog :deep(.el-dialog__title) {
  color: var(--dd-ink);
  font-size: var(--dd-pc-section);
  font-weight: 600;
}

.page,
.toolbar,
.table-toolbar,
.insight-panel {
  display: grid;
  gap: 16px;
}

.toolbar {
  grid-template-columns: minmax(0, 1fr) auto;
  align-items: end;
}

.toolbar__actions,
.table-toolbar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px;
}

.toolbar__actions :deep(.el-input),
.table-toolbar :deep(.el-input) {
  width: min(240px, 100%);
}

.table-toolbar :deep(.el-select) {
  width: min(160px, 100%);
}

.table-toolbar {
  padding: 12px;
  margin-bottom: 12px;
  border: 1px solid var(--dd-line);
  border-radius: var(--dd-radius);
  background: var(--dd-surface);
}

.table-toolbar :deep(.el-button + .el-button) {
  margin-left: 0;
}

.metric-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 12px;
}

.quality-strip {
  display: grid;
  grid-template-columns: repeat(6, minmax(0, 1fr));
  gap: 10px;
  padding: 12px;
  border: 1px solid var(--dd-line);
  border-radius: var(--dd-radius);
  background: var(--dd-surface);
}

.quality-strip div {
  display: grid;
  gap: 4px;
}

.quality-strip span {
  color: var(--dd-text-secondary);
  font-size: var(--dd-pc-support);
}

.quality-strip strong {
  font-size: 18px;
}

.insight-grid {
  display: grid;
  grid-template-columns: minmax(0, 0.95fr) minmax(0, 1.05fr);
  gap: 16px;
}

.metric,
.insight-panel {
  display: grid;
  gap: 6px;
  padding: 14px;
  border: 1px solid var(--dd-line);
  border-radius: var(--dd-radius);
  background: var(--dd-surface);
}

.metric span,
.metric small,
.muted {
  color: var(--dd-text-secondary);
}

.metric strong {
  font-size: var(--dd-pc-kpi);
  font-variant-numeric: tabular-nums;
}

.eyebrow {
  color: var(--dd-nav);
  margin: 0 0 6px;
  font-size: var(--dd-pc-support);
}

.toolbar h2 {
  margin: 0;
  font-size: var(--dd-pc-title);
}

.insight-panel h3 {
  margin: 0;
  font-size: var(--dd-pc-section);
}

.muted {
  display: block;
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

@media (max-width: 980px) {
  .metric-grid,
  .quality-strip,
  .insight-grid,
  .toolbar {
    grid-template-columns: 1fr;
  }
}
</style>
