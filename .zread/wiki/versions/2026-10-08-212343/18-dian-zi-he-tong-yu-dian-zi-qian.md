本页聚焦「电子合同与电子签」这条业务链：平台如何把租赁、托管、买卖、寄售等业务的当事人身份与业务事实**冻结**为一份不可变的合同记录，如何在**君子签（Junziqian）**沙箱中发起签署、接收回调、同步状态，并在保全完成后把签署件与证据包**归档**进私有 OSS。整个链路的核心设计原则是「先冻结、后发起、结果不确定绝不重发」，因此它在架构上更像一个具备幂等、租约与补偿删除能力的**工作流引擎**，而不是一次性的第三方 API 调用封装。

> 说明：本页只描述电子合同与电子签本身。合同模板文件与归档件的底层 OSS 存储机制请见 [媒体资产与 OSS 存储](17-mei-ti-zi-chan-yu-oss-cun-chu)；合同关联的订单、托管、寄售业务事实请分别见 [车辆主数据与租赁计价](13-che-liang-zhu-shu-ju-yu-zu-ren-ji-jie)、[托管与静态停放](16-tuo-guan-yu-jing-tai-ting-fang)、[房车商城与寄售](15-fang-che-shang-cheng-yu-ji-shou)。

## 领域边界与核心模型

电子合同的领域边界非常克制：**模板资产（Template）**与**签署实例（ElectronicContract）**职责分离，但共用同一份「模板登记源」。模板登记源并非数据库表，而是存在 `SystemConfig` 中以 `category='contract_templates'` 组织的一棵 JSON 模板数组，读写在 `readPdfTemplates` / `mutatePdfTemplates` 中封装，写操作全程使用 PostgreSQL 咨询锁 `pg_advisory_xact_lock(7192201)` 串行化，避免并发上传产生版本冲突。模板被刻意限制为 **PDF-only**：动态文本模板「有意不支持」，因为签署位置与表单域必须由君子签侧的 PDF 模板人工维护，平台无法安全自动生成。

签署实例落库在 `ElectronicContract` 模型，其关键约束是唯一键 `@@unique([businessType, businessId, templateId, version])`——这保证「同一业务对象 + 同一模板 + 同一版本」只能存在一条冻结记录。`storeId` 与 `accountId` 是创建时即解析并冻结的业务关系，`contentHash` 冻结了 PDF 参数负载与签署人集合的哈希，`signers` 以 JSON 保存签署人快照，`html` 字段实际存放的是 **PDF 参数负载 JSON**（历史命名遗留）。状态通过 `status`（`draft/sending/uncertain/pending/signed/refused/preserved/voided`）与独立的 `archiveStatus`（`pending/archived/failed`）双轴表达——**签约状态与归档状态互不替代**。系统环境固定在沙箱（`environment` 默认 `sandbox`）。

```mermaid
flowchart LR
  A[业务事实<br/>订单/托管/寄售] --> B[模板登记源<br/>SystemConfig]
  B --> C[ElectronicContract<br/>冻结实例]
  C --> D[发送 sending]
  D --> E[君子签沙箱]
  E --> F[回调/轮询同步]
  F --> G[preserved 保全]
  G --> H[归档 OSS<br/>签署件+证据包]
```

