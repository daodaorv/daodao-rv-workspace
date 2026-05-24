<template>
  <div class="page">
    <section class="toolbar">
      <div>
        <p class="eyebrow">系统配置</p>
        <h2>地图、支付与基础平台参数</h2>
      </div>
      <el-button type="primary" :loading="loading" @click="loadSettings">刷新配置</el-button>
    </section>

    <el-alert v-if="errorMessage" type="error" :closable="false" :title="errorMessage" />

    <section class="settings-card test-data-panel">
      <header class="settings-card__header">
        <div>
          <h3>测试数据管理</h3>
          <p>为四端功能验收补齐带测试标记的数据，并按标记清除本轮测试数据。</p>
        </div>
        <small>系统配置权限</small>
      </header>

      <div class="test-data-panel__body">
        <el-input
          v-model="testDataReason"
          type="textarea"
          :rows="2"
          placeholder="请填写操作原因，例如：前期四端功能验收补齐测试数据"
        />
        <div class="test-data-panel__actions">
          <el-button
            type="primary"
            :loading="runningTestDataAction === 'seed'"
            :disabled="Boolean(runningTestDataAction)"
            @click="runTestDataAction('seed')"
          >
            一键添加测试数据
          </el-button>
          <el-popconfirm
            title="只清除带测试标记的数据，确认继续？"
            confirm-button-text="确认清除"
            cancel-button-text="取消"
            @confirm="runTestDataAction('clear')"
          >
            <template #reference>
              <el-button
                type="danger"
                plain
                :loading="runningTestDataAction === 'clear'"
                :disabled="Boolean(runningTestDataAction)"
              >
                一键清除测试数据
              </el-button>
            </template>
          </el-popconfirm>
        </div>
      </div>
      <p v-if="testDataResultMessage" class="test-data-panel__result">{{ testDataResultMessage }}</p>
    </section>

    <el-tabs v-model="activeTab" class="settings-tabs">
      <el-tab-pane label="地图服务" name="map">
        <section class="settings-card">
          <header class="settings-card__header">
            <div>
              <h3>{{ mapSetting.label }}</h3>
              <p>{{ mapSetting.description }}</p>
            </div>
            <small>{{ formatUpdatedMeta(mapSetting.updatedAt, mapSetting.updatedById) }}</small>
          </header>

          <div class="form-grid">
            <el-form-item label="服务商">
              <el-select v-model="mapConfig.provider">
                <el-option label="高德地图" value="amap" />
                <el-option label="腾讯地图" value="tencent" />
              </el-select>
            </el-form-item>
            <el-form-item label="默认区域提示">
              <el-input v-model="mapConfig.regionHint" placeholder="如：杭州 / 中国" />
            </el-form-item>
            <el-form-item label="WebService Key" class="form-grid__full">
              <el-input v-model="mapConfig.webServiceKey" type="password" show-password placeholder="请输入地图服务 WebService Key" />
            </el-form-item>
            <el-form-item label="安全密钥" class="form-grid__full">
              <el-input v-model="mapConfig.securityJsCode" type="password" show-password placeholder="可选：高德安全密钥或前端配套参数" />
            </el-form-item>
            <el-form-item label="启用地址解析" class="form-grid__full">
              <el-switch v-model="mapConfig.geocodeEnabled" />
            </el-form-item>
          </div>

          <div class="settings-card__footer">
            <el-input
              v-model="reasonByCategory.map"
              type="textarea"
              :rows="2"
              placeholder="请填写本次变更原因，例如：切换高德地图服务并补充门店地址解析 Key"
            />
            <el-button type="primary" :loading="savingCategory === 'map'" @click="saveCategory('map', mapConfig)">
              保存地图配置
            </el-button>
          </div>
        </section>
      </el-tab-pane>

      <el-tab-pane label="支付中心" name="payment">
        <section class="settings-card">
          <header class="settings-card__header">
            <div>
              <h3>{{ paymentSetting.label }}</h3>
              <p>{{ paymentSetting.description }}</p>
            </div>
            <small>{{ formatUpdatedMeta(paymentSetting.updatedAt, paymentSetting.updatedById) }}</small>
          </header>

          <div class="form-grid">
            <el-form-item label="启用支付中心">
              <el-switch v-model="paymentConfig.enabled" />
            </el-form-item>
            <el-form-item label="渠道模式">
              <el-select v-model="paymentConfig.channelMode">
                <el-option label="人工审核" value="manual_review" />
                <el-option label="直连收款" value="direct" />
              </el-select>
            </el-form-item>
            <el-form-item label="商户展示名">
              <el-input v-model="paymentConfig.merchantDisplayName" placeholder="如：道道房车" />
            </el-form-item>
            <el-form-item label="客服电话">
              <el-input v-model="paymentConfig.servicePhone" placeholder="如：400-888-0000" />
            </el-form-item>
            <el-form-item label="收款户名">
              <el-input v-model="paymentConfig.bankAccountName" placeholder="请输入收款账户名称" />
            </el-form-item>
            <el-form-item label="收款账号">
              <el-input v-model="paymentConfig.bankAccountNo" type="password" show-password placeholder="请输入收款账号" />
            </el-form-item>
            <el-form-item label="开户行" class="form-grid__full">
              <el-input v-model="paymentConfig.bankName" placeholder="请输入开户银行名称" />
            </el-form-item>
            <el-form-item label="审核说明" class="form-grid__full">
              <el-input v-model="paymentConfig.reviewNotice" type="textarea" :rows="3" placeholder="填写支付审核说明、到账提醒或转账备注规范" />
            </el-form-item>
          </div>

          <div class="settings-card__footer">
            <el-input v-model="reasonByCategory.payment" type="textarea" :rows="2" placeholder="请填写支付中心配置变更原因" />
            <el-button type="primary" :loading="savingCategory === 'payment'" @click="saveCategory('payment', paymentConfig)">
              保存支付配置
            </el-button>
          </div>
        </section>
      </el-tab-pane>

      <el-tab-pane label="门店费用" name="store_fee">
        <section class="settings-card">
          <header class="settings-card__header">
            <div>
              <h3>{{ storeFeeSetting.label }}</h3>
              <p>{{ storeFeeSetting.description }}</p>
            </div>
            <small>{{ formatUpdatedMeta(storeFeeSetting.updatedAt, storeFeeSetting.updatedById) }}</small>
          </header>

          <div class="form-grid">
            <el-form-item label="启用统一门店费用">
              <el-switch v-model="storeFeeConfig.enabled" />
            </el-form-item>
            <el-form-item label="费用总说明" class="form-grid__full">
              <el-input
                v-model="storeFeeConfig.description"
                type="textarea"
                :rows="2"
                placeholder="用于说明全国门店统一适用的服务费、异地还车费等增值费用规则。"
              />
            </el-form-item>
          </div>

          <section class="sub-section">
            <div class="sub-section__header">
              <h4>门店服务费</h4>
              <el-button type="primary" plain @click="appendServiceFeeRule">新增费用项</el-button>
            </div>

            <div
              v-for="(rule, index) in storeFeeConfig.serviceFeeRules"
              :key="`${rule.code || 'rule'}-${index}`"
              class="repeat-card"
            >
              <div class="form-grid">
                <el-form-item label="费用编码">
                  <el-input v-model="rule.code" placeholder="如：basic_service" />
                </el-form-item>
                <el-form-item label="费用名称">
                  <el-input v-model="rule.name" placeholder="如：基础服务费" />
                </el-form-item>
                <el-form-item label="金额">
                  <el-input-number v-model="rule.amount" :min="0" :controls="false" />
                </el-form-item>
                <el-form-item label="计费单位">
                  <el-input v-model="rule.unit" placeholder="如：per_order" />
                </el-form-item>
                <el-form-item label="启用状态">
                  <el-switch v-model="rule.enabled" />
                </el-form-item>
                <el-form-item label="规则说明" class="form-grid__full">
                  <el-input v-model="rule.description" type="textarea" :rows="2" placeholder="填写该费用项的适用场景。" />
                </el-form-item>
              </div>
              <div class="inline-actions">
                <el-button link type="danger" @click="removeServiceFeeRule(index)">删除费用项</el-button>
              </div>
            </div>
          </section>

          <section class="sub-section">
            <div class="sub-section__header">
              <h4>异地还车费用</h4>
            </div>
            <div class="form-grid">
              <el-form-item label="启用异地还车">
                <el-switch v-model="storeFeeConfig.crossStoreReturnRules.enabled" />
              </el-form-item>
              <el-form-item label="计费方式">
                <el-select v-model="storeFeeConfig.crossStoreReturnRules.pricingMode">
                  <el-option label="固定金额" value="fixed" />
                  <el-option label="按距离" value="distance" />
                </el-select>
              </el-form-item>
              <el-form-item label="基础费用">
                <el-input-number v-model="storeFeeConfig.crossStoreReturnRules.baseFee" :min="0" :controls="false" />
              </el-form-item>
              <el-form-item label="每公里费用">
                <el-input-number v-model="storeFeeConfig.crossStoreReturnRules.perKmFee" :min="0" :controls="false" />
              </el-form-item>
              <el-form-item label="免费距离（km）">
                <el-input-number v-model="storeFeeConfig.crossStoreReturnRules.freeDistanceKm" :min="0" :controls="false" />
              </el-form-item>
              <el-form-item label="规则说明" class="form-grid__full">
                <el-input
                  v-model="storeFeeConfig.crossStoreReturnRules.description"
                  type="textarea"
                  :rows="2"
                  placeholder="说明异地还车费的适用规则和计费方式。"
                />
              </el-form-item>
            </div>
          </section>

          <div class="settings-card__footer">
            <el-input v-model="reasonByCategory.store_fee" type="textarea" :rows="2" placeholder="请填写门店费用配置变更原因" />
            <el-button type="primary" :loading="savingCategory === 'store_fee'" @click="saveCategory('store_fee', storeFeeConfig)">
              保存门店费用配置
            </el-button>
          </div>
        </section>
      </el-tab-pane>

      <el-tab-pane label="微信配置" name="wechat">
        <section class="settings-card">
          <header class="settings-card__header">
            <div>
              <h3>{{ wechatSetting.label }}</h3>
              <p>{{ wechatSetting.description }}</p>
            </div>
            <small>{{ formatUpdatedMeta(wechatSetting.updatedAt, wechatSetting.updatedById) }}</small>
          </header>

          <div class="form-grid">
            <el-form-item label="启用微信">
              <el-switch v-model="wechatConfig.enabled" />
            </el-form-item>
            <el-form-item label="应用 AppId">
              <el-input v-model="wechatConfig.appId" placeholder="请输入微信 AppId" />
            </el-form-item>
            <el-form-item label="商户号">
              <el-input v-model="wechatConfig.mchId" placeholder="请输入微信商户号" />
            </el-form-item>
            <el-form-item label="证书序列号">
              <el-input v-model="wechatConfig.certSerialNo" placeholder="请输入证书序列号" />
            </el-form-item>
            <el-form-item label="API V3 Key" class="form-grid__full">
              <el-input v-model="wechatConfig.apiV3Key" type="password" show-password placeholder="请输入 API V3 Key" />
            </el-form-item>
            <el-form-item label="回调地址" class="form-grid__full">
              <el-input v-model="wechatConfig.notifyUrl" placeholder="请输入微信支付回调地址" />
            </el-form-item>
          </div>

          <div class="settings-card__footer">
            <el-input v-model="reasonByCategory.wechat" type="textarea" :rows="2" placeholder="请填写微信配置变更原因" />
            <el-button type="primary" :loading="savingCategory === 'wechat'" @click="saveCategory('wechat', wechatConfig)">
              保存微信配置
            </el-button>
          </div>
        </section>
      </el-tab-pane>

      <el-tab-pane label="支付宝配置" name="alipay">
        <section class="settings-card">
          <header class="settings-card__header">
            <div>
              <h3>{{ alipaySetting.label }}</h3>
              <p>{{ alipaySetting.description }}</p>
            </div>
            <small>{{ formatUpdatedMeta(alipaySetting.updatedAt, alipaySetting.updatedById) }}</small>
          </header>

          <div class="form-grid">
            <el-form-item label="启用支付宝">
              <el-switch v-model="alipayConfig.enabled" />
            </el-form-item>
            <el-form-item label="签名方式">
              <el-select v-model="alipayConfig.signType">
                <el-option label="RSA2" value="RSA2" />
                <el-option label="RSA" value="RSA" />
              </el-select>
            </el-form-item>
            <el-form-item label="应用 AppId" class="form-grid__full">
              <el-input v-model="alipayConfig.appId" placeholder="请输入支付宝 AppId" />
            </el-form-item>
            <el-form-item label="商户私钥" class="form-grid__full">
              <el-input v-model="alipayConfig.merchantPrivateKey" type="password" show-password placeholder="请输入支付宝商户私钥" />
            </el-form-item>
            <el-form-item label="支付宝公钥" class="form-grid__full">
              <el-input v-model="alipayConfig.alipayPublicKey" type="password" show-password placeholder="请输入支付宝公钥" />
            </el-form-item>
            <el-form-item label="回调地址" class="form-grid__full">
              <el-input v-model="alipayConfig.notifyUrl" placeholder="请输入支付宝支付回调地址" />
            </el-form-item>
          </div>

          <div class="settings-card__footer">
            <el-input v-model="reasonByCategory.alipay" type="textarea" :rows="2" placeholder="请填写支付宝配置变更原因" />
            <el-button type="primary" :loading="savingCategory === 'alipay'" @click="saveCategory('alipay', alipayConfig)">
              保存支付宝配置
            </el-button>
          </div>
        </section>
      </el-tab-pane>

      <el-tab-pane label="电子合同" name="contract">
        <section class="settings-card">
          <header class="settings-card__header">
            <div>
              <h3>{{ contractSetting.label }}</h3>
              <p>{{ contractSetting.description }}</p>
            </div>
            <small>{{ formatUpdatedMeta(contractSetting.updatedAt, contractSetting.updatedById) }}</small>
          </header>

          <div class="form-grid">
            <el-form-item label="启用电子合同">
              <el-switch v-model="contractConfig.enabled" />
            </el-form-item>
            <el-form-item label="自动签署">
              <el-switch v-model="contractConfig.autoSign" />
            </el-form-item>
            <el-form-item label="服务商">
              <el-input v-model="contractConfig.provider" placeholder="如：法大大 / 上上签 / e签宝" />
            </el-form-item>
            <el-form-item label="应用 AppId">
              <el-input v-model="contractConfig.appId" placeholder="请输入电子合同平台 AppId" />
            </el-form-item>
            <el-form-item label="应用密钥" class="form-grid__full">
              <el-input v-model="contractConfig.appSecret" type="password" show-password placeholder="请输入电子合同平台密钥" />
            </el-form-item>
            <el-form-item label="默认模板 ID">
              <el-input v-model="contractConfig.defaultTemplateId" placeholder="请输入默认合同模板 ID" />
            </el-form-item>
            <el-form-item label="回调地址" class="form-grid__full">
              <el-input v-model="contractConfig.callbackUrl" placeholder="请输入电子合同回调地址" />
            </el-form-item>
          </div>

          <div class="settings-card__footer">
            <el-input v-model="reasonByCategory.contract" type="textarea" :rows="2" placeholder="请填写电子合同配置变更原因" />
            <el-button type="primary" :loading="savingCategory === 'contract'" @click="saveCategory('contract', contractConfig)">
              保存电子合同配置
            </el-button>
          </div>
        </section>
      </el-tab-pane>
    </el-tabs>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue'
