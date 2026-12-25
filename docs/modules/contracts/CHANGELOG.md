## v2026.12.25-customer-signing · 2026-12-25

- 同步 `docs/contract-sync.md`、`跨端共享业务定义.md`、`miniprogram/docs/小程序端API.md` 和本记录。客户合同列表和签署链接按实际业务类型限租赁、租赁事故协议及托管。小程序合同列表、订单入口及直达签署页同步校验。本人详情和归档下载、管理端及寄售入场双签不变。
- 隔离库三组合同及验收测试 39 项通过，包括本人及越权、模拟签署渠道、寄售入场双签后接收与拒收。小程序页面脚本验证列表过滤和伪造直达参数。未调用真实签署渠道，需在 HBuilderX 中人工编译验证。
- 无数据库变更。回滚时同步撤销客户接口过滤和小程序入口校验，已有签署记录不变。

## v2026.12.23-consent-capability · 2026-12-23

- 同步 docs/contract-sync.md、跨端共享业务定义.md、miniprogram/docs/小程序端API.md 和本记录。匿名目录新增布尔字段 data.consentRecordingEnabled，复用三端本人路由的装配判定，三端封装同步。权限、数据库和生产关闭边界不变。
- agreement-consents.contract.test.ts 对照关闭及隔离启用场景校验目录字段和本人路由。回滚时同步撤销目录字段及三端读取逻辑，无需迁移。

## v2026.12.22-consent-draft-isolation · 2026-12-22

- 同步 `docs/contract-sync.md`、`跨端共享业务定义.md`、`miniprogram/docs/小程序端API.md` 和本记录。常规 Prisma schema 恢复基线，模型移到 `drafts/20261222000100_agreement_consent/model.prisma` 与 SQL 草案并存。正式 88 项迁移、部署流程和漂移门禁保持原样。
- 本人接口使用参数化 SQL，仅隔离契约在加载草案后通过 `buildApp` 显式指定一次性库。核对测试环境、写入许可、隔离标识、本机连接、实际库名和表存在性。普通环境默认关闭，生产强制关闭，匿名目录与 PDF 仍可读。未增加生产开关。
- 首轮类型检查发现测试账号 ID 引用缺失，恢复后依次通过 `npm run lint`、`npm run typecheck`、`npm run build --prefix admin-console`、上版所列 PC 测试（22 项）和后端契约测试（13 项）。三端无表开发、无表显式启用、有表未启用、错误库名、开发与生产强制关闭共 36 次本人请求返回 503，匿名目录均可读，显式启用的隔离契约通过。`daodao_test_run_25dd8ad7b0f6429cbf223628` 已核名并精确清理。
- `node scripts/verify-w0-migrations.mjs` 退出 0，重复部署账本不变，原 MySQL 漂移门禁通过，`daodao_test_run_1251c923492242f68e7d3dfc` 已精确清理。小程序请求会话测试 7 项、移动端临时模拟换号探针 2 项通过。未跑全仓、持久环境或真机，移动管理端和小程序需在 HBuilderX 中人工编译验证。
- 回滚时移除隔离测试装配和草案访问逻辑，保持常规 schema 与正式迁移一致，本人接口继续关闭。无持久数据变更。

## v2026.12.22-consent-review · 2026-12-22

- 本记录和 `docs/contract-sync.md` 补充会话切换、迁移草案位置与隔离验证方式。PC 共享 HTTP 层按发起会话合并刷新，换号后拒绝旧 401 重发、旧刷新回写和旧 JSON 返回。未更改业务接口字段或数据库模型。
- 将建表草案移至 `docs/modules/contracts/drafts/20261222000100_agreement_consent/migration.sql`。常规 Prisma 部署仅扫描原 88 个迁移。隔离契约测试核对本地数据库身份后单独执行草案，未修改部署脚本或迁移持久库。
- 依次通过 `npm run lint`、`npm run typecheck`、`npm run build --prefix admin-console`、`npm test --prefix admin-console -- tests/http.spec.ts tests/consents-session.spec.ts tests/auth.store.spec.ts tests/auth.api.spec.ts`（22 项）及下节相同后端契约命令（8 项）。新增迟到 401、刷新中切号、并发重试、低版本补发、并发发布与确认、三端生产配置装配断言。`daodao_test_run_e2ab93d0e1f14845b0ff1d59` 已核对身份并精确清理。小程序 `request-auth-session.test.ts` 7 项通过，临时移动端模拟确认探针 2 项通过。未跑全仓或真机，移动管理端和小程序需在 HBuilderX 中人工编译验证。
- 回滚时同步停用本人确认并还原 HTTP 层、测试和文档。草案须留在自动部署目录之外，未授权生产建表或数据处理。

