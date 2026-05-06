# 叨叨房车 PC 管理端前端技术方案

**版本**: v1.0.0  
**更新日期**: 2026-04-09  
**状态**: 当前唯一有效版本  
**对应产品文档**: `PC管理端产品需求与设计文档.md`

---

## 1. 方案目标

本方案用于支撑新的 PC 管理端产品文档，目标是：

- 为尚未开工的 `admin-console` 提供一套可直接落地的前端方案
- 保证前端结构与小程序真实业务域一一对应
- 避免旧技术栈文档中的过度设计、错误部署示例和脱离现状的能力规划

本方案只覆盖 PC 管理端首期建设，不覆盖：

- 实时 IM 客服控制台
- AI 风控引擎
- AI 内容审核
- 大屏 BI 系统

---

## 2. 技术选型原则

### 2.1 原则

- 简单优先：优先使用团队熟悉、稳定、文档完善的技术
- 模块清晰：按业务域拆模块，不按页面零散堆积
- 后端主导规则：所有业务规则由接口返回，前端只负责展示和交互
- 审核友好：重点页面要适合处理时间轴、附件、日志、审批意见
- 可演进：首期先完成运营闭环，二期再考虑实时能力和智能化

### 2.2 建议栈

- Vue 3
- TypeScript
- Vite
- Element Plus
- Vue Router
- Pinia
- Axios
- ECharts
- dayjs
- SheetJS
- Sass/SCSS
- Vitest
- Playwright

说明：

- 不在文档里写死具体库版本，实际版本以初始化项目时的团队基线和锁文件为准
- 旧文档中的精确版本号和示例配置已不再作为约束

---

## 3. 前端总体架构

### 3.1 应用形态

- 单体 Web SPA
- 首期只支持 PC 浏览器，不设计移动自适应后台
- 统一登录入口，登录后按角色动态展示菜单与路由

### 3.2 分层结构

- `App Shell`
  - 登录、主布局、导航、面包屑、标签页、全局搜索、全局消息
- `Business Modules`
  - 每个业务域拥有独立的页面、类型、API 和组件
- `Shared Layer`
  - 通用表格、表单、时间轴、附件、状态标签、导出、权限指令
- `Infrastructure`
  - 请求封装、鉴权、路由守卫、字典缓存、审计埋点、错误处理

### 3.3 推荐目录

```text
admin-console/
  src/
    app/
    router/
    layouts/
    modules/
      dashboard/
      users/
      stores/
      vehicles/
      products/
      orders/
      hosting/
      crowdfunding/
      marketing/
      community/
      finance/
      notifications/
      system/
    shared/
      api/
      components/
      composables/
      directives/
      types/
      utils/
      constants/
    styles/
    tests/
```

说明：

- `modules` 按业务域划分，不再使用“页面类型目录”主导结构
- `shared/api` 只放基础请求能力；各模块 API 放回各自模块目录

---

## 4. 模块与路由设计

### 4.1 一级路由

- `/dashboard`
- `/users`
- `/stores`
- `/vehicles`
- `/products`
- `/orders`
- `/hosting`
- `/crowdfunding`
- `/marketing`
- `/community`
- `/finance`
- `/notifications`
- `/system`

### 4.2 路由权限

每个路由必须至少挂载：

- `requiresAuth`
- `moduleCode`
- `actionCode`
- `dataScopeType`

示例：

```ts
{
  path: '/orders/incidents',
  component: () => import('@/modules/orders/pages/IncidentListPage.vue'),
  meta: {
    requiresAuth: true,
    moduleCode: 'orders',
    actionCode: 'incident.review',
    dataScopeType: 'store_or_above'
  }
}
```

### 4.3 菜单策略

- 菜单由后端权限树或本地权限映射生成
- 同一模块下的列表页、详情页、审核页、配置页保持固定命名
- 详情页默认隐藏在菜单中，但可从列表跳转进入

---

## 5. 状态管理策略

### 5.1 Pinia 使用边界

Pinia 只负责：

- 当前登录信息
- 权限与数据范围
- 全局字典缓存
- 页面级筛选器持久化
- 全局 UI 状态

Pinia 不负责：

- 替代所有服务端数据列表
- 长列表数据的全局缓存
- 用本地状态硬编码业务规则

### 5.2 服务端数据管理

推荐使用“模块 API + 查询 composable”的轻模式：

- 列表页自己管理分页、筛选、排序
- 详情页自己拉取详情、日志、附件、关联单据
- 审核页只缓存当前单据，不保留跨页面脏状态

### 5.3 字典与模板缓存

以下数据可做短期缓存：

- 角色
- 状态字典
- 门店列表
- 城市列表
- 保险方案模板
- 优惠券分类
- 会员权益模板

缓存变更必须支持手动刷新与失效控制。

---

## 6. API 设计约束

### 6.1 管理端接口命名

建议后台单独提供管理端命名空间：

- `/api/admin/v1/users/*`
- `/api/admin/v1/orders/*`
- `/api/admin/v1/hosting/*`
- `/api/admin/v1/crowdfunding/*`

