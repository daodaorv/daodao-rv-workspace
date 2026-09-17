import { readFileSync, writeFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const docsDir = resolve(here, '..')
const artifactPath = resolve(docsDir, '2026-07-13-旧版PC管理端全量功能盘点与四端缺口报告.artifact.json')

const generatedAt = new Date().toISOString()

const legacyEvidencePath = resolve(here, 'legacy-pc-64-page-readonly-evidence.json')
const currentEvidencePath = resolve(here, 'current-four-end-code-evidence.json')
const legacyEvidence = JSON.parse(readFileSync(legacyEvidencePath, 'utf8'))
const currentEvidence = JSON.parse(readFileSync(currentEvidencePath, 'utf8'))
const legacyBaseUrl = 'https://zuche.daodaorv.com'

const redactCredentialFieldNames = (value) => String(value)
  .replace(/Access\s*Key\s*Secret/gi, '敏感凭证字段')
  .replace(/Access\s*Key\s*ID/gi, '敏感凭证标识字段')
  .replace(/Secret\s*Key/gi, '敏感凭证字段')
  .replace(/App\s*Key/gi, '应用凭证字段')

const formatPortableCodeEvidence = (value) => String(value)
  .replace(/\b(GET|POST|PUT|PATCH|DELETE)\s+\//g, '$1 ')

const legacyGroups = [
  { order: 1, group: '总览', count: 2, pages: '首页、页面装修' },
  { order: 2, group: '订单管理', count: 7, pages: '全部订单、待付款、已付款、待取车、待还车、已完成、售后订单' },
  { order: 3, group: '评价管理', count: 3, pages: '评价管理、车辆评分、评价设置' },
  { order: 4, group: '财务管理', count: 4, pages: '财务账单、收入账单、支出账单、财务统计' },
  { order: 5, group: '车辆时间', count: 3, pages: '占用时间管理、时间日历图、车辆出勤率' },
  { order: 6, group: '车辆管理', count: 7, pages: '全部车辆、添加车辆、已租车辆、待租车辆、仓库车辆、车辆分类、车辆分组' },
  { order: 7, group: '分销中心', count: 5, pages: '分销管理、分销等级、分销提现、分销设置、分销海报' },
  { order: 8, group: '客户管理', count: 6, pages: '客户管理、添加客户、粉丝管理、租客管理、会员等级、会员购买订单' },
  { order: 9, group: '车型管理', count: 3, pages: '品牌管理、车系管理、车型管理' },
  { order: 10, group: '应用管理', count: 6, pages: '增值费用、门店管理、门店服务、优惠券、附件管理、应用渠道' },
  { order: 11, group: '常见问题', count: 2, pages: '问题管理、分类管理' },
  { order: 12, group: '权限管理', count: 4, pages: '管理员、角色管理、部门管理、岗位管理' },
  { order: 13, group: '系统设置', count: 12, pages: '基础设置、消息设置、支付设置、页面配置、交易设置、协议设置、规则管理、存储设置、常用链接、轮播图片、系统日志、清除缓存' }
]

const legacyPageChecks = legacyEvidence.pages.map((row) => ({
  id: row.id,
  group: row.group,
  page: row.page,
  legacyMenuId: row.legacyMenuId,
  route: new URL(row.route, legacyBaseUrl).href,
  verified: [
    row.labels?.slice(0, row.id === 57 ? 17 : 10).map(redactCredentialFieldNames).join('、'),
    row.tableHeaders?.slice(0, 12).map(redactCredentialFieldNames).join('、'),
    row.actions?.filter((action) => !['查询', '重置', '确定'].includes(action)).slice(0, 10).map(redactCredentialFieldNames).join('、'),
    row.tabs?.slice(0, 6).map(redactCredentialFieldNames).join('、')
  ].filter(Boolean).join('；') || '页面可正常打开，未发现空白或登录跳转'
}))

const currentPcGroups = [
  { order: 1, group: '工作台', pages: 1, entries: '运营工作台', capabilities: '履约待办、未分配、支付/提现审核、风险提醒、最近履约记录' },
  { order: 2, group: '租赁运营', pages: 3, entries: '租赁订单、订单售后、履约记录汇总', capabilities: '订单决策、车辆/人员分配、续租、事故、理赔、供应商结算、取还车履约' },
  { order: 3, group: '车辆资源', pages: 2, entries: '车型库、车辆库', capabilities: '车型模板、车辆台账、库存日历、人工锁车、调拨、上下架、退役' },
  { order: 4, group: '门店网络', pages: 1, entries: '城市门店', capabilities: '城市/门店、地图、服务范围、通知接收人、默认履约人' },
  { order: 5, group: '用户与会员', pages: 2, entries: '用户中心、会员中心', capabilities: '驾照审核、冻结风控、钱包操作、会员套餐、权益、退款与成长值' },
  { order: 6, group: '财务资金', pages: 3, entries: '财务中心、支付审核、提现审核', capabilities: '支付退款、保证金、钱包、邀请奖励、报表、对账、凭证审核' },
  { order: 7, group: '托管中心', pages: 4, entries: '托管购车、自有车托管、托管自用、托管运营', capabilities: '申请审核、现场核验、入库、合同保险、车辆绑定、收益与自用申请' },
  { order: 8, group: '众筹中心', pages: 1, entries: '众筹运营', capabilities: '项目审核、车型、认购和份额台账' },
  { order: 9, group: '营地与旅游', pages: 5, entries: '营地预订/资源、旅游订单/资源、企业团建', capabilities: '入住离营、成团出发、退款、资源日历、合同发票授信' },
  { order: 10, group: '营销与通知', pages: 4, entries: '优惠券、特惠租车、分享推广、通知中心', capabilities: '券生命周期、特惠编辑、邀请奖励、消息模板与发送记录' },
  { order: 11, group: '内容与社区', pages: 7, entries: '页面装修、租车须知、帮助文章/运营、社区审核/举报/运营', capabilities: '页面版本、规则协议、客服反馈、帖子评论举报、话题与推荐位' },
  { order: 12, group: '系统管理', pages: 4, entries: '系统账号、系统配置、角色权限、审计日志', capabilities: '员工账号、动作权限、第三方配置、敏感操作审计' }
]

const featureMatrixBase = [
  { id: 1, group: '总览', legacy: '首页', current: '运营工作台', assessment: '部分覆盖', priority: 'P1', decision: '现有待办和风险工作台应保留；补月收入、订单、车辆、客户、渠道、年度趋势等经营驾驶舱，不把两类视图混成一张大屏。' },
  { id: 2, group: '总览', legacy: '页面装修', current: '页面装修与版本发布', assessment: '更优替代', priority: 'P2', decision: '已有区块配置、预览、发布、下线和回滚；继续做组件约束与多端预览，不恢复完全自由拖拽。' },
  { id: 3, group: '订单管理', legacy: '全部订单', current: '租赁订单', assessment: '部分覆盖', priority: 'P1', decision: '补服务端品牌/车系/车型/车牌/日期/订单号/租客/手机号筛选、分页、导出、打印和保存筛选方案。' },
  { id: 4, group: '订单管理', legacy: '待付款', current: '统一订单列表状态筛选', assessment: '更优替代', priority: '保留', decision: '统一列表比重复页面合理；状态计数必须由服务端全量聚合，不能只统计当前页。' },
  { id: 5, group: '订单管理', legacy: '已付款', current: '统一订单列表与支付审核', assessment: '更优替代', priority: '保留', decision: '支付确认和订单运营确认分开更安全；真实支付回调仍是 P0 前提。' },
  { id: 6, group: '订单管理', legacy: '待取车', current: '订单确认、履约任务、移动取车', assessment: '更优替代', priority: '保留', decision: '禁止恢复旧版直接 gate 改状态；继续强化指派、现场证据、双签与异常升级。' },
  { id: 7, group: '订单管理', legacy: '待还车', current: '还车任务与移动现场作业', assessment: '更优替代', priority: '保留', decision: '禁止恢复旧版直接 back 完成；还车应驱动结算、清洁、维修和押金处理。' },
  { id: 8, group: '订单管理', legacy: '已完成', current: '统一订单列表与详情', assessment: '已覆盖', priority: 'P0风险', decision: '页面能力已覆盖，但当前仍允许物理删除已完成交易；必须改为隐藏/归档并保留支付、日志和证据。' },
  { id: 9, group: '订单管理', legacy: '售后订单', current: '订单售后', assessment: '更优替代', priority: '保留', decision: '已扩展到续租、事故、故障、理赔、费用凭证、供应商结算和回调重试；补统一状态和权限。' },
  { id: 10, group: '评价管理', legacy: '评价管理', current: '仅用户自己的评价接口', assessment: '明确缺失', priority: 'P1', decision: '新增 PC 全局评价中心：订单资格校验、审核、商家回复、隐藏恢复、申诉、敏感内容和差评工单。' },
  { id: 11, group: '评价管理', legacy: '车辆评分', current: '仅车辆聚合字段', assessment: '明确缺失', priority: 'P1', decision: '新增车辆/车型/门店评分分析、低分预警和异常检测；不要复制旧版人工直接改分。' },
  { id: 12, group: '评价管理', legacy: '评价设置', current: '创建即发布且规则硬编码', assessment: '明确缺失', priority: 'P1', decision: '建立版本化评价策略、发布/审核规则、标签、奖励和反作弊；不采用伪造自动好评。' },
  { id: 13, group: '财务管理', legacy: '财务账单', current: '财务中心与多业务台账', assessment: '部分覆盖', priority: 'P1', decision: '补跨租车、会员、营地、旅游、托管、众筹的统一业务凭证查询和不可变资金总账。' },
  { id: 14, group: '财务管理', legacy: '收入账单', current: '支付单、钱包、经营报表', assessment: '部分覆盖', priority: 'P0/P1', decision: '收入必须以渠道成功和账本分录为准；补会员、营地、旅游、众筹等业务统一入账与对账。' },
  { id: 15, group: '财务管理', legacy: '支出账单', current: '退款、提现、保证金、供应商费用', assessment: '部分覆盖', priority: 'P1', decision: '补应付、实际打款、税票、渠道回执和原业务凭证关联；禁止随意编辑或删除流水。' },
  { id: 16, group: '财务管理', legacy: '财务统计', current: '经营报表与渠道对账', assessment: '更优替代', priority: 'P0就绪', decision: '当前统计维度更完整；上线前必须接真实渠道、日终对账和差错队列。' },
  { id: 17, group: '车辆时间', legacy: '占用时间管理', current: '车辆不可售锁定', assessment: '更优替代', priority: '保留', decision: '人工锁、维修、运营预留和订单占用分型更合理；需要数据库级区间互斥。' },
  { id: 18, group: '车辆时间', legacy: '时间日历图', current: '车辆库存日历', assessment: '更优替代', priority: '保留', decision: '统一呈现订单、维修、调拨和运营锁，不恢复独立孤岛日历。' },
  { id: 19, group: '车辆时间', legacy: '车辆出勤率', current: '车辆与门店利用率', assessment: '更优替代', priority: '保留', decision: '采用车日口径的利用率、可租率和非订单占用率，比“出勤率”更准确。' },
  { id: 20, group: '车辆管理', legacy: '全部车辆', current: '车辆库', assessment: '已覆盖', priority: '保留', decision: '车辆实体、证照、保险、年检、门店、来源、车联网、锁定和订单摘要已覆盖。' },
  { id: 21, group: '车辆管理', legacy: '添加车辆', current: '车辆新增仅统一日租价', assessment: '部分覆盖', priority: 'P0/P1', decision: '保留车型模板、门店、证照和来源；P0 建服务端 Quote 与逐日价格/规则命中快照，P1 再补独立日期价、周末/节假日价和多日优惠日历。' },
  { id: 22, group: '车辆管理', legacy: '已租车辆', current: '车辆库与库存日历', assessment: '部分覆盖', priority: 'P1', decision: '不恢复独立页面；补 rented、locked、offline、retired 等组合筛选及租期占用视图。' },
  { id: 23, group: '车辆管理', legacy: '待租车辆', current: 'available 状态与可租日历', assessment: '已覆盖', priority: '保留', decision: '已有可租筛选和可租车日。' },
  { id: 24, group: '车辆管理', legacy: '仓库车辆', current: '下线/退役与门店归属', assessment: '部分覆盖', priority: 'P2', decision: '只有存在真实仓库业务时再补库位、责任人、入出库原因和记录。' },
  { id: 25, group: '车辆管理', legacy: '车辆分类', current: '车型类型、来源与标签', assessment: '更优替代', priority: 'P1打磨', decision: '多维属性优于单一分类；把自由文本升级为受控字典，防止口径漂移。' },
  { id: 26, group: '车辆管理', legacy: '车辆分组', current: '标签与组合筛选', assessment: '部分覆盖', priority: 'P2', decision: '若活动车组、长租车组、备用车组有真实排产需求，再建带用途和有效期的资源池。' },
  { id: 27, group: '分销中心', legacy: '分销管理', current: '分享推广与邀请归因', assessment: '更优替代', priority: 'P1打磨', decision: '单层邀请、奖励台账、风控、漏斗和 ROI 方向更合理；补真实规则和渠道归因。' },
  { id: 28, group: '分销中心', legacy: '分销等级', current: '无多级上下线', assessment: '不应照搬', priority: 'P2/法务', decision: '不默认恢复多级返佣。若确有推广员等级，只做单层真实服务结算并先完成法务审查。' },
  { id: 29, group: '分销中心', legacy: '分销提现', current: '统一钱包提现审核', assessment: '更优替代', priority: 'P1打磨', decision: '统一资金审核优于另建分销钱包；增加收益来源筛选、税务和结算批次。' },
  { id: 30, group: '分销中心', legacy: '分销设置', current: '邀请奖励规则与硬编码佣金预览', assessment: '部分覆盖', priority: 'P1', decision: '单层邀请与事件/上限/活动期方向正确；必须消除小程序 12%/8%/5% 硬编码，让同一规则服务结算、预览和审计。' },
  { id: 31, group: '分销中心', legacy: '分销海报', current: '小程序生成海报与 PC 海报底图', assessment: '部分覆盖', priority: 'P2', decision: '端职责合理，但尚未完整承接昵称、头像、二维码坐标和字号模板；按品牌运营需求补受约束模板，不恢复任意坐标编辑器。' },
  { id: 32, group: '客户管理', legacy: '客户管理', current: '用户中心', assessment: '已覆盖', priority: '保留', decision: '账号、风险、驾照、钱包、券、订单和邀请关系已有承接。' },
  { id: 33, group: '客户管理', legacy: '添加客户', current: '无管理员直接建普通账号', assessment: '不应照搬', priority: '不做', decision: '普通客户应实名注册；线下业务做代客建单、注册邀请或受控迁移，不发初始密码。' },
  { id: 34, group: '客户管理', legacy: '粉丝管理', current: '无统一客户分群', assessment: '明确缺失', priority: 'P1', decision: '不复制“粉丝”孤立实体；建立来源、关注/注册/下单、价值、流失和复购分群。' },
  { id: 35, group: '客户管理', legacy: '租客管理', current: '用户详情可推导订单', assessment: '部分覆盖', priority: 'P1', decision: '补实际承租、即将承租、高频、沉睡、流失风险和黑白名单分群。' },
  { id: 36, group: '客户管理', legacy: '会员等级', current: '套餐、权益、成长值但未进报价', assessment: '部分覆盖', priority: 'P0/P1', decision: '若已承诺折扣或免押，P0 必须由报价服务解析、核销并写入订单快照，否则先禁用虚假权益；P1 再将等级做成成长值投影和自动升级。' },
  { id: 37, group: '客户管理', legacy: '会员购买订单', current: '会员订单、退款和权益台账', assessment: '已覆盖', priority: 'P0资金', decision: '运营页面已覆盖；会员激活必须改为真实支付成功后发放。' },
  { id: 38, group: '车型管理', legacy: '品牌管理', current: '车型模板中的品牌文本', assessment: '部分覆盖', priority: 'P1', decision: '建立品牌主数据、别名、Logo、启停和合并，避免同品牌多写法。' },
  { id: 39, group: '车型管理', legacy: '车系管理', current: '无独立车系层级', assessment: '明确缺失', priority: 'P1', decision: '建立品牌—车系—车型目录，支撑订单搜索、内容和数据分析。' },
  { id: 40, group: '车型管理', legacy: '车型管理', current: '车型库', assessment: '更优替代', priority: '保留', decision: '模板已覆盖编码、价格、座床位、动力、图文视频、标签和启停。' },
  { id: 41, group: '应用管理', legacy: '增值费用', current: '门店费用与订单附加服务 JSON', assessment: '部分覆盖', priority: 'P0', decision: '建立服务目录、计价单位、适用门店、库存、税率、有效期和订单价格快照；客户端不能提交可信价格。' },
  { id: 42, group: '应用管理', legacy: '门店管理', current: '城市门店', assessment: '已覆盖', priority: '保留', decision: '城市、门店、地图、营业信息、服务范围、人员和通知已覆盖。' },
  { id: 43, group: '应用管理', legacy: '门店服务', current: '门店详情中的服务能力', assessment: '更优替代', priority: 'P1打磨', decision: '与门店实体合并合理；把自由文本升级为受控服务目录。' },
  { id: 44, group: '应用管理', legacy: '优惠券', current: '优惠券中心', assessment: '部分覆盖', priority: 'P0/P1', decision: '查看、复制和生命周期已存在，但 PC 缺新建/编辑规则；付费券仍须修复真实支付、库存并发和取消返还。' },
  { id: 45, group: '应用管理', legacy: '附件管理', current: '各业务域上传接口', assessment: '不应照搬', priority: 'P0', decision: '不能恢复公共文件管理器；建立私有对象存储、用途、哈希、魔数/病毒校验、签名 URL、权限和保留期。' },
  { id: 46, group: '应用管理', legacy: '应用渠道', current: '支付、登录、通知和内容渠道分散配置', assessment: '部分覆盖', priority: 'P1', decision: '新增统一渠道中心：渠道主数据、AppId、版本、启停、凭证轮换、回调健康、灰度和业务作用范围。' },
  { id: 47, group: '常见问题', legacy: '问题管理', current: '帮助文章', assessment: '部分覆盖', priority: 'P1', decision: '已有编辑、发布、隐藏和统计；后端有创建/删除而 PC 无入口，补新建、归档、预览和版本。' },
  { id: 48, group: '常见问题', legacy: '分类管理', current: '帮助分类维护', assessment: '部分覆盖', priority: 'P1', decision: '已有编辑、排序、启停；补创建、合并、删除保护和迁移文章。' },
  { id: 49, group: '权限管理', legacy: '管理员', current: '系统账号与固定角色', assessment: '部分覆盖', priority: 'P0/P1', decision: '邀请、审批、状态、重置、角色、会话和审计更完整；但部门/岗位、账号状态实时校验和后端数据范围尚未形成统一强制边界。' },
  { id: 50, group: '权限管理', legacy: '角色管理', current: '角色权限', assessment: '部分覆盖', priority: 'P0/P1', decision: '补角色创建、复制、停用、数据范围和结构化权限树；修复前后端 actionCode 映射不一致。' },
  { id: 51, group: '权限管理', legacy: '部门管理', current: '无组织树', assessment: '明确缺失', priority: 'P1', decision: '多城市/门店场景建立组织树、负责人、区域继承和审批归属，不做纯展示部门。' },
  { id: 52, group: '权限管理', legacy: '岗位管理', current: '角色兼任岗位', assessment: '明确缺失', priority: 'P1/P2', decision: '规模达到排班和审批需要时拆分岗位模板与授权角色；小规模可暂缓。' },
  { id: 53, group: '系统设置', legacy: '基础设置', current: '门店、内容和系统配置分散', assessment: '部分覆盖', priority: 'P1', decision: '补企业主体、品牌、客服时间、发票主体、时区、货币和备案信息的统一基础资料。' },
  { id: 54, group: '系统设置', legacy: '消息设置', current: '通知模板与发送记录，渠道未证实发送', assessment: '部分覆盖', priority: 'P0/P1', decision: '模板 CRUD、预览和记录方向合理；但当前默认直接记 sent，未证明真实短信/订阅消息调度。P0 禁止假成功，P1 补截止时间、重试、去重和渠道回执。' },
  { id: 55, group: '系统设置', legacy: '支付设置', current: '微信/支付宝/支付配置', assessment: '部分覆盖', priority: 'P0', decision: '接真实下单、验签、查单、退款、乱序幂等和对账；密钥写后不可读，当前明文返回必须立即修复。' },
  { id: 56, group: '系统设置', legacy: '页面配置', current: '页面注册表与版本发布', assessment: '更优替代', priority: '保留', decision: '页面区块、预览、发布和回滚优于普通开关。' },
  { id: 57, group: '系统设置', legacy: '交易设置', current: '只有证件上传和人工审核，无智能识别域', assessment: '明确缺失', priority: 'P0/P1', decision: '旧页实际是签名一致性、身份证 OCR、人脸比对和活体检测，当前没有识别任务、供应商结果或下单硬门槛。P0 建私有证件 assetId、用途、同意、识别决策与访问审计；P1 再接合规供应商，失败必须人工复核，不能仅靠开关放行。' },
  { id: 58, group: '系统设置', legacy: '协议设置', current: '协议版本管理但无用户接受证据', assessment: '部分覆盖', priority: 'P0/P1', decision: '草稿、发布、归档和生效时间方向正确；P0 需保存 agreementVersionId、内容哈希、接受时间、主体/设备/渠道证据和展示快照，P1 再接可靠电子签约与多页体验。' },
  { id: 59, group: '系统设置', legacy: '规则管理', current: '租车须知与帮助文案', assessment: '部分覆盖', priority: 'P1', decision: '把用户文案与系统实际执行的规则版本关联，避免“页面写一套、代码跑一套”。' },
  { id: 60, group: '系统设置', legacy: '存储设置', current: '无安全存储管理', assessment: '明确缺失', priority: 'P0', decision: '建设私有桶、签名访问、生命周期、病毒检测、密钥托管和迁移工具；不在普通表单展示长期访问凭证。' },
  { id: 61, group: '系统设置', legacy: '常用链接', current: '页面区块内跳转链接', assessment: '部分覆盖', priority: 'P2', decision: '需要时补统一深链注册、参数校验、失效检测和适用端范围。' },
  { id: 62, group: '系统设置', legacy: '轮播图片', current: '页面装修 Banner/轮播区块', assessment: '更优替代', priority: '保留', decision: '轮播和所属页面一体发布，避免独立配置孤岛。' },
  { id: 63, group: '系统设置', legacy: '系统日志', current: '审计日志', assessment: '更优替代', priority: 'P1打磨', decision: '已有操作者、对象、动作和前后值；继续强化不可篡改、留存和异常告警。' },
  { id: 64, group: '系统设置', legacy: '清除缓存', current: '无人工清缓存菜单', assessment: '不应照搬', priority: 'P2运维', decision: '用版本化缓存键、发布自动失效、CDN purge 审计和健康检查替代人工恢复正确性。' }
]

const legacyEvidenceById = new Map(legacyPageChecks.map((row) => [row.id, row]))
const currentEvidenceById = new Map(currentEvidence.rows.map((row) => [row.id, row]))
const productionClosedIds = new Set([2, 18, 19, 20, 23, 25, 32, 40, 42, 56, 62])
const productionExternalValidationIds = new Set([16])
const productionGateOverrides = new Map([
  [5, '真实渠道支付回调与主动查单均验签，重复、乱序和延迟回调结果一致；无渠道成功最终态不得进入已付款。'],
  [6, '已付款且审核通过才创建唯一取车任务；只有已分配作业人可按序执行，关键证据不全时阻断完成。'],
  [7, '还车任务按序完成并触发结算、押金、清洁或维修；已取消订单不能被旧任务重新推进。'],
  [8, '订单 DELETE 固定返回 410；用户隐藏、运营归档和追加式冲正上线，支付、日志、合同与证据持续保留。'],
  [16, '使用真实渠道日终账单核对支付、退款、手续费和银行入账；差异进入人工队列并连续通过预发验收。'],
  [17, '100 个同车同租期并发请求最多一个成功；支付后占用覆盖完整租期，取消和超时能够幂等释放。'],
  [27, '奖励只由真实支付且过退款窗口的订单计提；弱注册不能套利，退款或拒付只追加反向流水。'],
  [29, '提现冻结、审核、渠道打款、失败补偿和回执对账闭环；重复回调不得重复付款。'],
  [37, '会员只在支付最终成功后激活；重复或乱序回调只发放一次，退款按规则撤销权益。'],
  [43, '门店服务使用统一目录、价格和适用范围，报价、下单与履约消费同一版本。'],
  [54, '真实发送记录从 queued 推进到 sent、delivered 或 failed；供应商回执验签，重试和死信均可追踪。'],
  [55, '真实下单、验签、查单、退款、乱序幂等与日终对账全部通过；所有敏感凭证写后不可读。'],
  [57, '识别任务保存供应商结果、置信度、人工复核、用户同意和订单门禁；失败或不确定结果不得自动放行。'],
  [58, '订单保存 agreementVersionId、内容哈希、接受时间、主体、设备、渠道和展示快照，签署证据可核验。'],
  [63, '审计日志只能追加、不能修改或删除；读取和导出同样留痕，留存策略与异常告警通过验收。']
])

const productionStatusFor = (row) => {
  if (row.assessment === '不应照搬') return '不适用'
  if (productionClosedIds.has(row.id)) return '已闭环'
  if (productionExternalValidationIds.has(row.id)) return '代码已具备待外部验收'
  return '未闭环'
}

const productionGateFor = (row, productionStatus) => {
  const override = productionGateOverrides.get(row.id)
  if (override) return override
  if (productionStatus === '已闭环') {
    return '保留当前领域实现；角色、数据范围、状态机、分页和跨端一致性回归必须持续通过。'
  }
  if (productionStatus === '不适用') {
    return `业务与法务确认不恢复旧形态；按目标替代边界验收：${row.decision}`
  }
  return `完成并验收：${row.decision}`
}

const featureMatrix = featureMatrixBase.map((row) => {
  const legacyRow = legacyEvidenceById.get(row.id)
  const currentRow = currentEvidenceById.get(row.id)
  if (!legacyRow || !currentRow) {
    throw new Error(`Missing evidence for feature matrix row ${row.id}`)
  }
  const productionStatus = productionStatusFor(row)
  return {
    ...row,
    legacyEvidence: `${legacyRow.route}｜${legacyRow.verified}`,
    currentEvidence: `${currentRow.fact}｜${formatPortableCodeEvidence(currentRow.files)}`,
    productionStatus,
    acceptanceGate: productionGateFor(row, productionStatus)
  }
})

const pcInternalGaps = [
  { order: 1, area: '订单与经营工作台', observed: '订单只拉前 100 条后在浏览器搜索和计数；工作台、订单、售后、履约未统一应用门店数据范围', impact: '数据超过 100 条后不可见或统计失真；门店账号可能跨店读取和调度', priority: 'P0' },
  { order: 2, area: '权限模型', observed: '门店、券、售后、营地/旅游、帮助、订单详情等多处前后端 actionCode 或按钮权限错位', impact: '该看的看不到，不该做的动作可能被放行', priority: 'P0' },
  { order: 3, area: '系统配置与密钥', observed: '地图、微信/支付宝、合同、车联网密钥在列表、详情和保存响应中完整回读；Webhook 还漏标敏感；配置接口只检查 pc_admin 类型', impact: '普通后台角色或会话泄露即可读取生产凭证，且凭证会继续进入前端状态和日志链', priority: 'P0' },
  { order: 4, area: '特惠租车', observed: 'PC 请求 pageSize=100，门店/车辆后端最大值为 50，编辑下拉会返回 500', impact: '特惠套餐编辑在真实数据环境直接不可用', priority: 'P0修复' },
  { order: 5, area: '优惠券', observed: 'PC 只有查看、复制和生命周期操作，没有新建/编辑优惠规则入口', impact: '运营无法从零配置完整活动，容易依赖种子或后台脚本', priority: 'P1' },
  { order: 6, area: '会员/营地/旅游资源', observed: '会员套餐和权益只可编辑；营地与旅游资源主要编辑已有对象，缺完整创建/删除闭环', impact: '主数据生命周期不完整，无法独立运营新商品', priority: 'P1' },
  { order: 7, area: '帮助与规则', observed: '文章后端有创建/删除但 PC 无入口；分类缺创建/删除；机器规则与展示文案未关联', impact: '内容运营受限，交易规则版本无法形成证据', priority: 'P1' },
  { order: 8, area: '众筹与订单金额', observed: '众筹提现缺 PC 审核闭环；订单金额调整后端已有能力/权限但 PC 无入口', impact: '资金例外处理需要绕开正常后台流程', priority: 'P0/P1' },
  { order: 9, area: '列表基础设施', observed: '多类售后、财务、履约、用户、车辆、会员、营销、账号、审计和众筹页面缺可用分页控件', impact: '随着业务增长出现截断、误判和无法追溯', priority: 'P0/P1' },
  { order: 10, area: '报价与订单快照', observed: '普通租赁仍按 Vehicle.dailyPrice × 天数报价；异地还车、会员权益、押金、逐日价格、协议接受都没有进入不可变订单快照', impact: '展示价与成交价可能漂移，争议时无法证明命中规则、权益、押金与协议版本', priority: 'P0' },
  { order: 11, area: '超时取消与提醒', observed: '订单无 paymentDeadline/autoCancelAt；仅车辆锁 24 小时过期，没有 worker 推进取消、返券或调度提醒；消息记录可直接标记 sent', impact: '待支付订单、库存、优惠券和消息状态长期不一致，运营误以为已发送', priority: 'P0/P1' }
]

const crossEndGaps = [
  { order: 1, domain: '身份与权限', pc: '动作权限和门店数据范围未统一执行；系统配置密钥完整回读', mini: '验证码/三方登录/绑定手机仍有占位或可绕过链路', mobile: '履约任务列表已按 assigneeId=self，但多个用户域接口仍把 mobile_admin 当全局管理员', priority: 'P0' },
  { order: 2, domain: '报价、支付与资金', pc: '缺统一 Quote、服务目录、全业务总账、真实渠道就绪与安全凭证托管', mini: '异地费和价格仍有硬编码；钱包、会员、众筹、付费券存在无真实支付即可入账/发权益', mobile: '原则上不操作资金，只消费履约所需的已确认金额和押金结果', priority: 'P0' },
  { order: 3, domain: '订单与库存', pc: '高级筛选、服务端分页、导出打印缺失，已完成订单仍可物理删除', mini: '部分价格由客户端传入；车辆、营位、团期并发占用不可靠', mobile: '旧任务可越级完成，取消与任务联动不完整', priority: 'P0' },
  { order: 4, domain: '取还车与证据', pc: '需证据包、异常升级、赔付与押金闭环总览', mini: '事故图片本地临时路径直接提交会失败', mobile: '缺必拍角度、像素水印、哈希、双签、拒单/转派/等待/SLA/推送', priority: 'P0/P1' },
  { order: 5, domain: '评价与服务恢复', pc: '全局评价审核、回复、低分预警和申诉完全缺失', mini: '评价创建即发布，订单资格和归属校验不足', mobile: '无需评价管理，但低分/投诉应生成服务恢复任务', priority: 'P1' },
  { order: 6, domain: '客户与证件', pc: '缺客户分群、流失/价值标签和完整证件审核联动', mini: '联系人驾照未稳定进入账户级 DriverLicense 风控链', mobile: '需现场证件核验结果回写而非只看图片', priority: 'P0/P1' },
  { order: 7, domain: '品牌、车系与车型', pc: '品牌只是文本、车系缺失', mini: '筛选和展示会受主数据口径漂移影响', mobile: '任务车辆信息应只读消费同一主数据', priority: 'P1' },
  { order: 8, domain: '分享与渠道', pc: '分享邀请可保留，但统一应用渠道中心缺失', mini: '佣金预览仍有 12%/8%/5% 硬编码；三方渠道仍未生产化', mobile: '仅需通知与深链，不应承接分销管理', priority: 'P1' },
  { order: 9, domain: '托管与众筹', pc: '众筹提现审核、部分资源生命周期和统一收益口径不完整', mini: '众筹认购无支付；托管自用费用和收益口径存在风险', mobile: '托管自用取还车任务可查询但没有完成入口', priority: 'P0/P1' },
  { order: 10, domain: '内容、规则与通知', pc: '帮助 CRUD、渠道健康、内部消息中心和规则版本关联不完整', mini: '消费页面装修和帮助内容，但通知入口接入不足', mobile: '缺新任务推送、超时提醒和异常升级通知', priority: 'P1' }
]

const bestPractices = [
  { order: 1, practice: '一个运营控制塔，状态页合并', industryPattern: '统一列表、服务端聚合、保存筛选和角色化待办', currentGap: '旧版重复状态页已合并是正确方向，但当前首 100 条本地统计会失真', action: '先补服务端检索/分页/聚合，再补经营驾驶舱' },
  { order: 2, practice: '服务端是价格、库存和支付事实源', industryPattern: '报价版本、原子库存租约、签名回调、幂等记账与对账', currentGap: '客户端价格、模拟支付、免费权益和非原子库存仍存在', action: '作为 P0 上线闸门，不以增加页面替代底座修复' },
  { order: 3, practice: '交易凭证不可变', industryPattern: '订单、支付、退款、账本、合同和证据只能冲正/归档，不能物理删除', currentGap: '已完成/已退款订单仍可删除', action: '改为用户隐藏、运营归档、审计留存' },
  { order: 4, practice: '现场履约任务化和证据化', industryPattern: '分配、接单、开始、结构化检查、双签、异常、结算各自有状态和证据', currentGap: '当前方向正确，但移动端可越级完成且证据防篡改不足', action: '强化状态机、必拍清单、私有存储、哈希、水印和 SLA' },
  { order: 5, practice: '最小权限加数据范围', industryPattern: '主体、能力、门店/区域范围、资源归属和状态同时校验', currentGap: '当前 dataScope 多为路由元数据，后端执行不完整', action: '先统一后端授权中间层，再扩展 PC 菜单' },
  { order: 6, practice: '版本化规则和协议', industryPattern: '取消、押金、续租、退款等机器规则与公开文案绑定版本并写入订单快照', currentGap: '规则文案与执行代码分散', action: '建设交易规则中心和可审计发布流程' },
  { order: 7, practice: '安全资产与密钥托管', industryPattern: '私有桶、短时签名 URL、密钥写后不可读、轮换与访问审计', currentGap: '公开 uploads 与配置密钥明文返回', action: 'P0 建安全资产中心和凭证托管' },
  { order: 8, practice: '评价是真实服务反馈', industryPattern: '订单资格、审核/反作弊、商家回复、申诉、低分服务恢复', currentGap: '用户评价直接发布，PC 评价中心缺失', action: 'P1 建评价运营闭环，禁止人工改分和伪自动好评' },
  { order: 9, practice: '订单保存成交时的完整事实', industryPattern: 'Quote 版本、逐日价格、规则命中、权益、押金、协议版本和接受证据形成不可变快照', currentGap: '当前 Order 只有汇总金额和少量费用，无法还原成交依据', action: 'P0 建 Quote + OrderSnapshot，任何端只提交 quoteId 和用户选择' },
  { order: 10, practice: '超时与通知由可靠调度驱动', industryPattern: '截止时间、幂等作业、去重键、重试、失败队列和渠道回执共同决定状态', currentGap: '锁会过期但订单不自动取消，通知可未发送先记 sent', action: 'P0 建取消补偿，P1 建提醒调度与渠道健康' }
]

const assessmentOrder = ['已覆盖', '更优替代', '部分覆盖', '明确缺失', '不应照搬']

const assessmentMeanings = {
  '已覆盖': '当前已有对应管理闭环，主要做风险修复或体验打磨',
  '更优替代': '旧能力由更合理的领域流程承接，不应恢复旧菜单形态',
  '部分覆盖': '核心实体或页面存在，但关键动作、底座或运营闭环不完整',
  '明确缺失': '当前 PC/后端没有可执行的管理闭环',
  '不应照搬': '旧形态本身带来合规、安全或架构倒退，应换目标方案'
}

const productionStatusOrder = ['已闭环', '代码已具备待外部验收', '未闭环', '不适用']

const productionStatusMeanings = {
  '已闭环': '该项能力已形成可执行的基础业务闭环，但仍受全项目 P0 上线闸门约束',
  '代码已具备待外部验收': '内部代码路径基本具备，但真实渠道、生产账号或外部回执尚未验收',
  '未闭环': '存在已确认的业务、资金、安全、权限、证据或运营断点，不能按生产完成理解',
  '不适用': '旧形态不应迁移；需按替代方案的合规或运维边界验收'
}

const counts = featureMatrix.reduce((result, row) => {
  result[row.assessment] = (result[row.assessment] ?? 0) + 1
  return result
}, {})

for (const assessment of Object.keys(counts)) {
  if (!assessmentOrder.includes(assessment)) {
    throw new Error(`Unknown assessment ${assessment}`)
  }
}

const productionCounts = featureMatrix.reduce((result, row) => {
  result[row.productionStatus] = (result[row.productionStatus] ?? 0) + 1
  return result
}, {})

for (const productionStatus of Object.keys(productionCounts)) {
  if (!productionStatusOrder.includes(productionStatus)) {
    throw new Error(`Unknown production status ${productionStatus}`)
  }
}

if (featureMatrix.length !== 64) {
  throw new Error(`Expected 64 legacy features, got ${featureMatrix.length}`)
}

if (legacyGroups.reduce((sum, row) => sum + row.count, 0) !== 64) {
  throw new Error('Legacy navigation group counts do not add up to 64')
}

if (legacyEvidence.pageCount !== 64 || legacyEvidence.uniqueMenuIds !== 64 || legacyEvidence.uniqueRoutes !== 64) {
  throw new Error('Legacy evidence must contain 64 unique pages, ids and routes')
}

if (currentEvidence.rows.length !== 64) {
  throw new Error('Current code evidence must contain 64 rows')
}

const sqlLiteral = (value) => `'${String(value).replaceAll("'", "''")}'`
const sqlValue = (value) => {
  if (value == null) return 'NULL'
  if (typeof value === 'number' && Number.isFinite(value)) return String(value)
  return sqlLiteral(value)
}
const sqlIdentifier = (value) => `"${String(value).replaceAll('"', '""')}"`
const materializeDataset = (tableName, rows, orderField) => {
  const columns = Object.keys(rows[0] ?? {})
  const sql = `WITH ${sqlIdentifier(tableName)} (${columns.map(sqlIdentifier).join(', ')}) AS (
  VALUES ${rows.map((row) => `(${columns.map((column) => sqlValue(row[column])).join(', ')})`).join(',\n         ')}
)
SELECT ${columns.map(sqlIdentifier).join(', ')}
FROM ${sqlIdentifier(tableName)}
ORDER BY ${sqlIdentifier(orderField)};`
  return {
    sql,
    rows: JSON.parse(execFileSync('sqlite3', ['-json', ':memory:', sql], { encoding: 'utf8' }))
  }
}

const legacyGroupsDataset = materializeDataset('legacy_groups', legacyGroups, 'order')
const legacyPageChecksDataset = materializeDataset('legacy_page_checks', legacyPageChecks, 'id')
const currentPcGroupsDataset = materializeDataset('current_pc_groups', currentPcGroups, 'order')
const featureMatrixDataset = materializeDataset('feature_matrix', featureMatrix, 'id')
const pcInternalGapsDataset = materializeDataset('pc_internal_gaps', pcInternalGaps, 'order')
const crossEndGapsDataset = materializeDataset('cross_end_gaps', crossEndGaps, 'order')
const bestPracticesDataset = materializeDataset('best_practices', bestPractices, 'order')

const coverageSql = `WITH feature_matrix(assessment) AS (
  VALUES ${featureMatrix.map((row) => `(${sqlLiteral(row.assessment)})`).join(',\n         ')}
),
summary AS (
  SELECT assessment AS classification, COUNT(*) AS count
  FROM feature_matrix
  GROUP BY assessment
)
SELECT CASE classification
         ${assessmentOrder.map((classification, index) => `WHEN ${sqlLiteral(classification)} THEN ${index + 1}`).join('\n         ')}
       END AS "order",
       classification,
       count,
       ROUND(CAST(count AS REAL) / (SELECT COUNT(*) FROM feature_matrix), 4) AS share,
       CASE classification
         ${assessmentOrder.map((classification) => `WHEN ${sqlLiteral(classification)} THEN ${sqlLiteral(assessmentMeanings[classification])}`).join('\n         ')}
       END AS meaning
FROM summary
ORDER BY "order";`

const coverageSummary = JSON.parse(execFileSync('sqlite3', ['-json', ':memory:', coverageSql], { encoding: 'utf8' }))

const productionSql = `WITH feature_matrix(production_status) AS (
  VALUES ${featureMatrix.map((row) => `(${sqlLiteral(row.productionStatus)})`).join(',\n         ')}
),
summary AS (
  SELECT production_status, COUNT(*) AS count
  FROM feature_matrix
  GROUP BY production_status
)
SELECT CASE production_status
         ${productionStatusOrder.map((status, index) => `WHEN ${sqlLiteral(status)} THEN ${index + 1}`).join('\n         ')}
       END AS "order",
       production_status AS status,
       count,
       ROUND(CAST(count AS REAL) / (SELECT COUNT(*) FROM feature_matrix), 4) AS share,
       CASE production_status
         ${productionStatusOrder.map((status) => `WHEN ${sqlLiteral(status)} THEN ${sqlLiteral(productionStatusMeanings[status])}`).join('\n         ')}
       END AS meaning
FROM summary
ORDER BY "order";`

const productionSummary = JSON.parse(execFileSync('sqlite3', ['-json', ':memory:', productionSql], { encoding: 'utf8' }))

const datasetSource = (id, label, dataset, tableName, description, path) => ({
  id,
  label,
  path,
  query: {
    engine: 'sqlite',
    language: 'sql',
    description,
    sql: dataset.sql,
    tables_used: [`inline_values.${tableName}`],
    filters: ['as_of=2026-07-13']
  }
})

const sources = [
  { id: 'legacy_live', label: '旧版 PC 管理端登录态实测', path: 'https://zuche.daodaorv.com/hy_carrental/admin/index' },
  { id: 'legacy_page_evidence', label: '旧版 PC 64 页只读 DOM 核验记录', path: 'docs/report-sources/legacy-pc-64-page-readonly-evidence.json' },
  { id: 'current_code_evidence', label: '当前四端 64 行源码交叉核对记录', path: 'docs/report-sources/current-four-end-code-evidence.json' },
  { id: 'current_pc_navigation', label: '当前 PC 菜单定义', path: 'admin-console/src/layouts/app-shell-navigation.ts' },
  { id: 'current_pc_routes', label: '当前 PC 路由定义', path: 'admin-console/src/router/routes.ts' },
  { id: 'mini_routes', label: '当前用户小程序页面定义', path: 'miniprogram/pages.json' },
  { id: 'mobile_routes', label: '当前移动管理端页面定义', path: 'mobile-admin/pages.json' },
  { id: 'backend_routes', label: '统一后端路由注册', path: 'backend/src/app.ts' },
  { id: 'prior_four_end_audit', label: '四端业务深度审计与优化设计提案', path: 'docs/2026-07-13-四端业务深度审计与优化设计提案.md' },
  { id: 'industry_reference_01', label: 'OWASP Authorization Cheat Sheet', path: 'https://cheatsheetseries.owasp.org/cheatsheets/Authorization_Cheat_Sheet.html' },
  { id: 'industry_reference_02', label: 'OWASP Secrets Management Cheat Sheet', path: 'https://cheatsheetseries.owasp.org/cheatsheets/Secrets_Management_Cheat_Sheet.html' },
  { id: 'industry_reference_03', label: 'OWASP File Upload Cheat Sheet', path: 'https://cheatsheetseries.owasp.org/cheatsheets/File_Upload_Cheat_Sheet.html' },
  { id: 'industry_reference_04', label: 'NIST SP 800-63B-4', path: 'https://pages.nist.gov/800-63-4/sp800-63b.html' },
  { id: 'industry_reference_05', label: 'Stripe Webhook 官方文档', path: 'https://docs.stripe.com/webhooks' },
  { id: 'industry_reference_06', label: 'PostgreSQL Range Types 官方文档', path: 'https://www.postgresql.org/docs/current/rangetypes.html' },
  { id: 'industry_reference_07', label: 'GB/T 29911-2025 汽车租赁服务规范', path: 'https://openstd.samr.gov.cn/bzgk/std/newGbInfo?hcno=6701330D46004C5D28E305A509A92821' },
  { id: 'industry_reference_08', label: '中华人民共和国电子签名法', path: 'https://www.miit.gov.cn/zwgk/zcwj/flfg/art/2022/art_4ed0e4a46946479c90a9e0f2c76a11ef.html' },
  { id: 'industry_reference_09', label: '网络数据安全管理条例', path: 'https://www.gov.cn/zhengce/zhengceku/202409/content_6977767.htm' },
  { id: 'industry_reference_10', label: 'Outdoorsy Digital Key Exchange', path: 'https://support.outdoorsy.com/hc/en-us/articles/43260235706907-The-Digital-Key-Exchange-Walkthrough-for-Hosts' },
  { id: 'industry_reference_11', label: 'Rental Car Manager Availability Engine', path: 'https://www.rentalcarmanager.com/features/availability-engine/' },
  { id: 'industry_reference_12', label: 'Booqable Advanced Pricing Rulesets', path: 'https://help.booqable.com/en/articles/3701999-how-to-create-advanced-pricing-rulesets' },
  { id: 'industry_reference_13', label: 'Stripe Payment Intents', path: 'https://docs.stripe.com/payments/payment-intents' },
  { id: 'industry_reference_14', label: 'Stripe Idempotent Requests', path: 'https://docs.stripe.com/api/idempotent_requests' },
  { id: 'industry_reference_15', label: 'Stripe Payout Reconciliation', path: 'https://docs.stripe.com/reports/payout-reconciliation' },
  { id: 'industry_reference_16', label: 'Outdoorsy Key-exchange Photos', path: 'https://support.outdoorsy.com/hc/en-us/articles/37617046610331-What-photos-do-I-need-to-take-during-a-key-exchange' },
  { id: 'industry_reference_17', label: 'OWASP Logging Cheat Sheet', path: 'https://cheatsheetseries.owasp.org/cheatsheets/Logging_Cheat_Sheet.html' },
  { id: 'industry_reference_18', label: '中华人民共和国个人信息保护法', path: 'http://www.npc.gov.cn/npc/c2/c30834/202108/t20210820_313088.html' },
  datasetSource('legacy_groups_dataset', '旧版 PC 菜单结构化清单', legacyGroupsDataset, 'legacy_groups', '将登录态提取的旧版 13 组、64 个叶子页面整理为可核验表格。', 'docs/report-sources/legacy-pc-64-page-readonly-evidence.json'),
  datasetSource('legacy_page_checks_dataset', '旧版 PC 64 页逐页核验清单', legacyPageChecksDataset, 'legacy_page_checks', '逐页列出旧版路由、菜单 ID 与只读核验到的字段、表头、页签和动作。', 'docs/report-sources/legacy-pc-64-page-readonly-evidence.json'),
  datasetSource('current_pc_groups_dataset', '当前 PC 功能版图清单', currentPcGroupsDataset, 'current_pc_groups', '根据当前 PC 菜单和路由源码整理 12 个业务组及主要能力。', 'admin-console/src/layouts/app-shell-navigation.ts'),
  datasetSource('feature_matrix_dataset', '旧版 64 项功能迁移矩阵', featureMatrixDataset, 'feature_matrix', '将旧版逐页证据与当前四端逐行源码证据合并后进行迁移判断。', 'docs/report-sources/current-four-end-code-evidence.json'),
  datasetSource('pc_internal_gaps_dataset', '当前 PC 内部缺口清单', pcInternalGapsDataset, 'pc_internal_gaps', '根据当前 PC 与后端源码审计整理规模化运营、权限、密钥、快照和 CRUD 缺口。', 'docs/report-sources/current-four-end-code-evidence.json'),
  datasetSource('cross_end_gaps_dataset', '四端跨端缺口清单', crossEndGapsDataset, 'cross_end_gaps', '按业务域整理 PC、小程序、移动管理端和统一后端的连接缺口。', 'docs/2026-07-13-四端业务深度审计与优化设计提案.md'),
  datasetSource('best_practices_dataset', '行业最佳实践对照清单', bestPracticesDataset, 'best_practices', '根据报告列出的官方法规、安全、支付、数据库和租赁流程资料整理目标模式。', 'docs/2026-07-13-四端业务深度审计与优化设计提案.md'),
  {
    id: 'derived_matrix',
    label: '本次 64 项跨端映射审计数据',
    path: 'docs/report-sources/current-four-end-code-evidence.json',
    query: {
      engine: 'sqlite',
      language: 'sql',
      description: '将 64 行人工复核的功能映射按迁移判断聚合，并计算各类占比。',
      sql: coverageSql,
      tables_used: ['snapshot.datasets.featureMatrix'],
      filters: ['as_of=2026-07-13', 'legacy_leaf_pages=64'],
      metric_definitions: {
        count: '同一 assessment 分类下的功能行数',
        share: '分类功能行数除以 64 个旧版叶子功能'
      }
    }
  },
  {
    id: 'derived_production',
    label: '本次 64 项生产闭环审计数据',
    path: 'docs/report-sources/current-four-end-code-evidence.json',
    query: {
      engine: 'sqlite',
      language: 'sql',
      description: '将 64 行迁移矩阵按生产闭环状态聚合，单独呈现上线可信度，避免把迁移承接误读为生产完成。',
      sql: productionSql,
      tables_used: ['snapshot.datasets.featureMatrix'],
      filters: ['as_of=2026-07-13', 'legacy_leaf_pages=64'],
      metric_definitions: {
        count: '同一 productionStatus 下的功能行数',
        share: '闭环状态功能行数除以 64 个旧版叶子功能'
      }
    }
  }
]

const title = '旧版 PC 管理端全量盘点与四端缺口报告'
const countOf = (assessment) => counts[assessment] ?? 0
const shareOf = (assessment) => Number(((countOf(assessment) / featureMatrix.length) * 100).toFixed(1))
const coveredOrReplaced = countOf('已覆盖') + countOf('更优替代')
const coveredOrReplacedShare = Number(((coveredOrReplaced / featureMatrix.length) * 100).toFixed(1))
const countSummary = assessmentOrder.map((assessment) => `${assessment} ${countOf(assessment)} 项`).join('、')
const productionCountOf = (status) => productionCounts[status] ?? 0
const productionCountSummary = productionStatusOrder.map((status) => `${status} ${productionCountOf(status)} 项`).join('、')

const artifact = {
  surface: 'report',
  manifest: {
    version: 1,
    surface: 'report',
    title,
    description: '基于旧版 PC 管理端登录态实测和当前四端源码，对 64 个旧功能逐项判断承接、缺失、风险与迁移优先级。',
    generatedAt,
    charts: [
      {
        id: 'coverage_distribution',
        title: '轴一：旧版 64 项能力的迁移承接分类',
        subtitle: '按旧版叶子菜单逐项判断；“部分覆盖”中包含需要先处理的 P0 底座风险。',
        type: 'bar',
        dataset: 'coverageSummary',
        sourceId: 'derived_matrix',
        encodings: {
          x: { field: 'classification', type: 'ordinal', label: '迁移判断' },
          y: { field: 'count', type: 'quantitative', label: '功能项数', format: 'number' }
        },
        options: { orientation: 'horizontal' },
        xAxisTitle: '功能项数',
        valueFormat: 'number',
        layout: 'full'
      },
      {
        id: 'production_distribution',
        title: '轴二：当前 64 项能力的生产闭环状态',
        subtitle: '迁移形态合理不代表可上线；资金、库存、权限、证据和外部渠道按生产门槛单独判断。',
        type: 'bar',
        dataset: 'productionSummary',
        sourceId: 'derived_production',
        encodings: {
          x: { field: 'status', type: 'ordinal', label: '生产闭环状态' },
          y: { field: 'count', type: 'quantitative', label: '功能项数', format: 'number' }
        },
        options: { orientation: 'horizontal' },
        xAxisTitle: '功能项数',
        valueFormat: 'number',
        layout: 'full'
      }
    ],
    tables: [
      {
        id: 'legacy_groups',
        title: '旧版 PC 菜单全量清单',
        subtitle: '13 个业务分组、64 个叶子页面；顺序按旧版左侧导航。',
        dataset: 'legacyGroups',
        sourceId: 'legacy_groups_dataset',
        defaultSort: { field: 'order', direction: 'asc' },
        density: 'spacious',
        columns: [
          { field: 'order', label: '#', type: 'number' },
          { field: 'group', label: '旧版分组', type: 'text' },
          { field: 'count', label: '页面数', type: 'number' },
          { field: 'pages', label: '全部叶子页面', type: 'text' }
        ]
      },
      {
        id: 'legacy_page_checks',
        title: '旧版 PC 64 页逐页只读核验',
        subtitle: '每个菜单 ID 与路由均唯一；字段、表头、页签和可见动作来自登录态页面 DOM。',
        dataset: 'legacyPageChecks',
        sourceId: 'legacy_page_checks_dataset',
        defaultSort: { field: 'id', direction: 'asc' },
        density: 'dense',
        layout: 'full',
        columns: [
          { field: 'id', label: '#', type: 'number' },
          { field: 'group', label: '分组', type: 'text' },
          { field: 'page', label: '页面', type: 'text' },
          { field: 'legacyMenuId', label: '菜单 ID', type: 'text' },
          { field: 'route', label: '实测路由', type: 'text' },
          { field: 'verified', label: '只读核验到的字段与动作', type: 'text' }
        ]
      },
      {
        id: 'current_pc_groups',
        title: '当前 PC 管理端功能版图',
        subtitle: '当前导航共 12 组、37 个菜单页；另有订单详情，共 38 个登录后路由。',
        dataset: 'currentPcGroups',
        sourceId: 'current_pc_groups_dataset',
        defaultSort: { field: 'order', direction: 'asc' },
        density: 'spacious',
        columns: [
          { field: 'order', label: '#', type: 'number' },
          { field: 'group', label: '当前分组', type: 'text' },
          { field: 'pages', label: '菜单页', type: 'number' },
          { field: 'entries', label: '页面', type: 'text' },
          { field: 'capabilities', label: '主要能力', type: 'text' }
        ]
      },
      {
        id: 'feature_matrix',
        title: '旧版 64 项功能迁移与生产闭环双轴矩阵',
        subtitle: '迁移承接回答旧能力如何处理；生产闭环回答当前实现是否达到可上线门槛，两者不能互相替代。',
        dataset: 'featureMatrix',
        sourceId: 'feature_matrix_dataset',
        defaultSort: { field: 'id', direction: 'asc' },
        density: 'dense',
        layout: 'full',
        columns: [
          { field: 'id', label: '#', type: 'number' },
          { field: 'group', label: '旧版分组', type: 'text' },
          { field: 'legacy', label: '旧功能', type: 'text' },
          { field: 'legacyEvidence', label: '旧端实测证据', type: 'text' },
          { field: 'current', label: '当前承接', type: 'text' },
          { field: 'currentEvidence', label: '当前代码证据', type: 'text' },
          { field: 'assessment', label: '迁移承接', type: 'text' },
          { field: 'productionStatus', label: '生产闭环', type: 'text' },
          { field: 'priority', label: '优先级', type: 'text' },
          { field: 'decision', label: '业务判断与建议', type: 'text' },
          { field: 'acceptanceGate', label: '生产验收门槛', type: 'text' }
        ]
      },
      {
        id: 'pc_internal_gaps',
        title: '当前 PC 自身的功能与可用性缺口',
        subtitle: '这些问题不一定能从旧版菜单看出来，但会直接影响当前后台是否可运营。',
        dataset: 'pcInternalGaps',
        sourceId: 'pc_internal_gaps_dataset',
        defaultSort: { field: 'order', direction: 'asc' },
        density: 'spacious',
        layout: 'full',
        columns: [
          { field: 'order', label: '#', type: 'number' },
          { field: 'area', label: '模块', type: 'text' },
          { field: 'observed', label: '已确认现状', type: 'text' },
          { field: 'impact', label: '业务影响', type: 'text' },
          { field: 'priority', label: '优先级', type: 'text' }
        ]
      },
      {
        id: 'cross_end_gaps',
        title: 'PC、小程序、移动管理端的跨端缺口',
        subtitle: '按业务域核对发起、编排、现场执行与统一事实源是否真正闭环。',
        dataset: 'crossEndGaps',
        sourceId: 'cross_end_gaps_dataset',
        defaultSort: { field: 'order', direction: 'asc' },
        density: 'spacious',
        layout: 'full',
        columns: [
          { field: 'order', label: '#', type: 'number' },
          { field: 'domain', label: '业务域', type: 'text' },
          { field: 'pc', label: 'PC 管理端', type: 'text' },
          { field: 'mini', label: '用户小程序', type: 'text' },
          { field: 'mobile', label: '移动管理端', type: 'text' },
          { field: 'priority', label: '优先级', type: 'text' }
        ]
      },
      {
        id: 'best_practices',
        title: '行业最佳实践对照',
        subtitle: '重点比较租车交易、运营后台、现场履约、资金与权限的通用成熟模式。',
        dataset: 'bestPractices',
        sourceId: 'best_practices_dataset',
        defaultSort: { field: 'order', direction: 'asc' },
        density: 'spacious',
        layout: 'full',
        columns: [
          { field: 'order', label: '#', type: 'number' },
          { field: 'practice', label: '最佳实践', type: 'text' },
          { field: 'industryPattern', label: '成熟模式', type: 'text' },
          { field: 'currentGap', label: '当前差距', type: 'text' },
          { field: 'action', label: '叨叨房车建议', type: 'text' }
        ]
      }
    ],
    sources,
    blocks: [
      { id: 'title', type: 'markdown', body: `# ${title}` },
      {
        id: 'executive_summary',
        type: 'markdown',
        body: `## Executive Summary（执行摘要）\n\n- **不建议按旧版 64 个菜单一比一复刻。** 当前 PC 已有 12 个业务组、37 个菜单页和 38 个登录后路由，订单、履约、售后、车辆、财务、托管等领域总体更完整。\n- **旧版已完成 64/64 页面级只读核验。** 64 个菜单 ID 和 64 个路由均唯一，未出现登录跳转、路由错位或空白页；旧端隐藏能力已纳入判断。\n- **迁移承接为：${countSummary}。** 这只回答旧能力如何处理，不代表当前实现已经可上线。\n- **生产闭环为：${productionCountSummary}。** 页面存在、接了 API 或迁移形态合理，都不能替代真实支付、通知、合同、身份识别、安全存储、并发与权限验收。\n- **PC 的核心补齐项是运营闭环和共享底座。** P1 应补评价中心、订单高级检索/导出、统一总账、经营驾驶舱、客户分群、品牌—车系—车型、组织数据范围、帮助 CRUD 和渠道中心。\n- **上线前先处理跨端 P0。** 统一 Quote/订单快照、真实支付与对账、原子库存、每请求授权、密钥写后不可读、交易不可物理删除、私有证件/履约证据和协议接受事实，优先级高于继续补菜单。`
      },
      {
        id: 'decision_frame',
        type: 'markdown',
        body: '## 这次比较回答的不是“菜单是否一样”，而是“业务能力是否闭环”\n\n本报告以旧版 PC 的每个叶子菜单为一个比较单元，并同时检查四个维度：旧版真实功能、当前 PC 承接位置、小程序与移动管理端的上下游连接、是否符合当前安全和行业实践。\n\n“部分覆盖”表示实体或页面存在，但关键动作、共享底座或运营闭环不完整；“更优替代”表示业务需求仍被满足，只是被合并到更合理的订单状态机、履约任务、资金审核或内容版本流程中。'
      },
      {
        id: 'legacy_inventory_heading',
        type: 'markdown',
        body: '## 旧版 PC 的完整功能面是 13 组、64 个叶子页面\n\n旧版不是单纯的租车订单后台，还同时承载评价、财务、车辆时间、分销、客户、车型、门店/应用、FAQ、组织权限和系统配置。下面清单来自登录态导航的完整提取。'
      },
      { id: 'legacy_inventory_table', type: 'table', tableId: 'legacy_groups', layout: 'full' },
      {
        id: 'deep_check_heading',
        type: 'markdown',
        body: '## 64 页全部打开核验，旧端隐藏能力不再依赖菜单语义猜测\n\n逐页只读 DOM 核验确认了车辆批量调价/复制/分类/分组、独立日期价、周末节假日价、多日优惠、城市与异地还车、接送范围与费用、会员自动升级、三级分销与提现、海报元素、微信/支付宝免押、OCR/证件/人脸/活体、多页协议、七牛/OSS/COS、短信与小程序模板、云车库同步、系统日志和缓存运维。\n\n核验只读取可见字段、表头、页签和动作名称，没有提交新增、审核、付款、退款、删除、保存或清缓存；未打开会回显旧密钥值的输入内容。'
      },
      { id: 'deep_check_table', type: 'table', tableId: 'legacy_page_checks', layout: 'full' },
      {
        id: 'current_pc_heading',
        type: 'markdown',
        body: '## 当前 PC 已覆盖更宽的业务域，但“接了 API”不能等同生产闭环\n\n当前正式路由都有后端接口承接，没有活跃的纯占位页；它新增了履约任务、理赔/供应商结算、托管、众筹、营地、旅游、企业、社区、协议版本和审计等能力，领域拆分方向总体正确。\n\n但真实支付、短信/订阅消息、电子签约、OCR/人脸/活体、对象存储和部分保险/救援能力未完成生产账号与回调验收；报告统一标为“接口或配置外壳存在，生产能力未验收”。'
      },
      { id: 'current_pc_table', type: 'table', tableId: 'current_pc_groups', layout: 'full' },
      {
        id: 'coverage_heading',
        type: 'markdown',
        body: `## 轴一：${coveredOrReplaced} 项已完整承接或被更优流程替代，${countOf('部分覆盖')} 项仍是部分覆盖\n\n已覆盖与更优替代合计 ${coveredOrReplaced} 项，占 ${coveredOrReplacedShare}%；部分覆盖 ${countOf('部分覆盖')} 项，占 ${shareOf('部分覆盖')}%；明确缺失 ${countOf('明确缺失')} 项，占 ${shareOf('明确缺失')}%；不应照搬 ${countOf('不应照搬')} 项，占 ${shareOf('不应照搬')}%。\n\n这条轴只衡量旧能力的迁移承接。部分覆盖里包含报价、支付、权限、密钥、证据、协议和通知等 P0，风险不能按菜单数量排序。`
      },
      { id: 'coverage_chart', type: 'chart', chartId: 'coverage_distribution', layout: 'full' },
      {
        id: 'production_heading',
        type: 'markdown',
        body: `## 轴二：生产闭环必须单独判断，不能把迁移“绿色”当成上线“绿色”\n\n生产状态为：${productionCountSummary}。例如统一订单状态页、财务统计、邀请奖励和审计日志在迁移设计上可以优于旧版，但真实支付、原子库存、不可变交易、资金冲正、门店数据范围或防篡改审计未闭环时，仍必须标为未闭环或待外部验收。\n\n“已闭环”只表示该项能力内部已形成基础闭环，不代表全项目已经可上线；身份、权限、资金、证据和第三方 readiness 等全局 P0 闸门仍对所有功能生效。决策重点应从“补齐 64 个入口”转向“补齐高风险共享底座和关键运营闭环”。`
      },
      { id: 'production_chart', type: 'chart', chartId: 'production_distribution', layout: 'full' },
      {
        id: 'matrix_heading',
        type: 'markdown',
        body: '## 64 项逐项双轴判断，每一行都绑定双侧证据和生产验收门槛\n\n“旧端实测证据”来自对应路由的字段、表头、页签和可见动作；“当前代码证据”列出四端的承接事实和文件。“迁移承接”决定旧能力如何处理，“生产闭环”与“生产验收门槛”决定当前实现是否可上线。'
      },
      { id: 'matrix_table', type: 'table', tableId: 'feature_matrix', layout: 'full' },
      {
        id: 'pc_gap_heading',
        type: 'markdown',
        body: '## 当前 PC 最大问题是“看似有页面，规模化后不能可靠运营”\n\n旧版对照只能发现显性菜单差距，源码核查还发现分页、数据范围、权限映射、密钥和 CRUD 生命周期等问题。它们会让已有页面在真实数据量和分角色运营时失真、报错或越权，应与功能补齐同时进入 backlog。'
      },
      { id: 'pc_gap_table', type: 'table', tableId: 'pc_internal_gaps', layout: 'full' },
      {
        id: 'cross_end_heading',
        type: 'markdown',
        body: '## 四端连接方向正确，但资金、库存、证据和权限尚未形成可信闭环\n\n合理的职责应保持不变：小程序发起用户意图，PC 做审核、调度和例外处理，移动管理端只执行分配给自己的现场任务，后端负责价格、状态机、资金、库存、权限和审计。当前缺口主要发生在这些边界处，而不是端内是否拥有同名页面。'
      },
      { id: 'cross_end_table', type: 'table', tableId: 'cross_end_gaps', layout: 'full' },
      {
        id: 'best_practice_heading',
        type: 'markdown',
        body: '## 行业最佳实践支持“统一控制塔 + 任务化履约 + 不可变交易证据”\n\n成熟租车和房车平台通常把价格、库存、支付和规则收口到服务端，把取还车做成有人员、节点和证据的任务，把退款、押金和赔付落到可对账账本，并把客户规则在下单前版本化展示。当前新系统在领域拆分上已经接近这个方向，但底座执行仍未完成。'
      },
      { id: 'best_practice_table', type: 'table', tableId: 'best_practices', layout: 'full' },
      {
        id: 'recommended_next_steps',
        type: 'markdown',
        body: '## 推荐实施顺序\n\n### P0：先达到“不会错账、越权、超卖、丢证据”\n\n1. 修复验证码/第三方登录/绑定手机，统一会话撤销和账号状态实时校验。\n2. 停止免费充值、免费会员、免费众筹和模拟成功；接真实支付、回调验签、查单、退款、幂等和对账。\n3. 建服务端 Quote 与不可变 OrderSnapshot：逐日价格、规则命中、长租优惠、异地还车、会员权益、押金、付款截止和协议接受都入快照。\n4. 建原子库存区间约束；超时取消必须幂等释放库存、返券、退款并关闭任务。\n5. 统一 ActorContext + authorizeAction + scopeWhere + authorizeTarget；默认拒绝，每请求校验，移动端严格 assigneeId=self。\n6. 密钥采用写后不可读协议：缺失/空串 KEEP、非空 REPLACE、clearSensitiveFields 显式 CLEAR；响应永不回旧密钥。\n7. 禁止订单、支付、退款、履约、合同和证据物理删除；改为用户隐藏、运营归档和追加式冲正。\n8. 私有化证件与履约资产，加入用途、归属、保留期、魔数/病毒、哈希、短签名 URL 和访问审计。\n9. 修复特惠租车 100/50 分页契约并为所有运营列表补服务端分页与全量统计。\n\n### P1：补齐 PC 的核心运营能力\n\n1. 订单高级搜索、保存筛选、批量导出、打印和全量状态聚合。\n2. 评价审核/回复/申诉/差评预警/车辆与门店评分分析。\n3. 全业务资金总账、凭证关联、应收应付、渠道回执和对账差错中心。\n4. 经营驾驶舱，同时保留现有履约待办工作台。\n5. 客户分群、账户级证件风控、品牌—车系—车型主数据。\n6. 组织树、岗位模板、结构化角色权限和数据范围编辑。\n7. 帮助文章/分类完整 CRUD、统一渠道中心、门店服务目录。\n8. 日期价格日历、会员自动升级、真实信用免押、提醒调度、可靠电子签约和 OCR/人脸人工复核台。\n9. 补优惠券、会员、营地、旅游、众筹提现和订单金额调整的 PC 操作闭环。\n\n### P2：有真实运营需求再做\n\n仓库库位、持久化车辆资源池、单层推广员等级、全局深链中心、复杂岗位排班和角色复制。不要为了追平旧版菜单数恢复重复状态页、多级分销、公共附件库、人工改分、可删流水或手工清缓存。'
      },
      {
        id: 'further_questions',
        type: 'markdown',
        body: '## Further Questions（下一步需要业务确认）\n\n- 是否确认采用方案 A：先关闭认证、资金、越权、物理删除和公开资产风险，再按共享领域逐层重构？\n- 跨店订单是否采用这条规则：取车店和还车店都可查看；取车前写操作归取车店；还车阶段写操作归还车店；平台管理员可查看全部？\n- 是否存在真实的仓库库位、备用车组和长租资源池运营？若没有，车辆分组/仓库页面不应进入近期范围。\n- 是否确实需要推广员等级与现金佣金？若需要，应先确认单层模式、结算依据、税务和合规边界。\n- 未来组织规模是“总部—城市—门店—班组”还是更简单？这决定部门、岗位、数据范围和审批继承模型。\n- 旧系统的订单、评价、财务、客户和附件需要迁移到什么保留期与证据标准？\n- P0 上线闸门的负责人、验收数据和生产第三方账号何时具备？没有真实渠道证据时不能把支付、通知、合同、免押、身份识别或存储标为完成。'
      },
      {
        id: 'caveats',
        type: 'markdown',
        body: '## Caveats and Assumptions（证据边界）\n\n- 旧版 64 个叶子菜单已全部提取并完成登录态逐页只读核验：64 个唯一菜单 ID、64 个唯一路由、0 个登录跳转、0 个路由错位、0 个空白页。\n- 逐页证据覆盖主页面可见字段、表头、页签和动作名称；为避免生产写入，没有提交新增、保存、审核、付款、退款、删除或清缓存，也没有打开真实密钥值。未声称执行了所有写流程或隐藏弹窗。\n- 当前端结论以 2026 年 7 月 13 日仓库实现为准：PC 12 组/37 菜单页/38 登录后路由，小程序 79 个注册页面，移动管理端 5 个页面。页面数量只用于范围核对，不作为质量分数。\n- 行业对照使用报告来源清单中的官方法规、OWASP/NIST、支付、PostgreSQL 和租赁平台公开资料；它们用于定义目标边界，不代表第三方已经接入。\n- 本报告没有连接真实支付、短信、订阅消息、电子合同、OCR/人脸/活体、保险、道路救援或生产对象存储，因此相关能力只能判为未完成或待生产验收。'
      }
    ]
  },
  snapshot: {
    version: 1,
    generatedAt,
    status: 'ready',
    datasets: {
      legacyGroups: legacyGroupsDataset.rows,
      legacyPageChecks: legacyPageChecksDataset.rows,
      currentPcGroups: currentPcGroupsDataset.rows,
      coverageSummary,
      productionSummary,
      featureMatrix: featureMatrixDataset.rows,
      pcInternalGaps: pcInternalGapsDataset.rows,
      crossEndGaps: crossEndGapsDataset.rows,
      bestPractices: bestPracticesDataset.rows
    }
  },
  sources
}

writeFileSync(artifactPath, `${JSON.stringify(artifact, null, 2)}\n`, 'utf8')
console.log(artifactPath)