import {
  ElAlert,
  ElButton,
  ElFormItem,
  ElInput,
  ElInputNumber,
  ElMessage,
  ElOption,
  ElPopconfirm,
  ElSelect,
  ElSwitch,
  ElTabPane,
  ElTabs
} from 'element-plus'
import { clearSystemTestData, fetchSystemSettings, seedSystemTestData, updateSystemSetting } from '@/api/system'
import type {
  AdminStoreServiceFeeRule,
  SystemAlipaySettings,
  SystemContractSettings,
  SystemMapSettings,
  SystemPaymentSettings,
  SystemSettingsCategory,
  SystemStoreFeeSettings,
  SystemWechatSettings
} from '@/api/types'
import {
  buildSystemSettingsSavePlan,
  buildSystemTestDataActionPlan,
  normalizeSystemSettingsPayload,
  normalizeSystemTestDataActionResult,
  type SystemTestDataAction
} from '../system-settings-page-logic'

const loading = ref(false)
const errorMessage = ref('')
const activeTab = ref<SystemSettingsCategory>('map')
const savingCategory = ref('')
const runningTestDataAction = ref('')
const testDataReason = ref('')
const testDataResultMessage = ref('')

const mapSetting = ref(normalizeSystemSettingsPayload({}).map)
const paymentSetting = ref(normalizeSystemSettingsPayload({}).payment)
const storeFeeSetting = ref(normalizeSystemSettingsPayload({}).store_fee)
const wechatSetting = ref(normalizeSystemSettingsPayload({}).wechat)
const alipaySetting = ref(normalizeSystemSettingsPayload({}).alipay)
const contractSetting = ref(normalizeSystemSettingsPayload({}).contract)

