<template>
  <div class="page">
    <section class="toolbar">
      <div>
        <p class="eyebrow">系统配置</p>
        <h2>地图、支付与基础平台参数</h2>
      </div>
      <el-button type="primary" plain :loading="loading" @click="loadSettings">刷新配置</el-button>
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
            type="primary" plain
            :loading="runningTestDataAction === 'seed'"
            :disabled="Boolean(runningTestDataAction)"
            @click="runTestDataAction('seed')"
          >
            一键添加测试数据
          </el-button>
          <el-popconfirm
            title="只清除带测试标记的数据，确认继续？"
            confirm-button-text="确认清除"
            confirm-button-type="danger"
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
          <div class="map-pool-summary">
            <span>健康 {{ mapHealth.availableCount }} 个 · 异常 {{ mapHealth.keys.filter((key) => key.enabled && key.status === 'unhealthy').length }} 个</span>
            <span>PC 地图、地址解析、逆地理编码和驾车路线共用此 Key 池</span>
            <el-button type="primary" @click="openMapKeyEditor()">添加密钥</el-button>
          </div>
          <el-alert v-if="mapHealth.keys.length && !mapHealth.availableCount" title="全部地图 Key 不可用，请检查腾讯控制台与系统通知" type="error" :closable="false" />
          <el-alert v-else-if="mapHealth.keys.some((key) => key.enabled && ['invalid', 'permission', 'rate_limit'].includes(key.errorType || ''))" title="部分地图 Key 无效、权限不足或调用受限，请检查下方状态与系统通知" type="warning" :closable="false" />
          <div class="map-key-table-wrap">
            <table class="map-key-table" aria-label="腾讯地图 Key 状态">
              <thead><tr><th>名称</th><th>Key</th><th>状态</th><th>连续失败</th><th>最近检测</th><th>错误类型</th><th>操作</th></tr></thead>
              <tbody>
                <tr v-for="key in mapHealth.keys" :key="key.id">
                  <td>{{ key.name }}</td><td>{{ key.maskedKey }}</td>
                  <td><el-tag :type="!key.enabled ? 'info' : key.status === 'healthy' ? 'success' : 'danger'">{{ !key.enabled ? '停用' : key.status === 'healthy' ? '健康' : '异常' }}</el-tag></td>
                  <td>{{ key.consecutiveFailures }}/5</td><td>{{ key.lastCheckedAt || '尚未检测' }}</td><td>{{ mapErrorLabel(key.errorType) }}</td>
                  <td class="map-key-table__actions"><el-button link type="primary" @click="openMapKeyEditor(key.id)">编辑</el-button><el-button link type="danger" @click="removeMapKey(key.id)">删除</el-button></td>
                </tr>
                <tr v-if="!mapHealth.keys.length"><td colspan="7" class="map-key-table__empty">尚未配置腾讯地图 Key</td></tr>
              </tbody>
            </table>
          </div>
          <p class="muted">请求随机选择健康 Key，失败后尝试其他健康 Key。请在腾讯控制台启用所需能力，并将 WebService 域名白名单留空；此处不配置签名或 SK。</p>
          <div class="settings-card__footer"><el-button :loading="loadingMapHealth" @click="loadMapHealth">刷新状态</el-button></div>
        </section>
        <el-dialog v-model="mapKeyDialogVisible" :title="mapEditingId ? '编辑腾讯地图 Key' : '添加腾讯地图 Key'" width="500px">
          <el-form-item label="名称"><el-input v-model="mapKeyDraft.name" maxlength="60" placeholder="例如：备用 Key 1" /></el-form-item>
          <el-form-item label="Key"><el-input v-model="mapKeyDraft.key" type="password" show-password :placeholder="mapEditingId ? '已配置，留空保留原密钥，输入新值可更换' : '请输入腾讯地图 Key'" /></el-form-item>
          <el-form-item label="启用"><el-switch v-model="mapKeyDraft.enabled" /></el-form-item>
          <el-form-item label="变更原因"><el-input v-model="mapDialogReason" type="textarea" :rows="3" maxlength="200" placeholder="请填写本次地图 Key 变更原因" /></el-form-item>
          <p v-if="mapDialogError" class="form-error">{{ mapDialogError }}</p>
          <template #footer><el-button @click="mapKeyDialogVisible = false">取消</el-button><el-button type="primary" :loading="savingCategory === 'map'" @click="saveMapKey">保存并检测</el-button></template>
        </el-dialog>
      </el-tab-pane>

      <el-tab-pane label="租赁费用配置" name="store_fee">
        <section class="settings-card rental-fee-settings" aria-label="租赁费用配置">
          <header class="settings-card__header"><div><h3>租赁费用配置</h3><p>车辆保证金和违章保证金为全局固定金额，同时收取；异地还车费继续按地图驾车距离计算。配置变更只影响新建订单，已创建订单保留原快照。</p></div><small>{{ formatUpdatedMeta(storeFeeSetting.updatedAt, storeFeeSetting.updatedById) }}</small></header>
          <div class="form-grid">
            <el-form-item label="车辆保证金"><el-input-number v-model="vehicleDepositYuan" :min="0" :precision="2" :step="100" aria-label="车辆保证金" /><span class="muted">元／单</span></el-form-item>
            <el-form-item label="违章保证金"><el-input-number v-model="violationDepositYuan" :min="0" :precision="2" :step="100" aria-label="违章保证金" /><span class="muted">元／单</span></el-form-item>
            <el-form-item label="每公里单价"><el-input-number v-model="crossReturnPriceYuan" :min="0" :precision="2" :step="0.1" aria-label="异地还车每公里单价" /><span class="muted">元／公里</span></el-form-item>
            <el-form-item label="距离来源"><span>地图驾车路线距离，复用地图服务配置</span></el-form-item>
            <el-form-item label="分润与优惠" class="form-grid__full"><span>默认不参与所有分润和优惠</span></el-form-item>
          </div>
          <div class="settings-card__footer"><el-input v-model="reasonByCategory.store_fee" type="textarea" :rows="2" placeholder="请填写本次费用配置变更原因" /><el-button type="primary" :loading="savingCategory === 'store_fee'" @click="saveCategory('store_fee', storeFeeConfig)">保存费用配置</el-button></div>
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
              <span class="muted" v-if="paymentSetting.config.bankAccountNo === REDACTED_SETTING">{{ configuredSecretHint(paymentSetting.config.bankAccountNo) }}</span>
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
            <el-form-item label="启用微信支付"><el-switch v-model="wechatConfig.enabled" /></el-form-item>
            <el-form-item label="商户号"><el-input v-model="wechatConfig.mchId" placeholder="微信支付商户号" /></el-form-item>
            <el-form-item label="小程序 AppID"><el-input v-model="wechatConfig.appId" placeholder="用户端小程序 AppID" /></el-form-item>
            <el-form-item label="小程序 AppSecret"><el-input v-model="wechatConfig.appSecret" type="password" show-password placeholder="用于换取付款人 OpenID" />
              <span class="muted" v-if="wechatSetting.config.appSecret === REDACTED_SETTING">{{ configuredSecretHint(wechatSetting.config.appSecret, false) }}</span>
            </el-form-item>
            <el-form-item label="APIv3 密钥" class="form-grid__full">
              <el-input v-model="wechatConfig.apiV3Key" type="password" show-password placeholder="商户平台设置的 32 位 APIv3 密钥" />
              <span class="muted" v-if="wechatSetting.config.apiV3Key === REDACTED_SETTING">{{ configuredSecretHint(wechatSetting.config.apiV3Key, false) }}</span>
              <small class="muted">用于解密支付和退款通知；旧版 APIv2 支付密钥不能代填。</small>
            </el-form-item>
            <el-form-item label="公网回调域名" class="form-grid__full">
              <el-input v-model="wechatConfig.callbackOrigin" placeholder="https://pay.example.com" />
              <small class="muted">填写公网 HTTPS 域名即可，支付、退款和转账通知路径由系统生成。</small>
            </el-form-item>
            <el-form-item label="微信支付公钥 ID" class="form-grid__full">
              <el-input v-model="wechatConfig.publicKeyId" placeholder="PUB_KEY_ID_ 开头，来自微信支付商户平台" />
            </el-form-item>
          </div>
          <section class="wechat-materials" aria-label="微信支付证书和公钥">
            <h4>上传 PEM 文件</h4>
            <p class="muted">商户 API 证书和私钥必须配套；证书序列号由系统读取，无需手填。微信支付公钥用于验证接口应答和回调。</p>
            <div class="wechat-file-grid">
              <label>商户 API 证书 apiclient_cert.pem
                <input type="file" accept=".pem" @change="onWechatFileChange($event, 'merchantCert')" />
                <small>{{ wechatFiles.merchantCert?.name || wechatConfig.merchantCert?.fileName || '未上传' }}</small>
              </label>
              <label>商户 API 私钥 apiclient_key.pem
                <input type="file" accept=".pem" @change="onWechatFileChange($event, 'merchantKey')" />
                <small>{{ wechatFiles.merchantKey?.name || wechatConfig.merchantKey?.fileName || '未上传' }}</small>
              </label>
              <label>微信支付公钥 pub_key.pem
                <input type="file" accept=".pem" @change="onWechatFileChange($event, 'wechatPublicKey')" />
                <small>{{ wechatFiles.wechatPublicKey?.name || wechatConfig.wechatPublicKey?.fileName || '未上传' }}</small>
              </label>
            </div>
            <small v-if="wechatConfig.merchantCert" class="muted">已读取商户证书序列号：{{ wechatConfig.merchantCert.serialNo }}</small>
          </section>
          <div class="settings-card__footer">
            <el-input v-model="wechatReason" type="textarea" :rows="2" placeholder="请填写本次配置变更原因" />
            <el-alert v-if="wechatError" type="error" :closable="false" :title="wechatError" />
            <el-button type="primary" :loading="savingWechat" @click="saveWechat">保存微信支付配置</el-button>
            <el-button :loading="checkingWechat" @click="checkWechat">检测微信连接</el-button>
            <small class="muted">保存后检测；使用微信支付官方测试接口，不创建订单或扣款。</small>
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
              <span class="muted" v-if="alipaySetting.config.merchantPrivateKey === REDACTED_SETTING">{{ configuredSecretHint(alipaySetting.config.merchantPrivateKey) }}</span>
            </el-form-item>
            <el-form-item label="支付宝公钥" class="form-grid__full">
              <el-input v-model="alipayConfig.alipayPublicKey" type="password" show-password placeholder="请输入支付宝开放平台为当前应用提供的支付宝公钥" />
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
            <el-button :loading="checkingAlipay" :disabled="loading || savingCategory === 'alipay' || alipayDirty" @click="checkAlipay">测试支付宝连接</el-button>
            <small class="muted">{{ alipayDirty ? '配置已修改，请保存后再测试。' : '使用已保存的配置查询测试单号并验证支付宝响应签名。' }}</small>
            <el-alert v-if="alipayCheck" :type="alipayCheck.available ? 'success' : 'error'" :title="alipayCheck.message" :closable="false" />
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
            <el-form-item label="访问密钥"><el-input v-model="ossConfig.accessKeySecret" type="password" show-password placeholder="请输入访问密钥" />
              <span class="muted" v-if="ossSetting.config.accessKeySecret === REDACTED_SETTING">{{ configuredSecretHint(ossSetting.config.accessKeySecret) }}</span>
            </el-form-item>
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
                <el-input v-model="notificationConfig.smsApiEndpoint" placeholder="如：https://dysmsapi.aliyuncs.com" />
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
              <el-form-item label="支付成功模板 ID">
                <el-input v-model="notificationConfig.smsTemplatePaymentSuccess" placeholder="请输入支付成功短信模板 ID" />
              </el-form-item>
              <el-form-item label="退款进度模板 ID">
                <el-input v-model="notificationConfig.smsTemplateRefundProgress" placeholder="请输入退款进度短信模板 ID" />
              </el-form-item>
              <el-form-item label="还车提醒模板 ID">
                <el-input v-model="notificationConfig.smsTemplateReturnReminder" placeholder="请输入还车提醒短信模板 ID" />
              </el-form-item>
              <el-form-item label="还车通知提醒模板 ID">
                <el-input v-model="notificationConfig.smsTemplateReturnNoticeReminder" placeholder="请输入还车通知提醒短信模板 ID" />
              </el-form-item>
              <el-form-item label="退款成功模板 ID">
                <el-input v-model="notificationConfig.smsTemplateRefundSuccess" placeholder="请输入退款成功短信模板 ID" />
              </el-form-item>
              <el-form-item label="退款失败模板 ID">
                <el-input v-model="notificationConfig.smsTemplateRefundFailed" placeholder="请输入退款失败短信模板 ID" />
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
              <span class="muted" v-if="telematicsSetting.config.apiAccessKey === REDACTED_SETTING">{{ configuredSecretHint(telematicsSetting.config.apiAccessKey) }}</span>
            </el-form-item>
            <el-form-item label="访问密钥">
              <el-input v-model="telematicsConfig.apiAccessSecret" type="password" show-password placeholder="请输入访问密钥" />
              <span class="muted" v-if="telematicsSetting.config.apiAccessSecret === REDACTED_SETTING">{{ configuredSecretHint(telematicsSetting.config.apiAccessSecret) }}</span>
            </el-form-item>
            <el-form-item label="事件回调地址" class="form-grid__full">
              <el-input v-model="telematicsConfig.eventCallbackUrl" placeholder="请输入设备事件 HTTPS 回调地址" />
            </el-form-item>
            <el-form-item label="回调签名密钥" class="form-grid__full">
              <el-input v-model="telematicsConfig.eventCallbackSecret" type="password" show-password placeholder="请输入回调签名密钥" />
              <span class="muted" v-if="telematicsSetting.config.eventCallbackSecret === REDACTED_SETTING">{{ configuredSecretHint(telematicsSetting.config.eventCallbackSecret) }}</span>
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
import { computed, onMounted, reactive, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import {
  ElAlert,
  ElButton,
  ElDialog,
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
import { checkAlipayConnection, checkWechatConnection, clearSystemTestData, fetchMapKeyHealth, fetchSystemSettings, saveWechatConnection, seedSystemTestData, updateSystemSetting } from '@/api/system'
import type { MapKeyHealthPayload, SystemAlipaySettings, SystemMapSettings, SystemNotificationSettings, SystemOssSettings, SystemPaymentSettings, SystemTelematicsSettings, SystemSettingsCategory, SystemWechatSettings } from '@/api/types/system'
import {
  buildSystemSettingsSavePlan,
  buildSystemTestDataActionPlan,
  configuredSecretHint,
  REDACTED_SETTING,
  validateWechatSecrets,
  normalizeSystemSettingsPayload,
  normalizeSystemTestDataActionResult,
  type SystemTestDataDomainReadiness,
  type SystemTestDataAction
} from '../system-settings-page-logic'

const loading = ref(false)

const errorMessage = ref('')
const route = useRoute()
const activeTab = ref<SystemSettingsCategory>(['oss', 'store_fee'].includes(String(route.query.tab)) ? String(route.query.tab) as SystemSettingsCategory : 'map')
const savingCategory = ref('')
const runningTestDataAction = ref('')
const testDataReason = ref('')
const testDataResultMessage = ref('')
const testDataDomainSummaries = ref<SystemTestDataDomainReadiness[]>([])

const mapSetting = ref(normalizeSystemSettingsPayload({}).map)
const storeFeeSetting = ref(normalizeSystemSettingsPayload({}).store_fee)
const paymentSetting = ref(normalizeSystemSettingsPayload({}).payment)
const wechatSetting = ref(normalizeSystemSettingsPayload({}).wechat)
const alipaySetting = ref(normalizeSystemSettingsPayload({}).alipay)
const notificationSetting = ref(normalizeSystemSettingsPayload({}).notification)
const ossSetting = ref(normalizeSystemSettingsPayload({}).oss)
const telematicsSetting = ref(normalizeSystemSettingsPayload({}).telematics)

const mapConfig = reactive<SystemMapSettings>({ ...mapSetting.value.config })
const mapHealth = ref<MapKeyHealthPayload>({ keys: [], availableCount: 0 })
const loadingMapHealth = ref(false)
const mapKeyDialogVisible = ref(false)
const mapEditingId = ref<string | null>(null)
const mapKeyDraft = reactive({ name: '', key: '', enabled: true })
const mapDialogReason = ref('')
const mapDialogError = ref('')
const storeFeeConfig = reactive({ ...storeFeeSetting.value.config })
const crossReturnPriceYuan = computed({ get: () => storeFeeConfig.perKmFeeCents / 100, set: (value: number) => { storeFeeConfig.perKmFeeCents = Math.round(value * 100) } })
const vehicleDepositYuan = computed({ get: () => storeFeeConfig.vehicleDepositCents / 100, set: (value: number) => { storeFeeConfig.vehicleDepositCents = Math.round(value * 100) } })
const violationDepositYuan = computed({ get: () => storeFeeConfig.violationDepositCents / 100, set: (value: number) => { storeFeeConfig.violationDepositCents = Math.round(value * 100) } })
const paymentConfig = reactive<SystemPaymentSettings>({ ...paymentSetting.value.config })
const wechatConfig = reactive<SystemWechatSettings>({ ...wechatSetting.value.config })
const wechatFiles = reactive<{ merchantCert: File | null; merchantKey: File | null; wechatPublicKey: File | null }>({
  merchantCert: null, merchantKey: null, wechatPublicKey: null
})
const wechatReason = ref('')
const wechatError = ref('')
const savingWechat = ref(false)
const checkingWechat = ref(false)
const alipayConfig = reactive<SystemAlipaySettings>({ ...alipaySetting.value.config })
const alipayDirty = computed(() => (Object.keys(alipayConfig) as (keyof SystemAlipaySettings)[])
  .some(key => alipayConfig[key] !== alipaySetting.value.config[key]))
const checkingAlipay = ref(false)
const alipayCheck = ref<{ available: boolean; message: string } | null>(null)
let alipayRevision = 0
watch([alipayConfig, alipaySetting], () => {
  alipayRevision++
  alipayCheck.value = null
}, { flush: 'sync' })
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

function onWechatFileChange(event: Event, name: 'merchantCert' | 'merchantKey' | 'wechatPublicKey') {
  wechatFiles[name] = (event.target as HTMLInputElement).files?.[0] ?? null
  wechatError.value = ''
}

async function saveWechat() {
  const reason = wechatReason.value.trim()
  const apiV3Key = wechatConfig.apiV3Key.trim()
  const appSecret = wechatConfig.appSecret.trim()
  const hasMerchantPair = Boolean(wechatFiles.merchantCert) === Boolean(wechatFiles.merchantKey)
  if (!reason) { wechatError.value = '请填写变更原因'; return }
  if (!hasMerchantPair) { wechatError.value = '商户 API 证书与私钥必须一起上传'; return }
  if (!wechatConfig.merchantCert && !wechatFiles.merchantCert) { wechatError.value = '请选择商户 API 证书和私钥'; return }
  if (!wechatConfig.wechatPublicKey && !wechatFiles.wechatPublicKey) { wechatError.value = '请选择微信支付公钥'; return }
  const secretError = validateWechatSecrets(appSecret, apiV3Key)
  if (secretError) { wechatError.value = secretError; return }
  if (!/^PUB_KEY_ID_[A-Za-z0-9]+$/.test(wechatConfig.publicKeyId.trim())) {
    wechatError.value = '请填写正确的微信支付公钥 ID'
    return
  }
  savingWechat.value = true
  wechatError.value = ''
  try {
    await saveWechatConnection({
      enabled: wechatConfig.enabled,
      appId: wechatConfig.appId,
      appSecret,
      mchId: wechatConfig.mchId,
      apiV3Key,
      callbackOrigin: wechatConfig.callbackOrigin,
      publicKeyId: wechatConfig.publicKeyId,
      merchantCert: wechatFiles.merchantCert,
      merchantKey: wechatFiles.merchantKey,
      wechatPublicKey: wechatFiles.wechatPublicKey,
      reason
    })
    wechatReason.value = ''
    wechatFiles.merchantCert = null
    wechatFiles.merchantKey = null
    wechatFiles.wechatPublicKey = null
    await loadSettings()
    ElMessage.success('微信支付配置已保存')
  } catch (error) {
    wechatError.value = error instanceof Error ? error.message : '微信支付配置保存失败'
  } finally {
    savingWechat.value = false
  }
}

async function checkWechat() {
  checkingWechat.value = true
  wechatError.value = ''
  try {
    const result = await checkWechatConnection()
    if (!result.available) {
      throw new Error(result.message || '微信连接检测失败')
    }
    ElMessage.success('微信支付签名、加密和验签连接检测通过')
  } catch (error) {
    wechatError.value = error instanceof Error ? error.message : '微信连接检测失败'
  } finally {
    checkingWechat.value = false
  }
}

async function checkAlipay() {
  if (alipayDirty.value || checkingAlipay.value) return
  const revision = alipayRevision
  checkingAlipay.value = true
  alipayCheck.value = null
  try {
    const result = await checkAlipayConnection()
    if (revision === alipayRevision) {
      alipayCheck.value = {
        available: result.available,
        message: result.available ? '支付宝连接测试通过，网关响应签名已验证。' : result.message || '支付宝连接测试失败'
      }
    }
  } catch (error) {
    if (revision === alipayRevision) {
      alipayCheck.value = { available: false, message: error instanceof Error ? error.message : '支付宝连接测试失败' }
    }
  } finally {
    checkingAlipay.value = false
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
  storeFeeSetting.value = normalized.store_fee
  Object.assign(storeFeeConfig, normalized.store_fee.config)
  paymentSetting.value = normalized.payment
  wechatSetting.value = normalized.wechat
  alipaySetting.value = normalized.alipay
  notificationSetting.value = normalized.notification
  ossSetting.value = normalized.oss
  telematicsSetting.value = normalized.telematics
  mapConfig.keys = normalized.map.config.keys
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
    await loadMapHealth()
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '系统配置加载失败'
  } finally {
    loading.value = false
  }
}

async function loadMapHealth() {
  loadingMapHealth.value = true
  try {
    mapHealth.value = await fetchMapKeyHealth()
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '地图 Key 状态加载失败'
  } finally {
    loadingMapHealth.value = false
  }
}

function mapErrorLabel(value: MapKeyHealthPayload['keys'][number]['errorType']) {
  return ({ invalid: 'Key 无效', rate_limit: '调用受限', permission: '权限不足', network: '网络错误', upstream: '服务异常' } as Record<string, string>)[value || ''] || '—'
}

function openMapKeyEditor(id?: string) {
  const existing = id ? mapConfig.keys.find((key) => key.id === id) : undefined
  mapEditingId.value = id || null
  mapKeyDraft.name = existing?.name || ''
  mapKeyDraft.key = ''
  mapKeyDraft.enabled = existing?.enabled ?? true
  mapDialogReason.value = ''
  mapDialogError.value = ''
  mapKeyDialogVisible.value = true
}

async function persistMapKeys(keys: SystemMapSettings['keys']) {
  const plan = buildSystemSettingsSavePlan({
    savingCategory: savingCategory.value,
    category: 'map',
    config: { keys },
    reason: mapDialogReason.value
  })
  if (plan.status !== 'ready') {
    if (plan.status === 'invalid') {
      mapDialogError.value = plan.reason === 'invalid_config' ? plan.message : '请填写本次地图 Key 变更原因'
    }
    return false
  }
  savingCategory.value = 'map'
  errorMessage.value = ''
  try {
    await updateSystemSetting(plan.payload)
    mapDialogReason.value = ''
    mapDialogError.value = ''
    await loadSettings()
    ElMessage.success('地图 Key 配置已保存并检测')
    return true
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '地图 Key 配置保存失败'
    return false
  } finally {
    savingCategory.value = ''
  }
}

async function saveMapKey() {
  const name = mapKeyDraft.name.trim()
  const key = mapKeyDraft.key.trim()
  if (!name || (!mapEditingId.value && !key)) {
    mapDialogError.value = '请填写 Key 名称和 Key 值'
    return
  }
  const existing = mapConfig.keys.find((item) => item.id === mapEditingId.value)
  const next = { id: mapEditingId.value || undefined, name, key: key || existing?.key || '', enabled: mapKeyDraft.enabled }
  const keys = mapEditingId.value
    ? mapConfig.keys.map((item) => item.id === mapEditingId.value ? next : item)
    : [...mapConfig.keys, next]
  if (await persistMapKeys(keys)) mapKeyDialogVisible.value = false
}

async function removeMapKey(id: string) {
  await persistMapKeys(mapConfig.keys.filter((key) => key.id !== id))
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
    reason: reasonByCategory[category],
    savedTelematicsApiBaseUrl: telematicsSetting.value.config.apiBaseUrl
  })

  if (plan.status !== 'ready') {
    if (plan.status === 'invalid') {
      errorMessage.value = plan.reason === 'invalid_config' ? plan.message : '请先补充本次系统配置变更原因'
    }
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
  font-size: var(--dd-pc-title);
  line-height: var(--dd-leading-title);
}

.eyebrow {
  margin: 0 0 6px;
  color: var(--dd-nav);
  font-size: var(--dd-pc-support);
}

.settings-tabs,
.test-data-panel {
  min-width: 0;
  padding: 16px;
  border: 1px solid var(--dd-line);
  border-radius: var(--dd-radius-lg);
  background: var(--dd-surface);
  box-shadow: var(--dd-shadow-card);
}

.settings-tabs :deep(.el-tabs__header) {
  --el-color-primary: var(--dd-nav);
}

.settings-tabs :deep(.el-tabs__nav-wrap::after) {
  background: var(--dd-line);
}

.settings-card :deep(.el-switch) {
  --el-switch-on-color: var(--dd-nav);
}

.settings-card__header {
  display: flex;
  justify-content: space-between;
  gap: 16px;
  align-items: start;
}

.settings-card__header h3 {
  margin: 0 0 6px;
  color: var(--dd-nav);
  font-size: var(--dd-pc-section);
}

.settings-card__header p {
  margin: 0;
  color: var(--dd-text-secondary);
}

.settings-card__header small {
  color: var(--dd-text-secondary);
}

.map-pool-summary {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 12px;
  padding: 14px;
  border-radius: var(--dd-radius);
  background: var(--dd-teal-50);
}

.map-pool-summary .el-button { margin-left: auto; }
.map-key-table-wrap { overflow-x: auto; }
.map-key-table { width: 100%; border-collapse: collapse; min-width: 760px; text-align: left; }
.map-key-table th, .map-key-table td { padding: 12px 10px; border-bottom: 1px solid var(--dd-line); font-size: var(--dd-pc-body); }
.map-key-table th {
  background: var(--dd-line-soft);
  color: var(--dd-text-secondary);
  font-size: var(--dd-pc-support);
  font-weight: 600;
}
.map-key-table__actions { white-space: nowrap; }
.map-key-table__empty { color: var(--dd-text-secondary); text-align: center; }

.form-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px 16px;
}

