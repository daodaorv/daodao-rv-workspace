# 取还车服务开发验证记录

**开发交付口径：** 日常本地启动必须提供当前实施计划中的完整功能。取还车服务默认进入「服务项目 / 服务单」，后端及管理端、移动端的本地配置均启用新版。仅迁移菜单、仅合入代码或仅在隔离测试中打开开关，不算开发交付。发布审批、灰度及真机现场验收单独记录，不用于推迟本地功能。旧环境更新配置后须重启前后端，静态产物须重新构建。

### 本次触发规则修订的本地验收条件（待验证）

1. 在 PC 新增、编辑项目均无触发选项，保存后重开仍正确，历史单保留快照。
2. 自有单取还车、改期、重复事件分别验证；同一节点不重复生成。
3. 合作商分别验证仅提供到场交车、仅明确时间、同时满足及两者均无。前三种自动发起，后一种不凭空安排定时任务。
4. 临时车辆由门店在移动端选项，核对合作方归属及应收；小程序扫码成功后对照支付状态，取消、失败或重复回调不多计收入。

使用同一业务单号核对数据库和各端记录；历史检查不能替代本次验证。

以下为 2026-12-11 在开发工作区复核的结果，不代表已启用报价或账务，也不替代现场验收。

| 检查 | 结果与范围 |
| --- | --- |
| `npm run lint` | 退出码 0。四端车型字典和租赁契约一致；ESLint 检查 1123 个文件，阻断项和存量警告均为 0。 |
| `npm run typecheck` | 退出码 0。后端、管理台和小程序通过类型检查；移动管理端执行结构、Vue 脚本与模板检查（69 个页面、121 个文件）。 |
| `npm --prefix admin-console run build` | 退出码 0。管理台生产构建成功；存在压缩后超过 500 kB 的分块警告。 |
| `backend/tests/handoff-finance.contract.test.ts` | 隔离库复跑 1/1 通过并确认清理。组合用例覆盖完工分账、快照币种及金额、重试、独立收付款、减免冲销和按店导出。 |
| `legacy-inventory.sql` | 在迁移并填充种子数据的一次性 MySQL 库中，使用 `prisma db execute` 完整执行只读事务成功，随后确认清库。本项验证脚本可执行，不验证生产数量。 |
| `npm --prefix backend test -- handoff` | 9 个文件、33 项全部通过，隔离库清理已确认。跨店平台单连续取消两次，仅首次产生变更；两店执行人各收到一条通知，已完工行保留。 |

车辆档期互斥的专项结果见[库存验证记录](./inventory-verification.md)。真机与现场验收按要求暂缓，不计为通过。

浏览器回归：在隔离环境启用取还车开关，以 Chromium 执行 PC 套件（名称过滤 handoff）。11/11 通过，包含独立查验建单及改期、项目维护、折扣、账务、停车、改期、合作方仅还车委托及相邻交接流程；临时数据库清理已确认。此结果不代表微信真机或生产灰度验收。

全仓复验：根目录 npm run check:full 退出码 0，管理台生产构建成功；默认 Chromium 39 项通过、8 项按开关跳过。上述开关开启的专项运行独立计数，不将默认跳过项填作通过。

库存释放逻辑合入工作区后，重新执行 `node scripts/run-backend-tests.mjs handoff`：10 个文件，35/35 项通过，退出码 0；隔离库清理已确认。此为后端 handoff 套件结果。

### 开发复核索引（按实施阶段）

| 阶段 | 实现与可复核证据 |
| --- | --- |
| 0、1：规则、入口与契约 | `wireframe.html` 展示项目与服务单入口；`contract-map.md` 映射旧路由、字段、权限边界与幂等键；`legacy-inventory.sql` 用于只读盘点。生产数量和业务签字不使用种子数据代填。 |
| 2：模型和定价 | `backend/prisma/schema.prisma` 定义项目版本、服务行、停车段及财务记录；`handoff-parking-pricing.test.ts` 同时断言两套价格、跨午夜与分段边界；`handoff-line-settlement.test.ts` 验证服务行分账。 |
| 3：派单、执行与库存 | `handoff-platform-plan.ts`、`handoff-plan-recovery.ts` 和 `handoff-schedule-worker.ts` 负责计划、补派、到期待办；`handoff-execution.ts` 写入履约凭证与审计。`handoff-parking.contract.test.ts` 用实际租赁交车事件关闭停车区间；库存来源隔离另见库存验证记录。 |
| 4：管理与自助 | `admin-console/tests/e2e/handoff-catalog.spec.ts` 与 `partner-handoff.spec.ts` 覆盖项目目录和合作方入口；`handoff-projects.contract.test.ts` 检查跨店服务单只返回本站任务与门店价。 |
| 5：审批与账务 | `handoff-discount-requests.ts` 区分批准、拒绝和撤回；`handoff-finance.contract.test.ts` 及 PC 的 `handoff-discount.spec.ts`、`handoff-finance.spec.ts` 对应审批和账务流程。 |
| 6：切换准备 | `handoff-cutover.ts`、`handoff-cutover.test.ts`、`rollout-inspection.sql` 与 `rollout-runbook.md` 分别对应开关、隔离验证、巡检和灰度步骤；不据此认定生产切换已经执行。 |

库存释放改动后的仓库复核：`npm run lint`、`npm run typecheck` 均退出 0；ESLint 检查 1124 个文件，无阻断项或警告。

外部交接签收与移动端重试改动后，根目录 `npm run check:full` 复跑退出 0（开发机日志：`tmp/handoff-development-recheck.log`）。后端 138 个测试文件通过，移动管理端 63 项通过；默认 Chromium 39 项通过、8 项跳过，管理台生产构建成功。构建仍有大于 500 kB 的分块警告。

最终补跑：在隔离库开启取还车功能，Chromium 的 handoff 组 11/11 通过，无跳过，临时库已清理（`tmp/handoff-enabled-final.log`）。开发交付与生产放行分开：真机、现场业务验收、生产备份及灰度执行均不据此签收。