const mapConfig = reactive<SystemMapSettings>({ ...mapSetting.value.config })
const paymentConfig = reactive<SystemPaymentSettings>({ ...paymentSetting.value.config })
const storeFeeConfig = reactive<SystemStoreFeeSettings>({
  ...storeFeeSetting.value.config,
  serviceFeeRules: storeFeeSetting.value.config.serviceFeeRules.map((item) => ({ ...item })),
  crossStoreReturnRules: { ...storeFeeSetting.value.config.crossStoreReturnRules }
})
const wechatConfig = reactive<SystemWechatSettings>({ ...wechatSetting.value.config })
const alipayConfig = reactive<SystemAlipaySettings>({ ...alipaySetting.value.config })
const contractConfig = reactive<SystemContractSettings>({ ...contractSetting.value.config })

const reasonByCategory = reactive<Record<SystemSettingsCategory, string>>({
  map: '',
  payment: '',
  store_fee: '',
  wechat: '',
  alipay: '',
  contract: ''
})

function createEmptyServiceFeeRule(): AdminStoreServiceFeeRule {
  return {
    code: '',
    name: '',
    amount: 0,
    unit: 'per_order',
    enabled: true,
    description: ''
  }
}

function assignConfig<T extends Record<string, unknown>>(target: T, source: T) {
  for (const key of Object.keys(target) as Array<keyof T>) {
    if (Object.prototype.hasOwnProperty.call(source, key)) {
      target[key] = source[key]
    }
  }
}

