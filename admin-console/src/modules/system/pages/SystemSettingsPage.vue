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
      <div v-if="testDataDomainSummaries.length" class="test-data-domain-list">
        <div
          v-for="domain in testDataDomainSummaries"
          :key="domain.key"
          class="test-data-domain-row"
          :class="{ 'test-data-domain-row--blocked': !domain.ready }"
        >
          <div>
            <strong>{{ domain.label }}</strong>
            <small>{{ domain.total }} 条</small>
          </div>
          <el-tag :type="domain.ready ? 'success' : 'warning'" size="small">
            {{ domain.ready ? '就绪' : '待补' }}
          </el-tag>
          <span v-if="!domain.ready" class="test-data-domain-row__missing">{{ formatDomainMissing(domain) }}</span>
        </div>
      </div>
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
                <el-option label="高德地图（历史配置）" value="amap" />
                <el-option label="腾讯地图" value="tencent" />
              </el-select>
              <small class="muted">选择腾讯地图并填写对应 Key；历史配置不会自动覆盖。</small>
            </el-form-item>
            <el-form-item label="默认区域提示">
              <el-input v-model="mapConfig.regionHint" placeholder="如：杭州 / 中国" />
            </el-form-item>
            <el-form-item label="WebService Key" class="form-grid__full">
              <el-input v-model="mapConfig.webServiceKey" type="password" show-password placeholder="请输入地图服务 WebService Key" />
            </el-form-item>
            <el-form-item label="JavaScript API Key" class="form-grid__full">
              <el-input v-model="mapConfig.javascriptApiKey" type="password" show-password placeholder="用于 PC 门店地图预览，域名白名单限制" />
              <small class="muted">这是浏览器 JavaScript API GL 专用 Key，与 WebService Key 分开配置。该接口不支持 sig/SK 签名，请在腾讯地图控制台配置域名白名单。</small>
            </el-form-item>
            <el-form-item label="安全密钥" class="form-grid__full">
              <el-input v-model="mapConfig.securityJsCode" type="password" show-password placeholder="仅用于历史高德安全参数" />
            </el-form-item>
            <el-form-item label="腾讯 WebService 签名校验" class="form-grid__full">
              <el-switch v-model="mapConfig.tencentSignatureEnabled" />
              <small class="muted">开启后由后端按腾讯 WebService 规则生成 sig；SK 仅保存在服务端，不会下发浏览器。</small>
            </el-form-item>
            <el-form-item label="腾讯 WebService SK" class="form-grid__full">
              <el-input v-model="mapConfig.tencentWebServiceSk" type="password" show-password placeholder="腾讯地图控制台 WebService 签名密钥" />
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
            <el-form-item label="小程序 AppSecret">
              <el-input v-model="wechatConfig.appSecret" type="password" show-password placeholder="用于服务端 wx.login 换取用户身份" />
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
            <el-form-item label="退款回调地址" class="form-grid__full">
              <el-input v-model="wechatConfig.refundNotifyUrl" placeholder="请输入微信退款回调地址" />
              <small class="muted">微信退款结果通知：/api/v1/refunds/notify/wechat</small>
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
            <el-form-item label="退款回调地址" class="form-grid__full">
              <el-input v-model="alipayConfig.refundNotifyUrl" placeholder="请输入支付宝退款回调地址" />
              <small class="muted">支付宝退款结果通知：/api/v1/refunds/notify/alipay</small>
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

      <el-tab-pane label="OSS 对象存储" name="oss">
        <section class="settings-card">
          <header class="settings-card__header">
            <div>
              <h3>{{ ossSetting.label }}</h3>
              <p>媒体中心的凭证只在系统管理维护；媒体中心提供快速跳转、连接测试和对象目录查看。</p>
            </div>
            <small>{{ formatUpdatedMeta(ossSetting.updatedAt, ossSetting.updatedById) }}</small>
          </header>
          <div class="form-grid">
            <el-form-item label="启用 OSS"><el-switch v-model="ossConfig.enabled" /></el-form-item>
            <el-form-item label="地域"><el-input v-model="ossConfig.region" placeholder="如：cn-shenzhen" /></el-form-item>
            <el-form-item label="Endpoint" class="form-grid__full"><el-input v-model="ossConfig.endpoint" placeholder="如：https://oss-cn-shenzhen.aliyuncs.com" /></el-form-item>
            <el-form-item label="Bucket"><el-input v-model="ossConfig.bucket" placeholder="请输入 Bucket 名称" /></el-form-item>
            <el-form-item label="访问 Key ID"><el-input v-model="ossConfig.accessKeyId" placeholder="请输入 AccessKey ID" /></el-form-item>
            <el-form-item label="访问密钥"><el-input v-model="ossConfig.accessKeySecret" type="password" show-password placeholder="已配置时留空即可保留原密钥" /></el-form-item>
            <el-form-item label="媒体访问基址" class="form-grid__full"><el-input v-model="ossConfig.mediaBaseUrl" placeholder="如：https://media.example.com" /></el-form-item>
            <el-form-item label="对象路径前缀"><el-input v-model="ossConfig.pathPrefix" placeholder="如：media" /></el-form-item>
          </div>
          <div class="settings-card__footer">
            <el-input v-model="reasonByCategory.oss" type="textarea" :rows="2" placeholder="请填写 OSS 配置变更原因" />
            <el-button type="primary" :loading="savingCategory === 'oss'" @click="saveCategory('oss', ossConfig)">保存 OSS 配置</el-button>
          </div>
        </section>
      </el-tab-pane>

      <el-tab-pane label="通知渠道" name="notification">
        <section class="settings-card">
          <header class="settings-card__header">
            <div>
              <h3>{{ notificationSetting.label }}</h3>
              <p>{{ notificationSetting.description }}</p>
            </div>
            <small>{{ formatUpdatedMeta(notificationSetting.updatedAt, notificationSetting.updatedById) }}</small>
          </header>

          <section class="sub-section">
            <div class="sub-section__header">
              <h4>短信渠道</h4>
            </div>
            <div class="form-grid">
              <el-form-item label="启用短信">
                <el-switch v-model="notificationConfig.smsEnabled" />
              </el-form-item>
              <el-form-item label="短信服务商">
                <el-input v-model="notificationConfig.smsProvider" placeholder="如：阿里云短信 / 腾讯云短信" />
              </el-form-item>
              <el-form-item label="短信签名">
                <el-input v-model="notificationConfig.smsSignName" placeholder="请输入已审核短信签名" />
              </el-form-item>
              <el-form-item label="发送接口" class="form-grid__full">
                <el-input v-model="notificationConfig.smsApiEndpoint" placeholder="请输入短信发送 HTTPS 地址" />
              </el-form-item>
              <el-form-item label="回调地址" class="form-grid__full">
                <el-input v-model="notificationConfig.smsCallbackUrl" placeholder="请输入短信状态回调 HTTPS 地址" />
              </el-form-item>
              <el-form-item label="下单模板 ID">
                <el-input v-model="notificationConfig.smsTemplateOrderCreated" placeholder="请输入订单创建短信模板 ID" />
              </el-form-item>
              <el-form-item label="取车提醒模板 ID">
                <el-input v-model="notificationConfig.smsTemplatePickupReminder" placeholder="请输入取车提醒短信模板 ID" />
              </el-form-item>
            </div>
          </section>

          <section class="sub-section">
            <div class="sub-section__header">
              <h4>微信订阅消息</h4>
            </div>
            <div class="form-grid">
              <el-form-item label="启用订阅消息">
                <el-switch v-model="notificationConfig.wechatSubscribeEnabled" />
              </el-form-item>
              <el-form-item label="小程序 AppId">
                <el-input v-model="notificationConfig.wechatSubscribeAppId" placeholder="请输入小程序 AppId" />
              </el-form-item>
              <el-form-item label="订单状态模板 ID">
                <el-input v-model="notificationConfig.wechatSubscribeTemplateOrderStatus" placeholder="请输入订单状态订阅模板 ID" />
              </el-form-item>
              <el-form-item label="退款进度模板 ID">
                <el-input v-model="notificationConfig.wechatSubscribeTemplateRefundProgress" placeholder="请输入退款进度订阅模板 ID" />
              </el-form-item>
            </div>
          </section>

          <section class="sub-section">
            <div class="sub-section__header">
              <h4>客服通知</h4>
            </div>
            <div class="form-grid">
              <el-form-item label="启用客服通知">
                <el-switch v-model="notificationConfig.customerServiceEnabled" />
              </el-form-item>
              <el-form-item label="客服账号">
                <el-input v-model="notificationConfig.customerServiceAccountId" placeholder="请输入客服账号或渠道账号 ID" />
              </el-form-item>
              <el-form-item label="通知 Webhook" class="form-grid__full">
                <el-input v-model="notificationConfig.customerServiceWebhookUrl" placeholder="请输入客服通知 HTTPS Webhook" />
              </el-form-item>
            </div>
          </section>

          <div class="settings-card__footer">
            <el-input v-model="reasonByCategory.notification" type="textarea" :rows="2" placeholder="请填写通知渠道配置变更原因" />
            <el-button type="primary" :loading="savingCategory === 'notification'" @click="saveCategory('notification', notificationConfig)">
              保存通知渠道配置
            </el-button>
          </div>
        </section>
      </el-tab-pane>

      <el-tab-pane label="车联网" name="telematics">
        <section class="settings-card">
          <header class="settings-card__header">
            <div>
              <h3>{{ telematicsSetting.label }}</h3>
              <p>{{ telematicsSetting.description }}</p>
            </div>
            <small>{{ formatUpdatedMeta(telematicsSetting.updatedAt, telematicsSetting.updatedById) }}</small>
          </header>

          <div class="form-grid">
            <el-form-item label="启用车联网">
              <el-switch v-model="telematicsConfig.enabled" />
            </el-form-item>
            <el-form-item label="服务商">
              <el-input v-model="telematicsConfig.provider" placeholder="如：移远 / 有方 / 自研 TBox 平台" />
            </el-form-item>
            <el-form-item label="API 地址" class="form-grid__full">
              <el-input v-model="telematicsConfig.apiBaseUrl" placeholder="请输入车联网服务商 HTTPS API 地址" />
            </el-form-item>
            <el-form-item label="访问 Key">
              <el-input v-model="telematicsConfig.apiAccessKey" type="password" show-password placeholder="请输入访问 Key" />
            </el-form-item>
            <el-form-item label="访问密钥">
              <el-input v-model="telematicsConfig.apiAccessSecret" type="password" show-password placeholder="请输入访问密钥" />
            </el-form-item>
            <el-form-item label="事件回调地址" class="form-grid__full">
              <el-input v-model="telematicsConfig.eventCallbackUrl" placeholder="请输入设备事件 HTTPS 回调地址" />
            </el-form-item>
            <el-form-item label="回调签名密钥" class="form-grid__full">
              <el-input v-model="telematicsConfig.eventCallbackSecret" type="password" show-password placeholder="请输入回调签名密钥" />
            </el-form-item>
          </div>

          <section class="sub-section">
            <div class="sub-section__header">
              <h4>设备能力</h4>
            </div>
            <div class="form-grid">
              <el-form-item label="GPS 轨迹">
                <el-switch v-model="telematicsConfig.gpsTrackingEnabled" />
              </el-form-item>
              <el-form-item label="电子围栏">
                <el-switch v-model="telematicsConfig.geoFenceEnabled" />
              </el-form-item>
              <el-form-item label="里程同步">
                <el-switch v-model="telematicsConfig.mileageSyncEnabled" />
              </el-form-item>
              <el-form-item label="电量告警">
                <el-switch v-model="telematicsConfig.batteryAlertEnabled" />
              </el-form-item>
              <el-form-item label="碰撞告警">
                <el-switch v-model="telematicsConfig.collisionAlertEnabled" />
              </el-form-item>
              <el-form-item label="拖车告警">
                <el-switch v-model="telematicsConfig.towAlertEnabled" />
              </el-form-item>
              <el-form-item label="异常移动告警">
                <el-switch v-model="telematicsConfig.abnormalMovementAlertEnabled" />
              </el-form-item>
            </div>
          </section>

          <div class="settings-card__footer">
            <el-input v-model="reasonByCategory.telematics" type="textarea" :rows="2" placeholder="请填写车联网配置变更原因" />
            <el-button type="primary" :loading="savingCategory === 'telematics'" @click="saveCategory('telematics', telematicsConfig)">
              保存车联网配置
            </el-button>
          </div>
        </section>
      </el-tab-pane>
    </el-tabs>
  </div>
