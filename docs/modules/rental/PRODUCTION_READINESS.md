# 房车租赁业务线生产准备状态

## 本轮租赁整改的交付状态

当前结论：**v20 本地验收基线的全量复验已通过；v21 封包前已分阶段验证，封包后同一代码基线另通过单次 `npm run check:full`，含 Chromium 27/27 及 PC 生产构建；该结果不覆盖后续优惠券改动。v22 本地验收基线（含优惠券抽屉修复）通过单次 `npm run check:full`，Chromium 28/28；计划剩余验收项未关闭，生产未放行。** 以[整改验收矩阵](整改验收矩阵.md)为准，以下历史记录不代表当前状态。

- 最近已完整通过的批次与后续定向证据见整改验收矩阵。后续全量曾发现 320px 指派及改派越界，修复后的隔离 Chromium 专项 2/2；v20 基线随后完成全量复验，Chromium 26/26，PC 生产构建通过；该结果不覆盖其后验收弹窗等增量修改。双端隔离微信构建以 `npm run verify:acceptance:wechat` 复现；浏览器打印样例以 `npm run verify:acceptance:print` 复现。另已生成 A4 和 80mm 样例 PDF，并核对页数和尺寸；未验实体打印。
- 本机开发库经授权执行五项迁移；先备份、隔离还原并验证，再应用迁移。仅限本地开发环境，不能据此推断验收库或生产库状态。
- 双端 HBuilderX 原生和隔离微信构建均生成产物；用户确认 IDE 菜单手动编译成功，已核对本地新产物的 91／13 个注册页。两端真机及真实渠道证据未验，本轮不调用真实环境。
- 验收所需资源：获准的非生产环境及两端测试账号、微信真机、测试手机号、微信与支付宝测试商户、法务审定后的电子签模板及测试账号。通过受控渠道配置凭据，不在验收表中记录密码、验证码或密钥。
- 发布前应在获准的目标环境验证迁移、监控告警及回滚，并在验收矩阵记录真机、短信、真实收付退款及电子签的脱敏结果；未获授权不得推送或发布。

## 2026-11-04 历史记录

## 最新增量证据

- 新增历史费用目录转换迁移 `20261104000100_rental_legacy_fee_group_conversion`，当前隔离迁移链为 12 份；带历史数据映射、未知类型保留空值、价格/分润属性不变的断言已通过。
- 在线支付契约 15/15、订单契约 22/22、异常订单处理 14/14、租赁规则 4 个文件 20 项通过。
- PC 与小程序订单详情均已验证历史费用快照展开；PC/移动费用中心权限和待配置清单已接入。
- PC 管理端生产构建：`npm.cmd --prefix admin-console run build` 通过；Vite 仅报告既有大 chunk 优化提示。

## 已验证

- Prisma schema：`npx --no-install prisma validate --schema prisma/schema.prisma`
- 后端类型：`npm.cmd --prefix backend run typecheck`
- PC 管理端生产构建：`npm.cmd --prefix admin-console run build`，构建成功
- 根级检查：`npm.cmd run lint`
- 租赁纯规则：`npm.cmd --prefix backend run test:rental-rules`，16 项通过
- 企业/托管定向契约：`enterprise-bookings.contract.test.ts`、`hosting.contract.test.ts`、`admin-hosting-operations.contract.test.ts`，15 项通过
- 四端房车类型字典与租赁契约同步检查通过
- `npx --no-install prisma migrate status --schema prisma/schema.prisma` 已识别 8 份待应用租赁迁移，迁移文件均位于后端实际目录
- 全量 `npm.cmd test` 已实际执行到后端回归：runtime 80/80 通过；后端 186 个文件、991 项中 860 通过、131 失败；失败集中在既有合作、服务目录、经营分配、媒体和其他非租赁存量路由，未将全量测试标记为通过

## 已完成的生产准备证据