function applyNormalizedSettings(payload: unknown) {
  const normalized = normalizeSystemSettingsPayload(payload)
  mapSetting.value = normalized.map
  paymentSetting.value = normalized.payment
  storeFeeSetting.value = normalized.store_fee
  wechatSetting.value = normalized.wechat
  alipaySetting.value = normalized.alipay
  contractSetting.value = normalized.contract
  assignConfig(mapConfig as Record<string, unknown>, { ...normalized.map.config })
  assignConfig(paymentConfig as Record<string, unknown>, { ...normalized.payment.config })
  assignConfig(storeFeeConfig as Record<string, unknown>, {
    ...normalized.store_fee.config,
    serviceFeeRules: normalized.store_fee.config.serviceFeeRules.map((item) => ({ ...item })),
    crossStoreReturnRules: { ...normalized.store_fee.config.crossStoreReturnRules }
  })
  assignConfig(wechatConfig as Record<string, unknown>, { ...normalized.wechat.config })
  assignConfig(alipayConfig as Record<string, unknown>, { ...normalized.alipay.config })
  assignConfig(contractConfig as Record<string, unknown>, { ...normalized.contract.config })
}

function appendServiceFeeRule() {
  storeFeeConfig.serviceFeeRules.push(createEmptyServiceFeeRule())
}

