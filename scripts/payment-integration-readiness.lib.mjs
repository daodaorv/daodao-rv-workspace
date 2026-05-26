const PLACEHOLDER_PATTERNS = [
  /^$/,
  /replace/i,
  /change-me/i,
  /demo/i,
  /example/i,
  /test-secret/i
]

function normalizeString(value) {
  return typeof value === 'string' ? value.trim() : ''
}

function isPlainRecord(value) {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value))
}

function hasRealValue(value) {
  const normalized = normalizeString(value)
  return Boolean(normalized) && !PLACEHOLDER_PATTERNS.some((pattern) => pattern.test(normalized))
}

function isHttpsUrl(value) {
  try {
    return new URL(normalizeString(value)).protocol === 'https:'
  } catch {
    return false
  }
}

function requireFields(source, fields, prefix = '') {
  return fields
    .filter((field) => !hasRealValue(source?.[field]))
    .map((field) => `${prefix}${field}`)
}

function createItem({ id, title, status, missing = [], evidence = [], next = '' }) {
  return {
    id,
    title,
    status,
    missing,
    evidence,
    next
  }
}

function resolveStatus(missing, fallback = 'ready') {
  return missing.length > 0 ? 'blocked' : fallback
}

export function parseChannelCallbackSecrets(value) {
  const secrets = {}

  for (const item of normalizeString(value).split(',')) {
    const [rawKey, ...rawSecretParts] = item.split(':')
    const key = normalizeString(rawKey)
    const secret = normalizeString(rawSecretParts.join(':'))

    if (key && hasRealValue(secret)) {
      secrets[key] = secret
    }
  }

  return secrets
}

function normalizeSettings(settings) {
  return isPlainRecord(settings) ? settings : {}
}

function checkBankTransfer(settings) {
  const payment = settings.payment ?? {}
  const missing = [
    ...(!payment.enabled ? ['payment.enabled'] : []),
    ...requireFields(payment, [
      'merchantDisplayName',
      'servicePhone',
      'bankAccountName',
      'bankAccountNo',
      'bankName'
    ], 'payment.')
  ]

  return createItem({
    id: 'bank_transfer_manual_review',
    title: '线下转账与财务审核',
    status: resolveStatus(missing),
    missing,
    evidence: [
      '用户侧 /api/v1/payments/transfer-proof 已存在',
      'PC 财务资金支付审核合同测试已覆盖'
    ],
    next: '预发环境需上传真实转账凭证并完成支付审核回写'
  })
}

function checkWechat(settings, env) {
  const wechat = settings.wechat ?? {}
  const missing = [
    ...(!wechat.enabled ? ['wechat.enabled'] : []),
    ...requireFields(wechat, ['appId', 'mchId', 'apiV3Key', 'certSerialNo'], 'wechat.'),
    ...(!isHttpsUrl(wechat.notifyUrl) ? ['wechat.notifyUrl(https)'] : []),
    ...(!hasRealValue(env.WECHAT_PAY_PRIVATE_KEY_PATH || env.WECHAT_PAY_PRIVATE_KEY) ? ['WECHAT_PAY_PRIVATE_KEY_PATH 或 WECHAT_PAY_PRIVATE_KEY'] : [])
  ]

  return createItem({
    id: 'wechat_pay_runtime',
    title: '微信支付商户参数',
    status: resolveStatus(missing),
    missing,
    evidence: ['系统配置已有 wechat 分类与敏感字段脱敏'],
    next: '接入真实商户证书后执行下单、回调签名和退款沙箱/预发验证'
  })
}

function checkAlipay(settings) {
  const alipay = settings.alipay ?? {}
  const missing = [
    ...(!alipay.enabled ? ['alipay.enabled'] : []),
    ...requireFields(alipay, ['appId', 'merchantPrivateKey', 'alipayPublicKey'], 'alipay.'),
    ...(!isHttpsUrl(alipay.notifyUrl) ? ['alipay.notifyUrl(https)'] : [])
  ]

  return createItem({
    id: 'alipay_runtime',
    title: '支付宝应用与签名参数',
    status: resolveStatus(missing),
    missing,
    evidence: ['系统配置已有 alipay 分类与敏感字段脱敏'],
    next: '接入真实应用密钥后执行下单、异步通知和退款预发验证'
  })
}