## v2026.12.22-consent-records · 2026-12-22

- 更新 `docs/contract-sync.md`、`跨端共享业务定义.md`、`miniprogram/docs/小程序端API.md` 和本记录。新增三端协议目录、本人查询与单文种确认封装，后端按会话限制本人，按发布版本计算普通更新和跨重大版本重确认。原发布接口仅对两种阅读协议增加不可变的 `requiresReconfirmation` 标记。
- Prisma 新增 `AgreementConsent` 和迁移草案 `20261222000100_agreement_consent`，以账号、文种、版本为联合主键，不回填。生产本人读写关闭，公开阅读保留。未决定留存期限、注销删除时点及备份清理规则。页面接入另行验收。
- 依次通过 `npm run lint`、`npm run typecheck`、`npm run build --prefix admin-console`、`npm test --prefix backend -- tests/agreement-consents.contract.test.ts tests/contract-template-management.contract.test.ts tests/contract-template-registry.test.ts`。3 文件 8 项通过，使用内存 OSS 和合成账号，MySQL `daodao_test_run_9ded7d7f818c40bea62f8d8f` 已核对身份并精确清理。未跑全仓测试，移动管理端和小程序需在 HBuilderX 中人工编译验证。
- 回滚时同步还原路由、发布校验、三端封装及文档。未部署的迁移草案和模型一并还原。已写入数据不得直接删表，需先核准留存与备份方案。

## v2026.12.15-retired-entry-cleanup · 2026-12-15

- 移除 PC 旧文本协议 POST/PATCH 路由，保留旧文本协议查询、法律合同、PDF 协议与电子合同路径。更新《跨端契约同步》，回归断言覆盖旧写入 404 和历史查询 200。综合验证及 Git 回滚范围见[系统模块记录](../system/CHANGELOG.md)。

## v2026.12.01-ui-direction-b-batch4 · 2026-12-01

- PC 合同与协议中心及模板与协议、签署记录、电子签对接按已确认的第四批线框使用方向 B，补齐「合同与协议中心」页头映射。移动管理端保留单页分区布局。电子签与签署继续按现有状态展示。
- 文档更新本 CHANGELOG。根目录 lint、typecheck、PC 构建与三端定向测试通过，详见第四批交付证据。需在 HBuilderX 中人工编译验证。
- 沿用现行 API、业务字段及数据库结构。可撤销第四批提交以恢复父提交 `00dc27d686310b6b99861b5e8a356e6d1f313399` 的页面。方向 B 工作树回滚点为 `a8df0fee6115b02e426ec4ccbeb790651b604701`。无需回滚数据。

# 合同媒体模块变更记录

## v2026.12.01-ui-direction-b-batch3 · 2026-12-01

- 小程序「我的电子合同」及「本人合同签署」按已确认的第三批线框落地方向 B。列表首个待签合同为主操作，刷新及其余签署入口使用描边按钮。本人签署只调整加载及失败状态的页面样式，签署成功继续由 web-view 展示第三方页面。
- 文档更新本 CHANGELOG。电子合同展示单测及页面 Sass 检查通过。真实签署与归档需另行验证，小程序需在 HBuilderX 中人工编译验证。
- 沿用既有 API、跨端契约与数据库结构。可撤销第三批提交以恢复父提交 `3fc6cad1ccc8760cca75ccf24f7350ddbd2f3074` 的页面，方向 B 工作树回滚点为 `a8df0fee6115b02e426ec4ccbeb790651b604701`。无需回滚数据。

## 2026-11-29 · v2026.11.29-w2-contract-assets · 协议填实稿与原件入库

- 文档与资产：同步 `docs/contract-sync.md` 和 `docs/contracts/君子签合同准备包.md`。入库 V1.0 租赁合同、租车须知、用户服务协议、隐私政策、增值保障协议、填实说明及现场单据，同步指定的 `outputs/` PDF。租赁合同 V1.0 填实稿是新的正式文本，旧租赁合同模板保留作历史对照。
- 托管与寄售：原样归档两份 V1.2 Markdown 与原件 PDF。托管附件二价目表仍须签约前按车填实，寄售 V1.2 图 1 按 8% 佣金比例计算到手金额，属算例且不构成保底净得承诺。第 5.1、8.3 条明确约定 8% 佣金。图示与条款的原文表述并存，留待后续人工法律确认。
- 代码、接口和数据库：本批仅变更文档与合同资产，沿用现有模板登记编号。
- 验证：用 Python 核对源文件字节、三份原件 SHA-256、填实口径、品牌码位和暂存范围。逐页核对新生成 PDF 的沙盒页脚。
- 适用边界：君子签服务商为重庆易保全网络科技有限公司，当前为沙盒测试，尚未在生产环境正式启用。沙盒签署与出证不视为完成生产签约。必要字段有空缺时禁止生成可签版本。正式发起仍需企业认证、生产凭证、HTTPS 回调和真实联调。本批仅入库，不视为已发布可生产签署。
- 回滚：回退本批文档与资产提交即可恢复原路径内容和版本。