function removeServiceFeeRule(index: number) {
  storeFeeConfig.serviceFeeRules.splice(index, 1)
}

async function loadSettings() {
  loading.value = true
  errorMessage.value = ''

  try {
    applyNormalizedSettings(await fetchSystemSettings())
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '系统配置加载失败'
  } finally {
    loading.value = false
  }
}

function formatUpdatedMeta(updatedAt?: string | null, updatedById?: string | null) {
  if (!updatedAt) {
    return '尚未配置'
  }

  return `最后更新：${updatedAt}${updatedById ? ` / 操作人 ${updatedById}` : ''}`
}

async function saveCategory(category: SystemSettingsCategory, config: unknown) {
  const plan = buildSystemSettingsSavePlan({
    savingCategory: savingCategory.value,
    category,
    config,
    reason: reasonByCategory[category]
  })

  if (plan.status !== 'ready') {
    errorMessage.value = '请先补充本次系统配置变更原因'
    return
  }

  savingCategory.value = category
  errorMessage.value = ''

  try {
    await updateSystemSetting(plan.payload)
    reasonByCategory[category] = ''
    ElMessage.success('系统配置已保存')
    await loadSettings()
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '系统配置保存失败'
  } finally {
    savingCategory.value = ''
  }
}

async function runTestDataAction(action: SystemTestDataAction) {
  const plan = buildSystemTestDataActionPlan({
    runningAction: runningTestDataAction.value,
    action,
    reason: testDataReason.value
  })

  if (plan.status !== 'ready') {
    errorMessage.value = plan.status === 'busy' ? '测试数据操作正在执行中' : '请先补充本次测试数据操作原因'
    return
  }

  runningTestDataAction.value = plan.action
  errorMessage.value = ''

  try {
    const payload = plan.action === 'seed'
      ? await seedSystemTestData(plan.payload)
      : await clearSystemTestData(plan.payload)
    const result = normalizeSystemTestDataActionResult(payload)
    testDataResultMessage.value = result.summaryText
    testDataReason.value = ''
    ElMessage.success(result.summaryText)
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '测试数据操作失败'
  } finally {
    runningTestDataAction.value = ''
  }
}