- 一次性隔离库迁移与精确清理已完成：重写历史约束迁移移除依赖 `SUPER` 的 trigger 创建，当前 12 份迁移全部成功应用，临时库已删除
- 企业隔离 HTTP 契约：`node ../scripts/run-backend-tests.mjs tests/enterprise-bookings.contract.test.ts` 完成；11 份迁移成功应用、seed 完成，3 个测试全部通过；测试库 `daodao_test_run_a0b6b7347dcf40d894c512ac` 已清理
- 企业/托管隔离 HTTP 套件：`enterprise-bookings.contract.test.ts`、`admin-hosting-operations.contract.test.ts`、`hosting.contract.test.ts` 共 3 个文件、15 项全部通过；11 份迁移、seed 成功，临时库已清理
- 费用中心隔离 HTTP 套件：`admin-value-fees.contract.test.ts`、`customer-value-fee-service.test.ts`、`rental-value-fee-pricing.test.ts` 共 3 个文件、8 项全部通过；当前 12 份迁移、seed 成功，临时库已清理
- 租赁纯规则：`npm.cmd --prefix backend run test:rental-rules`，3 个文件、16 项全部通过
- 履约/支付/订单定向回归：订单契约 22 项、履约契约 13 项、支付/在线支付/车辆验收契约 39 项全部通过（合计 74 项）；履约测试 fixture 已补齐双保证金冻结前置，订单断言已切换为建单不锁库存规则。
- 全量测试：`npm.cmd test` 的 runtime guard 80 项全部通过；后端全量进入 182 个文件，845/977 项通过、132 项失败，失败主要集中在既有合作/佣金/销售等非租赁路由及一处系统测试 schema 漂移；因后端阶段失败，PC/移动/小程序全量阶段和隔离 HTTP 总编排未继续，不能视为全量通过。
- 跨端定向：PC 费用中心 2 个测试文件、11 项全部通过；小程序 `test:ui` 161 项全部通过；移动管理端 lint/scaffold 检查通过。
- 小程序隔离 HTTP：`ISOLATED_HTTP_SUITES=mini npm.cmd run test:isolated-http` 中租赁 P0 真实 API 8/8、P1 内容/支持 2/2、P2 托管 2/2 通过；费用封顶快照契约已补齐新费用中心字段并通过。总 suite 后续 crowdfunding P2 路由缺失而退出，非租赁。
- 移动管理端隔离 HTTP：`ISOLATED_HTTP_SUITES=mobile npm.cmd run test:isolated-http` 成功启动隔离后端、完成 11 份迁移、通过 `/ready` 身份探针，未登录访问费用目录返回 401，登录读取返回 6 项，首次更新成功、复用旧版本更新返回 409；测试库已清理。
- 订单契约复核：按“建单不锁库存、取消无锁可释放”规则修正 3 个旧断言后，`orders.contract.test.ts` 22 项全部通过；履约契约 13 项也已全部通过。

## 尚未放行

## 计划剩余项审查

- 租赁状态审查结论：计划第 76 项已完成。订单主链写入已统一为 `pending/ready/in_use/suspended/settled_pending_payment/completed/cancelled`；支付回调、转账凭证、库存确认分别使用支付轴和库存决策轴，不再把 `paid/confirmed/refunded` 写入租赁 `Order.status`。其他业务实体的同名状态未改动。
- 状态轴回归：履约契约 13/13、在线支付契约 15/15 通过；支付成功但库存未确认保持 `pending`，库存确认且足额支付进入 `ready` 并锁车。
- 第一批 diff 审查结论：已完成静态范围核对和代码质量验证，但当前工作树改动横跨租赁后续批次、费用中心、企业/托管及四端文件，不能把整棵工作树直接认定为第一批范围完成。
- 迁移回滚审查结论：12 份迁移只在隔离 MySQL 临时库验证并已精确清理；尚未执行持久库备份恢复或逆向 SQL 演练，不能使用删除 migration 作为回滚证据。
- 已完成独立临时库备份/恢复验证：12 份迁移应用成功，使用 `mysqldump --no-tablespaces` 备份并恢复到第二临时库，核对两库均为 190 张表；两个临时库已精确删除，未触碰 `daodao_dev`。由于账号缺少 `PROCESS` 权限，验证明确使用 `--no-tablespaces`，不把 tablespace 导出能力宣称为已验证。

- 当前 `daodao_dev` 明确未应用上述迁移；本轮未直接修改开发库
- PC Playwright 隔离套件已实际执行：隔离编排完成 11 份迁移、seed、身份校验并运行 25 个 PC 用例；整套仍有 25 项存量失败。租赁费用中心已通过独立专项筛选（1/1），整套失败主要来自既有合作、托管、营地、支付和钱包页面/路由。
- 租赁费用中心专项 E2E 已通过：`ADMIN_CONSOLE_E2E_GREP=增值费用 ISOLATED_HTTP_SUITES=pc npm.cmd run test:isolated-http`，1/1 通过；隔离编排补齐 PC 来源 CORS 后浏览器登录与费用新增、封顶、回显、取消删除流程均通过。
- HTTP 跨端写入回归及并发支付/库存验证
- 微信、支付宝真实渠道回调
- 小程序、移动管理端真机/HBuilderX 产物验收
- 监控、告警、发布和回滚演练

以上项目完成前，业务线保持开发状态，不标记为生产可交付。