.form-grid__full {
  grid-column: 1 / -1;
}

.wechat-materials { display: grid; gap: 12px; padding: 16px; border: 1px solid var(--dd-line); border-radius: var(--dd-radius); }
.wechat-materials__heading { display: flex; align-items: flex-start; justify-content: space-between; gap: 16px; }
.wechat-materials__heading h4, .wechat-materials__heading p { margin: 0 0 6px; }
.wechat-materials__list { display: grid; gap: 8px; }
.wechat-materials__row { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 10px 0; border-top: 1px solid var(--dd-line); }
.wechat-materials__row div { display: grid; gap: 4px; min-width: 0; overflow-wrap: anywhere; }
.wechat-materials__row span, .wechat-materials__row small { color: var(--el-text-color-secondary); }
.wechat-material-form { display: grid; gap: 10px; }
.wechat-material-form input[type="file"] { max-width: 100%; }
.wechat-file-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(230px, 1fr)); gap: 12px; }
.wechat-file-grid label { display: grid; gap: 8px; padding: 14px; border: 1px solid var(--dd-line); border-radius: var(--dd-radius); }
.wechat-file-grid input[type="file"] { max-width: 100%; }
.wechat-file-grid small { color: var(--el-text-color-secondary); overflow-wrap: anywhere; }
@media (max-width: 680px) { .wechat-materials__heading { display: grid; } }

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