这样可以避免直接复用小程序接口导致字段不足、权限混乱和审计缺失。

### 6.2 接口返回要求

管理端接口必须支持：

- 分页
- 多条件筛选
- 排序
- 审计字段
- 附件列表
- 操作日志
- 状态时间轴

### 6.3 前端约束

- 禁止在前端写死分成比例、保险价格、服务费、异地还车费率
- 禁止在前端维护订单状态映射的“第二套业务真相”
- 前端所有状态展示都应来自后端标准字典或标准状态码

### 6.4 文件上传

上传能力必须统一封装，支持：

- 图片
- PDF
- 转账凭证
- 证件材料
- 审核附件

上传组件统一输出：

- 文件名
- URL
- 媒体类型
- 文件大小
- 上传人
- 上传时间

---

## 7. 页面模式

### 7.1 列表页

所有列表页统一由以下区域组成：

- 统计卡片
- 筛选区
- 表格区
- 批量操作区
- 导出区

适用于：

- 用户、门店、车辆、订单、托管申请、众筹项目、优惠券、财务流水

### 7.2 详情页

详情页统一采用“主单据 + 时间轴 + 附件 + 关联单据”的布局。

适用于：

- 订单详情
- 异常单详情
- 托管申请详情
- 众筹项目详情
- 提现详情

### 7.3 审核页

审核页必须具备：

- 申请信息
- 证据材料
- 历史处理记录
- 审核意见输入
- 审核结果按钮
- 风险提示区

自有车托管审核页当前 MVP 约束：

- “审核通过”按钮文案为“通过并生成核验任务”。
- 审核通过响应必须消费 `fulfillmentTaskId`、`fulfillmentTaskNo`、`fulfillmentTaskStatus`。
- 如返回核验任务，页面跳转到 `/fulfillment/tasks?taskId=...&taskNo=...&autoAssign=1`，复用履约任务指派能力。
- 驳回仍停留在 owner-car 审核域，不生成 `hosting_verify` 任务。

### 7.4 配置页

配置页必须区分：

- 当前生效版本
- 草稿版本
- 生效时间
- 变更说明
- 操作人

适用于：

- 分成模板
- 优惠券模板
- 会员权益
- 异地还车规则
- 通知模板

---

## 8. 关键前端能力

### 8.1 权限指令

需要统一提供：

- `v-permission`
- `v-scope`
- `useCan()`

用于控制按钮、列、菜单、路由入口。

### 8.2 业务组件

建议沉淀以下共享组件：

- 审核状态标签
- 订单时间轴
- 附件墙
- 费用明细表
- 审核意见框
- 变更记录抽屉
- 门店能力标签组
- 众筹进度卡
- 结算对账差异提示

### 8.3 审计埋点

以下动作前端必须带操作原因或确认弹窗：

- 退款
- 提现审核
- 分润冻结/解冻
- 账号封禁
- 项目下架
- 规则生效

---

## 9. 测试与质量要求

### 9.1 最低要求

- ESLint
- TypeScript 类型检查
- 单元测试覆盖通用工具、状态格式化、金额计算、权限判断
- E2E 覆盖登录、列表检索、审核、退款、导出、配置生效

### 9.2 优先测试场景

- 订单筛选与多状态组合
- 续租审批
- 故障/事故异常单处理
- 托管申请审核与 owner-car `hosting_verify` 任务跳转指派
- 众筹项目审核与份额交易监管
- 优惠券模板配置与生效
- 提现审核与导出

### 9.3 Mock 约束

- 允许在开发初期使用 Mock
- Mock 数据必须按模块存放
- 一旦后端联调完成，禁止页面继续依赖硬编码常量

---

## 10. 部署建议

### 10.1 构建原则

- 构建流程必须包含“安装依赖 → 复制源码 → 执行打包”
- 旧文档中的 Docker 示例不可再使用

### 10.2 推荐构建流程

```dockerfile
FROM node:20-alpine AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build

FROM nginx:stable-alpine
COPY --from=build /app/dist /usr/share/nginx/html
COPY nginx.conf /etc/nginx/nginx.conf
EXPOSE 80
CMD ["nginx", "-g", "daemon off;"]
```

### 10.3 环境划分

- `development`
- `staging`
- `production`

管理端环境变量至少包含：

- API Base URL
- 文件上传地址
- OSS/CDN 地址
- 是否开启 Mock
- 构建版本号

---

## 11. 交付顺序建议

### P0 基础底座

- 项目脚手架
- 登录与权限
- 主布局
- 字典与基础组件

### P1 运营闭环

- 用户与账号
- 门店
- 车辆
- 商品配置
- 订单与售后
- 托管
- 众筹
- 财务基础

### P2 增长与治理

- 营销与会员
- 内容审核
- 通知与帮助
- 报表增强

### P3 扩展能力

- 高级风控
- 智能化辅助
- 实时客服

---

## 12. 方案维护规则

- 技术方案必须与产品文档同步更新
- 不再维护任何旧版平行技术文档
- 若未来引入新依赖，必须先说明其解决的具体问题，而不是为了“更先进”
