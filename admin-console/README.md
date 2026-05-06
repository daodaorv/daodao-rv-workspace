# admin-console

## 项目用语规范

- 本项目是中文 PC 管理端，面向运营人员可见的导航、模块标识、页面标题、按钮、空状态、toast、弹窗和错误提示必须使用中文。
- 英文仅保留在代码标识、接口路径、状态码、脚本命令、测试名称和第三方专有名词中。
- PC 管理端统一称为“PC 管理端”或“运营控制台”；履约首页称为“履约工作台”；任务调度页称为“履约协同任务”。
- 与移动管理端联动时，`hosting_verify` 在界面上统一描述为“自有车现场核验”，不得显示 `Owner-car verification`。

## 2026-04-18 审核协同补充
- 订单审核页在线下转账凭证审核通过后，如果后端返回 `fulfillmentTaskId`，会直接跳转到 `/fulfillment/tasks` 并进入任务指派流。
- 履约任务页会读取 `taskId`、`taskNo`、`autoAssign` 查询参数，自动提示目标任务并在可指派时直接带入指派表单。

`admin-console` 当前已从“文档 + 前端骨架”推进到“可接真实 backend 的最小 PC 管理端”。

## 当前范围
- 真实登录与会话恢复
- 工作台读取真实 profile / 城市 / 门店数据
- 订单列表
- 订单详情
- 支付审核最小页

## 目录说明
- `src/api/`：真实 backend API 包装
- `src/modules/`：按业务模块拆分页面
- `src/layouts/`：管理端壳层与导航
- `tests/`：Vitest 单测
- `scripts/real-api-smoke.mjs`：真实 backend smoke

## 常用命令
- `npm install`
- `npm run dev`
- `npm run typecheck`
- `npm test`
- `npm run build`
- `npm run test:smoke`
- `npm run test:e2e`

## 2026-04-23 owner-car seed smoke
- `npm run test:smoke` 已覆盖固定自有车托管 seed：`HOCSEEDPENDING`、`HOCSEEDVERIFY`、`HOCSEEDVERIFIED`。
- 审核通过自有车申请时，当前真实契约是 `verify_pending`，并返回 `fulfillmentTaskId`、`fulfillmentTaskNo`、`fulfillmentTaskStatus=pending`；不再把通过态断言为旧的 `approved`。
- 单独连接 `http://127.0.0.1:3001/api` 时请确保 backend 已重启到当前 Prisma Client；完整回归优先使用根级 `npm test` 的隔离 backend。

## 当前验证策略
- `typecheck`：`vue-tsc --noEmit`
- `test`：`vitest run`
- `test:smoke`：Node 直连本地 backend，覆盖真实登录、城市 / 门店、订单列表、订单详情、取消 / 删除闭环
- `test:e2e`：保留 Playwright 入口，用于后续浏览器级流程验证

## 环境要求
- 默认读取 `.env` / `.env.example` 中的 `VITE_API_BASE_URL`
- 当前本地联调基准地址：`http://127.0.0.1:3001/api`

## 当前状态
- 已完成订单节点最小接入
- 已通过 API / 路由 / 状态工具测试
- 已通过 `typecheck`、`build`、真实 API smoke

## 下一步
- 进入支付创建 / 支付状态回查 / 转账凭证上传节点
- 在订单审核页之上补支付审核真实动作
- 再补浏览器级端到端 smoke