</template>

<script setup lang="ts">
import { onMounted, reactive, ref } from 'vue'
import { useRoute } from 'vue-router'
import {
  ElAlert,
  ElButton,
  ElFormItem,
  ElInput,
  ElMessage,
  ElOption,
  ElPopconfirm,
  ElSelect,
  ElSwitch,
  ElTabPane,
  ElTag,
  ElTabs
} from 'element-plus'
import { clearSystemTestData, fetchSystemSettings, seedSystemTestData, updateSystemSetting } from '@/api/system'
import type { SystemAlipaySettings, SystemMapSettings, SystemNotificationSettings, SystemOssSettings, SystemPaymentSettings, SystemTelematicsSettings, SystemSettingsCategory, SystemWechatSettings } from '@/api/types/system'
import {
  buildSystemSettingsSavePlan,
  buildSystemTestDataActionPlan,
  normalizeSystemSettingsPayload,
  normalizeSystemTestDataActionResult,
  type SystemTestDataDomainReadiness,
  type SystemTestDataAction
} from '../system-settings-page-logic'

const loading = ref(false)

const errorMessage = ref('')
const route = useRoute()
const activeTab = ref<SystemSettingsCategory>(route.query.tab === 'oss' ? String(route.query.tab) as SystemSettingsCategory : 'map')
const savingCategory = ref('')
const runningTestDataAction = ref('')
const testDataReason = ref('')
const testDataResultMessage = ref('')
const testDataDomainSummaries = ref<SystemTestDataDomainReadiness[]>([])

