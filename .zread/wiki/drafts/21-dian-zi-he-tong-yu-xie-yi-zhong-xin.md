本页是当前目录中“核心业务域”的[电子合同与协议中心](21-dian-zi-he-tong-yu-xie-yi-zhong-xin)。它覆盖一条从模板登记、冻结合同版本、君子签沙箱发起、回调与轮询同步、保全归档到端侧读取的完整链路，但不替代订单支付、车辆交接、过户登记或售后验收。面向高级开发者，本页重点说明状态机、幂等边界、权限边界和真实签署前的验收缺口。

Sources: [contract-templates.ts](backend/src/services/contract-templates.ts#L1-L12), [schema.prisma](backend/prisma/schema.prisma#L4133-L4166), [electronic-contracts.ts](backend/src/routes/electronic-contracts.ts#L29-L121)

## 领域边界与核心模型

合同中心刻意拆成两层：**模板登记源**与**签署实例**。模板登记源不是独立数据库表，而是 `SystemConfig` 中 `category='contract_templates'` 的 JSON，由 `readPdfTemplates/mutatePdfTemplates` 统一读写；`contractTemplates` 常量数组则定义业务模板 ID、标题、业务类型和必填字段。签署实例落在 `ElectronicContract`，保存的不是可编辑正文，而是已冻结的 PDF 模板参数、签署人 JSON、内容哈希和供应商发起后的 `applyNo`。这样“模板资产”和“某笔业务的实际签署记录”可以独立演进，但签署记录又通过 `templateId/version` 回溯到当时的模板版本。

```mermaid
flowchart LR
  A[业务事实<br/>订单/托管/销售/寄售] --> B[contractTemplates<br/>业务模板定义]
  C[SystemConfig<br/>contract_templates] --> D[ElectronicContract<br/>冻结签署实例]
  B --> D
  D --> E[君子签沙箱]
  E --> F[回调 eventKey 去重]
  E --> G[30s 轮询 worker]
  F --> H[preserved 保全]
  G --> H
  H --> I[私有 OSS 归档<br/>PDF + 证据包]
  I --> J[用户/管理员受控读取]
```

Sources: [contract-template-registry.ts](backend/src/services/contract-template-registry.ts#L13-L26), [contract-templates.ts](backend/src/services/contract-templates.ts#L1-L12), [schema.prisma](backend/prisma/schema.prisma#L4133-L4166)

`ElectronicContract` 的 `businessType/businessId/accountId/storeId` 在创建时由后端解析并冻结，`contentHash` 保证同一版本正文不可静默改变，`@@unique([businessType, businessId, templateId, version])` 保证“同一业务 + 同一模板 + 同一内容版本”只有一条记录。状态字段为字符串，但实际状态语义是：`draft` 待发起、`sending` 发起中、`uncertain` 发起待核实、`pending` 待签署、`signed` 已签待保全、`preserved` 已保全、`refused` 已拒签、`voided` 已作废。归档状态另有 `pending/failed/archived`，不能把“供应商已签”直接等同于“最终保全件已落库”。

Sources: [schema.prisma](backend/prisma/schema.prisma#L4133-L4166), [miniprogram/pages/contracts/index.vue](miniprogram/pages/contracts/index.vue#L20-L22), [electronic-contract-service.ts](backend/src/services/electronic-contract-service.ts#L39-L43)

## 模板登记与发布

模板定义当前只支持 **PDF 格式**，动态文本模板被明确排除。登记的业务模板覆盖五类双方电子签合同，以及两类只读协议：用户协议和隐私政策。电子签合同发布时必须绑定君子签 PDF 模板编号；只读协议只需要发布 PDF，不进入发起签署流程。

| 模板 ID | businessType | 用途 | 必填业务字段 |
|---|---|---|---|
| `rental-pdf-v1` | `rental` | 房车租赁合同 | orderNo、tenantName、tenantIdentity、vehiclePlateNumber、rentalPeriod |
| `hosting-pdf-v1` | `hosting` | 房车托管协议 | businessId、ownerName、vehicleIdentification |
| `new-vehicle-sale-pdf-v1` | `new_vehicle_sale` | 新车买卖合同 | businessId、buyerName、vehicleIdentification |
| `used-vehicle-sale-pdf-v1` | `used_vehicle_sale` | 二手房车买卖合同 | businessId、buyerName、vehicleIdentification |
| `consignment-pdf-v1` | `consignment` | 二手房车委托寄售协议 | businessId、ownerName、vehicleIdentification |
| `user-agreement-pdf-v1` | `user_agreement` | 用户协议阅读 PDF | version |
| `privacy-policy-pdf-v1` | `privacy_policy` | 隐私政策阅读 PDF | version |

Sources: [contract-templates.ts](backend/src/services/contract-templates.ts#L1-L12), [contract-template-registry.ts](backend/src/services/contract-template-registry.ts#L5-L12)

模板生命周期是“上传草稿 → 人工确认发布 → 后续只读下载”。上传只接受 `application/pdf` 且文件头为 `%PDF-`，单文件不超过 15MB，同一 `templateId + version` 不可覆盖；文件进入私有 OSS 的 `contracts/template-{id}-{version}/template` 路径，同时写入 `FileAsset` 与 `FileAssetReference`。发布会重算 PDF 哈希、要求 `confirmed=true`，并要求电子签业务填写 `providerTemplateNo`；已发布版本不能改绑供应商模板。模板管理强制 `system.settings.manage` 且数据范围为 `platform`，门店管理员无权维护模板。

| 阶段 | 接口 | 关键约束 |
|---|---|---|
| 上传 | `POST /api/admin/v1/system/contract-templates/upload?id=...&version=...` | PDF 头、15MB、版本不可重复、OSS 可用 |
| 发布 | `POST /api/admin/v1/system/contract-templates/publish` | confirmed、fileHash 重算、电子签模板编号 |
| 读取 | `GET /api/admin/v1/system/contract-templates/file?id=...&version=...` | 私有 OSS、目录校验、fileHash 校验 |

Sources: [contract-template-management.ts](backend/src/routes/contract-template-management.ts#L15-L77), [contract-template-registry.ts](backend/src/services/contract-template-registry.ts#L9-L27)

这里需要特别说明：代码只校验 PDF 二进制与版本，不解析 PDF 表单域、签署位置或正文语义。`confirmed` 只是人工确认位，最终能否正确签署仍取决于君子签侧维护的相同 PDF 模板和签署位置。

Sources: [docs/contracts/君子签合同准备包.md](docs/contracts/君子签合同准备包.md#L101-L114)

## 合同创建：业务事实冻结

创建接口 `POST /api/admin/v1/electronic-contracts` 是合同中心业务耦合最重的一步。它不把前端提交的 `fields` 当成最终业务事实，而是按 `businessType` 从订单、托管绑定、销售订单或寄售委托重新读取权威数据，再把当事人身份、模板参数和签署人一起冻结。这样合同创建既不是任意文本生成，也不是模板下载后的客户端拼接。

```mermaid
flowchart TD
  S[POST electronic-contracts] --> T{模板存在且<br/>businessType 匹配?}
  T -- 否 --> E1[400 模板与业务不匹配]
  T -- 是 --> P{模板已发布且<br/>绑定 providerTemplateNo?}
  P -- 否 --> E2[409 请先发布 PDF 模板]
  P -- 是 --> B[按 businessType 解析业务事实]
  B --> V{个人/企业签署角色<br/>与业务本人一致?}
  V -- 否 --> E3[400 签署人须与业务本人一致]
  V -- 是 --> F[构造 PDF 参数 + contentHash]
  F --> U{同业务+模板+版本已存在?}
  U -- 哈希一致 --> R[返回既有冻结记录]
  U -- 哈希不同 --> E4[409 修改内容须新建版本]
  U -- 不存在 --> C[事务创建 ElectronicContract]
```

Sources: [electronic-contracts.ts](backend/src/routes/electronic-contracts.ts#L40-L121), [electronic-contracts.ts](backend/src/routes/electronic-contracts.ts#L11-L16)

各业务类型的冻结来源和前置条件如下表。`rental` 会校验签署人姓名、身份证、手机号必须与订单联系人一致；`hosting` 使用托管车辆绑定；`consignment` 要求委托已关联真实车辆；`new_vehicle_sale` 的预售可以暂不关联车辆，`used_vehicle_sale` 必须关联真实车辆。

| businessType | 权威业务来源 | 冻结/派生字段 | 特殊前置条件 |
|---|---|---|---|
| `rental` | `Order + Vehicle` | orderNo、payableAmount、renterName、renterIdentity、plateNumber、rentalPeriod | 订单未取消/退款，签署人与订单承租人一致 |
| `hosting` | `HostingVehicleBinding + Vehicle` | vehicleIdentification | 托管绑定存在 |
| `consignment` | `ConsignmentMandate + Vehicle` | vehicleIdentification | 委托处于授权相关状态且关联真实车辆 |
| `new_vehicle_sale` | `SalesTransactionOrder` | buyerName、vehicleIdentification | 现车须关联车辆，预售可无车 |
| `used_vehicle_sale` | `SalesTransactionOrder + Vehicle` | buyerName、vehicleIdentification | 必须关联真实车辆 |

Sources: [electronic-contracts.ts](backend/src/routes/electronic-contracts.ts#L49-L89), [electronic-contracts.ts](backend/src/routes/electronic-contracts.ts#L90-L111)

签署人校验也在这里完成：个人签署方必须是业务本人，企业签署方必须是当前管理员作为经办人且带认证邮箱；每份合同当前只允许一名个人和一名企业，`searchKey` 必须与模板角色一致，租赁为“承租方/出租方”、托管与寄售为“委托人/运营方”、销售为“买方/卖方”。身份和账号均不能重复。冻结后的 `contentHash` 是 `sha256(pdfPayload + JSON.stringify(signers))`，同一业务键命中但哈希不同时返回 409，提示必须新建版本。

Sources: [electronic-contracts.ts](backend/src/routes/electronic-contracts.ts#L90-L115), [electronic-contracts.ts](backend/src/routes/electronic-contracts.ts#L116-L121)

## 发起签署：幂等与“不确定即不重发”

发起入口是 `POST /api/admin/v1/electronic-contracts/:id/send`，真正逻辑在 `sendContract()`。它只接受 `draft` 状态，并且必须满足发起开关为 `JUNZIQIAN_SIGNING_ENABLED=true`、回调 URL 为 HTTPS、冻结 PDF 存在且哈希一致、企业签署方在君子签组织认证通过。通过后使用 CAS 抢占：`updateMany({ where: { id, status: 'draft' }, data: { status: 'sending' } })`，如果 count 为 0 说明已有并发请求发起，直接返回当前记录，不重复调用供应商。

```mermaid
stateDiagram-v2
  [*] --> draft
  draft --> sending: send 且前置检查通过
  sending --> pending: createPdfTemplateContract 返回 applyNo
  sending --> uncertain: 超时/进程中断/发起结果不明
  pending --> signed: 回调或轮询
  signed --> preserved: 回调或轮询
  pending --> refused
  pending --> voided
  preserved --> archived: archiveContractFiles 成功
  archived --> [*]
```

Sources: [electronic-contract-service.ts](backend/src/services/electronic-contract-service.ts#L45-L71), [electronic-contract-service.ts](backend/src/services/electronic-contract-service.ts#L135-L163)

君子签客户端使用 `multipart/form-data` 调用沙箱 `applySign`，并显式提交 `serverCa: '1'`、`dealType: '0'`、`canRefuse: '1'`、`isArchive: '1'`，签署人配置 `serverCaAuto: 0`、`noNeedVerify: 0`、`signLevel: 1`。这表示当前链路强制人工验签和人工签署，没有自动用章或自动确认开关。

Sources: [junziqian-client.ts](backend/src/services/junziqian-client.ts#L168-L187), [junziqian-signing-adapter.test.ts](backend/tests/junziqian-signing-adapter.test.ts#L10-L19)

关键风险语义是：`applySign` 超时、网络响应丢失或进程在“供应商已创建合同但本地尚未记账”之间崩溃，都不能自动重试，否则可能生成重复签署合同。因此发起异常会把状态改为 `uncertain`，错误码记录为 `SEND_REQUIRES_RECONCILIATION`，由人工核对供应商侧结果后再决定后续动作。

Sources: [electronic-contract-service.ts](backend/src/services/electronic-contract-service.ts#L62-L70), [electronic-contract-worker.ts](backend/src/services/electronic-contract-worker.ts#L9-L19)

## 状态同步、保全归档与私有读取

状态推进有两条路径：**异步回调**和**轮询同步**。回调 `POST /api/integrations/junziqian/callback` 对原始 form 字符串先验签再解析，`verifyJunziqianCallback` 使用原始 `data` 字符串做 SHA-1 校验，并用 `timingSafeEqual` 比较；事件以 `sha256(appkey:method:data)` 作为 `eventKey` 唯一键，重放只会命中已有事件。轮询 worker 每 30 秒扫描 `pending/signed`、`preserved` 但未归档、或存在未处理事件的记录，并通过 `leaseUntil` 租约防止并发同步。

| 推进机制 | 触发 | 幂等/防重 |
|---|---|---|
| 回调 | 供应商 `sign.status` | `eventKey` 唯一 + upsert |
| 轮询 | 30s worker | `leaseUntil` 租约 CAS |
| 崩溃兜底 | worker 首步 | `sending` 超过 180s 转 `uncertain` |
| 防回退 | `syncContract` | 本地 `voided` 或已 `preserved` 不接受旧状态覆盖 |

Sources: [electronic-contracts.ts](backend/src/routes/electronic-contracts.ts#L174-L193), [junziqian-client.ts](backend/src/services/junziqian-client.ts#L52-L65), [electronic-contract-worker.ts](backend/src/services/electronic-contract-worker.ts#L4-L25), [electronic-contract-service.ts](backend/src/services/electronic-contract-service.ts#L139-L162)

`preserved` 状态触发归档时，系统先通过受控下载取回签署件 PDF 和证据包 ZIP。下载函数只允许 HTTPS、拒绝重定向、禁止 URL 带用户名密码或端口，默认白名单为 `s.junziqian.com`，并校验文件头和 32MB 上限。随后把两份文件写入私有 OSS 的 `contracts/{contractId}/signed` 和 `contracts/{contractId}/evidence`，对象 ACL 为 private 且 `x-oss-forbid-overwrite: true`；数据库在单个事务中创建 `FileAsset`、两条 `FileAssetReference`，并更新 `archiveStatus/archiveHash/evidenceHash`。若写库失败，则逆序删除已上传对象。

Sources: [electronic-contract-service.ts](backend/src/services/electronic-contract-service.ts#L73-L93), [electronic-contract-service.ts](backend/src/services/electronic-contract-service.ts#L95-L133), [junziqian-client.ts](backend/src/services/junziqian-client.ts#L140-L159)

归档件不直接暴露 OSS URL。用户或管理员通过 `GET /v1/electronic-contracts/:id/file` 下载，下载前必须确认 `archiveStatus=archived`、归档引用属于该合同、对象在私有合同目录，并重新计算 `sha256(bytes) === archiveHash`；任何哈希不符都会返回 409。只有 `preserved` 的合同才能从供应商取得 `fileLink/evidenceLink`，因此 `signed` 但未保全的记录不会成为最终归档件。

Sources: [electronic-contracts.ts](backend/src/routes/electronic-contracts.ts#L150-L165), [junziqian-client.ts](backend/src/services/junziqian-client.ts#L140-L151)

## 管理端、用户端与阅读协议

PC 端统一入口是“系统管理 → 合同与协议中心”`/system/contract-center`，通过 `tab=templates|records|connection` 切换模板与协议、签署记录、电子签对接。旧路由 `/system/contracts` 和 `/system/contract-templates` 不再注册。模板页负责上传、发布、下载；记录页负责准备合同、发起、同步、本人签署、查看模板参数和下载归档；对接页只读展示环境与开关，并提供君子签沙箱连通性/企业认证检查，不保存重复配置。

Sources: [ContractCenterPage.vue](admin-console/src/modules/system/pages/ContractCenterPage.vue#L1-L18), [ContractTemplateManagerPage.vue](admin-console/src/modules/system/pages/ContractTemplateManagerPage.vue#L1-L31), [ElectronicContractsPage.vue](admin-console/src/modules/system/pages/ElectronicContractsPage.vue#L1-L88), [ContractConnectionPanel.vue](admin-console/src/modules/system/pages/ContractConnectionPanel.vue#L1-L17)

用户端小程序使用 `pages/contracts/index.vue` 展示本人合同列表，使用 `pages/contracts/sign.vue` 通过 `web-view` 加载签署链接。签署链接接口只允许合同本人换取，且仅 `pending/signed` 状态可签署；返回 URL 必须是 HTTPS 且来自受控供应商链接。阅读类协议则走独立公开通道 `GET /v1/agreements/:type/pdf`，只允许 `user_agreement` 和 `privacy_policy`，返回最新已发布版本，并附带 `X-Agreement-Version` 响应头。

| 端点 | 归属 | 权限/状态约束 |
|---|---|---|
| `GET /v1/electronic-contracts` | 用户/管理员 | 用户只看本人；管理员按数据范围 |
| `POST /v1/electronic-contracts/:id/send` | 管理员 | 仅 `draft`，且发起前置检查通过 |
| `POST /v1/electronic-contracts/:id/signing-link` | 用户/管理员 | 必须是签署角色，且 `pending/signed` |
| `GET /v1/electronic-contracts/:id/file` | 用户/管理员 | 必须 `archived` 且哈希校验通过 |
| `GET /v1/agreements/:type/pdf` | 公开 | 仅两类阅读协议 |
| `GET /api/ops/v1/tasks/:id/electronic-contracts` | 移动管理员 | 必须是指派该任务的人员 |

Sources: [miniprogram/pages/contracts/index.vue](miniprogram/pages/contracts/index.vue#L1-L26), [miniprogram/pages/contracts/sign.vue](miniprogram/pages/contracts/sign.vue#L1-L18), [published-agreements.ts](backend/src/routes/published-agreements.ts#L7-L22), [electronic-contracts.ts](backend/src/routes/electronic-contracts.ts#L133-L149), [electronic-contracts.ts](backend/src/routes/electronic-contracts.ts#L196-L205)

## 安全设计与验收边界

本模块的安全边界可以概括为四条主线：**身份不外泄**、**网闸受控**、**结果不确定不重发**、**平台配置与签署动作分离**。`JunziqianError` 不透传供应商 `msg/resultCode`，回调响应也不会回显企业邮箱或凭证；下载只允许白名单 HTTPS 且不跟随重定向；发起后任何失败都被保守地视为 `uncertain` 而非失败重试；所有用章、自动签、生产环境和真实回调都未开放。

Sources: [junziqian-client.ts](backend/src/services/junziqian-client.ts#L19-L26), [junziqian-client.ts](backend/src/services/junziqian-client.ts#L83-L93), [junziqian-client.ts](backend/src/services/junziqian-client.ts#L95-L117), [electronic-contract-service.ts](backend/src/services/electronic-contract-service.ts#L66-L70)

当前 `JunziqianClient` 只允许 `https://api.sandbox.junziqian.com`，传入生产环境或自定义 service URL 会直接抛 `SANDBOX_ONLY`；readiness 路由只探测连通性和企业认证，不提供 create/sign/callback 的生产入口。自动化测试覆盖了 PDF 模板字段、模板发布不可改绑、归档私有读取、并发发起只调用一次、回调原始字符串验签、状态映射和签署适配，但没有替代真机、真实君子签回调或生产数据库验收。

Sources: [junziqian-client.ts](backend/src/services/junziqian-client.ts#L87-L93), [junziqian-readiness.ts](backend/src/routes/junziqian-readiness.ts#L6-L25), [junziqian-client.test.ts](backend/tests/junziqian-client.test.ts#L8-L91), [electronic-contracts.test.ts](backend/tests/electronic-contracts.test.ts#L21-L57)

## 操作建议

若要继续推进真实签署，建议按以下顺序验收：先配置 `.env.example` 中的沙箱凭证与回调 URL，确认 `JUNZIQIAN_SIGNING_ENABLED=false` 时管理端只能检查不能发起；然后在君子签侧发布与本地一致的 PDF 模板，核对表单域和签署位置后发布模板；最后在隔离测试环境跑完模板、创建、发起、回调、同步、归档和私有下载契约，再单独做真机/生产第三方回调验收。相邻模块的边界可继续参考 [媒体资源与 OSS 闭环](22-mei-ti-zi-yuan-yu-oss-bi-huan)、[测试体系与验收门禁](24-ce-shi-ti-xi-yu-yan-shou-men-jin) 和 [账号权限、审计与安全基线](23-zhang-hao-quan-xian-shen-ji-yu-an-quan-ji-xian)。