## 2026-11-29 · v2026.11.29-w1-finance-auth · 签署链接与合同状态同步

- 变更：签署链接补充本人、非本人和已作废合同契约。已确认签署的合同忽略渠道回读的待签与拒签旧状态，保留供应商正式作废。异常处置合同写入也按原状态条件更新。
- 文档：更新本模块 CHANGELOG。
- 验证范围：electronic-contracts.test.ts。本次运行结果见 W1 交付证据报告。
- 兼容边界：电子合同接口与数据结构不变。真实君子签签署和归档另验。
- 回滚：按批次回退到 `41d3711538de1e3a4ff2126e221ed856b71ce857` 的代码，已登记业务记录需逐笔核对。

## 租赁整改 · 电子合同与交车验收

- 区分租赁主合同和异常处理协议；移动管理端任务提供两类发起入口，小程序显示签署状态。主合同拒签进入统一取消流程，异常协议不替代交车所需的最新主合同。
- 交车门禁只认可最新版主合同的电子签署结果；移除纸签替代路径及对应旧字段。
- 隔离电子合同契约 8 项通过，纸签清理迁移随全量门禁通过。两端 HBuilderX 构建、真机、真实签署及归档仍待验收；PDF 草案未经法务审定不得正式发布。

## 2026-10-14 · contracts-vin-archive-cleanup

- 契约/模板：租赁、买卖和托管合同准备包的车辆标识统一为车辆 ID、车辆名称和车牌，移除 `vehicleVin`、`vin`、`vinRule` 等现行模板字段。
- 归档清理：删除仓内含 VIN/车架号文本的历史合同交付包和 `backend/storage/private-contracts/contract-1` 私有归档；外部 OSS/第三方签署平台对象不在本机权限范围内，仍需逐对象核验。
- 验证：使用 bundled `pypdf`/DOCX XML 只读扫描确认待清理归档集合存在 VIN 文本后精确删除；随后又删除重复合同 ZIP 和含 VIN 的隐私政策 DOCX，复核上述文件/目录均不存在，剩余 PDF/DOCX/ZIP 未检出业务 VIN 文本。合同归档业务代码和测试目录结构保留；根级 `npm test` 退出 0。
- 回滚边界：本次删除不可由代码回退恢复；仅保留现行模板说明、迁移后开发库恢复点和结果文档，不恢复含 VIN 的历史归档。

## 2026-10-07 合同模板进入私有 OSS

- 版本：contracts-media-2026.10.07.1
- 代码/API：合同模板上传改为 `private/contracts/{templateId}/{purpose}` 对象；上传完成后写入 `FileAsset` 和 `FileAssetReference`；发布校验、电子合同发送和后台读取均从 OSS `objectKey` 读取，并返回私有缓存控制头。
- 兼容边界：项目未正式运营，旧本地模板不迁移、不兼容；旧草稿没有已发布 OSS 模板时要求重新建版本。
- 验证：backend typecheck 通过；真实 OSS 合同上传和君子签回调仍需在测试凭据配置完成后验收。
- 回滚：回退合同模板路由和电子合同读取改动；不删除已上传私有对象。

## 2026-11-11 / 房车租赁合同模板草案

- 文档/模板：新增《房车租赁主合同模板》和《房车租赁异常处理及补款协议模板》PDF，已写入甲方主体、两类保证金、电子签署、拒签取消、异常自动结算人工确认、补款与争议解决条款。
- 代码/API：本批未修改业务代码、数据库或合同发送接口；模板仍需法务审定后再配置到电子签署平台。
- 验证：PDF 已生成并检查文件存在；Windows 当前未提供 Poppler，因此未完成本机 PNG 渲染验收。
- 兼容边界：模板中的金额和主体信息按当前确认规则生成；实际合同模板发布前仍需完成法务审查和签署平台字段映射。
- 回滚：删除或下线本批两个 PDF 模板，不影响现有业务代码。