const mapSetting = ref(normalizeSystemSettingsPayload({}).map)
const paymentSetting = ref(normalizeSystemSettingsPayload({}).payment)
const wechatSetting = ref(normalizeSystemSettingsPayload({}).wechat)
const alipaySetting = ref(normalizeSystemSettingsPayload({}).alipay)
const notificationSetting = ref(normalizeSystemSettingsPayload({}).notification)
const ossSetting = ref(normalizeSystemSettingsPayload({}).oss)
const telematicsSetting = ref(normalizeSystemSettingsPayload({}).telematics)

const mapConfig = reactive<SystemMapSettings>({ ...mapSetting.value.config })
const paymentConfig = reactive<SystemPaymentSettings>({ ...paymentSetting.value.config })
const wechatConfig = reactive<SystemWechatSettings>({ ...wechatSetting.value.config })
const alipayConfig = reactive<SystemAlipaySettings>({ ...alipaySetting.value.config })
const notificationConfig = reactive<SystemNotificationSettings>({ ...notificationSetting.value.config })
const ossConfig = reactive<SystemOssSettings>({ ...ossSetting.value.config })
const telematicsConfig = reactive<SystemTelematicsSettings>({ ...telematicsSetting.value.config })

const reasonByCategory = reactive<Record<SystemSettingsCategory, string>>({
  map: '',
  payment: '',
  store_fee: '',
  wechat: '',
  alipay: '',
  contract: '',
  oss: '',
  notification: '',
  telematics: ''
})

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
  wechatSetting.value = normalized.wechat
  alipaySetting.value = normalized.alipay
  notificationSetting.value = normalized.notification
  ossSetting.value = normalized.oss
  telematicsSetting.value = normalized.telematics
  assignConfig(mapConfig as Record<string, unknown>, { ...normalized.map.config })
  assignConfig(paymentConfig as Record<string, unknown>, { ...normalized.payment.config })
  assignConfig(wechatConfig as Record<string, unknown>, { ...normalized.wechat.config })
  assignConfig(alipayConfig as Record<string, unknown>, { ...normalized.alipay.config })
  assignConfig(notificationConfig as Record<string, unknown>, { ...normalized.notification.config })
  assignConfig(ossConfig as Record<string, unknown>, { ...normalized.oss.config })
  assignConfig(telematicsConfig as Record<string, unknown>, { ...normalized.telematics.config })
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