Sources: [contract-template-registry.ts](backend/src/services/contract-template-registry.ts#L1-L27), [contract-templates.ts](backend/src/services/contract-templates.ts#L1-L19), [schema.prisma](backend/prisma/schema.prisma#L4014-L4049)

## 模板登记与发布

模板的业务定义登记在 `contractTemplates` 常量数组中，覆盖 7 种业务类型：`rental`、`hosting`、`new_vehicle_sale`、`used_vehicle_sale`、`consignment`，外加两种「只读协议」`user_agreement`、`privacy_policy`。每个定义声明 `requiredFields`（必填业务字段）与固定 `provider: 'junziqian'`、`format: 'pdf'`。其中阅读类协议不参与电子签，`isReadingAgreement()` 是判断它们的分支点。

模板生命周期为 **上传 → 发布** 两阶段。上传接口 `POST /v1/system/contract-templates/upload` 仅接受 PDF（校验文件头 `%PDF-`、限制 15MB），把文件以 `domain: 'contracts'`、`purpose: 'template'`、`visibility: 'private'` 的描述符持久化进私有 OSS，并写入 `FileAsset` + `FileAssetReference`（`ownerType: 'contract_template'`）。若登记阶段失败，会执行**补偿删除**：先删 `FileAsset`，再尽力删除 OSS 对象。发布接口要求 `confirmed: true`（人工核对 PDF 内容、表单域与签署位置），非阅读协议必须提供君子签侧 `providerTemplateNo`。发布时会重新从 OSS 取回字节并校验 `fileHash`，防止文件被替换；**已发布版本不能改绑供应商模板编号**。

| 阶段 | 接口 | 关键校验 | 失败处置 |
|------|------|----------|----------|
| 上传 | `POST /v1/system/contract-templates/upload` | PDF 头、≤15MB、版本不可重复 | 补偿删除 `FileAsset` 与 OSS 对象 |
| 发布 | `POST /v1/system/contract-templates/publish` | `confirmed`、`providerTemplateNo`、`fileHash` 重算 | 已发布版本禁止改绑 |
| 读取 | `GET /v1/system/contract-templates/file` | 模板存在、OSS 私有读取、`fileHash` 校验 | 409/503 |

模板管理接口统一受 `system.settings.manage` 权限保护，且强制 `dataScope.type === 'platform'`——**模板只能由平台管理员统一维护**，门店维度无权操作。

Sources: [contract-templates.ts](backend/src/services/contract-templates.ts#L1-L19), [contract-template-management.ts](backend/src/routes/contract-template-management.ts#L1-L71), [contract-template-registry.ts](backend/src/services/contract-template-registry.ts#L10-L27)

## 合同创建：业务事实冻结

创建合同是全链路中**业务耦合最重**的环节，入口为 `POST /api/admin/v1/electronic-contracts`。它并不信任前端传来的任意字段，而是按 `businessType` **从后端业务表重新解析**当事人与业务事实，再将结果与签署人一起冻结。这种「后端解析、前端只传编号」的模式是本模块的核心安全边界。

创建流程可归纳为「模板匹配 → 业务解析 → 签署人校验 → 参数构造 → 幂等落库」五步：

```mermaid
flowchart TD
  S[POST electronic-contracts] --> T{模板存在且<br/>businessType 匹配?}
  T -- 否 --> E1[400 业务与模板不匹配]
  T -- 是 --> P{模板已发布且<br/>绑定 providerTemplateNo?}
  P -- 否 --> E2[409 请先发布PDF模板]
  P -- 是 --> B[按 businessType 解析业务事实]
  B --> V{签署人一致性与角色校验}
  V -- 否 --> E3[400 签署人须与业务本人一致]
  V -- 是 --> F[构造 templateParams + contentHash]
  F --> U{同键记录已存在?}
  U -- 是且哈希一致 --> R[返回既有记录]
  U -- 是且哈希不同 --> E4[409 须新建版本]
  U -- 否 --> C[事务创建记录]
```

各业务类型的解析规则与固定字段如下表。特别地，**租赁**合同会校验签署人必须与订单实际承租人完全一致（姓名、身份证、手机号），并把租期格式化为北京时间字符串；**托管**要求车辆 VIN 已核验；**寄售**要求委托已进入授权阶段且已关联真实车辆；**销售**类要求订单存在真实买方账号，新车现车必须关联真实车辆、预售则允许无车。所有类型最终都会校验：企业签署人必须是当前管理员本人（`accountId === req.user.sub`）、签署人身份不重复、签署角色 `searchKey` 与批准模板一致（如租赁的「承租方签署处 / 出租方签署处」）。租赁合同进一步要求恰好 2 名签署人。

| businessType | 业务来源 | 冻结的关键字段 | 特殊前置条件 |
|--------------|----------|----------------|--------------|
| `rental` | `Order` + `Vehicle` | orderNo、payableAmount、租期、车牌 | 联系人=承租人、身份证非空 |
| `hosting` | `HostingVehicleBinding` | vehicleIdentification | 车辆 VIN 已核验 |
| `consignment` | `ConsignmentMandate` + `Vehicle` | vehicleIdentification | 委托处于授权阶段且关联真实车辆 |
| `new_vehicle_sale` | `SalesTransactionOrder` | buyerName、vehicleIdentification | 现车须关联真车，预售可无车 |
| `used_vehicle_sale` | `SalesTransactionOrder` + `Vehicle` | buyerName、vehicleIdentification | 必须关联真实车辆 |

`contentHash` 由 `contractHash(pdfPayload + JSON.stringify(signers))` 计算，确保同一版本内容不可被静默修改；若命中唯一键但哈希不同，返回 409 并提示「修改内容须新建版本」。创建使用 `P2002` 捕获兜底并发重复。

Sources: [electronic-contracts.ts](backend/src/routes/electronic-contracts.ts#L18-L23), [electronic-contracts.ts](backend/src/routes/electronic-contracts.ts#L52-L119), [schema.prisma](backend/prisma/schema.prisma#L4014-L4049)

## 发起签署：幂等与「不确定即不重发」

发起接口 `POST /api/admin/v1/electronic-contracts/:id/send` 调用 `sendContract()`，是本模块**最谨慎**的一段逻辑。它在真正调用供应商前要依次通过：状态必须为 `draft`、`JUNZIQIAN_SIGNING_ENABLED === 'true'`、回调地址必须是 HTTPS、`html` 必须能解析为 PDF 负载、PDF 资产必须存在且哈希匹配、所有企业签署人必须已通过君子签组织认证（`organizationStatus === 1`）。

随后使用 **CAS 抢占**：`updateMany({ where: { id, status: 'draft' }, data: { status: 'sending' } })`，若 `count === 0` 说明已被其他请求抢占，直接返回当前摘要而非重复发起。这里的核心风险认知是——**`applySign` 超时是「结果不确定」而非「失败」**，因此任何发送后的异常都会把状态置为 `uncertain` 并写入 `errorCode: 'SEND_REQUIRES_RECONCILIATION'`，绝不自动发起第二份合同。成功则记录 `applyNo` 并转 `pending`。

供应商调用由 `JunziqianClient.createPdfTemplateContract()` 完成，它使用 **multipart/form-data**，并显式设置 `serverCa: '1'`、`dealType: '0'`、`canRefuse: '1'`、`isArchive: '1'`，每个签署人携带 `serverCaAuto: 0`、`noNeedVerify: 0`、`signLevel: 1`——即**强制人工签署、不自动盖章**。发起前还会在网络请求之前拒绝缺签字位置（`searchKey` 为空）或重复身份的输入（`INVALID_SIGNER` / `DUPLICATE_SIGNER`）。

Sources: [electronic-contract-service.ts](backend/src/services/electronic-contract-service.ts#L30-L57), [junziqian-client.ts](backend/src/services/junziqian-client.ts#L172-L194), [junziqian-signing-adapter.test.ts](backend/tests/junziqian-signing-adapter.test.ts#L9-L38)

## 状态同步：回调 + 轮询 + 租约

状态推进有两条路径：**异步回调**与**轮询同步**，二者最终都通过 `ElectronicContractEvent` 的去重表收敛为一致状态。

回调入口 `POST /api/integrations/junziqian/callback` 使用自定义 `application/x-www-form-urlencoded` 解析器，**先验签再解析 JSON**——`verifyJunziqianCallback` 对原始 `data` 字符串做 SHA-1 校验（`timingSafeEqual` 常量时间比较），因为重新序列化会破坏签名。回调只处理 `method === 'sign.status'`，校验通过后以 `eventKey = sha256(appkey:method:data)` 通过 `upsert` 幂等入库，允许供应商延迟或手工重试。回调返回中文提示「合同待关联，请重试」而非直接丢弃，以配合供应商重试机制。

轮询由后台 worker `startContractWorker` 每 30 秒执行一次。它首先把**滞留超过 180 秒的 `sending` 记录**收敛为 `uncertain`（防止进程在发送与记账之间崩溃导致静默重发），再挑选待同步记录（`pending/signed`、`preserved` 但未归档、或存在未处理事件）逐条调用 `syncContract()`。单条同步使用 `leaseUntil` 租约 CAS 抢占（180 秒），防止多进程/多实例重复同步。

`syncContract()` 内含一条重要的**防回退**规则：若本地已是 `voided`，或本地为 `preserved` 而供应商返回非终态，则不接受该陈旧响应、只标记事件为已处理，从而避免第三方响应把已保全/已作废记录「退回」到早期状态。状态映射由 `mapJunziqianStatus` 完成：`0→pending, 1→signed, 2→refused, 3→preserved, 4→voided`。

| 推进机制 | 触发 | 幂等键 | 防重手段 |
|----------|------|--------|----------|
| 回调 | 供应商 `sign.status` | `sha256(appkey:method:data)` | `eventKey` 唯一 + upsert |
| 轮询 | 30s worker | 记录状态 | `leaseUntil` 租约 CAS |
| 崩溃兜底 | worker 首步 | — | `sending`>180s 转 `uncertain` |

Sources: [electronic-contracts.ts](backend/src/routes/electronic-contracts.ts#L183-L206), [junziqian-client.ts](backend/src/services/junziqian-client.ts#L54-L77), [electronic-contract-worker.ts](backend/src/services/electronic-contract-worker.ts#L1-L26), [electronic-contract-service.ts](backend/src/services/electronic-contract-service.ts#L121-L152)

## 保全归档：受控下载与补偿删除

当状态达到 `preserved`（保全）时，系统会进入归档阶段 `archiveContractFiles()`。归档前必须先通过**受控下载** `downloadContractFile()` 取回两份文件：签署件 PDF（`fileLink`）与证据包 ZIP（`evidenceLink`）。该函数有严格的 SSRF 防护——只允许 HTTPS、禁止 URL 携带用户名/密码/端口、宿主必须在 `JUNZIQIAN_DOWNLOAD_HOSTS` 白名单内（默认 `s.junziqian.com`），`redirect: 'error'` 拒绝跟随重定向，且限制 32MB 并校验文件头（PDF 头 `%PDF-`、ZIP 头 `PK`）。

归档写入采用**两阶段 + 补偿**：先以 `x-oss-object-acl: private`、`x-oss-forbid-overwrite: true` 把签署件与证据包 PUT 到 `contracts` 域下的私有路径（`purpose: 'signed'` 与 `purpose: 'evidence'`），随后在**单个数据库事务**中创建两个 `FileAsset`、两条 `FileAssetReference`，并更新合同记录的 `archiveStatus: 'archived'`、`archiveAssetId`、`evidenceAssetId`、`archiveHash`、`evidenceHash`。若事务写库失败，则对已上传的 OSS 对象执行**补偿删除**；若补偿删除也失败，抛 `AggregateError` 明确暴露。归档失败时状态置 `archiveStatus: 'failed'`、`errorCode: 'ARCHIVE_RETRY_REQUIRED'`，由 worker 在下一轮重试。

`fileLink` 与 `evidenceLink` 都内置前置断言：**只有 `preserved` 状态才可下载**，因此「已签但未保全（signed）」不会被误当作最终归档件。

Sources: [electronic-contract-service.ts](backend/src/services/electronic-contract-service.ts#L63-L119), [junziqian-client.ts](backend/src/services/junziqian-client.ts#L140-L171), [electronic-contract-service.ts](backend/src/services/electronic-contract-service.ts#L137-L150)

## 读取、权限与前端

合同的读取权限按「管理员」与「用户」两条轴分别实例化 `registerContractViews(app, admin)`。管理员侧受 `system.settings.manage` 与门店数据范围（`ensureAdminStoreScope`）约束，可查看模板参数；用户侧只能读取 `accountId === req.user.sub` 的记录（否则返回 404 而非 403，避免泄露存在性）。签署链接接口 `signing-link` 会校验当前账号确实是该合同的签署角色，再向君子签换取**带小程序域名参数（`useCustomDomain: '1'`）、有效期 1 天**的链接。归档文件接口 `GET .../file` 除了归属校验外，还会重新读取 OSS 字节并**再次比对 `archiveHash`**，防止归档件被篡改后仍被下发。

PC 端入口为「系统管理 → 合同与协议中心」`/system/contract-center`，按 `tab=templates|records|connection` 三个页签组织：`ContractTemplateManagerPage`（模板与协议）、`ElectronicContractsPage`（签署记录与准备合同）、`ContractConnectionPanel`（电子签对接与沙箱检查）。签署记录页在「准备合同」时只让操作者填写业务编号与两位签署人信息，订单号、租客、车辆等由后端自动带入；发起前必须二次确认。`ContractConnectionPanel` 只展示服务器配置的准备情况（环境、发起开关、回调是否配置），并明确提示「检查通过不代表真实签署或生产验收完成」。

小程序端用户侧入口为 `pages/contracts/index.vue`（合同列表 + 状态标签 + 阅读并本人签署）与 `pages/contracts/sign.vue`（用 `web-view` 加载签署链接）。阅读类协议（用户协议、隐私政策）走独立只读通道 `GET /v1/agreements/:type/pdf`，只允许 `user_agreement` 与 `privacy_policy`，返回最新已发布版本并附带 `X-Agreement-Version` 头；未发布时明确提示而不回退旧帮助文本。

| 端点 | 归属 | 权限/约束 | 备注 |
|------|------|-----------|------|
| `GET /v1/electronic-contracts` | 用户 | `accountId = 当前用户` | 列表 |
| `POST .../:id/signing-link` | 用户/管理员 | 必须是签署角色；状态 `pending/signed` | 换取签署链接 |
| `GET .../:id/file` | 用户/管理员 | `archiveStatus=archived` 且哈希校验 | 下发归档 PDF |
| `GET /v1/agreements/:type/pdf` | 公开 | 仅两种阅读协议 | 最新已发布版本 |

Sources: [electronic-contracts.ts](backend/src/routes/electronic-contracts.ts#L28-L50), [electronic-contracts.ts](backend/src/routes/electronic-contracts.ts#L130-L181), [published-agreements.ts](backend/src/routes/published-agreements.ts#L1-L22), [ContractCenterPage.vue](admin-console/src/modules/system/pages/ContractCenterPage.vue#L1-L17), [ElectronicContractsPage.vue](admin-console/src/modules/system/pages/ElectronicContractsPage.vue#L1-L88), [ContractConnectionPanel.vue](admin-console/src/modules/system/pages/ContractConnectionPanel.vue#L1-L17), [sign.vue](miniprogram/pages/contracts/sign.vue#L1-L16)

## 安全设计与验收边界

本模块的安全设计可归纳为四条主线：**身份不外泄**（`JunziqianError` 永不透传供应商 `msg`/`resultCode`，因为响应可能含身份证或凭证）、**网闸受控**（下载白名单 + 拒绝重定向 + 文件头校验）、**结果不确定不重发**（`sending`→`uncertain`，不自动二次发起）、**私有归档 + 二次校验**（归档件私有 ACL 且下发前重算哈希）。发起开关（`JUNZIQIAN_SIGNING_ENABLED`）、回调地址（`JUNZIQIAN_CALLBACK_URL`）、下载白名单（`JUNZIQIAN_DOWNLOAD_HOSTS`）、企业认证邮箱（`JUNZIQIAN_ORGANIZATION_EMAIL`）等均从 `process.env` 读取，凭证只存在于服务端。

值得强调的是**验收边界**：当前 `JunziqianClient` 在构造函数中硬编码沙箱 `https://api.sandbox.junziqian.com`，任何传入生产环境或自定义 `serviceUrl` 的尝试都会抛 `SANDBOX_ONLY`；`junziqian-readiness` 路由也刻意**只提供连通性与企业认证探测，不提供创建/签署/回调端点**。对接面板与提交记录均明确标注「PDF 不会自动上传到君子签」「检查通过不代表真实签署或生产验收完成」。因此，本模块当前交付的是**可复现的沙箱链路与私域归档能力**，生产签署、企业认证、公网回调与真机 PDF 打开的最终验收仍需独立完成。

Sources: [junziqian-client.ts](backend/src/services/junziqian-client.ts#L22-L32), [junziqian-client.ts](backend/src/services/junziqian-client.ts#L83-L92), [junziqian-readiness.ts](backend/src/routes/junziqian-readiness.ts#L1-L26), [contract-sync.md](docs/contract-sync.md)

## 延伸阅读

理解本模块后，建议继续阅读以下相邻主题以形成完整认知：

- [媒体资产与 OSS 存储](17-mei-ti-zi-chan-yu-oss-cun-chu)：合同模板、签署件与证据包均落在私有 OSS，`FileAsset` + `FileAssetReference` 的引用与私有读取模型在此展开。
- [支付与资金流转](11-zhi-fu-yu-zi-jin-liu-zhuan)：合同签署与付款、交车、过户是**相互独立**的确认环节，弄清资金流有助于理解为何「已签署」不代表交易完成。
- [房车商城与寄售](15-fang-che-shang-cheng-yu-ji-shou) 与 [托管与静态停放](16-tuo-guan-yu-jing-tai-ting-fang)：寄售授权协议、托管协议的 `businessType` 解析与前置条件来自这两条业务链。
- [测试策略与契约测试](23-ce-shi-ce-lue-yu-qi-yue-ce-shi)：`electronic-contracts.test.ts` 与 `junziqian-*.test.ts` 展示了本模块的并发、归档、适配器契约验证方式。