.test-data-panel__actions :deep(.el-button + .el-button) {
  margin-left: 0;
}

.test-data-panel__result {
  margin: 0;
  color: var(--dd-success);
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
  border: 1px solid var(--dd-line);
  border-radius: var(--dd-radius);
  background: var(--dd-success-soft);
}

.test-data-domain-row--blocked {
  background: var(--dd-warning-soft);
}

.test-data-domain-row strong,
.test-data-domain-row small,
.test-data-domain-row__missing {
  display: block;
}

.test-data-domain-row strong {
  color: var(--dd-ink);
  font-size: 13px;
}

.test-data-domain-row small,
.test-data-domain-row__missing {
  color: var(--dd-text-secondary);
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
  border-radius: var(--dd-radius);
  background: var(--dd-bg);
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

  .rental-fee-settings .settings-card__header {
    flex-direction: column;
    gap: 8px;
  }

  .rental-fee-settings .form-grid,
  .rental-fee-settings .settings-card__footer {
    grid-template-columns: minmax(0, 1fr);
  }

  .rental-fee-settings :deep(.el-form-item) {
    min-width: 0;
  }

  .rental-fee-settings :deep(.el-form-item__content) {
    gap: 4px 8px;
  }

  .rental-fee-settings :deep(.el-input-number) {
    max-width: 100%;
  }
}

@media (max-width: 480px) {
  .page {
    grid-template-columns: minmax(0, 1fr);
  }

  .rental-fee-settings :deep(.el-form-item) {
    flex-direction: column;
    align-items: stretch;
  }

  .rental-fee-settings :deep(.el-form-item__label) {
    justify-content: flex-start;
  }
}
</style>