function formatDomainMissing(domain: SystemTestDataDomainReadiness) {
  const missing = Object.entries(domain.missing)
  if (missing.length === 0) {
    return ''
  }

  return missing
    .map(([key, gap]) => `${key} ${gap.actual}/${gap.expected}`)
    .join('、')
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
    testDataDomainSummaries.value = result.domains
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

.test-data-domain-list {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
}

.test-data-domain-row {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  gap: 8px;
  align-items: center;
  padding: 10px 12px;
  border: 1px solid rgba(22, 33, 47, 0.1);
  border-radius: 8px;
  background: rgba(20, 83, 45, 0.04);
}

.test-data-domain-row--blocked {
  background: rgba(180, 83, 9, 0.06);
}

.test-data-domain-row strong,
.test-data-domain-row small,
.test-data-domain-row__missing {
  display: block;
}

.test-data-domain-row strong {
  color: #16212f;
  font-size: 13px;
}

.test-data-domain-row small,
.test-data-domain-row__missing {
  color: rgba(22, 33, 47, 0.6);
  font-size: 12px;
}

.test-data-domain-row__missing {
  grid-column: 1 / -1;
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
  .test-data-domain-list,
  .form-grid {
    grid-template-columns: 1fr;
  }

  .test-data-panel__actions {
    flex-wrap: wrap;
  }
}
</style>