onMounted(loadSettings)
</script>

<style scoped>
.page,
.toolbar,
.settings-card,
.settings-card__footer {
  display: grid;
  gap: 16px;
}

.toolbar {
  grid-template-columns: minmax(0, 1fr) auto;
  align-items: end;
}

.toolbar h2 {
  margin: 0;
}

.eyebrow {
  margin: 0 0 6px;
  color: rgba(22, 33, 47, 0.56);
  font-size: 12px;
}

.settings-tabs {
  background: #fff;
  border: 1px solid var(--dd-line);
  border-radius: 12px;
  padding: 16px;
}

.settings-card__header {
  display: flex;
  justify-content: space-between;
  gap: 16px;
  align-items: start;
}

.settings-card__header h3 {
  margin: 0 0 6px;
}

.settings-card__header p {
  margin: 0;
  color: rgba(22, 33, 47, 0.68);
}

.settings-card__header small {
  color: rgba(22, 33, 47, 0.56);
}

.form-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px 16px;
}

.form-grid__full {
  grid-column: 1 / -1;
}

.settings-card__footer {
  grid-template-columns: minmax(0, 1fr) auto;
  align-items: end;
}

.test-data-panel__body {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  gap: 16px;
  align-items: end;
}

.test-data-panel__actions {
  display: flex;
  gap: 12px;
  align-items: center;
}

.test-data-panel__result {
  margin: 0;
  color: #14532d;
  font-size: 13px;
}

.sub-section {
  display: grid;
  gap: 12px;
}

.sub-section__header,
.inline-actions {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.sub-section__header h4 {
  margin: 0;
  font-size: 15px;
}

.repeat-card {
  display: grid;
  gap: 12px;
  padding: 16px;
  border: 1px solid var(--dd-line);
  border-radius: 8px;
  background: rgba(22, 33, 47, 0.02);
}

@media (max-width: 920px) {
  .toolbar,
  .settings-card__footer,
  .test-data-panel__body,
  .form-grid {
    grid-template-columns: 1fr;
  }

  .test-data-panel__actions {
    flex-wrap: wrap;
  }
}
</style>