function checkCallbackReplay(settings, env) {
  const secrets = parseChannelCallbackSecrets(env.CHANNEL_CALLBACK_SECRETS)
  const missing = [
    ...(!hasRealValue(secrets.prod_bank) ? ['CHANNEL_CALLBACK_SECRETS.prod_bank'] : []),
    ...(!hasRealValue(secrets.prod_insurer) ? ['CHANNEL_CALLBACK_SECRETS.prod_insurer'] : [])
  ]

  if (settings.wechat?.enabled && !isHttpsUrl(settings.wechat.notifyUrl)) {
    missing.push('wechat.notifyUrl(https)')
  }

  if (settings.alipay?.enabled && !isHttpsUrl(settings.alipay.notifyUrl)) {
    missing.push('alipay.notifyUrl(https)')
  }

  return createItem({
    id: 'callback_replay',
    title: '回调签名、幂等与重放',
    status: resolveStatus(missing),
    missing,
    evidence: [
      '售后保险与供应商付款回调已有签名和幂等合同测试',
      'CHANNEL_CALLBACK_SECRETS 支持按渠道配置签名密钥'
    ],
    next: '支付渠道回调上线前需补真实微信/支付宝签名样例与重放样例'
  })
}

function checkRefundWorkflow(settings) {
  const missing = []
  if (!settings.wechat?.enabled && !settings.alipay?.enabled && settings.payment?.channelMode !== 'manual_review') {
    missing.push('至少一个退款原路渠道或线下审核模式')
  }

  return createItem({
    id: 'refund_workflow',
    title: '退款审核与资金流水',
    status: resolveStatus(missing),
    missing,
    evidence: [
      'PC 财务退款创建、审核、钱包流水和总账分录已有合同测试',
      '营地退款和旅游支付取消流已有合同覆盖'
    ],
    next: '真实渠道需补原路退款请求、渠道退款回调和失败重试'
  })
}

function checkGuaranteeWorkflow() {
  return createItem({
    id: 'deposit_preauthorization',
    title: '押金/预授权',
    status: 'manual',
    missing: ['第三方预授权渠道参数与线下验收样例'],
    evidence: [
      '保证金冻结、扣减、释放、钱包冻结流水和总账分录已有合同测试'
    ],
    next: '当前仓库可验证钱包冻结型押金；真实微信/支付宝预授权需要商户环境继续联调'
  })
}

function checkReconciliation(settings) {
  const missing = [
    ...(!settings.payment?.enabled ? ['payment.enabled'] : [])
  ]

  return createItem({
    id: 'reconciliation_export',
    title: '支付/退款/钱包对账',
    status: resolveStatus(missing),
    missing,
    evidence: [
      'PC 财务 reconciliation 导出已覆盖 payment、refund、wallet_transaction 行'
    ],
    next: '真实渠道对账需补微信/支付宝账单下载文件样例和差异处理规则'
  })
}

export function buildPaymentIntegrationReadinessReport({ env = {}, settings = {} } = {}) {
  const normalizedSettings = normalizeSettings(settings)
  const normalizedEnv = normalizeSettings(env)
  const items = [
    checkBankTransfer(normalizedSettings),
    checkWechat(normalizedSettings, normalizedEnv),
    checkAlipay(normalizedSettings),
    checkCallbackReplay(normalizedSettings, normalizedEnv),
    checkRefundWorkflow(normalizedSettings),
    checkGuaranteeWorkflow(normalizedSettings),
    checkReconciliation(normalizedSettings)
  ]

  return {
    generatedAt: new Date().toISOString(),
    summary: {
      ready: items.filter((item) => item.status === 'ready').length,
      manual: items.filter((item) => item.status === 'manual').length,
      blocked: items.filter((item) => item.status === 'blocked').length,
      total: items.length
    },
    items
  }
}

export function summarizePaymentIntegrationReadiness(report) {
  return `Payment integration readiness: ready ${report.summary.ready}/${report.summary.total}, manual ${report.summary.manual}, blocked ${report.summary.blocked}`
}
