# 契约同步说明

更新日期：2026-05-11

## 单一事实源
以下文件仍然是当前跨端开发必须优先遵守的契约锚点：

1. `E:\daodaorv\跨端共享业务定义.md`
2. `E:\daodaorv\miniprogram\types\enums.ts`
3. `E:\daodaorv\miniprogram\docs\小程序端API.md`
4. `E:\daodaorv\backend\docs\小程序端联调清单-v1.0.md`
5. `E:\daodaorv\backend\docs\三端后端总体规划-v1.0.md`
6. `E:\daodaorv\admin-console\PC管理端产品需求与设计文档.md`
7. `E:\daodaorv\admin-console\PC管理端前端技术方案.md`
8. `E:\daodaorv\mobile-admin\移动管理端需求文档-v3.0.md`

## 当前执行规则
- 小程序仍然是业务锚点，字段名、状态码、接口路径优先以小程序真实调用为准。
- backend 同时兼容 `/v1/*` 与 `/api/v1/*`。
- 订单共享状态仍使用当前 canonical 集合：`pending`、`paid`、`confirmed`、`ready`、`in_use`、`completed`、`cancelled`、`refunded`。
- 金额对外统一返回“元”，数据库内部继续用“分”存储。
- 支付待审不再扩展新的订单主状态，管理端通过 `paymentSummary`、`transferProofSubmitted`、`transferProofs` 等支付摘要字段识别。

## 当前已闭环节点
截至 2026-04-20，以下节点已具备“真实 backend + 前端接入 + 自动化验证”闭环：

1. P0 认证与用户资料
2. P0 城市与门店
3. P0 车辆列表、详情、收藏、库存锁定
4. P0 订单创建、价格试算、列表、详情、取消、删除、状态刷新
5. P0 支付创建、支付状态回查、转账凭证上传
6. P0 头像上传、驾驶证/核心资料上传
7. P1 首页内容位：`banners` / `notices`
8. P1 社区主链路：列表、详情、评论、点赞、收藏、发布、用户主页、关注、图片上传
9. P1 PC 管理端首页内容配置页：`/content/home`
10. P1 租车须知：`GET/PUT /api/v1/rules/rental`
11. P1 联系人：`GET/POST/PUT/DELETE /api/v1/contacts`
12. P1 门店详情补齐：`GET /api/v1/stores/{id}` 已补 `openingDate`
13. P1 PC 管理端租车须知配置页：`/content/rental-rules`
14. P1 履约协同最小工作台：PC 派发 `pickup/return` 任务，mobile-admin 读取并推进真实任务状态
15. P1 支付审核动作闭环：小程序提交转账凭证后，PC 管理端可真实执行通过/驳回
16. P1 小程序支付审核结果反馈闭环：订单详情、订单列表、转账页、收银台已接入审核状态展示与重传入口
17. P2 钱包 / 提现最小闭环：小程序余额总览、流水、提现申请；PC 管理端提现审核；backend 真实记账与审核回写
18. P2 托管中心最小闭环：小程序热门车型、车型详情、新车申请、车型预约、自有车托管申请；PC 管理端托管购车申请与自有车申请审核；backend 真实车型、门店、自有车申请与审核接口
19. P2 众筹中心最小闭环：小程序众筹车型、项目创建、项目列表/详情、认购、我的项目/份额/统计；PC 管理端众筹项目审核；backend 真实项目与认购接口
20. P2 营地最小闭环：小程序营地列表、详情、预订、支付跳转、订单详情；PC 管理端营地预订工作台；backend 真实营地/预订/支付/管理端查询接口
21. P1/P2 特惠套餐最小后端闭环：`GET /api/v1/special-offers`、`GET /api/v1/special-offers/{id}`、`GET /api/v1/special-offers/{id}/availability`、`POST /api/v1/special-offers/calculate-price`、`POST /api/v1/special-offers/orders`
22. P1/P2 优惠券最小闭环：小程序优惠券商城、我的优惠券、订单选券已接真实 backend coupon 接口。
23. P1/P2 分享推广最小闭环：小程序推广中心、邀请码、邀请统计/记录、分享统计/历史、成就、佣金预览与小程序码已接真实 backend share/invite 接口。
24. P1 订单异常处理最小闭环：小程序续租页与车辆异常申报页已接真实 backend 续租试算/申请与事故故障申报接口，backend 新增真实 `OrderExtensionRequest` / `OrderIncidentReport` 真相表与合同测试。
25. P2 会员与帮助中心最小闭环：小程序会员页自动续费开关、帮助文章“有帮助”反馈已接真实 backend membership/help 接口，并补齐 backend 合同测试。
26. P0/P1 认证前端真实接口闭环：小程序 auth composables 中验证码发送、验证码登录、用户名登录、微信/支付宝/抖音一键登录已切到真实 `api/auth.ts`，不再保留前端 mock 调用 TODO。
27. P2 会员购买/续费最小闭环：backend 已补 `purchase/renew` 最小契约，小程序会员购买页已改为真实下单；余额支付直接完成会员开通/续费，第三方支付阶段当前明确提示“待接入，但订单已创建”，不再伪造整段假支付成功流程。
28. P2 评价中心最小闭环：backend 已补 `ratings` 最小 CRUD 契约，小程序评价列表删除动作和评价提交链路已接真实接口，并补齐 backend 合同测试。
29. P0/P1 协议查看落点闭环：登录、注册、设置页中的“用户协议 / 隐私政策”入口已从 toast 占位改为跳转真实帮助文章页，backend help 文章源已补对应协议内容。
30. P1 帮助中心搜索最小闭环：小程序帮助首页搜索框已接真实 `GET /api/v1/help/search` 结果列表，不再只是 toast 占位。
31. H5 第三方登录提示收口：H5 登录页第三方入口已从“登录开发中”改为明确引导用户使用已落地的手机号验证码/密码登录，避免误导性占位提示。
32. P2 营地优惠券最小闭环：营地预订页已接真实优惠券选择页，backend 营地预订服务开始按 `couponId` 校验并写入真实抵扣金额。
33. P2 钱包充值最小闭环：`POST /api/v1/wallet/recharge` 已落地，小程序钱包页充值入口已从"暂未开放"改为真实充值弹窗 + 余额入账。
34. P2 众筹份额市场与收益提现最小闭环：backend 已补 `GET /api/v1/crowdfunding/shares/:id`、`GET /api/v1/crowdfunding/share-market`、`POST /api/v1/crowdfunding/shares/sell`、`POST /api/v1/crowdfunding/shares/:id/buy`、`POST /api/v1/crowdfunding/shares/:id/cancel`、`GET /api/v1/crowdfunding/income-records`、`POST /api/v1/crowdfunding/withdraw`、`POST /api/v1/crowdfunding/self-use/book`、`GET /api/v1/crowdfunding/self-use/available-dates`。份额详情已接真实数据；份额市场/出售/购买/取消/提现/自用预约当前返回"即将上线"明确提示，不再是前端 mock 假成功。小程序自用预约页已从 setTimeout mock 改为真实 API 调用。
31. P2 众筹份额详情联系卖家闭环：份额详情页已优先消费项目真实 `contactPhone/contactName` 并提供拨号动作，不再停留在“联系卖家功能开发中”占位。

## P1 现行契约结论

### 首页内容位
- `GET /api/v1/miniprogram/banners`
- `PUT /api/v1/miniprogram/banners`
- `GET /api/v1/miniprogram/notices`
- `PUT /api/v1/miniprogram/notices`
- 小程序首页轮播和公告已改为真实接口。
- `admin-console` 已提供最小配置页，保存需要管理员 token。

### 社区主链路
- `GET /api/v1/community/posts`
- `GET /api/v1/community/posts/:id`
- `POST /api/v1/community/posts`
- `POST /api/v1/community/posts/:id/like`
- `POST /api/v1/community/posts/:id/unlike`
- `POST /api/v1/community/posts/:id/favorite`
- `POST /api/v1/community/posts/:id/unfavorite`
- `GET /api/v1/community/posts/:id/comments`
- `POST /api/v1/community/posts/:id/comments`
- `GET /api/v1/community/users/:id/profile`
- `POST /api/v1/community/users/:id/follow`
- `POST /api/v1/community/users/:id/unfollow`
- `POST /api/v1/community/upload/image`

### P1 Support 链路
- `GET /api/v1/rules/rental?productType=vehicle|special-offer`
- `PUT /api/v1/rules/rental`
- `GET /api/v1/contacts`
- `GET /api/v1/contacts/{id}`
- `POST /api/v1/contacts`
- `PUT /api/v1/contacts/{id}`
- `DELETE /api/v1/contacts/{id}`
- `GET /api/v1/stores/{id}` 现行详情字段已包含 `openingDate`
- `miniprogram/pages/order/confirm.vue` 已接真实租车须知接口。
- `miniprogram/pages/profile-sub/contacts.vue`、`contact-edit.vue` 已接真实联系人接口。
- `miniprogram/pages/profile-sub/contact-edit.vue` 的驾驶证正反面已改为先上传再保存联系人。
- `admin-console` 已提供最小规则配置页 `/content/rental-rules`。

### P1 履约协同链路
- `GET /api/admin/v1/workbench`
- `GET /api/admin/v1/fulfillment/assignees`
- `GET /api/admin/v1/fulfillment/tasks`
- `POST /api/admin/v1/fulfillment/tasks`
- `GET /api/ops/v1/workbench`
- `GET /api/ops/v1/tasks`
- `PUT /api/ops/v1/tasks/{id}/status`
- 当前只落地 `pickup` / `return` 两类任务，不扩展故障、清洁、维修等二期任务。
- `pickup` 任务完成后订单推进到 `in_use`，`return` 任务完成后订单推进到 `completed` 并释放车辆锁。
- `admin-console` 已落地 `/fulfillment/tasks` 任务协同页，`mobile-admin` 已落地工作台和任务中心真实接入。

### P1 订单异常处理链路
- `POST /api/v1/orders/{id}/renewal/calculate`
- `POST /api/v1/orders/{id}/renewal`
- `POST /api/v1/orders/{id}/incidents`
- backend 以真实 `Order` 为锚点新增 `OrderExtensionRequest` 与 `OrderIncidentReport`：
  - 续租只允许 `confirmed|ready|in_use` 订单提交，返回新的还车时间、日均价和续租总额。
  - 异常申报只允许 `confirmed|ready|in_use` 订单提交，最少 3 张、前端当前要求 6 张现场图；payload 固定包含 `reportType`、`description`、`images`、`contactPhone`、`location.address/latitude/longitude`。
- `miniprogram/pages/order/renewal.vue` 已从“拼支付页参数占位”收口为真实续租试算 + 续租申请提交。
- `miniprogram/pages/order/report.vue` 已从 `setTimeout` 假提交收口为真实事故/故障申报提交。
- `backend/tests/orders.contract.test.ts` 已覆盖续租试算/创建与异常申报两个合同用例。

### P0/P1 认证前端接口链路
- 小程序 `pages/auth/composables/useSmsCode.ts` 已从本地延时 mock 收口为真实 `POST /api/v1/auth/send-code`。
- 小程序 `pages/auth/composables/useLogin.ts` 已把验证码登录、用户名登录切到真实 `loginWithCode` / `loginWithUsername`。
- 小程序 `pages/auth/composables/usePlatformLogin.ts` 已把微信/支付宝/抖音平台登录切到真实 `wechatLogin` / `alipayLogin` / `douyinLogin`，不再把平台 code 误走本地 mock 分支。
- 现阶段仍沿用现有 backend 登录契约，不扩展新的账号体系；本轮目标仅为清除前端 TODO/mock，保证现有 auth API 能被真实调用。

### P2 会员与帮助中心链路
- `GET /api/v1/membership/info`
- `GET /api/v1/membership/packages`
- `GET /api/v1/membership/benefits`
- `POST /api/v1/membership/purchase`
- `POST /api/v1/membership/renew`
- `POST /api/v1/membership/enable-auto-renew`
- `POST /api/v1/membership/cancel-auto-renew`
- `GET /api/v1/help/categories`
- `GET /api/v1/help/articles`
- `GET /api/v1/help/articles/{id}`
- `GET /api/v1/help/hot`
- `GET /api/v1/help/search`
- `POST /api/v1/help/articles/{id}/helpful`
- backend 已补最小 membership/help 路由：会员信息与自动续费开关依赖 `Account.memberTagName/memberStartedAt/memberEndsAt/memberAutoRenew`；帮助中心先以真实接口 + 固定知识库常量提供列表/详情/搜索/有帮助反馈。
- `miniprogram/pages/business/membership/index.vue` 已从自动续费 mock 开关收口为真实启停接口。
- `miniprogram/pages/business/membership/purchase.vue` 已从假订单/假支付流收口为真实 purchase/renew 下单；余额支付直接完成会员开通或续费，第三方支付当前显式提示待接入，不再冒充完整支付成功链路。
- `miniprogram/pages/business/help/article.vue` 已从本地 helpful 假反馈收口为真实 helpful 上报并回写计数。
- `backend/tests/membership-help.contract.test.ts` 已覆盖会员购买、续费、自动续费启停与帮助中心分类/文章/反馈闭环。

### P2 评价中心链路
- `POST /api/v1/ratings`
- `GET /api/v1/ratings`
- `GET /api/v1/ratings/{id}`
- `PUT /api/v1/ratings/{id}`
- `DELETE /api/v1/ratings/{id}`
- backend 已补最小 `RatingReview` 真相表，支持用户自己的评价创建、列表、详情、编辑与删除。
- `miniprogram/api/rating.ts` 已统一改为返回真实 `response.data`，不再把外层响应壳泄漏给页面。
- `miniprogram/pages/business/rating/list.vue` 删除动作已从 mock 收口为真实 `DELETE /api/v1/ratings/{id}`。
- `miniprogram/pages/business/rating/create.vue` 提交继续消费真实 `POST /api/v1/ratings`，图片改为先走真实上传接口再提交评价，并携带真实 `targetName`。
- `backend/tests/ratings.contract.test.ts` 已覆盖评价创建、列表、详情、更新与删除最小闭环。

### P0/P1 协议与帮助落点
- backend help 知识库已补充：`help_user_agreement`、`help_privacy_policy` 两篇协议文章。
- `miniprogram/pages/auth/login.vue`、`pages/auth/register.vue`、`pages/profile-sub/settings.vue` 中的“用户协议 / 隐私政策”入口已统一跳转 `/pages/business/help/article?id=...`，不再停留在 toast 占位。
- `miniprogram/pages/business/help/index.vue` 搜索框已接真实 `searchHelpArticles()` 结果列表，不再只显示搜索提示 toast。
- `miniprogram/pages/auth/login.vue` 的 H5 第三方登录入口已改为明确引导用户回到已落地的手机号登录主链路，不再提示“开发中”。
- 这条闭环优先复用帮助中心现有详情页与 help API，不新造第二套协议页实现。

### P2 众筹份额详情联动
- `miniprogram/pages/hosting-sub/crowdfunding/share-detail.vue` 中的“联系卖家”入口已优先消费 `share.project.contactPhone/contactName`，有手机号时提供真实拨号确认；缺失时明确提示“卖家暂未提供联系电话”。
- 这条收口不新增 backend 二期接口，只复用现有众筹项目联系人字段，消除用户可见的“开发中”占位。

### P1 支付审核动作链路
- `POST /api/v1/payments/transfer-proof`
- `POST /api/admin/v1/payments/review`
- 线下转账复用已有 `Payment` 真相，不新增共享订单主状态：
  - 提交凭证后创建/复用 `bank_transfer` 支付单，`paymentStatus = pending`
  - 审核通过后 `paymentStatus = success`，订单推进到 `ready`
  - 审核驳回后 `paymentStatus = failed`，订单退回 `pending`，并自动取消未完成的 `pickup` 任务，允许用户重新提交凭证
- `admin-console` `/orders/review` 已从只读联调页升级为可执行通过/驳回的真实审核页。
- `mobile-admin` 不承接支付审核，继续只承担现场履约任务。
- 2026-04-18 补充约束：
  - 审核通过后 `paymentStatus = success`，订单推进到 `ready`
  - 审核通过时自动创建或复用未完成的 `pickup` 履约任务，默认进入待派发
  - 审核驳回后 `paymentStatus = failed`，订单退回 `pending`，并自动取消未完成的 `pickup` 任务
- 2026-04-19 小程序 `pages/order/detail.vue`、`pages/order/list.vue`、`pages/order/transfer-pay.vue` 已显式消费
  `paymentSummary.reviewStatus` / `paymentSummary.reviewRemark` / `latestTransferProofReviewStatus` /
  `latestTransferProofReviewRemark`，并在驳回态直接提供“重新上传凭证”入口。
- 2026-04-19 自动化进一步补齐：
  - `miniprogram/tests/contract/p0-api-contract.test.mjs` 已覆盖“驳回后重新上传凭证 -> 重新待审核 -> 再审核通过”真实契约。
  - `miniprogram/scripts/real-api-smoke.mjs` 已覆盖同链路，并通过 `runWithCleanup` 保证 smoke 中途失败时也会清理测试订单，避免污染后续 backend / admin-console / mobile-admin / miniprogram 联调回归。
  - `backend/tests/fulfillment.contract.test.ts` 在 `beforeAll` 登录后会先清理测试订单，避免上一次异常中断遗留脏数据导致履约合同测试误报库存冲突。
- 2026-04-24 自动化继续补齐“复用已有 pickup 任务”handoff 证据：
  - `backend/tests/payments.contract.test.ts` 已覆盖“审核通过时若同订单已存在 open pickup 任务，则返回 `fulfillmentTaskCreated = false` 并复用原任务，不重复创建第二条 pickup 任务”。
  - `admin-console/tests/e2e/payment-review-handoff.spec.ts` 现已同时覆盖“审核通过后新建 pickup 任务”和“审核通过后复用既有 pickup 任务”两条真实页面 handoff 路径，并完成真实指派与 mobile-admin workbench 回读。
  - `admin-console/tests/fulfillment-task-focus.spec.ts` 已补齐既有任务 handoff 下的 focus notice 分支：未分配任务、已分配可改派、已完成/已取消不可再指派。
  - 本轮证据规格：`E:\daodaorv\.omx\plans\test-spec-2026-04-24-payment-review-existing-task-handoff.md`。

## P2 现行契约结论

### 钱包 / 提现链路
- `GET /api/v1/users/wallet`
- `GET /api/v1/wallet/transactions?page&pageSize&type?`
- `POST /api/v1/wallet/withdraw`
- `GET /api/admin/v1/wallet/withdrawals?status&page&pageSize`
- `POST /api/admin/v1/wallet/withdrawals/{id}/review`
- backend 继续以 `Account.balance` 作为可用余额，提现冻结金额来自待审核提现单聚合，不单独新增第二套余额字段。
- 钱包流水现行字段：`id`、`type`、`source`、`status`、`amount`、`balance`、`description`、`relatedType`、`relatedId`、`createdAt`。
- 钱包流水现行枚举：
  - `type`: `INCOME` / `EXPENSE`
  - `source`: `ORDER_PAYMENT` / `WITHDRAWAL` / `REFUND` / `RECHARGE`
  - `status`: 至少覆盖 `pending` / `success` / `rejected`
- 提现单现行状态：`pending` / `approved` / `rejected`。
- 小程序 `pages/profile-sub/wallet.vue` 已切到真实钱包汇总、真实流水和真实提现申请；充值入口明确标记“暂未开放”，不再保留假充值成功逻辑。
- `admin-console` 新增 `/wallet/withdrawals` 最小审核页，只承接 PC 管理职责；`mobile-admin` 不新增钱包页面，继续聚焦现场履约。
- 2026-04-19 补充约束：
  - 提现申请会先扣减可用余额并写入 `WITHDRAWAL` 支出流水，待 PC 审核后再进入最终状态。
  - 驳回提现时必须自动回补可用余额，并新增 `REFUND` 收入流水，不允许人工修账。
  - 余额支付现在会真实扣减钱包余额并写入 `ORDER_PAYMENT` 流水，禁止继续沿用“支付成功但余额不变”的旧假逻辑。
- 2026-04-19 自动化进一步补齐：
  - `backend/tests/wallet.contract.test.ts` 已覆盖提现申请、PC 审核通过、PC 审核驳回。
  - `miniprogram/tests/unit/wallet.test.ts` 已覆盖钱包页提现前置校验与流水展示映射。
  - `miniprogram/tests/contract/p0-api-contract.test.mjs` 已覆盖钱包汇总、流水、提现申请、PC 驳回回补余额的真实契约。
  - `miniprogram/scripts/real-api-smoke.mjs` 已覆盖钱包提现申请 -> PC 驳回 -> 冻结金额归零的真实 smoke。
- `admin-console/tests/wallet.api.spec.ts`、`admin-console/tests/e2e/wallet-withdrawal-review.spec.ts`、`admin-console/scripts/real-api-smoke.mjs` 已覆盖提现审核 API、页面交互与真实联调冒烟。
- 2026-04-23 自动化继续补齐“审核通过”分支：
  - `admin-console/tests/e2e/wallet-withdrawal-review.spec.ts` 现已同时覆盖 `approve` / `reject` 两条真实页面审核路径。
  - `admin-console/scripts/real-api-smoke.mjs` 现已同时覆盖“提现申请 -> admin 审核通过 -> 冻结金额归零 -> `WITHDRAWAL` 流水 `status = success`”与“提现申请 -> admin 审核驳回 -> 余额回补”。
  - 本轮新增证据规格：`E:\daodaorv\.omx\plans\test-spec-2026-04-23-admin-wallet-approve-closure.md`。
- 2026-05-06 Admin Wallet Freeze Ledger
  - backend 新增 `WalletFreezeLedger` 冻结台账，PC 管理端新增用户钱包冻结创建 / 释放 / 扣减三条动作；可用余额按 `balance - activeManualFreezeAmount` 计算，`manualFrozenAmount` 只反映管理员手动冻结，不再把提现待审和手动冻结混成一层。
  - `admin-console` 用户详情同步展示 `wallet.availableBalance`、`wallet.manualFrozenAmount`、`walletFreezeLedgers`，并通过 `POST /api/admin/v1/users/:id/wallet-freezes`、`POST /api/admin/v1/users/:id/wallet-freezes/:freezeId/release`、`POST /api/admin/v1/users/:id/wallet-freezes/:freezeId/deduct` 完成闭环。
  - 公共端、`mobile-admin`、`miniprogram` 不新增冻结管理入口；`/api/v1/*` 继续只保留用户侧钱包查询语义，`/api/ops/v1/*` 不承担钱包冻结职责，边界保持为 `public/miniprogram -> /api/v1/*`、`PC admin -> /api/admin/v1/*`、`mobile-admin -> /api/ops/v1/*`。
  - 验证结果：`npm --prefix mobile-admin test -- tests/unit/api-logic.test.mjs`、`npm --prefix miniprogram run test:contract`、`npm run lint`、`npm run typecheck`、`npm test` 全部通过；后端链路由 `backend/tests/admin-users.contract.test.ts`、`backend/tests/wallet.contract.test.ts` 覆盖，PC 页面与接口由 `admin-console/tests/admin-users.api.spec.ts`、`admin-console/tests/admin-users-page-flow.spec.ts` 覆盖。

### 托管中心最小闭环
- `GET /api/v1/hosting/models/popular`
- `GET /api/v1/hosting/models/{id}`
- `POST /api/v1/hosting/new-car/apply`
- `POST /api/v1/hosting/models/booking`
- `GET /api/admin/v1/hosting/purchase-applications?status&page&pageSize`
- `POST /api/admin/v1/hosting/purchase-applications/{id}/review`
- `GET /api/v1/hosting/stores?cityId=...`
- `POST /api/v1/hosting/old-car/apply`
- `GET /api/admin/v1/hosting/owner-car-applications?status&page&pageSize`
- `POST /api/admin/v1/hosting/owner-car-applications/{id}/review`
- 当前落地“购车托管线索 + 自有车托管申请 + 自有车现场核验任务”闭环；不扩展合同、车辆正式入库、收益结算等二期能力。
- 小程序现行页面锚点：
  - `pages/hosting-sub/new-car/index.vue`
  - `pages/hosting-sub/model-list/index.vue`
  - `pages/hosting-sub/model-detail/index.vue`
  - `pages/hosting-sub/old-car/index.vue`
- `modelId` 在小程序与 backend 之间统一按字符串传递。
- 购车托管申请现行最小提交字段：`modelId`、`name`、`phone`，并兼容 `city`、`purchaseMethod`、`budget`、`remark`。
- 车型预约现行最小提交字段：`modelId`、`name`、`phone`，并兼容 `city`、`remark`。
- 托管购车申请现行状态：`pending` / `approved` / `rejected`。
- 托管申请来源现行枚举：`new_car_apply` / `model_booking`。
- `admin-console` 最小审核页现行路由：`/hosting/purchase-applications`。
- 自有车托管申请现行最小提交字段：`licenseImage`、`photos`、`ownerName`、`phone`、`cityId`、`storeId`。
- 自有车托管申请现行状态：`pending` / `approved` / `verify_pending` / `verified` / `rejected`。其中 `approved` 仅保留兼容历史数据，当前审核通过会进入 `verify_pending` 并生成现场核验任务。
- 自有车托管现场核验任务类型：`hosting_verify`；任务状态复用 `pending` / `accepted` / `in_progress` / `completed` / `cancelled`。
- `admin-console` 自有车托管审核页现行路由：`/hosting/owner-car-applications`。
- `mobile-admin` 不承接后台资料审核，但承接 PC 指派后的 `hosting_verify` 现场核验任务。
- 2026-04-20 自动化补齐：
  - `backend/tests/hosting.contract.test.ts` 已覆盖热门车型、车型详情、新车申请、车型预约、PC 审核。
  - `miniprogram/tests/unit/hosting.test.ts` 已覆盖 payload 构造、手机号校验、车型列表/详情容错映射。
  - `miniprogram/tests/contract/p2-hosting-contract.test.mjs` 已覆盖小程序购车托管申请、车型预约、PC 审核真实契约。
  - `miniprogram/scripts/real-api-smoke.mjs` 已覆盖热门车型、车型详情、新车申请、车型预约以及 PC 侧待审核可见性。
  - `admin-console/tests/hosting.api.spec.ts`、`admin-console/tests/e2e/hosting-purchase-review.spec.ts`、`admin-console/scripts/real-api-smoke.mjs` 已覆盖托管申请列表、审核 API、页面交互与真实联调冒烟。
- 2026-04-21 owner-car 自动化补齐：
  - `backend/tests/hosting.contract.test.ts` 已补齐城市门店、自有车托管申请、PC 审核以及 `applicant.phone` 契约断言。
  - `miniprogram/tests/unit/hosting.test.ts` 已补齐自有车托管 payload、图片字段与门店选择映射。
  - `miniprogram/tests/contract/p2-hosting-contract.test.mjs` 已补齐小程序自有车托管申请与 PC 审核真实契约。
  - `miniprogram/scripts/real-api-smoke.mjs` 已补齐 owner-car 提交后在 PC 侧待审核可见性 smoke。
  - `admin-console/tests/hosting.api.spec.ts`、`admin-console/tests/e2e/hosting-owner-car-review.spec.ts`、`admin-console/tests/router.spec.ts`、`admin-console/tests/app-shell-navigation.spec.ts`、`admin-console/scripts/real-api-smoke.mjs` 已覆盖自有车托管审核 API、页面交互、路由导航与真实联调冒烟。
  - 2026-04-22 起 `admin-console/tests/e2e/hosting-owner-car-review.spec.ts` 已从 `page.route` mock 切换为“真实创建申请 -> 页面审核通过 -> 后端 approved 列表可见”的真实后台联调 e2e，并纳入根级 `npm test` 闸门。
- 2026-04-23 self-use 驳回自动化补齐：
  - `backend/tests/hosting.contract.test.ts` 继续作为“驳回后不生成订单”的后端合同锚点。
  - `admin-console/tests/hosting.api.spec.ts` 已补齐 `reviewHostingSelfUseRequest(action = reject)` 的包装层契约。
  - `admin-console/tests/e2e/hosting-self-use-review.spec.ts` 现已同时覆盖 self-use `approve` / `reject` 两条真实页面审核路径。
  - `admin-console/scripts/real-api-smoke.mjs` 已补齐“self-use 提交 -> admin 驳回 -> rejected 列表可回查 -> 不返回订单/任务号”的真实 smoke，并输出 `rejectedSelfUseApplicationNo`。
- 2026-04-23 purchase / owner-car 驳回自动化补齐：
  - `admin-console/tests/hosting.api.spec.ts` 已补齐 `reviewHostingOwnerCarApplication(action = reject)` 包装层契约；购车驳回包装层契约继续沿用现有用例。
  - `admin-console/tests/e2e/hosting-purchase-review.spec.ts` 现已同时覆盖 purchase `approve` / `reject` 两条真实页面审核路径。
  - `admin-console/tests/e2e/hosting-owner-car-review.spec.ts` 现已同时覆盖 owner-car `approve` / `reject` 两条真实页面审核路径。
  - `admin-console/scripts/real-api-smoke.mjs` 已补齐 purchase / owner-car 驳回后的 rejected 列表回查，并输出 `rejectedHostingApplicationNo`、`rejectedOwnerCarApplicationNo`。
- 2026-04-23 owner-car 现场核验任务自动化补齐：
  - backend 审核通过 owner-car 申请后返回 `status = verify_pending`、`fulfillmentTaskId`、`fulfillmentTaskNo`、`fulfillmentTaskStatus = pending`。
  - `GET /api/admin/v1/fulfillment/tasks` 与 `GET /api/ops/v1/tasks` 支持 `taskType=hosting_verify`，payload 中订单字段允许为 `null`，但必须包含 `applicationNo`、`storeId/storeName`、`contactName/contactPhone`、`licenseImage`、`photos`。
  - PC 管理端 owner-car 审核通过按钮改为“通过并生成核验任务”，成功后跳转 `/fulfillment/tasks?taskId=...&taskNo=...&autoAssign=1`，继续复用履约任务指派。
  - mobile-admin 托管页识别 `taskType=hosting_verify`，展示 Owner-car verification，并通过既有任务状态接口完成核验。
  - mobile-admin 完成 `hosting_verify` 后，owner-car 申请进入 `verified`；该动作不触发订单状态联动。
  - 本轮证据入口：`E:\daodaorv\.omx\plans\test-spec-2026-04-23-owner-car-hosting-verify-task.md`、`E:\daodaorv\backend\tests\hosting.contract.test.ts`、`E:\daodaorv\backend\tests\fulfillment.contract.test.ts`、`E:\daodaorv\admin-console\tests\hosting.api.spec.ts`、`E:\daodaorv\admin-console\tests\e2e\hosting-owner-car-review.spec.ts`、`E:\daodaorv\mobile-admin\tests\unit\hosting-logic.test.mjs`、`E:\daodaorv\mobile-admin\tests\unit\hosting-page-logic.test.mjs`、`E:\daodaorv\mobile-admin\scripts\real-api-smoke.mjs`。
- 2026-04-24 owner-car handoff / assign 契约继续收口：
  - owner-car 审核通过后的 PC handoff query 现已显式带 `taskType=hosting_verify`，支付审核 handoff query 同步固定带 `taskType=pickup`。
  - `admin-console/src/modules/fulfillment/task-focus.ts` 现已按任务类型输出文案：`pickup -> 取车任务`、`return -> 还车任务`、`hosting_verify -> 现场核验任务`，避免 owner-car handoff 被误标成取车任务。
  - `admin-console/tests/e2e/hosting-owner-car-review.spec.ts` 现已覆盖“审核通过 -> 跳转履约页 -> 正确 focus notice -> 真实指派 -> admin API / mobile-admin workbench / ops tasks 可回读同一条 hosting_verify 任务”整条真链路。
  - 本轮证据规格：`E:\daodaorv\.omx\plans\test-spec-2026-04-24-owner-car-verify-handoff-assign.md`。

### 托管运营总览 MVP
- `GET /api/v1/hosting/income`
- `GET /api/v1/hosting/income/detail?vehicleId?&startDate?&endDate?&page&pageSize`
- `POST /api/v1/hosting/withdraw`
- `GET /api/admin/v1/wallet/withdrawals?status&page&pageSize`
- `POST /api/admin/v1/wallet/withdrawals/{id}/review`
- 当前只落地“托管收益总览 -> 收益明细 -> 发起提现 -> PC 钱包待审可见”的最小闭环，不新增托管专属 admin / mobile 页面。
- `POST /api/v1/hosting/withdraw` 维持小程序扁平提交字段：`amount`、`method`、`account`、`accountName`。
- backend 内部继续复用钱包提现审核链路：`method -> accountType`，`accountName + account -> accountInfo`。
- `GET /api/v1/hosting/income` 现行返回 `totalIncome`、`todayPending`、`monthEstimate`、`availableBalance`、`frozenBalance`，金额单位统一为“元”。
- `GET /api/v1/hosting/income/detail` 现行返回 `summary`、`incomeRecords`、`withdrawRecords`、`pagination`。
- 收益统计现行口径基于当前账户 active `HostingVehicleBinding` 关联车辆的真实 `Order`，并排除 `remarks` 含 `hosting-self-use:` 的自用订单。
- 自动化证据：
  - `backend/tests/hosting.contract.test.ts`
  - `backend/tests/wallet.contract.test.ts`
  - `miniprogram/tests/unit/hosting.test.ts`
  - `miniprogram/tests/contract/p2-hosting-contract.test.mjs`
  - `miniprogram/scripts/real-api-smoke.mjs`

### P1/P2 特惠套餐最小后端闭环
- `GET /api/v1/special-offers`
- `GET /api/v1/special-offers/{id}`
- `GET /api/v1/special-offers/{id}/availability?pickupDate=YYYY-MM-DD`
- `POST /api/v1/special-offers/calculate-price`
- `POST /api/v1/special-offers/orders`
- backend 以小程序特惠页和订单确认页当前 payload 为锚点，返回 `list` / `pagination`、详情固定门店与固定租期、按日期检查名额、按套餐价 + 保险价试算并创建真实订单。
- 订单不新增第二套 special-offer 订单表，继续复用现有 `Order`、`OrderStatusLog`、`VehicleLock`，通过 `remarks` 前缀 `[special-offer]{offerId}` 标记套餐来源。
- 套餐价格对外统一返回“元”，数据库内部仍以“分”落库。
- 当前最小 seed 套餐包括：
  - `offer_hz_qdh_3d`：杭州 → 千岛湖，`vehicle_001`，`store_hz_001 -> store_hz_002`，3 天 2 晚
  - `offer_sh_hz_4d`：上海 → 杭州，`vehicle_002`，`store_sh_001 -> store_hz_001`，4 天 3 晚
- 自动化证据：
  - `backend/tests/special-offers.contract.test.ts`
  - `backend/prisma/seed.ts`

### 众筹中心最小闭环
- `GET /api/v1/crowdfunding/models?page&pageSize`
- `GET /api/v1/crowdfunding/models/{id}`
- `POST /api/v1/crowdfunding/projects`
- `GET /api/v1/crowdfunding/projects?modelId?&status?&sortBy?&page&pageSize`
- `GET /api/v1/crowdfunding/projects/{id}`
- `POST /api/v1/crowdfunding/participate`
- `GET /api/v1/crowdfunding/my-projects`
- `GET /api/v1/crowdfunding/my-shares`
- `GET /api/v1/crowdfunding/statistics`
- `GET /api/admin/v1/crowdfunding/projects?status&page&pageSize`
- `POST /api/admin/v1/crowdfunding/projects/{id}/review`
- 当前只落地”车型池 -> 发起项目 -> PC 审核 -> 募集中 -> 用户认购 -> 我的项目/份额/统计”的最小闭环。份额市场撮合（sell/buy/cancel）、收益提现（withdraw）、自用预约（self-use/book）路由已注册但返回 400 占位提示”即将上线”，不提供真实业务逻辑；份额详情（shares/:id）已返回真实数据。
- 众筹项目状态现行使用 `pending` / `funding` / `success` / `rejected`，金额字段继续统一返回“元”。
- 小程序现行页面锚点：
  - `pages/hosting-sub/crowdfunding/index.vue`
  - `pages/hosting-sub/crowdfunding/models.vue`
  - `pages/hosting-sub/crowdfunding/model-detail.vue`
  - `pages/hosting-sub/crowdfunding/create.vue`
  - `pages/hosting-sub/crowdfunding/projects.vue`
  - `pages/hosting-sub/crowdfunding/project-detail.vue`
  - `pages/hosting-sub/crowdfunding/participate.vue`
  - `pages/hosting-sub/crowdfunding/my-crowdfunding.vue`
- `admin-console` 最小审核页现行路由：`/crowdfunding/projects`。
- `mobile-admin` 不纳入本轮众筹链路，继续聚焦现场履约职责。
- 2026-04-20 自动化补齐：
  - `backend/tests/crowdfunding.contract.test.ts` 已覆盖车型列表、车型详情、项目创建、项目列表/详情、认购、我的项目、我的份额、统计、PC 审核。
  - `miniprogram/tests/unit/crowdfunding.test.ts` 已覆盖众筹页映射、状态展示与关键入参构造。
  - `miniprogram/tests/contract/p2-crowdfunding-contract.test.mjs` 已覆盖小程序众筹项目创建、PC 审核、认购与个人视图真实契约。
  - `miniprogram/scripts/real-api-smoke.mjs` 已覆盖众筹项目创建、PC 审核通过、用户认购、我的项目/份额/统计链路。
- `admin-console/tests/crowdfunding.api.spec.ts`、`admin-console/tests/e2e/crowdfunding-project-review.spec.ts`、`admin-console/tests/app-shell-navigation.spec.ts`、`admin-console/scripts/real-api-smoke.mjs` 已覆盖 PC 列表、审核 API、页面交互与真实联调冒烟。

### 营地最小闭环
- `GET /api/v1/campsites`
- `GET /api/v1/campsites/{id}`
- `POST /api/v1/campsites/bookings`
- `GET /api/v1/campsites/bookings/{orderNo}`
- `POST /api/v1/campsites/bookings/{orderNo}/cancel`
- `POST /api/v1/campsites/bookings/{orderNo}/payments`
- `GET /api/v1/campsites/payments/{paymentNo}/status`
- `GET /api/admin/v1/campsites`
- `GET /api/admin/v1/campsites/bookings`
- 当前只落地“营地列表 -> 营地详情 -> 预订下单 -> 支付页跳转 -> 订单详情 / 状态刷新 -> PC 管理端预订监控”的最小闭环。
- 不扩展 `check-availability`、`calculate-price`、`reviews`、`nearby`、`hot`、线下转账凭证、退款/删除、`mobile-admin` 营地页。
- 小程序继续复用 `pages/order/pay.vue`、`pages/order/detail.vue`，通过 `orderType=campsite` 分支接入营地订单与支付。
- `admin-console` 现行入口为 `/campsite/bookings`，仅承接 PC 管理职责；`mobile-admin` 本轮不纳入营地范围。
- `backend/tests/campsite.contract.test.ts`、`miniprogram/tests/contract/p2-campsite-contract.test.mjs`、`miniprogram/tests/unit/campsite.test.ts`、`admin-console/tests/campsite.api.spec.ts`、`admin-console/tests/e2e/campsite-bookings.spec.ts`、`admin-console/scripts/real-api-smoke.mjs` 已覆盖并通过。

### 历史冲突已收口
- 用户主页现行路径是 `GET /api/v1/community/users/{id}/profile`，不是旧文档中的 `GET /api/v1/community/users/{id}`。
- 社区图片上传现行路径是 `POST /api/v1/community/upload/image`，不是旧文档中的 `POST /api/v1/community/upload-image`。
- 社区图片上传现行请求体是 `multipart/form-data` + `file`，不再接受 JSON `{ filePath }` 假上传。
- 首页社区精选直接复用 `GET /api/v1/community/posts?featured=true&page=1&pageSize=4`，不再单造首页精选接口。
- 众筹统计现行路径是 `GET /api/v1/crowdfunding/statistics`，不是旧草案中的 `GET /api/v1/crowdfunding/stats`。
- 以下二期接口已在 `backend/src/routes/v1/crowdfunding.ts` 注册为占位桩（返回 400 + "即将上线"），不提供真实业务逻辑：`GET /api/v1/crowdfunding/shares/{id}`（已返回真实份额数据）、`POST /api/v1/crowdfunding/shares/sell`、`GET /api/v1/crowdfunding/share-market`、`POST /api/v1/crowdfunding/shares/:id/buy`、`POST /api/v1/crowdfunding/shares/:id/cancel`、`GET /api/v1/crowdfunding/income-records`、`POST /api/v1/crowdfunding/withdraw`、`POST /api/v1/crowdfunding/self-use/book`、`GET /api/v1/crowdfunding/self-use/available-dates`。其中 `shares/{id}` 已返回真实份额详情，其余路由仅返回占位提示。`GET /api/v1/users/crowdfunding/assets` 不存在。

## 自动化证据入口
- `E:\daodaorv\backend\tests\home.contract.test.ts`
- `E:\daodaorv\backend\tests\community.contract.test.ts`
- `E:\daodaorv\backend\tests\support.contract.test.ts`
- `E:\daodaorv\backend\tests\fulfillment.contract.test.ts`
- `E:\daodaorv\backend\tests\payments.contract.test.ts`
- `E:\daodaorv\backend\tests\wallet.contract.test.ts`
- `E:\daodaorv\backend\tests\admin-users.contract.test.ts`
- `E:\daodaorv\backend\tests\hosting.contract.test.ts`
- `E:\daodaorv\backend\tests\crowdfunding.contract.test.ts`
- `E:\daodaorv\backend\tests\campsite.contract.test.ts`
- `E:\daodaorv\miniprogram\tests\contract\p1-community-contract.test.mjs`
- `E:\daodaorv\miniprogram\tests\contract\p0-api-contract.test.mjs`
- `E:\daodaorv\miniprogram\tests\contract\p2-hosting-contract.test.mjs`
- `E:\daodaorv\miniprogram\tests\contract\p2-crowdfunding-contract.test.mjs`
- `E:\daodaorv\miniprogram\tests\contract\p2-campsite-contract.test.mjs`
- `E:\daodaorv\miniprogram\tests\contract\p1-support-contract.test.mjs`
- `E:\daodaorv\miniprogram\tests\unit\crowdfunding.test.ts`
- `E:\daodaorv\miniprogram\tests\unit\campsite.test.ts`
- `E:\daodaorv\miniprogram\tests\ui\payment-review.test.ts`
- `E:\daodaorv\miniprogram\tests\unit\hosting.test.ts`
- `E:\daodaorv\miniprogram\tests\unit\payment-review.test.ts`
- `E:\daodaorv\miniprogram\tests\unit\wallet.test.ts`
- `E:\daodaorv\miniprogram\tests\unit\real-api-smoke-cleanup.test.ts`
- `E:\daodaorv\miniprogram\scripts\real-api-smoke.mjs`
- `E:\daodaorv\admin-console\tests\content.api.spec.ts`
- `E:\daodaorv\admin-console\tests\fulfillment.api.spec.ts`
- `E:\daodaorv\admin-console\tests\hosting.api.spec.ts`
- `E:\daodaorv\admin-console\tests\order.api.spec.ts`
- `E:\daodaorv\admin-console\tests\wallet.api.spec.ts`
- `E:\daodaorv\admin-console\tests\admin-users.api.spec.ts`
- `E:\daodaorv\admin-console\tests\admin-users-page-flow.spec.ts`
- `E:\daodaorv\admin-console\tests\crowdfunding.api.spec.ts`
- `E:\daodaorv\admin-console\tests\campsite.api.spec.ts`
- `E:\daodaorv\admin-console\tests\app-shell-navigation.spec.ts`
- `E:\daodaorv\admin-console\tests\router.spec.ts`
- `E:\daodaorv\admin-console\tests\e2e\hosting-purchase-review.spec.ts`
- `E:\daodaorv\admin-console\tests\e2e\hosting-owner-car-review.spec.ts`
- `E:\daodaorv\admin-console\tests\e2e\wallet-withdrawal-review.spec.ts`
- `E:\daodaorv\admin-console\tests\e2e\crowdfunding-project-review.spec.ts`
- `E:\daodaorv\admin-console\tests\e2e\campsite-bookings.spec.ts`
- `E:\daodaorv\admin-console\scripts\real-api-smoke.mjs`
- `E:\daodaorv\mobile-admin\scripts\real-api-smoke.mjs`
- `E:\daodaorv\scripts\run-workspace-tests.mjs`

补充说明：
- `E:\daodaorv\miniprogram\scripts\run-contract-tests.mjs` 现会在执行真实合同测试前自动触发 `backend` 的 `npm run prisma:seed`，用于恢复钱包余额等种子状态，避免持久库污染导致 P0/P2 合同测试偶发失败。

## 当前推荐命令
```powershell
cd E:\daodaorv
npm run typecheck
npm run test:contract
npm test
npm run test:smoke
npm run doctor
```

## 当前剩余重点
- 如需在受限网络环境完成 backend Docker 启动，优先在根目录 `.env` 提供 `BACKEND_BASE_IMAGE_SOURCE` 私仓地址，或提供 `BACKEND_BASE_IMAGE_TAR`
- 若继续走业务闭环增量，下一优先级可切到新的 `mobile-admin` 页面验证计划，或继续补 `tour-bookings` 一类尚未做刷新追溯证据的页面
- 所有新刀仍需保持“计划文档 -> 真实联调 -> 自动化验证 -> contract-sync 回写”的闭环节奏

## 风险提示
- `miniprogram/docs/小程序端API.md` 仍保留大量历史 Mock / 二期规划段落，阅读时必须以前述“P1 / P2 现行契约覆盖说明”为准。
- 根目录不是统一 git 仓库，变更追踪要按子工程记录。
- backend Docker 基镜像现在已切到“本地 alias + source/tar 准备”模型；如果本机既无法访问公网、又没有私仓 source、也没有 tar，`docker:prepare` 仍会失败，这属于基础镜像来源缺失，不是 compose 回退缺陷。
- 小程序订单页现已统一复用 `paymentSummary.reviewRemark` / `latestTransferProofReviewRemark` 展示审核意见；后续若继续扩展展示层，仍不得新造并行审核状态字段。

## 2026-04-21 P2 Tourism MVP

- 已新增真实旅游闭环，范围为 `backend + miniprogram + admin-console`，`mobile-admin` 本轮不承接旅游职责。
- 小程序真实接口：
  - `GET /api/v1/tours`
  - `GET /api/v1/tours/{id}`
  - `GET /api/v1/tours/{id}/batches`
  - `POST /api/v1/tours/calculate-price`
  - `POST /api/v1/tours/check-availability`
  - `POST /api/v1/tours/bookings`
  - `GET /api/v1/tours/bookings/{orderNo}`
  - `POST /api/v1/tours/bookings/{orderNo}/cancel`
  - `POST /api/v1/tours/bookings/{orderNo}/payments`
  - `GET /api/v1/tours/payments/{paymentNo}/status`
- PC 管理端真实接口：
  - `GET /api/admin/v1/tours`
  - `GET /api/admin/v1/tours/bookings`
- 小程序旅游订单继续复用 `pages/order/pay.vue` 与 `pages/order/detail.vue`，通过 `orderType=tour` 进入真实旅游订单与支付链路。
- 旅游支付 MVP 仅支持 `balance`、`wechat`、`alipay`，不支持 `bank_transfer`。
- 自动化证据已补齐：
- `backend/tests/tour.contract.test.ts`
- `miniprogram/tests/unit/tour.test.ts`
- `miniprogram/tests/contract/p2-tourism-contract.test.mjs`
- `admin-console/tests/tour.api.spec.ts`
- `admin-console/tests/e2e/tour-bookings.spec.ts`
- `miniprogram/scripts/real-api-smoke.mjs`
- `admin-console/scripts/real-api-smoke.mjs`
- `mobile-admin/scripts/real-api-smoke.mjs`

## 2026-04-22 P1 Payment Review Exception Automation

- `admin-console` 已补齐 PC 侧支付审核异常链路自动化，不再只验证“可见转账凭证”或“审核通过跳转履约”。
- 新增 Playwright 用例覆盖 `/orders/review` 的真实驳回操作，断言：
  - `POST /api/admin/v1/payments/review`
  - `paymentStatus = failed`
  - `orderStatus = pending`
  - 驳回备注回写到订单详情 `paymentSummary.reviewRemark` 与 `latestTransferProofReviewRemark`
- `admin-console/scripts/real-api-smoke.mjs` 已补齐以下真实联调闭环：
  - 提交转账凭证 -> admin 审核通过 -> 订单进入 `ready` -> 生成履约任务
  - 提交转账凭证 -> admin 驳回 -> 订单回到 `pending`
  - 用户重新上传凭证 -> admin 再次审核通过 -> 最新凭证 `approved` 且历史驳回凭证保留
- 本轮自动化证据入口：
  - `E:\daodaorv\admin-console\tests\e2e\payment-review-handoff.spec.ts`
  - `E:\daodaorv\admin-console\tests\e2e\payment-review-rejection.spec.ts`
  - `E:\daodaorv\admin-console\tests\order-review-flow.spec.ts`
  - `E:\daodaorv\admin-console\scripts\real-api-smoke.mjs`
  - `E:\daodaorv\.omx\plans\test-spec-2026-04-22-p1-payment-review-exception-automation.md`

## 2026-04-23 P1 Payment Handoff Assignment Closure

- `admin-console` 已把“支付审核通过 -> 跳转履约页”继续补成“支付审核通过 -> 选择执行人 -> 保存指派 -> admin / ops 双侧可回查”的真实闭环。
- 本轮暴露并修复了一个真实后端联调 bug：
  - 浏览器对 `PUT /api/admin/v1/fulfillment/tasks/{id}/assign` 的 CORS 预检原先只放行 `GET,HEAD,POST`
  - 导致页面点击“保存指派”时实际报 `Failed to fetch`
  - backend 现已把 CORS methods 扩展为 `GET/HEAD/POST/PUT/PATCH/DELETE/OPTIONS`
- 新增后端回归测试：
  - `backend/tests/cors.contract.test.ts`
- `admin-console/tests/e2e/payment-review-handoff.spec.ts` 现已覆盖：
  - 审核通过返回 `fulfillmentTaskId`
  - 跳转 `/fulfillment/tasks`
  - 真实选择 mobile-admin 执行人并提交 `PUT /api/admin/v1/fulfillment/tasks/{id}/assign`
  - 回查 admin 任务列表确认 `assigneeId`
  - 回查 `ops/v1/workbench` 确认移动执行端可见该任务
- `admin-console/scripts/real-api-smoke.mjs` 已继续覆盖：
  - 审核通过后把 pickup 任务真实指派给 `13700000000`
  - 输出 `approvedProofTaskAssigneePhone`
- 本轮证据入口：
  - `E:\daodaorv\.omx\plans\test-spec-2026-04-22-admin-payment-handoff-assignment.md`
  - `E:\daodaorv\backend\tests\cors.contract.test.ts`
  - `E:\daodaorv\admin-console\tests\e2e\payment-review-handoff.spec.ts`
  - `E:\daodaorv\admin-console\scripts\real-api-smoke.mjs`

## 2026-04-23 P2 Wallet Approval Closure

- `admin-console` 已把钱包提现审核从“只验证驳回回补余额”继续补成“审核通过 + 用户侧账务回查 + 后台 approved 列表可见”的真实闭环。
- `admin-console/tests/e2e/wallet-withdrawal-review.spec.ts` 现已覆盖：
  - 真实创建待审核提现单
  - 在 `/wallet/withdrawals` 点击“审核通过”并命中真实 `POST /api/admin/v1/wallet/withdrawals/{id}/review`
  - 待审核列表移除该单
  - 切换 `approved` 视图后仍能看到该提现单
  - 回查 `GET /api/v1/users/wallet` 确认 `frozenAmount = 0`
  - 回查 `GET /api/v1/wallet/transactions` 确认对应 `WITHDRAWAL` 流水状态变为 `success`
- `admin-console/scripts/real-api-smoke.mjs` 已继续覆盖：
  - 提现申请 -> admin 审核通过 -> approved 列表可见
  - 输出 `approvedWalletWithdrawalNo` 与 `rejectedWalletWithdrawalNo`
- 本轮证据入口：
  - `E:\daodaorv\.omx\plans\test-spec-2026-04-23-admin-wallet-approve-closure.md`
  - `E:\daodaorv\admin-console\tests\e2e\wallet-withdrawal-review.spec.ts`
  - `E:\daodaorv\admin-console\scripts\real-api-smoke.mjs`

## 2026-04-23 P2 Hosting Self-Use Rejection Closure

- `admin-console` 已把托管自用审核从“只验证审核通过会生成订单/履约任务”继续补成“驳回原因回写 + rejected 列表回查 + 不返回订单/任务号”的真实闭环。
- `admin-console/tests/hosting.api.spec.ts` 现已覆盖：
  - `reviewHostingSelfUseRequest(action = reject)`
  - 驳回请求体里的 `remark`
  - `orderId / orderNo / fulfillmentTaskId / fulfillmentTaskNo = null`
- `admin-console/tests/e2e/hosting-self-use-review.spec.ts` 现已覆盖：
  - 真实创建待审核 self-use 申请
  - 在 `/hosting/self-use-requests` 点击“驳回”并填写原因
  - 命中真实 `POST /api/admin/v1/hosting/self-use-requests/{id}/review`
  - 待审核列表移除该申请
  - 切换 `rejected` 视图后仍能看到该申请、驳回备注以及 `订单：-- / 任务：--`
- `admin-console/scripts/real-api-smoke.mjs` 已继续覆盖：
  - self-use 驳回响应里 `orderNo / fulfillmentTaskNo` 为空
  - `GET /api/admin/v1/hosting/self-use-requests?status=rejected` 可回查该申请
  - 输出 `rejectedSelfUseApplicationNo`
- 本轮证据入口：
  - `E:\daodaorv\.omx\plans\test-spec-2026-04-23-admin-hosting-self-use-rejection-closure.md`
  - `E:\daodaorv\admin-console\tests\hosting.api.spec.ts`
  - `E:\daodaorv\admin-console\tests\e2e\hosting-self-use-review.spec.ts`
  - `E:\daodaorv\admin-console\scripts\real-api-smoke.mjs`

## 2026-04-24 P2 Hosting Self-Use Refresh Traceability

- `hosting self-use` 审核通过后的结果展示已从“依赖瞬时 `recentApprovedResult`”收口为“优先读取列表 payload 里的真实 `orderNo / fulfillmentTaskNo`，本地态只做当前会话兜底”。
- backend 现行契约已明确：
  - `GET /api/admin/v1/hosting/self-use-requests?status=approved` 必须持续返回已审核申请的 `orderNo / fulfillmentTaskId / fulfillmentTaskNo`
  - 这些字段不只存在于审核通过响应，也必须能在后续列表回读中拿到
- `admin-console/src/api/types.ts` 的 `HostingSelfUseRequestRecord` 现已显式声明 `fulfillmentTaskId / fulfillmentTaskNo`，避免页面层继续把真字段当成不存在。
- `admin-console/tests/e2e/hosting-self-use-review.spec.ts` 现已覆盖：
  - 真实创建待审核 self-use 申请
  - 页面审核通过
  - 切到 `approved` 视图后可见正确的 `订单 / 任务结果`
  - 页面刷新后重新进入 `approved` 视图，仍能回读同一申请的订单号与任务号
- `backend/tests/hosting.contract.test.ts` 现已覆盖 self-use 审核通过后 `approved` 列表回读结果。
- 本轮证据入口：
  - `E:\daodaorv\.omx\plans\test-spec-2026-04-24-hosting-self-use-refresh-traceability.md`
  - `E:\daodaorv\backend\tests\hosting.contract.test.ts`
  - `E:\daodaorv\admin-console\tests\hosting.api.spec.ts`
  - `E:\daodaorv\admin-console\tests\e2e\hosting-self-use-review.spec.ts`

## 2026-04-23 P2 Hosting Purchase / Owner-Car Rejection Closure

- `admin-console` 已把托管购车申请与自有车托管申请审核从“主要验证审核通过”继续补成“驳回原因回写 + rejected 列表可回查”的真实闭环。
- `admin-console/tests/hosting.api.spec.ts` 现已覆盖：
  - `reviewHostingOwnerCarApplication(action = reject)`
  - 驳回请求体里的 `remark`
- `admin-console/tests/e2e/hosting-purchase-review.spec.ts` 现已覆盖：
  - 真实创建待审核 purchase 申请
  - 在 `/hosting/purchase-applications` 点击“驳回”并填写原因
  - 命中真实 `POST /api/admin/v1/hosting/purchase-applications/{id}/review`
  - 待审核列表移除该申请
  - 切换 `rejected` 视图后仍能看到该申请、驳回备注与“已处理”
- `admin-console/tests/e2e/hosting-owner-car-review.spec.ts` 现已覆盖：
  - 真实创建待审核 owner-car 申请
  - 在 `/hosting/owner-car-applications` 点击“驳回”并填写原因
  - 命中真实 `POST /api/admin/v1/hosting/owner-car-applications/{id}/review`
  - 待审核列表移除该申请
  - 切换 `rejected` 视图后仍能看到该申请、驳回备注与“已处理”
- `admin-console/scripts/real-api-smoke.mjs` 已继续覆盖：
  - purchase 驳回后 `GET /api/admin/v1/hosting/purchase-applications?status=rejected` 可回查该申请
  - owner-car 驳回后 `GET /api/admin/v1/hosting/owner-car-applications?status=rejected` 可回查该申请
  - 输出 `rejectedHostingApplicationNo` 与 `rejectedOwnerCarApplicationNo`
- 本轮证据入口：
  - `E:\daodaorv\.omx\plans\test-spec-2026-04-23-admin-hosting-application-rejection-closure.md`
  - `E:\daodaorv\admin-console\tests\hosting.api.spec.ts`
  - `E:\daodaorv\admin-console\tests\e2e\hosting-purchase-review.spec.ts`
  - `E:\daodaorv\admin-console\tests\e2e\hosting-owner-car-review.spec.ts`
  - `E:\daodaorv\admin-console\scripts\real-api-smoke.mjs`

## 2026-04-22 mobile-admin Verification Foundation

- `mobile-admin` 已补齐最小单测底座，不再只依赖 scaffold 检查与单条真实 smoke。
- 新增 Node 原生单测覆盖：
  - `utils/api-logic.mjs`
  - `utils/request-core.mjs`
  - `utils/session-core.mjs`
- `mobile-admin/package.json` 已新增 `npm run test:unit`，并把单测接入 `npm test`。
- 当前证据入口：
  - `E:\daodaorv\mobile-admin\tests\unit\api-logic.test.mjs`
  - `E:\daodaorv\mobile-admin\tests\unit\request-core.test.mjs`
  - `E:\daodaorv\mobile-admin\tests\unit\session-core.test.mjs`
  - `E:\daodaorv\.omx\plans\prd-2026-04-22-mobile-admin-verification-foundation.md`
  - `E:\daodaorv\.omx\plans\test-spec-2026-04-22-mobile-admin-verification-foundation.md`

## 2026-04-22 mobile-admin Task Flow Verification

- `mobile-admin` 已继续把页面级高风险规则从“只靠长 smoke”推进到“unit + real smoke”双层验证，范围聚焦工作台与任务中心。
- 新增纯逻辑模块：
  - `mobile-admin/utils/workbench-logic.mjs`
  - `mobile-admin/utils/task-page-logic.mjs`
- `pages/workbench/index.vue` 已改为复用纯逻辑模块，固定问候语优先级与统计卡片映射：
  - `realName -> nickname -> phone -> 默认文案`
  - “执行中”继续统一显示 `accepted + inProgress`
- `pages/tasks/index.vue` 已改为复用纯逻辑模块，固定：
  - `all / status` 查询参数构造
  - 空态文案
  - 时间展示格式
  - `pending -> accepted -> in_progress` 推进规则
  - 已展开任务在刷新后丢失时自动收起
- 新增 Node 原生单测：
  - `mobile-admin/tests/unit/workbench-logic.test.mjs`
  - `mobile-admin/tests/unit/task-page-logic.test.mjs`
- `mobile-admin/package.json` 的 `test:unit` 已接入上述新增单测。
- 已删除未被 `pages.json` 注册、也未被代码引用的旧登录 mock 页面：
  - `mobile-admin/pages/login/login.vue`
- `mobile-admin/移动管理端技术栈文档.md` 中的登录页路径已同步回 `pages/login/index`，避免后续继续沿用废弃入口。
- 本轮证据入口：
  - `E:\daodaorv\.omx\plans\prd-2026-04-22-mobile-admin-task-flow-verification.md`
  - `E:\daodaorv\.omx\plans\test-spec-2026-04-22-mobile-admin-task-flow-verification.md`
  - `E:\daodaorv\mobile-admin\tests\unit\workbench-logic.test.mjs`
  - `E:\daodaorv\mobile-admin\tests\unit\task-page-logic.test.mjs`

## 2026-04-22 P2 Hosting Self-use MVP

- 当前最小闭环已扩到“车主自用申请 -> PC 审核 -> 自动生成标准订单与 pickup 任务 -> mobile-admin 复用既有履约任务链路”。
- 小程序现行接口：
  - `GET /api/v1/hosting/vehicles`
  - `GET /api/v1/hosting/vehicles/{id}`
  - `POST /api/v1/hosting/self-use/apply`
- PC 管理端现行接口：
  - `GET /api/admin/v1/hosting/self-use-requests?status&page&pageSize`
  - `POST /api/admin/v1/hosting/self-use-requests/{id}/review`
- self-use 提交契约已统一为扁平字段，不再使用页面层拼装对象直接透传：
  - `vehicleId`
  - `pickupStoreId`
  - `returnStoreId`
  - `pickupTime`
  - `returnTime`
  - `insurancePlan`
  - `differentLocation`
  - `serviceFee`
  - `insuranceFee`
  - `crossCityFee`
  - `totalFee`
- PC 管理端列表容器字段统一使用 `applications`，不另造 `requests` 容器。
- self-use 审核通过后，backend 会创建标准 `Order`，直接把订单推进到 `ready`，并自动创建 `pickup` 履约任务。
- `mobile-admin` 不新增 self-use 专页，继续复用既有工作台与任务页处理 `pickup` / `return`。
- 管理端现行页面锚点：
  - `admin-console/src/modules/hosting/pages/HostingSelfUseReviewPage.vue`
  - 路由 `/hosting/self-use-requests`
- 自动化证据已补齐到当前链路：
  - `backend/tests/hosting.contract.test.ts`
  - `miniprogram/tests/unit/hosting.test.ts`
  - `miniprogram/tests/contract/p2-hosting-contract.test.mjs`
  - `admin-console/tests/hosting.api.spec.ts`
  - `admin-console/tests/e2e/hosting-self-use-review.spec.ts`
  - `admin-console/scripts/real-api-smoke.mjs`
  - `mobile-admin/scripts/real-api-smoke.mjs`
- 2026-04-22 起 `admin-console/tests/e2e/hosting-self-use-review.spec.ts` 已从 `page.route` mock 切换为“真实创建申请 -> 页面审核通过 -> 后端生成订单与 pickup 任务 -> success alert / 订单详情 / 任务列表校验”的真实后台联调 e2e，并纳入根级 `npm test` 闸门。
- `npm run test:smoke` 现已把旅游列表/详情、余位与试算、待支付报名、支付状态回查、PC 可见性与取消清理纳入长期冒烟闸门
## 2026-04-23 backend Docker 可复现性收口

- 已确认上一轮 `docker compose ps` 只显示 `3001/tcp` 的直接原因不是 compose 配置丢失，而是宿主机上同时存在手工启动的 backend 进程，占用了 `BACKEND_PORT=3001` 并污染了联调判断。
- 本轮进一步确认第二个隐藏风险：仓库级 Node 脚本原先只读取 `process.env`，不会读取根目录 `.env`；因此即使用户把 `BACKEND_BASE_IMAGE` 改成私有仓库，`npm run docker:prepare` / `npm run docker:up` 仍可能继续按默认公共镜像拉取。
- 当前仓库已增加仓库级兜底：
  - 根脚本新增 `npm run docker:prepare`，用于确保 `BACKEND_BASE_IMAGE` 在本地就绪。
  - 根脚本 `npm run docker:up` 改为先做端口冲突预检，再做基础镜像准备，最后执行 `docker compose up -d --build postgres backend` 并校验 `/ready`。
  - `docker:prepare` / `docker:up` / `doctor` 现在统一按“命令行环境变量 > `.env` > `.env.example` > 内置默认值”读取 `BACKEND_PORT`、`BACKEND_BASE_IMAGE`、`BACKEND_BASE_IMAGE_TAR`。
  - `BACKEND_BASE_IMAGE` 默认值已固定到已验证 digest：`node:24-alpine@sha256:d1b3b4da11eefd5941e7f0b9cf17783fc99d9c6fc34884a665f40a06dbdfc94f`。
  - 根级 `.env.example` 新增 `BACKEND_BASE_IMAGE_TAR`，离线环境可直接走 `docker save` / `docker load`。
  - `docker-compose.yml` 中 backend 容器内 `PORT` 固定为 `3001`；`BACKEND_PORT` 只控制宿主端口发布，避免改宿主端口时容器内监听端口错位。
- 当前推荐启动方式统一为：

```powershell
cd E:\daodaorv
npm run docker:up
```

- 如果后续要彻底消除“首次构建依赖外网拉取”的基础设施风险，仍建议二选一：
  - 提供内网 / 私有镜像仓库，并把 `.env` 中的 `BACKEND_BASE_IMAGE` 指向私仓 tag 或 digest。
  - 提供团队统一分发的基础镜像 tar，并在 `.env` 中配置 `BACKEND_BASE_IMAGE_TAR`。
## 2026-04-23 mobile-admin 会话与任务页验证补强

- `mobile-admin` 本轮继续沿用“不加新依赖、先抽纯逻辑、再挂回真实页面”的最小验证路线，补齐了登录页、我的页、任务页三块高风险页面逻辑。
- 新增纯逻辑模块：
  - `E:\daodaorv\mobile-admin\utils\login-page-logic.mjs`
  - `E:\daodaorv\mobile-admin\utils\mine-page-logic.mjs`
  - `E:\daodaorv\mobile-admin\utils\task-action-logic.mjs`
- 页面接入更新：
  - `pages/login/index.vue` 现在先持久化 token，再回读 profile，再进入工作台。
  - `pages/mine/index.vue` 现在先显示 `session.profile`，再刷新 profile；`401` 与普通错误分流处理。
  - `pages/tasks/index.vue` 现在通过纯逻辑编排“推进任务 / 完成任务”的确认、更新与刷新流程。
  - `pages.json` 已为任务页显式开启 `enablePullDownRefresh`。
- 新增自动化证据入口：
  - `E:\daodaorv\mobile-admin\tests\unit\login-page-logic.test.mjs`
  - `E:\daodaorv\mobile-admin\tests\unit\mine-page-logic.test.mjs`
  - `E:\daodaorv\mobile-admin\tests\unit\task-action-logic.test.mjs`
  - `E:\daodaorv\.omx\plans\test-spec-2026-04-23-mobile-admin-session-and-task-page-verification.md`
- 截至本轮，`mobile-admin` 在“登录顺序 / profile 回读 / 任务动作编排”三个页面级高风险点上，已经具备 `unit + real API smoke` 的双层证据。
## 2026-04-23 mobile-admin Workbench 页面验证补强

- `mobile-admin` 本轮继续沿用“先抽纯逻辑，再挂回真实页面”的最小验证路线，补齐了 `pages/workbench/index.vue` 的页面级高风险逻辑。
- 新增纯逻辑模块：
  - `E:\daodaorv\mobile-admin\utils\workbench-page-logic.mjs`
- 同步清理并稳定了展示逻辑：
  - `E:\daodaorv\mobile-admin\utils\workbench-logic.mjs`
  - `E:\daodaorv\mobile-admin\pages\workbench\index.vue`
- 新增自动化证据入口：
  - `E:\daodaorv\mobile-admin\tests\unit\workbench-page-logic.test.mjs`
  - `E:\daodaorv\mobile-admin\tests\unit\workbench-logic.test.mjs`
  - `E:\daodaorv\.omx\plans\test-spec-2026-04-23-mobile-admin-workbench-page-verification.md`
- 截至本轮，`mobile-admin` 在 `login / workbench / tasks / mine` 四个主页面上，已经具备以纯逻辑单测为主、真实 API smoke 为辅的自动化验证基线。

## 2026-04-23 mobile-admin Hosting 页真实任务聚合

- `mobile-admin/pages/hosting/index.vue` 已从静态 checklist 占位页收口为“托管相关现场任务聚合页”。
- 当前 Hosting Tab 的真实职责明确为：
  - 只承接 `self-use` 经 PC 审核通过后生成的标准 `pickup / return` 履约任务
  - 承接 PC 指派后的 owner-car `hosting_verify` 现场核验任务
  - 不承接 owner-car / purchase 后台资料审核
  - 不承接托管收益、提现或二期核验录入
- Hosting 页当前直接复用 `/api/ops/v1/tasks`，并以任务 `remarks` 前缀 `hosting-self-use:` 或 `taskType=hosting_verify` 识别托管相关任务来源。
- 这意味着当前 mobile-admin 不新增 `self-use` 专属流程对象，继续复用既有任务域与订单域：
  - `pickup` 完成后订单进入 `in_use`
  - `return` 完成后订单进入 `completed`
  - `hosting_verify` 完成后自有车托管申请进入 `verified`，订单字段保持为空
- 新增自动化证据入口：
  - `E:\daodaorv\mobile-admin\tests\unit\hosting-logic.test.mjs`
  - `E:\daodaorv\mobile-admin\tests\unit\hosting-page-logic.test.mjs`
  - `E:\daodaorv\.omx\plans\test-spec-2026-04-23-mobile-admin-hosting-page-aggregation.md`
- `mobile-admin/scripts/real-api-smoke.mjs` 已补充断言：
  - `/api/ops/v1/workbench` 中的 self-use pickup 任务带 `remarks = hosting-self-use:{applicationNo}`
  - `/api/ops/v1/tasks` 中的 self-use pickup 任务同样带该来源标识
  - owner-car 审核通过后生成 `hosting_verify`，PC 指派后 mobile-admin 可见并完成，最终 owner-car 申请进入 `verified`
- 后续若要扩展结构化验车清单、VIN、签名、合同或车辆正式入库，必须另起节点补真实后端字段、迁移和自动化；当前 Hosting Tab 不伪装成后台资料审核或车辆资产管理页。

## 2026-04-24 mobile-admin Login / Mine 页面 flow 验证补齐

- `mobile-admin` 已把剩余两个高风险页面 `login / mine` 从“只有 helper 单测”继续补到“页面 flow 控制器 + 页面级单测”。
- `login-page-logic.mjs` 现已新增 `createLoginPageFlow`；`mine-page-logic.mjs` 现已新增 `createMinePageFlow`。
- 页面接入更新：
  - `E:\daodaorv\mobile-admin\pages\login\index.vue` 现在复用 `login-page-flow`，固定登录成功跳转、失败 toast 与 loading 防重入行为。
  - `E:\daodaorv\mobile-admin\pages\mine\index.vue` 现在复用 `mine-page-flow`，固定无 token 跳登录、缓存 profile 先回显、401 延迟跳登录以及主动退出登录行为。
  - `E:\daodaorv\mobile-admin\pages\mine\index.vue` 的生命周期已切到 `onShow`，与其他 tab 页一致。
- 新增自动化证据入口：
  - `E:\daodaorv\mobile-admin\tests\unit\login-page-flow.test.mjs`
  - `E:\daodaorv\mobile-admin\tests\unit\mine-page-flow.test.mjs`
  - `E:\daodaorv\.omx\plans\test-spec-2026-04-24-mobile-admin-login-mine-page-flow-verification.md`
- 截至本轮，mobile-admin 五个主页面 `login / mine / workbench / tasks / hosting` 都已具备页面 flow 级自动化验证，不再只依赖长 smoke 覆盖登录态与 profile 回读。

## 2026-04-24 mobile-admin Toolchain Smoke 补齐

- `mobile-admin` 新增“本机工具链已就绪”的自动化闸门，不再只靠 README 手工检查 HBuilderX / 微信开发者工具环境。
- 新增脚本：
  - `E:\daodaorv\mobile-admin\scripts\toolchain-smoke.lib.mjs`
  - `E:\daodaorv\mobile-admin\scripts\toolchain-smoke.mjs`
- 新增自动化证据入口：
  - `E:\daodaorv\mobile-admin\scripts\toolchain-smoke.lib.test.mjs`
  - `E:\daodaorv\.omx\plans\test-spec-2026-04-24-mobile-admin-toolchain-smoke.md`
- 当前 toolchain smoke 的最小约束为：
  - `HBUILDERX_PATH` 可解析到真实 `HBuilderX.exe`
  - 不启动 HBuilderX，只读取文件版本元数据作为本机安装证据
  - `WECHAT_DEVTOOLS_PATH` 必须指向微信开发者工具安装目录下的 `cli.bat`，不允许误配为 GUI exe
  - `cli.bat -h` 输出必须包含 `Commands:`、`open`、`preview`、`upload`
- `E:\daodaorv\mobile-admin\package.json` 已新增 `npm run test:toolchain`，并前置接入 `npm run test` 与 `npm run test:smoke`，在真实 API smoke 前先暴露工具链缺口。

## 2026-04-24 mobile-admin Task / Hosting 动作防重入补齐

- `mobile-admin` 补齐了任务动作的 flow 层防重入保护，不再只依赖页面按钮 `disabled` 避免重复提交。
- 涉及文件：
  - `E:\daodaorv\mobile-admin\utils\task-page-logic.mjs`
  - `E:\daodaorv\mobile-admin\utils\hosting-page-logic.mjs`
- 当前约束为：
  - 同一任务已处于 busy 状态时，`handleAdvance` / `handleComplete` / `handleCompleteVerification` 直接返回 `busy`
  - busy 状态下不再触发 `confirmAction`
  - busy 状态下不再触发第二次 `updateFulfillmentTaskStatus`
- 新增自动化证据入口：
  - `E:\daodaorv\mobile-admin\tests\unit\task-page-flow.test.mjs`
  - `E:\daodaorv\mobile-admin\tests\unit\hosting-page-flow.test.mjs`
  - `E:\daodaorv\.omx\plans\test-spec-2026-04-24-mobile-admin-task-action-dedupe.md`

## 2026-04-24 mobile-admin Task / Hosting Unauthorized 契约补齐

- `mobile-admin` 继续补齐页面 flow 契约一致性，当前把任务页和托管核验动作里的 401 场景统一为结构化 `unauthorized` 结果，不再只返回笼统 `error`。
- 涉及文件：
  - `E:\daodaorv\mobile-admin\utils\task-page-logic.mjs`
  - `E:\daodaorv\mobile-admin\utils\hosting-page-logic.mjs`
- 当前约束为：
  - `tasks` 页 `loadPage` 遇到 401 返回 `{ kind: 'unauthorized', message }`
  - `tasks` 页 `handleAdvance / handleComplete` 遇到 401 返回 `{ kind: 'unauthorized', message }`
  - `hosting` 页 `handleCompleteVerification` 遇到 401 返回 `{ kind: 'unauthorized', message }`
  - 同时仍保留既有副作用：清会话、toast、跳登录
- 新增自动化证据入口：
  - `E:\daodaorv\mobile-admin\tests\unit\task-page-flow.test.mjs`
  - `E:\daodaorv\mobile-admin\tests\unit\hosting-page-flow.test.mjs`
  - `E:\daodaorv\.omx\plans\test-spec-2026-04-24-mobile-admin-action-unauthorized-contract.md`

## 2026-04-24 mobile-admin Task / Hosting 普通错误契约补齐

- `mobile-admin` 继续把任务相关 page-flow 契约收口到统一结构，当前把普通失败场景也统一为结构化 `error + message`，不再把底层 `Error` 对象直接透出到页面调用方。
- 涉及文件：
  - `E:\daodaorv\mobile-admin\utils\task-page-logic.mjs`
  - `E:\daodaorv\mobile-admin\utils\hosting-page-logic.mjs`
- 当前约束为：
  - `tasks` 页 `loadPage` 普通失败返回 `{ kind: 'error', message }`
  - `tasks` 页 `handleAdvance / handleComplete` 普通失败返回 `{ kind: 'error', message }`
  - `hosting` 页 `handleCompleteVerification` 普通失败返回 `{ kind: 'error', message }`
  - 同时仍保留既有页面副作用：写入 `errorText`、toast 提示、busy 状态释放
- 新增自动化证据入口：
  - `E:\daodaorv\mobile-admin\tests\unit\task-page-flow.test.mjs`
  - `E:\daodaorv\mobile-admin\tests\unit\hosting-page-flow.test.mjs`
  - `E:\daodaorv\.omx\plans\test-spec-2026-04-24-mobile-admin-action-error-contract.md`
## 2026-04-24 mobile-admin Task / Hosting page refresh state

- `mobile-admin` 继续收口 `tasks / hosting` 的页面级回显一致性，不新增后端字段，也不改小程序契约，只修正移动管理端在真实 reload 后的页面状态同步。
- 涉及文件：
  - `E:\daodaorv\mobile-admin\utils\task-page-logic.mjs`
  - `E:\daodaorv\mobile-admin\utils\hosting-page-logic.mjs`
  - `E:\daodaorv\mobile-admin\tests\unit\task-page-flow.test.mjs`
  - `E:\daodaorv\mobile-admin\tests\unit\hosting-page-flow.test.mjs`
- 当前约束为：
  - `tasks` 页在 `handleAdvance / handleComplete` 成功后，必须清空旧 `errorText` 并刷新 `lastUpdatedAt`
  - `tasks` 页在筛选视图动作成功后，`tasks / totalCount / expandedTaskId` 必须与 reload 结果一致
  - `hosting` 页在 `handleCompleteVerification` 成功后，必须刷新 `allHostingTasks / summary / lastUpdatedAt`，同时保留当前 `activeView`
  - `hosting` 页若出现“状态更新成功但 reload 失败”，必须保留旧页面数据，并向调用方返回 `{ kind: 'error', message }`
- 新增自动化证据入口：
  - `E:\daodaorv\.omx\plans\test-spec-2026-04-24-mobile-admin-page-refresh-state.md`
  - `E:\daodaorv\mobile-admin\tests\unit\task-page-flow.test.mjs`
  - `E:\daodaorv\mobile-admin\tests\unit\hosting-page-flow.test.mjs`

## 2026-04-24 mobile-admin Task / Hosting filter state guards

- `mobile-admin` 继续收口 `tasks / hosting` 的筛选状态一致性，避免非法视图或筛选失败把旧数据误标成新筛选结果。
- 涉及文件：
  - `E:\daodaorv\mobile-admin\utils\task-page-logic.mjs`
  - `E:\daodaorv\mobile-admin\utils\hosting-logic.mjs`
  - `E:\daodaorv\mobile-admin\utils\hosting-page-logic.mjs`
  - `E:\daodaorv\mobile-admin\tests\unit\task-page-flow.test.mjs`
  - `E:\daodaorv\mobile-admin\tests\unit\hosting-logic.test.mjs`
  - `E:\daodaorv\mobile-admin\tests\unit\hosting-page-flow.test.mjs`
- 当前约束为：
  - `tasks` 页在 `selectStatus` 失败时，必须回滚到旧 `activeStatus` 并保留旧列表
  - `hosting` 页的 view 只允许 `all / open / completed`
  - `hosting` 页若收到非法 view，必须归一为 `all`
  - `hosting` 过滤语义固定为：`accepted` 属于 `open`，`cancelled` 不属于 `open / completed`
- 新增自动化证据入口：
  - `E:\daodaorv\.omx\plans\test-spec-2026-04-24-mobile-admin-filter-state-guards.md`
  - `E:\daodaorv\mobile-admin\tests\unit\task-page-flow.test.mjs`
  - `E:\daodaorv\mobile-admin\tests\unit\hosting-logic.test.mjs`
  - `E:\daodaorv\mobile-admin\tests\unit\hosting-page-flow.test.mjs`

## 2026-04-24 Owner-Car Refresh Traceability

- 本轮继续围绕 `hosting / fulfillment` 真链路压平“刷新后是否还能从真实列表回读任务追溯信息”的风险点，聚焦 `owner-car` 审核页的 `verify_pending / verified` 视图。
- backend 合同测试已补强：
  - `E:\daodaorv\backend\tests\hosting.contract.test.ts`
  - 当前锁定同一条 owner-car 申请在：
    - 审核通过后 `status=verify_pending` 列表回读 `fulfillmentTaskId / fulfillmentTaskNo / fulfillmentTaskStatus=pending`
    - mobile-admin 完成 `hosting_verify` 后 `status=verified` 列表回读 `fulfillmentTaskId / fulfillmentTaskNo / fulfillmentTaskStatus=completed`
- admin-console API 包装层已补强：
  - `E:\daodaorv\admin-console\tests\hosting.api.spec.ts`
  - 当前锁定 `fetchHostingOwnerCarApplications` 能稳定消费列表项里的 `fulfillmentTaskId / fulfillmentTaskNo / fulfillmentTaskStatus`
- admin-console 页面级真实联调已补强：
  - `E:\daodaorv\admin-console\tests\e2e\hosting-owner-car-review.spec.ts`
  - 当前真链路覆盖：
    - 审核通过后创建 `hosting_verify`
    - 跳转履约页完成真实指派
    - 回到 owner-car 审核页切到 `待现场核验`
    - `page.reload()` 后再次切到 `待现场核验`
    - 目标行仍显示 `applicationNo / fulfillmentTaskNo / 待指派 / 已处理`
    - 使用 mobile-admin token 真实完成任务
    - 回到 owner-car 审核页切到 `已核验`
    - `page.reload()` 后再次切到 `已核验`
    - 目标行仍显示 `applicationNo / fulfillmentTaskNo / 已完成 / 已处理`
- 结论：
  - owner-car 审核页当前不是依赖瞬时本地态兜底，而是能够在 reload 后继续消费 backend 列表返回的真实任务号和任务状态。

## 2026-04-24 Purchase Refresh Traceability

- 本轮继续沿 `hosting` 审核链路补“页面刷新后仍靠真实列表回读审核结果”的证据，聚焦 `purchase` 审核页的 `approved / rejected` 视图。
- backend 合同测试已补强：
  - `E:\daodaorv\backend\tests\hosting.contract.test.ts`
  - 当前锁定同一条 purchase 申请在：
    - 审核通过后 `status=approved` 列表回读 `applicationNo / status / reviewRemark`
    - 驳回后 `status=rejected` 列表回读 `applicationNo / status / reviewRemark`
- admin-console API 包装层已补强：
  - `E:\daodaorv\admin-console\tests\hosting.api.spec.ts`
  - 当前锁定 `fetchHostingPurchaseApplications` 能稳定消费 `status / reviewRemark / reviewedAt`
- admin-console 页面级真实联调已补强：
  - `E:\daodaorv\admin-console\tests\e2e\hosting-purchase-review.spec.ts`
  - 当前真链路覆盖：
    - 审核通过后切到 `已通过`
    - `page.reload()` 后再次切到 `已通过`
    - 目标行仍显示 `applicationNo / 已通过 / 已处理`
    - 驳回后切到 `已驳回`
    - `page.reload()` 后再次切到 `已驳回`
    - 目标行仍显示 `applicationNo / reviewRemark / 已驳回 / 已处理`
- 结论：
  - purchase 审核页当前不是只证明“审核动作成功”，而是已经有 reload 后继续消费 backend 列表真实审核结果的自动化证据。

## 2026-04-24 Wallet Withdrawal Review Refresh Traceability

- 本轮继续围绕 P2 钱包 / 提现审核链路，补 `admin-console` `/wallet/withdrawals` 在刷新后仍依赖真实 backend 列表回读审核结果的页面级证据。
- backend 合同测试已补强：
  - `E:\daodaorv\backend\tests\wallet.contract.test.ts`
  - 当前锁定同一笔提现在：
    - 审核通过后 `status=approved` 列表可回读 `withdrawalNo / status / reviewRemark / reviewedAt`
    - 审核驳回后 `status=rejected` 列表可回读 `withdrawalNo / status / reviewRemark / reviewedAt`
- admin-console API 包装层已补强：
  - `E:\daodaorv\admin-console\tests\wallet.api.spec.ts`
  - 当前锁定 `fetchWalletWithdrawals` 能稳定消费 `reviewRemark / reviewedAt / applicant`
- admin-console 页面级真实联调已补强：
  - `E:\daodaorv\admin-console\tests\e2e\wallet-withdrawal-review.spec.ts`
  - 当前真实链路覆盖：
    - 审核通过后切到 `已通过`
    - `page.reload()` 后再次切到 `已通过`
    - 目标行仍显示 `withdrawalNo / 已通过 / 已处理`
    - 审核驳回后切到 `已驳回`
    - `page.reload()` 后再次切到 `已驳回`
    - 目标行仍显示 `withdrawalNo / reviewRemark / 已驳回 / 已处理`
- 结论：
  - `/wallet/withdrawals` 当前不再只证明“审核动作成功”，而是已经具备 reload 后继续消费 backend 真实审核列表结果的自动化证据。

## 2026-04-24 Crowdfunding Project Review Refresh Traceability

- 本轮继续围绕 `crowdfunding` 审核链路，补 `/crowdfunding/projects` 在刷新后仍依赖真实 backend 列表回读审核结果的页面级证据。
- backend 合同测试已补强：
  - `E:\daodaorv\backend\tests\crowdfunding.contract.test.ts`
  - 当前锁定同一笔众筹项目在：
    - 审核通过后 `status=funding` 列表可回读 `projectNo / status / reviewRemark / reviewedAt`
    - 审核驳回后 `status=rejected` 列表可回读 `projectNo / status / reviewRemark / reviewedAt`
- backend 最小实现已补齐：
  - `E:\daodaorv\backend\src\routes\crowdfunding-projects.ts`
  - 当前 admin 列表与审核响应已透传 `reviewedAt`，不改状态机，只补真实字段回读
- admin-console API 包装层已补强：
  - `E:\daodaorv\admin-console\tests\crowdfunding.api.spec.ts`
  - 当前锁定 `fetchCrowdfundingProjects` 能稳定消费 `reviewRemark / reviewedAt`
- admin-console 页面级真实联调已补强：
  - `E:\daodaorv\admin-console\tests\e2e\crowdfunding-project-review.spec.ts`
  - 当前真实链路覆盖：
    - 审核通过后切到 `funding` 视图
    - `page.reload()` 后再次切到 `funding` 视图
    - 目标行仍可见且不再出现审核按钮
    - 审核驳回后切到 `rejected` 视图
    - `page.reload()` 后再次切到 `rejected` 视图
    - 目标行仍可见、保留 `reviewRemark`，且不再出现审核按钮
- 结论：
  - `/crowdfunding/projects` 当前不再只证明“审核动作成功”，而是已经具备 reload 后继续消费 backend 真实审核列表结果的自动化证据。

## 2026-04-24 Payment Review Refresh Traceability

- 本轮切回 P0 支付审核主链路，补 `/orders/review` 在刷新后仍靠真实订单列表回读审核结果的页面级证据。
- backend 合同测试已补强：
  - `E:\daodaorv\backend\tests\payments.contract.test.ts`
  - 当前锁定订单列表在：
    - 审核通过后回读 `paymentSummary.paymentStatus=success / reviewStatus=approved / reviewRemark`
    - 审核驳回后回读 `paymentSummary.paymentStatus=failed / reviewStatus=rejected / reviewRemark`
- admin-console API 包装层已补强：
  - `E:\daodaorv\admin-console\tests\order.api.spec.ts`
  - 当前锁定 `fetchOrders` 能稳定消费 `paymentSummary.reviewStatus / reviewRemark` 与 `latestTransferProofReviewStatus / latestTransferProofReviewRemark`
- admin-console 页面级真实联调已补强：
  - `E:\daodaorv\admin-console\tests\e2e\payment-review-handoff.spec.ts`
  - `E:\daodaorv\admin-console\tests\e2e\payment-review-rejection.spec.ts`
  - 当前真链路覆盖：
    - 审核通过并完成 handoff / assign 后回到 `/orders/review`
    - `page.reload()` 后同一订单仍显示 `审核通过 / 已通过`
    - 同一订单不再出现 `审核通过 / 驳回` 按钮
    - 审核驳回后留在 `/orders/review`
    - `page.reload()` 后同一订单仍显示 `审核驳回 / 已驳回`
    - 同一订单不再出现 `审核通过 / 驳回` 按钮
- 结论：
  - `/orders/review` 当前不再只证明“审核动作成功”或“成功跳转履约页”，而是已经有刷新后继续消费 backend 真实订单列表审核状态的自动化证据。

## 2026-04-25 Campsite Booking Refresh Traceability

- 本轮围绕 P2 营地预订链路，补 `/campsite/bookings` 在刷新后继续依赖真实 backend 列表回读 `paid / cancelled` 结果的页面级证据。
- backend 合同测试已补强：
  - `E:\daodaorv\backend\tests\campsite.contract.test.ts`
  - 当前锁定同一笔营地预订在：
    - 支付完成后可在 `status=paid` 管理端列表回读 `orderNo / status / paymentStatus / paymentMethod / contactName`
    - 取消后可在 `status=cancelled` 管理端列表回读 `orderNo / status / paymentStatus / contactName`
- admin-console API 包装层已补强：
  - `E:\daodaorv\admin-console\tests\campsite.api.spec.ts`
  - 当前锁定 `fetchAdminCampsiteBookings` 可稳定消费 `status / paymentStatus / paymentMethod / contactName`
- admin-console 页面级真实联调已补强：
  - `E:\daodaorv\admin-console\tests\e2e\campsite-bookings.spec.ts`
  - 当前真链路覆盖：
    - 预订支付完成后切到 `已支付` 视图
    - `page.reload()` 后再次切到 `已支付` 视图
    - 目标行仍显示 `orderNo / campsiteName / contactName / paymentMethod`
    - 预订取消后切到 `已取消` 视图
    - `page.reload()` 后再次切到 `已取消` 视图
    - 目标行仍显示 `orderNo / campsiteName / contactName`
- 结论：
  - `/campsite/bookings` 当前不再只证明“支付成功”或“取消成功”，而是已经具备刷新后继续消费 backend 真实营地预订列表状态的自动化证据。

## 2026-04-25 Backend Docker Base Image Hardening

- 本轮把 backend Docker 基镜像从“compose 默认直连公网 `node:24-alpine`”改为“本地 alias + source/tar 准备”模式，目标是消除构建阶段对默认公网镜像回退的依赖。
- 配置与脚本已更新：
  - `E:\daodaorv\docker-compose.yml`
  - `E:\daodaorv\.env.example`
  - `E:\daodaorv\.env`
  - `E:\daodaorv\scripts\docker-backend.lib.mjs`
  - `E:\daodaorv\scripts\prepare-backend-base-image.mjs`
  - `E:\daodaorv\scripts\docker-up.mjs`
- 当前机制：
  - `BACKEND_BASE_IMAGE` 固定表示本地 build alias，默认 `daodao-backend-base:24-alpine`
  - `BACKEND_BASE_IMAGE_SOURCE` 表示真实来源镜像，默认仍可指向已验证的 `node:24-alpine` digest，也可改成私仓 tag/digest
  - `BACKEND_BASE_IMAGE_TAR` 可选；若提供 `docker save` 导出的 tar，`docker:prepare` 会在导入后自动补齐本地 alias
- 自动化与文档已同步：
  - `E:\daodaorv\scripts\docker-backend.lib.test.mjs`
  - `E:\daodaorv\docs\local-dev.md`
  - `E:\daodaorv\.omx\plans\prd-2026-04-25-docker-backend-base-image-hardening.md`
  - `E:\daodaorv\.omx\plans\test-spec-2026-04-25-docker-backend-base-image-hardening.md`
- 结论：
  - 当前仓库已不再把 backend build 默认回退到公网 `node:24-alpine`；若机器缺少公网、私仓 source 和 tar 三者中的任一可用来源，失败点会落在 `docker:prepare` 的显式准备阶段，而不是悄悄在 compose build 时外拉默认公共镜像。
## 2026-04-25 Tour Booking Refresh Traceability

- 本轮围绕 P2 旅游预订链路，补 `/tour/bookings` 在切换 `已支付 / 已取消` 筛选并 `page.reload()` 后，继续依赖真实 backend 列表回读订单状态的页面级证据。
- backend 合同测试已补强：
  - `E:\daodaorv\backend\tests\tour.contract.test.ts`
  - 当前锁定同一笔旅游预订在：
    - 支付完成后可在 `status=paid&tourId=...` 管理端列表回读 `orderNo / status / statusText / batchStatus / batchStatusText / paymentStatus / paymentMethod / contactName`
    - 取消后可在 `status=cancelled&tourId=...` 管理端列表回读 `orderNo / status / statusText / batchStatus / batchStatusText / paymentStatus / contactName`
- admin-console API 包装层已补强：
  - `E:\daodaorv\admin-console\tests\tour.api.spec.ts`
  - 当前锁定 `fetchAdminTourBookings` 继续透传 `status / batchStatus / tourId / page / pageSize`，并稳定保留 `statusText / batchStatusText / paymentStatus / paymentMethod / contactName`
- admin-console 页面级真实联调已补强：
  - `E:\daodaorv\admin-console\tests\e2e\tour-bookings.spec.ts`
  - 当前真实链路覆盖：
    - customer 创建旅游订单后余额支付，PC 管理端进入 `/tour/bookings` 切到 `已支付`
    - `page.reload()` 后再次切到 `已支付`
    - 目标行仍显示 `orderNo / tourTitle / contactName / paymentMethod`
    - customer 取消旅游订单后，PC 管理端进入 `/tour/bookings` 切到 `已取消`
    - `page.reload()` 后再次切到 `已取消`
    - 目标行仍显示 `orderNo / tourTitle / contactName`
- 结论：
  - `/tour/bookings` 当前不再只是证明“支付成功”或“取消成功”，而是已经具备刷新后继续消费 backend 真实旅游订单列表状态的自动化证据。

## 2026-04-25 Mobile-admin Login / Mine / Task Page Verification

- 本轮回到 `mobile-admin` 页面级高风险点，围绕 `login / mine / tasks` 三条现场端基础链路补自动化证据，不新增业务能力、不改 backend 接口。
- 计划与测试规格已落地：
  - `E:\daodaorv\.omx\plans\prd-2026-04-25-mobile-admin-page-verification.md`
  - `E:\daodaorv\.omx\plans\test-spec-2026-04-25-mobile-admin-page-verification.md`
- 页面流单测已补强：
  - `E:\daodaorv\mobile-admin\tests\unit\login-page-flow.test.mjs`
  - `E:\daodaorv\mobile-admin\tests\unit\mine-page-flow.test.mjs`
  - `E:\daodaorv\mobile-admin\tests\unit\task-action-logic.test.mjs`
  - `E:\daodaorv\mobile-admin\tests\unit\task-page-flow.test.mjs`
- 当前锁定的页面级契约：
  - 登录页提交期间 `loading=true`，成功后复位、保存会话并跳工作台；失败只 toast，不误跳转；重复提交直接返回 `busy`
  - 我的页 `loadPage` 在已加载中直接返回 `busy` 且不触发 session / API 副作用；无 token 立即跳登录；401 与普通错误保持不同处理
  - 任务动作在 `action=null` 或用户取消确认时直接返回 `cancelled`，不触发状态更新或列表刷新
  - 任务页无 token 时 `loadPage` 立即跳登录；下拉刷新场景同时调用 `stopPullDownRefresh`，避免刷新态残留
- 结论：
  - `mobile-admin` 当前不只依赖一条长 smoke 证明“页面能跑”，而是把登录态、我的页资料回读、任务动作编排与刷新收口拆成可回归的页面流契约，后续继续补 `hosting / workbench` 时可沿用同一验证口径。

## 2026-04-25 Mobile-admin Workbench Page-flow Guards

- 本轮继续补 `mobile-admin/pages/workbench/index.vue` 的页面流边界，只修验证缺口，不新增工作台业务能力。
- 计划与测试规格已落地：
  - `E:\daodaorv\.omx\plans\prd-2026-04-25-mobile-admin-workbench-page-flow-guards.md`
  - `E:\daodaorv\.omx\plans\test-spec-2026-04-25-mobile-admin-workbench-page-flow-guards.md`
- 页面流单测已补强：
  - `E:\daodaorv\mobile-admin\tests\unit\workbench-page-flow.test.mjs`
  - 当前锁定：
    - `loading=true` 时 `loadPage()` 直接返回 `busy`，不触发 `getSession / API / toast / reLaunch`
    - 有缓存 `session.profile` 时先写入页面态，真实 `profile + workbench` 返回后再覆盖
    - profile 或 workbench 返回 401 时，页面 toast、延迟跳登录，并保证 `loading=false`
- 最小实现调整：
  - `E:\daodaorv\mobile-admin\utils\workbench-page-logic.mjs`
  - busy guard 前移到读取 session 之前，避免重复触发页面展示时产生无意义 session 副作用。
- 结论：
  - workbench 页现在不仅验证“能读取真实汇总”，也验证了重复 onShow / 快速切 tab 时不会额外打 session 或接口，后续现场端首页稳定性风险更低。

## 2026-04-25 Mobile-admin Hosting Load Error Guards

- 本轮根据只读梳理结果补 `hosting` 页 load 阶段负向路径，聚焦 token 存在但真实 `GET /ops/v1/tasks` 返回 401/500 的页面副作用。
- 计划与测试规格已落地：
  - `E:\daodaorv\.omx\plans\prd-2026-04-25-mobile-admin-hosting-load-error-guards.md`
  - `E:\daodaorv\.omx\plans\test-spec-2026-04-25-mobile-admin-hosting-load-error-guards.md`
- 页面流单测已补强：
  - `E:\daodaorv\mobile-admin\tests\unit\hosting-page-flow.test.mjs`
  - 当前锁定：
    - load 阶段 401 返回 `unauthorized`、toast、跳登录、收口 loading/refreshing 与下拉刷新，并且 `clearSession` 只执行一次
    - load 阶段普通错误返回 `error`、展示错误、保留旧任务列表和 summary，不误清 session、不误跳登录
- 最小实现调整：
  - `E:\daodaorv\mobile-admin\utils\hosting-page-logic.mjs`
  - 数据层 `loadHostingPageData` 保持 401 清 session；页面层识别已清理的 unauthorized 结果，只负责 toast 和跳转，避免重复清理副作用。
- 结论：
  - hosting 页现在覆盖了加载、刷新、核验动作三类关键失败态，不再只验证成功聚合和核验完成。

## 2026-04-25 Mobile-admin Task Load Busy Guards

- 本轮继续压 `mobile-admin/pages/tasks/index.vue` 的页面流并发边界，聚焦 `onShow`、手动刷新、下拉刷新重叠触发时是否会重复读取 session 和请求 `/ops/v1/tasks`。
- 计划与测试规格已落地：
  - `E:\daodaorv\.omx\plans\prd-2026-04-25-mobile-admin-task-load-busy-guards.md`
  - `E:\daodaorv\.omx\plans\test-spec-2026-04-25-mobile-admin-task-load-busy-guards.md`
- 页面流单测已补强：
  - `E:\daodaorv\mobile-admin\tests\unit\task-page-flow.test.mjs`
  - 当前锁定：
    - `loading=true` 时 `loadPage()` 直接返回 `busy`，不触发 `getSession / fetchOpsTasks / toast / reLaunch`
    - `refreshing=true` 且下拉刷新再次触发时，`loadPage({ pullDown: true })` 返回 `busy` 并调用 `stopPullDownRefresh`
    - busy 分支不改写已有任务列表，也不误清 session
- 最小实现调整：
  - `E:\daodaorv\mobile-admin\utils\task-page-logic.mjs`
  - busy guard 前移到 session 校验之前，避免页面重复展示或刷新手势叠加时打出重复任务列表请求。
- 结论：
  - task 页现在与 workbench / hosting 页一致，加载阶段也具备无副作用 busy guard；现场端三个高频任务入口的重复请求风险进一步收口。

## 2026-04-25 Ops Workbench Summary Traceability

- 本轮补强 `GET /api/ops/v1/workbench` 的统计可追踪性，避免只证明 `recentTasks` 能看到任务，却没有证明工作台 summary 卡片会随现场任务状态变化。
- 计划与测试规格已落地：
  - `E:\daodaorv\.omx\plans\prd-2026-04-25-ops-workbench-summary-traceability.md`
  - `E:\daodaorv\.omx\plans\test-spec-2026-04-25-ops-workbench-summary-traceability.md`
- backend 合同测试已补强：
  - `E:\daodaorv\backend\tests\fulfillment.contract.test.ts`
  - 当前锁定同一条 pickup 任务在 mobile-admin assignee 下：
    - 创建并指派后：`summary.total + 1`、`summary.pending + 1`，`recentTasks` 中该任务状态为 `pending`
    - mobile-admin 接单后：`summary.pending` 回到 baseline、`summary.accepted + 1`，`recentTasks` 中该任务状态为 `accepted`
    - mobile-admin 完成后：`summary.accepted` 回到 baseline、`summary.completed + 1`，`recentTasks` 中该任务状态为 `completed`
- mobile-admin 真实 API smoke 已补强：
  - `E:\daodaorv\mobile-admin\scripts\real-api-smoke.mjs`
  - 当前 self-use pickup 链路会读取 baseline `ops/v1/workbench` summary，并在 pending / accepted / completed 三个阶段断言 summary delta 与 recent task 状态一致。
  - smoke 输出新增 `pickupWorkbenchPending / pickupWorkbenchAccepted / pickupWorkbenchCompleted`，用于后续排查现场端工作台计数。
- 结论：
  - mobile-admin 工作台现在不只证明“能看到任务”，还证明真实 backend summary 会随同一条现场任务推进而同步变化；统计卡片与任务列表的一致性已有自动化证据。

## 2026-04-26 Admin Workbench Summary Traceability

- 本轮继续补强 `GET /api/admin/v1/workbench` 的 PC 管理端全局履约统计可追踪性，避免只证明 PC 可以派发/指派任务，却没有证明工作台 summary 与 recent task 同步。
- 计划与测试规格已落地：
  - `E:\daodaorv\.omx\plans\prd-2026-04-26-admin-workbench-summary-traceability.md`
  - `E:\daodaorv\.omx\plans\test-spec-2026-04-26-admin-workbench-summary-traceability.md`
- backend 合同测试已补强：
  - `E:\daodaorv\backend\tests\fulfillment.contract.test.ts`
  - 当前锁定同一条 PC 创建的 pickup 任务在：
    - 未指派创建后：`summary.total + 1`、`summary.pending + 1`、`summary.unassigned + 1`，`recentTasks` 中该任务为 `pending`
    - PC 指派后：`summary.unassigned` 回到 baseline，`recentTasks` 中该任务带 `assigneeId / assigneePhone`
    - mobile-admin 接单后：`summary.pending` 回到 baseline，`summary.accepted + 1`
    - mobile-admin 完成后：`summary.accepted` 回到 baseline，`summary.completed + 1`，`recentTasks` 中该任务为 `completed`
- admin-console 真实 API smoke 已补强：
  - `E:\daodaorv\admin-console\scripts\real-api-smoke.mjs`
  - 当前支付审核通过并指派 pickup 任务后，会读取 PC admin workbench，断言 `recentTasks` 可回读同一条 `id / orderNo / taskType / assigneeId / status=pending` 的真实任务。
  - smoke 输出新增 `adminWorkbenchPending / adminWorkbenchUnassigned / adminWorkbenchRecentTaskNo`，用于后续排查 PC 工作台计数。
- 已执行验证：
  - `cd E:\daodaorv\backend && npm test -- tests/fulfillment.contract.test.ts`：4 tests passed。
  - `cd E:\daodaorv\admin-console && node scripts/real-api-smoke.mjs`：通过，输出 `adminWorkbenchRecentTaskNo=TK20260426PYKUXP`。
- 结论：
  - PC 管理端工作台现在不仅证明“能发起和指派履约任务”，也证明真实 backend 的全局 summary 与最近任务会随同一条任务生命周期同步变化；PC 与 mobile-admin 的工作台统计追踪证据已对齐。

## 2026-04-26 Admin Fulfillment Page-flow Guards

- 本轮继续补 `/fulfillment/tasks` 页面级边界，不新增业务能力，聚焦重复刷新、筛选刷新和重复保存造成的重复请求风险。
- 计划与测试规格已落地：
  - `E:\daodaorv\.omx\plans\prd-2026-04-26-admin-fulfillment-page-flow-guards.md`
  - `E:\daodaorv\.omx\plans\test-spec-2026-04-26-admin-fulfillment-page-flow-guards.md`
- admin-console 页面流单测已补强：
  - `E:\daodaorv\admin-console\tests\fulfillment-page-flow.spec.ts`
  - 当前锁定：
    - `loading=true` 时重复加载返回 `busy`，调用方不继续触发任务/执行人请求。
    - `creating=true` 时重复提交返回 `busy`，调用方不继续触发创建或指派请求。
    - 新建任务缺订单号返回 `missing_order_no`。
    - 新建/改派任务缺执行人返回 `missing_assignee`。
    - 手动选择 `hosting_verify` 新建订单型任务时继续按当前兼容逻辑转为 `pickup`，避免误打后端不支持的订单型现场核验创建接口。
- 最小实现调整：
  - `E:\daodaorv\admin-console\src\modules\fulfillment\task-page-logic.ts`
  - `E:\daodaorv\admin-console\src\modules\fulfillment\pages\FulfillmentTasksPage.vue`
  - 页面现在复用纯逻辑模块生成 load / submit plan；`loadPage`、`loadTasks`、`handleSubmitTask` 在副作用前先判断 busy / invalid。
- 已执行验证：
  - `cd E:\daodaorv\admin-console && npm test -- tests/fulfillment-page-flow.spec.ts`：7 tests passed。
  - `cd E:\daodaorv\admin-console && npm run typecheck`：通过。
  - `cd E:\daodaorv\admin-console && npm test`：16 files / 58 tests passed。
- 结论：
  - PC 履约协同页现在不仅验证 handoff 和真实指派成功，也具备加载/保存阶段的无副作用 busy guard；后续支付审核、自有车核验 handoff 继续复用该页时，重复点击和筛选刷新风险更低。

## 2026-04-26 Admin Dashboard Workbench Page-flow Guards

- 本轮继续补 PC 管理端首页 `/` 的 workbench 页面流边界，不新增接口、不改统计口径，聚焦重复刷新和异常 payload 容错。
- 计划与测试规格已落地：
  - `E:\daodaorv\.omx\plans\prd-2026-04-26-admin-dashboard-workbench-page-flow-guards.md`
  - `E:\daodaorv\.omx\plans\test-spec-2026-04-26-admin-dashboard-workbench-page-flow-guards.md`
- admin-console 页面流单测已补强：
  - `E:\daodaorv\admin-console\tests\dashboard-workbench-page-flow.spec.ts`
  - 当前锁定：
    - `loading=true` 时重复加载返回 `busy`，调用方不继续请求 `fetchAdminWorkbench`。
    - 正常 `AdminWorkbenchPayload` 写入页面态时保留 summary 与 recentTasks。
    - summary 缺少部分数字字段时回落为 0，避免页面卡片展示 `undefined` 或 `NaN`。
    - `recentTasks` 非数组时回落为空数组，避免最近任务列表崩溃。
- 最小实现调整：
  - `E:\daodaorv\admin-console\src\modules\dashboard\workbench-page-logic.ts`
  - `E:\daodaorv\admin-console\src\modules\dashboard\pages\DashboardPage.vue`
  - `loadWorkbench()` 现在在请求前先判断 busy，成功响应先归一化再写入 `summary / recentTasks`；失败时保留当前页面态并展示错误。
- 已执行验证：
  - `cd E:\daodaorv\admin-console && npm test -- tests/dashboard-workbench-page-flow.spec.ts`：5 tests passed。
  - `cd E:\daodaorv\admin-console && npm run typecheck`：通过。
  - `cd E:\daodaorv\admin-console && npm test`：17 files / 63 tests passed。
- 结论：
  - PC 首页工作台现在与履约协同页一样具备无副作用 busy guard；真实 workbench 契约继续由 backend 合同和 smoke 兜底，页面层负责稳定展示和异常载荷下不崩。

## 2026-04-27 Admin Order Detail Route Reuse Guards

- 本轮继续补强 PC 订单详情页同组件路由复用风险：从 `/orders/:a` 切到 `/orders/:b` 时，页面不能继续展示上一笔订单详情。
- 计划与测试规格已落地：
  - `E:\daodaorv\.omx\plans\prd-2026-04-27-admin-order-detail-route-reuse-guards.md`
  - `E:\daodaorv\.omx\plans\test-spec-2026-04-27-admin-order-detail-route-reuse-guards.md`
- admin-console 页面流与路由单测已补强：
  - `E:\daodaorv\admin-console\tests\order-detail-page-flow.spec.ts`
  - `E:\daodaorv\admin-console\tests\router.spec.ts`
  - 当前锁定：新旧详情目标归一化后相同则不重复加载；目标变化则触发 reload；新目标无效则走 invalid；`/orders/review` 明确解析到 `orders-review`，真实订单号路径继续解析到 `order-detail`。
- 最小实现调整：
  - `E:\daodaorv\admin-console\src\modules\orders\order-detail-page-logic.ts`
  - `E:\daodaorv\admin-console\src\modules\orders\pages\OrderDetailPage.vue`
  - 详情页现在 `watch(route.params.orderIdOrOrderNo)`，目标变化时强制重新加载；加载逻辑增加请求序号保护，避免旧请求晚返回覆盖新订单详情。
- 已执行验证：
  - `cd E:\daodaorv\admin-console && npm test -- tests/order-detail-page-flow.spec.ts tests/router.spec.ts`：2 files / 17 tests passed。
  - `cd E:\daodaorv\admin-console && npm run typecheck`：通过。
  - `cd E:\daodaorv\admin-console && npm test`：20 files / 97 tests passed。
- 结论：
  - PC 订单详情页现在不仅在首次进入时具备加载与操作 guard，也能覆盖详情页内部路由复用与快速切换场景；订单列表 -> 详情 -> 审核页的 P0 路由入口风险进一步收口。

## 2026-04-27 Admin Order Detail Page-flow Guards

- 本轮继续压 P0 订单主链路 PC 页面级风险，聚焦 `/orders/:orderIdOrOrderNo` 详情页，不新增 backend 接口、不改变订单状态机。
- 计划与测试规格已落地：
  - `E:\daodaorv\.omx\plans\prd-2026-04-27-admin-order-detail-page-flow-guards.md`
  - `E:\daodaorv\.omx\plans\test-spec-2026-04-27-admin-order-detail-page-flow-guards.md`
- admin-console 页面流单测已补强：
  - `E:\daodaorv\admin-console\tests\order-detail-page-flow.spec.ts`
  - 当前锁定：`loading=true` 时详情加载返回 `busy`；路由参数先 trim 并兼容数组参数；空参数在请求前返回 `invalid`；详情 payload 至少需要有效 `id` 或 `orderNo`，异常 payload 不写入页面；取消/删除在 busy、无详情、缺订单 id 或状态不允许时阻断确认框和真实接口请求。
- 最小实现调整：
  - `E:\daodaorv\admin-console\src\modules\orders\order-detail-page-logic.ts`
  - `E:\daodaorv\admin-console\src\modules\orders\pages\OrderDetailPage.vue`
  - `loadDetail()` 现在先判 busy 与路由目标，成功响应归一化后再写入 `detail`；异常响应或请求失败会清空旧详情，避免展示上一笔订单；`handleCancel()` / `handleDelete()` 在弹确认框前先校验 busy、详情、订单 id 与当前状态。
- 已执行验证：
  - `cd E:\daodaorv\admin-console && npm test -- tests/order-detail-page-flow.spec.ts`：11 tests passed。
  - `cd E:\daodaorv\admin-console && npm run typecheck`：通过。
  - `cd E:\daodaorv\admin-console && npm test`：20 files / 93 tests passed。
- 结论：
  - PC 订单详情页现在不仅能展示真实 backend 订单详情、支付摘要与凭证，也具备重复加载、异常详情响应、空路由参数和重复取消/删除下的页面级前置 guard；列表页与详情页的 P0 订单入口稳定性已对齐。

## 2026-04-27 Admin Order List Page-flow Guards

- 本轮继续压 P0 订单主链路 PC 页面级风险，聚焦 `/orders` 列表页，不新增 backend 接口、不扩展订单状态机。
- 计划与测试规格已落地：
  - `E:\daodaorv\.omx\plans\prd-2026-04-27-admin-order-list-page-flow-guards.md`
  - `E:\daodaorv\.omx\plans\test-spec-2026-04-27-admin-order-list-page-flow-guards.md`
- admin-console 页面流单测已补强：
  - `E:\daodaorv\admin-console\tests\order-list-page-flow.spec.ts`
  - 当前锁定：`loading=true` 时列表加载返回 `busy`；订单列表 payload 优先消费 `orders`、兼容 `list`、非法 payload 回落空数组；详情跳转优先 `orderNo`、再回退 `id`，两者均缺失时返回 `invalid`；取消/删除在已有操作中返回 `busy`，并在缺少订单 id 或状态不允许时阻断真实接口请求。
- 最小实现调整：
  - `E:\daodaorv\admin-console\src\modules\orders\order-list-page-logic.ts`
  - `E:\daodaorv\admin-console\src\modules\orders\pages\OrderListPage.vue`
  - `loadOrders()` 请求前先判 busy，成功响应先归一化再写入页面；`openDetail()` 在路由跳转前校验订单标识；`handleCancel()` / `handleDelete()` 在弹确认框与请求前先校验 busy、订单 id 和当前状态。
- 已执行验证：
  - `cd E:\daodaorv\admin-console && npm test -- tests/order-list-page-flow.spec.ts`：11 tests passed。
  - `cd E:\daodaorv\admin-console && npm run typecheck`：通过。
  - `cd E:\daodaorv\admin-console && npm test`：19 files / 82 tests passed。
- 结论：
  - PC 订单列表页现在不仅能消费真实 backend 列表、取消和删除接口，也具备重复刷新、异常列表 payload、空详情参数和重复操作下的页面级前置 guard；P0 订单主链路列表入口稳定性继续收口。

## 2026-04-27 Admin Order Review Page-flow Guards

- 本轮切回 P0 支付审核主链路，补 `/orders/review` 页面级边界，不新增接口、不改审核状态机，聚焦重复加载、重复审核点击和列表 payload 容错。
- 计划与测试规格已落地：
  - `E:\daodaorv\.omx\plans\prd-2026-04-27-admin-order-review-page-flow-guards.md`
  - `E:\daodaorv\.omx\plans\test-spec-2026-04-27-admin-order-review-page-flow-guards.md`
- admin-console 页面流单测已补强：
  - `E:\daodaorv\admin-console\tests\order-review-page-flow.spec.ts`
  - 当前锁定：
    - `loading=true` 时重复加载返回 `busy`，调用方不继续请求订单列表。
    - 订单列表 payload 优先消费 `orders`，缺失时兼容 `list`，否则回落为空数组。
    - `actionOrderNo` 已存在时重复审核返回 `busy`，调用方不继续弹确认框/输入框。
    - 非线下转账待审核订单返回 `not_reviewable`。
    - `bank_transfer + pending + paid` 的订单可进入审核流程。
- 最小实现调整：
  - `E:\daodaorv\admin-console\src\modules\orders\order-review-page-logic.ts`
  - `E:\daodaorv\admin-console\src\modules\orders\pages\OrderReviewPage.vue`
  - `loadOrders()` 请求前先判断 busy；`handleReview()` 在弹确认框/输入框前先判断 busy / not_reviewable，并在确认阶段前设置 `actionOrderNo/actionType`，取消时复位，避免双弹窗和双请求。
- 已执行验证：
  - `cd E:\daodaorv\admin-console && npm test -- tests/order-review-page-flow.spec.ts`：8 tests passed。
  - `cd E:\daodaorv\admin-console && npm run typecheck`：通过。
  - `cd E:\daodaorv\admin-console && npm test`：18 files / 71 tests passed。
- 结论：
  - 支付审核页现在不仅有真实审核通过/驳回/handoff E2E，也具备页面流前置 guard；P0 支付审核主链路在重复点击与异常列表载荷下更稳。

## 2026-04-27 Mobile-admin Task Status Filter Guards

- 本轮继续收口 `mobile-admin/pages/tasks/index.vue` 的任务状态筛选入口，不新增 backend 接口、不扩展现场任务状态机，只修正页面层非法筛选值可能透传到真实 `/ops/v1/tasks` 的风险。
- 计划与测试规格已落地：
  - `E:\daodaorv\.omx\plans\prd-2026-04-27-mobile-task-status-filter-guards.md`
  - `E:\daodaorv\.omx\plans\test-spec-2026-04-27-mobile-task-status-filter-guards.md`
- mobile-admin 页面流与工具单测已补强：
  - `E:\daodaorv\mobile-admin\tests\unit\task-page-logic.test.mjs`
  - `E:\daodaorv\mobile-admin\tests\unit\task-page-flow.test.mjs`
  - 当前锁定：`normalizeTaskStatusCode(statusCode)` 只允许 `all / pending / accepted / in_progress / completed`，其他值回落 `all`；`buildTaskQueryParams('unexpected')` 返回 `{ page: 1, pageSize: 20 }`，不再透传非法 `status`；`selectStatus('unexpected')` 会先归一化为 `all`，若当前已是 `all` 且已有数据则返回 `skipped` 且不请求。
- 最小实现调整：
  - `E:\daodaorv\mobile-admin\utils\task-page-logic.mjs`
  - 页面筛选参数统一走 `normalizeTaskStatusCode`，确保真实联调时不会出现 `/ops/v1/tasks?status=unexpected` 这类后端契约外请求。
- 已执行验证：
  - `cd E:\daodaorv\mobile-admin && node --test tests/unit/task-page-logic.test.mjs tests/unit/task-page-flow.test.mjs`：26 tests passed。
  - `cd E:\daodaorv\mobile-admin && npm test`：通过，unit 91 tests passed，并跑通 scaffold、toolchain、smoke、real-api-smoke；real-api-smoke 使用 `baseUrl=http://127.0.0.1:3001/api`，现场任务链路最终状态 `completed`。
- 结论：
  - mobile-admin 任务页现在不仅具备加载 busy guard，也具备状态筛选值的契约前置归一化；后续真实 backend 联调不会因为页面层异常状态码污染 P0/P1 履约任务列表查询。

## 2026-04-27 Mobile-admin Task Action Identity Guards

- 本轮继续收口 mobile-admin 现场任务状态动作入口，不新增 backend 接口、不改变任务状态流转，只修正异常任务对象缺少 `id` 时仍可能弹确认并调用真实状态更新接口的风险。
- 计划与测试规格已落地：
  - `E:\daodaorv\.omx\plans\prd-2026-04-27-mobile-task-action-identity-guards.md`
  - `E:\daodaorv\.omx\plans\test-spec-2026-04-27-mobile-task-action-identity-guards.md`
- mobile-admin 共用动作与页面流单测已补强：
  - `E:\daodaorv\mobile-admin\tests\unit\task-action-logic.test.mjs`
  - `E:\daodaorv\mobile-admin\tests\unit\task-page-flow.test.mjs`
  - `E:\daodaorv\mobile-admin\tests\unit\hosting-page-flow.test.mjs`
  - 当前锁定：`performTaskAction` 在 `task.id` 缺失或为空白字符串时返回 `{ kind: 'invalid', reason: 'missing_task_id' }`；任务页推进、任务页完成、托管现场核验三个入口都不会弹确认框、不会调用 `updateFulfillmentTaskStatus`、不会刷新列表。
- 最小实现调整：
  - `E:\daodaorv\mobile-admin\utils\task-action-logic.mjs`
  - 共用动作层在确认框与真实接口调用前归一化 `task.id`，并使用 trim 后的任务标识调用状态更新接口，避免 `undefined` 或空白任务 id 污染真实 backend 请求。
- 已执行验证：
  - `cd E:\daodaorv\mobile-admin && node --test tests/unit/task-action-logic.test.mjs tests/unit/task-page-flow.test.mjs tests/unit/hosting-page-flow.test.mjs`：43 tests passed。
  - `cd E:\daodaorv\mobile-admin && npm test`：通过，unit 96 tests passed，并跑通 scaffold、toolchain、smoke、real-api-smoke；real-api-smoke 使用 `baseUrl=http://127.0.0.1:3001/api`，现场任务链路最终状态 `completed`。
- 结论：
  - mobile-admin 任务页与托管页现在在状态动作前都具备任务身份前置 guard；即使页面层拿到异常任务对象，也不会向真实履约状态接口发出缺少任务 id 的请求。

## 2026-04-27 Mobile-admin Workbench Summary Payload Guards

- 本轮继续收口 mobile-admin 工作台首屏 payload 容错，不新增 backend 接口、不改变 `GET /ops/v1/workbench` 路径，只修正 summary 异常字段可能原样写入页面状态的问题。
- 计划与测试规格已落地：
  - `E:\daodaorv\.omx\plans\prd-2026-04-27-mobile-workbench-summary-payload-guards.md`
  - `E:\daodaorv\.omx\plans\test-spec-2026-04-27-mobile-workbench-summary-payload-guards.md`
- mobile-admin 数据层与页面流单测已补强：
  - `E:\daodaorv\mobile-admin\tests\unit\workbench-page-logic.test.mjs`
  - `E:\daodaorv\mobile-admin\tests\unit\workbench-page-flow.test.mjs`
  - 当前锁定：`summary.total / pending / accepted / inProgress / completed` 只接受有限数字；缺失、字符串、`NaN`、`Infinity`、`null` 回落为 `0`；`recentTasks` 非数组继续回落为空数组；页面 state 写入前必须消费归一化 payload。
- 最小实现调整：
  - `E:\daodaorv\mobile-admin\utils\workbench-page-logic.mjs`
  - 新增 `normalizeWorkbenchPayload`，成功路径在保存 session 后返回归一化后的 `summary / recentTasks`，与 PC 管理端 workbench summary 容错规则对齐。
- 已执行验证：
  - `cd E:\daodaorv\mobile-admin && node --test tests/unit/workbench-page-logic.test.mjs tests/unit/workbench-page-flow.test.mjs`：12 tests passed。
  - `cd E:\daodaorv\mobile-admin && npm test`：通过，unit 98 tests passed，并跑通 scaffold、toolchain、smoke、real-api-smoke；real-api-smoke 使用 `baseUrl=http://127.0.0.1:3001/api`，现场任务链路最终状态 `completed`。
- 结论：
  - mobile-admin 工作台现在不会把异常 summary 载荷直接写入首屏统计卡片；现场端首页统计展示与真实 backend 契约之间多了一层可回归的页面级防线。

## 2026-04-27 Mobile-admin Login Token Payload Guards

- 本轮继续收口 mobile-admin 登录入口，不新增 backend 接口、不改变密码登录参数，只修正登录响应异常缺少 `token` 时仍可能保存坏 session 并进入后续页面的风险。
- 计划与测试规格已落地：
  - `E:\daodaorv\.omx\plans\prd-2026-04-27-mobile-login-token-payload-guards.md`
  - `E:\daodaorv\.omx\plans\test-spec-2026-04-27-mobile-login-token-payload-guards.md`
- mobile-admin 登录逻辑与页面流单测已补强：
  - `E:\daodaorv\mobile-admin\tests\unit\login-page-logic.test.mjs`
  - `E:\daodaorv\mobile-admin\tests\unit\login-page-flow.test.mjs`
  - 当前锁定：`loginWithPassword` 返回缺少 `token` 或空白 `token` 时，`submitLoginAndFetchProfile` 抛出 `login response missing token`，不调用 `saveSession`、不调用 `fetchProfile`；页面流只 toast 错误并保持 `loading=false`，不 `switchTab('/pages/workbench/index')`。
- 最小实现调整：
  - `E:\daodaorv\mobile-admin\utils\login-page-logic.mjs`
  - 登录响应中的 `token` 在写入 session 前先 trim 并校验非空；有效 token 继续保持现有“先保存 token session，再保存 profile hydrated session”的行为。
- 已执行验证：
  - `cd E:\daodaorv\mobile-admin && node --test tests/unit/login-page-logic.test.mjs tests/unit/login-page-flow.test.mjs`：9 tests passed。
  - `cd E:\daodaorv\mobile-admin && npm test`：通过，unit 101 tests passed，并跑通 scaffold、toolchain、smoke、real-api-smoke；real-api-smoke 使用 `baseUrl=http://127.0.0.1:3001/api`，现场任务链路最终状态 `completed`。
- 结论：
  - mobile-admin 登录入口现在不会把异常登录 payload 写成可用 session；现场端会话入口与真实 backend 登录契约之间多了一层可回归的安全防线。

## 2026-04-27 Mobile-admin Session Token Storage Guards

- 本轮继续收口 mobile-admin 历史缓存会话读取边界，不新增 backend 接口、不迁移 storage key，只修正本地 `mobileAdminSession` 脏数据可能被当作有效登录态并污染真实请求鉴权头的风险。
- 计划与测试规格已落地：
  - `E:\daodaorv\.omx\plans\prd-2026-04-27-mobile-session-token-storage-guards.md`
  - `E:\daodaorv\.omx\plans\test-spec-2026-04-27-mobile-session-token-storage-guards.md`
- mobile-admin 会话工具与页面初始态单测已补强：
  - `E:\daodaorv\mobile-admin\tests\unit\session-core.test.mjs`
  - `E:\daodaorv\mobile-admin\tests\unit\mine-page-logic.test.mjs`
  - `E:\daodaorv\mobile-admin\tests\unit\workbench-page-logic.test.mjs`
  - 当前锁定：storage 读取到字符串、缺少 `token`、空白 `token`、非字符串 `token` 时统一返回空会话；有效 token 会 trim 后返回给页面和请求层；mine/workbench 初始态不会把 `{ token: '   ' }` 视为已登录。
- 最小实现调整：
  - `E:\daodaorv\mobile-admin\utils\session-core.mjs`
  - `E:\daodaorv\mobile-admin\utils\mine-page-logic.mjs`
  - `E:\daodaorv\mobile-admin\utils\workbench-page-logic.mjs`
  - 新增 `normalizeSession` 作为本地会话读取单一入口，`getSessionFromStorage` 与 `getAccessTokenFromStorage` 统一消费规范化后的 session；mine/workbench 页面初始态复用同一规则，避免页面层空白 token 误判。
- 已执行验证：
  - `cd E:\daodaorv\mobile-admin && node --test tests/unit/session-core.test.mjs tests/unit/mine-page-logic.test.mjs tests/unit/workbench-page-logic.test.mjs`：14 tests passed。
  - `cd E:\daodaorv\mobile-admin && npm test`：通过，unit 103 tests passed，并跑通 scaffold、toolchain、smoke、real-api-smoke；real-api-smoke 使用 `baseUrl=http://127.0.0.1:3001/api`，现场任务链路最终状态 `completed`。
- 结论：
  - mobile-admin 会话读取现在与上一轮登录响应 token guard 对齐：新登录不会写入坏 token，历史坏缓存也不会被读取成有效登录态；请求层拿到的 access token 必定是 trim 后的非空字符串，降低真实 backend 鉴权请求被空白 token 污染的风险。

## 2026-04-27 Mobile-admin Task/Hosting Session Page-flow Guards

- 本轮继续把上一节点的 session 规范化规则接到 mobile-admin 任务页与托管页入口，不新增 backend 接口、不改变履约任务状态流转，只修正页面流直接拿到 `{ token: '   ' }` 时仍可能请求真实 `/ops/v1/tasks` 的风险。
- 计划与测试规格已落地：
  - `E:\daodaorv\.omx\plans\prd-2026-04-27-mobile-task-hosting-session-page-flow-guards.md`
  - `E:\daodaorv\.omx\plans\test-spec-2026-04-27-mobile-task-hosting-session-page-flow-guards.md`
- mobile-admin 任务页与托管页页面流单测已补强：
  - `E:\daodaorv\mobile-admin\tests\unit\task-page-flow.test.mjs`
  - `E:\daodaorv\mobile-admin\tests\unit\hosting-page-logic.test.mjs`
  - `E:\daodaorv\mobile-admin\tests\unit\hosting-page-flow.test.mjs`
  - 当前锁定：空白 token session 在 task load、task pull-down refresh、hosting initial state、hosting pull-down refresh 中统一视为未登录；页面直接 redirect，不调用 `fetchOpsTasks`、不调用状态更新、不触发确认框。
- 最小实现调整：
  - `E:\daodaorv\mobile-admin\utils\task-page-logic.mjs`
  - `E:\daodaorv\mobile-admin\utils\hosting-page-logic.mjs`
  - 任务页 `ensureSession` 与托管页 `getHostingPageInitialState` 复用 `normalizeSession`，和 storage/mine/workbench 的会话规则保持一致。
- 已执行验证：
  - `cd E:\daodaorv\mobile-admin && node --test tests/unit/task-page-flow.test.mjs tests/unit/hosting-page-logic.test.mjs tests/unit/hosting-page-flow.test.mjs`：42 tests passed。
  - `cd E:\daodaorv\mobile-admin && npm test`：通过，unit 106 tests passed，并跑通 scaffold、toolchain、smoke、real-api-smoke；real-api-smoke 使用 `baseUrl=http://127.0.0.1:3001/api`，现场任务链路最终状态 `completed`。
- 结论：
  - mobile-admin 现场任务入口现在不会因空白历史 token 误判已登录而访问真实履约任务接口；会话入口规则已覆盖 workbench、mine、tasks、hosting 四个核心页面。

## 2026-04-27 Mobile-admin Request Authorization Token Guards

- 本轮继续收口 mobile-admin 请求层鉴权头生成，不新增 backend 接口、不改变 API 返回解析，只修正 `getAccessToken()` 返回空白或带空格 token 时可能污染真实 backend 请求头的风险。
- 计划与测试规格已落地：
  - `E:\daodaorv\.omx\plans\prd-2026-04-27-mobile-request-authorization-token-guards.md`
  - `E:\daodaorv\.omx\plans\test-spec-2026-04-27-mobile-request-authorization-token-guards.md`
- mobile-admin 请求层单测已补强：
  - `E:\daodaorv\mobile-admin\tests\unit\request-core.test.mjs`
  - 当前锁定：`getAccessToken()` 返回 `'  token-1  '` 时发送 `Authorization: Bearer token-1`；返回 `'   '` 时不发送 `Authorization`。
- 最小实现调整：
  - `E:\daodaorv\mobile-admin\utils\request-core.mjs`
  - `createRequest` 在生成 headers 前对 token 做字符串类型判断与 trim，trim 后为空则 omit 鉴权头。
- 已执行验证：
  - `cd E:\daodaorv\mobile-admin && node --test tests/unit/request-core.test.mjs`：6 tests passed。
  - `cd E:\daodaorv\mobile-admin && npm test`：通过，unit 108 tests passed，并跑通 scaffold、toolchain、smoke、real-api-smoke；real-api-smoke 使用 `baseUrl=http://127.0.0.1:3001/api`，现场任务链路最终状态 `completed`。
  - `cd E:\daodaorv && npm run lint`：通过。
  - `cd E:\daodaorv && npm run typecheck`：通过。
  - `cd E:\daodaorv && npm test`：重跑通过；首次运行中 admin-console `hosting-self-use-review` E2E 曾遇到 Prisma 到 `127.0.0.1:5432` 的瞬时连接失败，确认 `daodao-postgres` healthy 且单独复跑该用例通过后，根级全量重跑通过。
- 结论：
  - mobile-admin 请求层现在成为最后一道 token 兜底防线：即使未来某个页面或调用方漏掉 session 规范化，也不会向真实 backend 发出空白 Bearer token。

## 2026-04-27 Mobile-admin Task Action Status Guards

- 本轮继续收口 mobile-admin 公共任务动作层，不新增 backend 接口、不扩展履约状态枚举，只修正异常 action 缺失或空白 `nextStatus` 时仍可能弹确认并调用真实 `/ops/v1/tasks/:id/status` 的风险。
- 计划与测试规格已落地：
  - `E:\daodaorv\.omx\plans\prd-2026-04-27-mobile-task-action-status-guards.md`
  - `E:\daodaorv\.omx\plans\test-spec-2026-04-27-mobile-task-action-status-guards.md`
- mobile-admin 公共动作单测已补强：
  - `E:\daodaorv\mobile-admin\tests\unit\task-action-logic.test.mjs`
  - 当前锁定：缺失、非字符串或空白 `action.nextStatus` 在确认框前返回 `{ kind: 'invalid', reason: 'missing_next_status' }`，不调用 `confirmAction`、不调用 `updateFulfillmentTaskStatus`、不 reload；有效状态会 trim 后再调用真实更新函数。
- 最小实现调整：
  - `E:\daodaorv\mobile-admin\utils\task-action-logic.mjs`
  - `performTaskAction` 在 `task.id` guard 后新增 `nextStatus` 规范化，确认和请求前统一使用 trim 后状态。
- 已执行验证：
  - `cd E:\daodaorv\mobile-admin && node --test tests/unit/task-action-logic.test.mjs`：12 tests passed。
  - `cd E:\daodaorv\mobile-admin && npm test`：通过，unit 111 tests passed，并跑通 scaffold、toolchain、smoke、real-api-smoke；real-api-smoke 使用 `baseUrl=http://127.0.0.1:3001/api`，现场任务链路最终状态 `completed`。
  - `cd E:\daodaorv && npm run lint`：通过。
  - `cd E:\daodaorv && npm run typecheck`：通过。
  - `cd E:\daodaorv && npm test`：通过。
- 结论：
  - mobile-admin 任务页与托管页共用动作入口现在同时具备任务身份和目标状态双重前置 guard，异常 action 不会污染真实履约状态接口。

## 2026-04-27 Mobile-admin API Path Parameter Guards

- 本轮继续收口 mobile-admin API helper 层路径参数，不新增 backend 接口、不改变 API 路径契约，只修正空白订单号、订单 ID 或任务 ID 可能被直接 `encodeURIComponent` 后拼进真实 backend URL 的风险。
- 计划与测试规格已落地：
  - `E:\daodaorv\.omx\plans\prd-2026-04-27-mobile-api-path-parameter-guards.md`
  - `E:\daodaorv\.omx\plans\test-spec-2026-04-27-mobile-api-path-parameter-guards.md`
- mobile-admin API 逻辑单测已补强：
  - `E:\daodaorv\mobile-admin\tests\unit\api-logic.test.mjs`
  - 当前锁定：订单详情、订单状态更新、订单取消、订单删除、履约任务状态更新路径参数会先 trim 再编码；空白、缺失、非字符串路径参数在发请求前抛出包含字段名的 `TypeError`。
- 最小实现调整：
  - `E:\daodaorv\mobile-admin\utils\api-logic.mjs`
  - `E:\daodaorv\mobile-admin\utils\api.js`
  - 新增 API path builder，`api.js` 复用 builder，不再直接对原始路径参数 `encodeURIComponent`。
- 已执行验证：
  - `cd E:\daodaorv\mobile-admin && node --test tests/unit/api-logic.test.mjs`：3 tests passed。
  - `cd E:\daodaorv\mobile-admin && npm test`：通过，unit 113 tests passed，并跑通 scaffold、toolchain、smoke、real-api-smoke；real-api-smoke 使用 `baseUrl=http://127.0.0.1:3001/api`，现场任务链路最终状态 `completed`。
  - `cd E:\daodaorv && npm run lint`：通过。
  - `cd E:\daodaorv && npm run typecheck`：通过。
  - `cd E:\daodaorv && npm test`：通过。
- 结论：
  - mobile-admin 公共 API helper 现在具备路径参数前置 guard；即使未来调用方绕过页面和动作层，也不会把空白订单/任务标识拼进真实 backend 路径。

## 2026-04-27 Mobile-admin API Query/Body Parameter Guards

- 本轮继续收口 mobile-admin API helper 层 query/body 参数，不新增 backend 接口、不改变 API 字段名，只修正空白 `cityId`、`status`、`reason`、`note` 可能透传进真实 backend 请求的风险。
- 计划与测试规格已落地：
  - `E:\daodaorv\.omx\plans\prd-2026-04-27-mobile-api-query-body-parameter-guards.md`
  - `E:\daodaorv\.omx\plans\test-spec-2026-04-27-mobile-api-query-body-parameter-guards.md`
- mobile-admin API 逻辑单测已补强：
  - `E:\daodaorv\mobile-admin\tests\unit\api-logic.test.mjs`
  - 当前锁定：`fetchStores` 的 `cityId` 会 trim 后非空才传 query；订单/履约状态 body 会 trim 且必须非空；取消原因与履约备注会 trim 后非空才进入 body。
- 最小实现调整：
  - `E:\daodaorv\mobile-admin\utils\api-logic.mjs`
  - `E:\daodaorv\mobile-admin\utils\api.js`
  - 新增 query/body builder，`api.js` 复用 builder，不再直接透传原始 query/body 字符串参数。
- 已执行验证：
  - `cd E:\daodaorv\mobile-admin && node --test tests/unit/api-logic.test.mjs`：5 tests passed。
  - `cd E:\daodaorv\mobile-admin && npm test`：通过，unit 115 tests passed，并跑通 scaffold、toolchain、smoke、real-api-smoke；real-api-smoke 使用 `baseUrl=http://127.0.0.1:3001/api`，现场任务链路最终状态 `completed`。
  - `cd E:\daodaorv && npm run lint`：通过。
  - `cd E:\daodaorv && npm run typecheck`：通过。
  - `cd E:\daodaorv && npm test`：通过。
- 结论：
  - mobile-admin 公共 API helper 现在同时具备路径参数与 query/body 参数兜底；即使未来调用方绕过页面和动作层，也不会把空白门店筛选、空白状态或空白备注写进真实 backend 请求。

## 2026-04-27 Mobile-admin API List Query Parameter Guards

- 本轮继续收口 mobile-admin API helper 层列表查询参数，不新增 backend 接口、不改变 API 字段名，只修正 `fetchOrders(params)` / `fetchOpsTasks(params)` 可能把空白筛选项、非法分页或未知字段透传进真实 backend 列表接口的风险。
- 计划与测试规格已落地：
  - `E:\daodaorv\.omx\plans\prd-2026-04-27-mobile-api-list-query-parameter-guards.md`
  - `E:\daodaorv\.omx\plans\test-spec-2026-04-27-mobile-api-list-query-parameter-guards.md`
- mobile-admin API 逻辑单测已补强：
  - `E:\daodaorv\mobile-admin\tests\unit\api-logic.test.mjs`
  - 当前锁定：订单列表与现场任务列表 query builder 会 trim 字符串筛选项；`status=all` / 空白值会被省略；`page` / `pageSize` / `limit` 只接受正整数；未知字段不会透传。
- 最小实现调整：
  - `E:\daodaorv\mobile-admin\utils\api-logic.mjs`
  - `E:\daodaorv\mobile-admin\utils\api.js`
  - 新增 `buildOrderListQueryParams` 与 `buildOpsTaskListQueryParams`，`api.js` 中 `fetchOrders` / `fetchOpsTasks` 复用 builder，不再直接透传原始列表查询对象。
- 已执行验证：
  - `cd E:\daodaorv\mobile-admin && node --test tests/unit/api-logic.test.mjs`：7 tests passed。
  - `cd E:\daodaorv\mobile-admin && npm test`：通过，unit 117 tests passed，并跑通 scaffold、toolchain、smoke、real-api-smoke；real-api-smoke 使用 `baseUrl=http://127.0.0.1:3001/api`，现场任务链路最终状态 `completed`。
  - `cd E:\daodaorv && npm run lint`：通过。
  - `cd E:\daodaorv && npm run typecheck`：通过。
  - `cd E:\daodaorv && npm test`：通过。
- 结论：
  - mobile-admin 公共 API helper 现在对列表查询也具备最后一道兜底；现有 tasks / hosting 页面仍保持原有页面级参数构造，未来直接调用 `fetchOrders` / `fetchOpsTasks` 时也不会把空白筛选或非法分页污染真实 backend。

## 2026-04-27 Mobile-admin Hosting Application Identity Guards

- 本轮继续收口 mobile-admin 托管现场页 owner-car verification 任务身份兜底，不新增 backend 接口、不改变 PC 审核职责，只修正 `hosting_verify` payload 异常缺少 `applicationNo` / `remarks` 时可能在移动端动作构造前崩溃的风险。
- 计划与测试规格已落地：
  - `E:\daodaorv\.omx\plans\prd-2026-04-27-mobile-hosting-application-identity-guards.md`
  - `E:\daodaorv\.omx\plans\test-spec-2026-04-27-mobile-hosting-application-identity-guards.md`
- mobile-admin 托管逻辑单测已补强：
  - `E:\daodaorv\mobile-admin\tests\unit\hosting-logic.test.mjs`
  - 当前锁定：`getHostingApplicationNo` 对 `hosting_verify` 缺少 `applicationNo` / `remarks` 时返回空字符串而非抛错；`applicationNo` 与从 `remarks` 解析的申请编号会 trim；完成核验动作在申请编号缺失时使用 `taskNo` 或 `id` 兜底。
- 最小实现调整：
  - `E:\daodaorv\mobile-admin\utils\hosting-logic.mjs`
  - `isHostingTask` 与 `getHostingApplicationNo` 统一对 `remarks` / `applicationNo` 做字符串类型判断和 trim；仅在匹配托管前缀时切片，否则返回空字符串。
- 已执行验证：
  - `cd E:\daodaorv\mobile-admin && node --test tests/unit/hosting-logic.test.mjs`：7 tests passed。
  - `cd E:\daodaorv\mobile-admin && npm test`：通过，unit 119 tests passed，并跑通 scaffold、toolchain、smoke、real-api-smoke；real-api-smoke 使用 `baseUrl=http://127.0.0.1:3001/api`，现场任务链路最终状态 `completed`。
  - `cd E:\daodaorv && npm run lint`：通过。
  - `cd E:\daodaorv && npm run typecheck`：通过。
  - `cd E:\daodaorv && npm test`：通过。
- 结论：
  - mobile-admin 托管现场页现在不会因为 owner-car verification 任务身份字段异常缺失而中断动作构造；真实 backend 正常 payload 继续优先使用申请编号，异常 payload 则安全回退到任务编号。

## 2026-04-28 Mobile-admin Completion Action Null Task Guards

- 本轮继续收口 mobile-admin 任务完成与托管核验完成入口，不新增 backend 接口、不改变履约状态流转，只修正页面事件或异常列表数据传入 `null` / `undefined task` 时可能在调用公共 guard 前崩溃的风险。
- 计划与测试规格已落地：
  - `E:\daodaorv\.omx\plans\prd-2026-04-28-mobile-completion-action-null-task-guards.md`
  - `E:\daodaorv\.omx\plans\test-spec-2026-04-28-mobile-completion-action-null-task-guards.md`
- mobile-admin 页面流单测已补强：
  - `E:\daodaorv\mobile-admin\tests\unit\task-page-flow.test.mjs`
  - `E:\daodaorv\mobile-admin\tests\unit\hosting-page-flow.test.mjs`
  - 当前锁定：`handleComplete(null)` 与 `handleCompleteVerification(undefined)` 返回 `{ kind: 'invalid', reason: 'missing_task_id' }`；上述路径不弹确认框、不调用 `updateFulfillmentTaskStatus`、不刷新任务列表、不污染真实 `/ops/v1/tasks/:id/status` 请求。
- 最小实现调整：
  - `E:\daodaorv\mobile-admin\utils\task-page-logic.mjs`
  - `E:\daodaorv\mobile-admin\utils\hosting-page-logic.mjs`
  - 任务页完成入口与托管核验完成入口在读取 busy/active 状态和构造动作前先归一化 `task.id`，缺失或空白时直接返回 invalid；有效任务继续使用 trim 后的任务标识管理页面忙碌态。
- 已执行验证：
  - `cd E:\daodaorv\mobile-admin && node --test tests/unit/task-page-flow.test.mjs tests/unit/hosting-page-flow.test.mjs`：39 tests passed。
  - `cd E:\daodaorv\mobile-admin && npm test`：通过，unit 121 tests passed，并跑通 scaffold、toolchain、smoke、real-api-smoke；real-api-smoke 使用 `baseUrl=http://127.0.0.1:3001/api`，现场任务链路最终状态 `completed`。
  - `cd E:\daodaorv && npm run lint`：通过。
  - `cd E:\daodaorv && npm run typecheck`：通过。
  - `cd E:\daodaorv && npm test`：通过。
- 结论：
  - mobile-admin 任务页完成动作与托管核验完成动作现在都具备页面入口级任务身份兜底；即使事件层传入空任务对象，也不会在真实履约状态接口前崩溃或发出缺少任务 id 的请求。

## 2026-04-28 Mobile-admin Advance Action Null Task Guards

- 本轮继续收口 mobile-admin 任务页推进入口，不新增 backend 接口、不改变履约状态流转，只修正 `handleAdvance(null)` 语义不明确以及缺少任务身份时可能先污染页面 busy 态的风险。
- 计划与测试规格已落地：
  - `E:\daodaorv\.omx\plans\prd-2026-04-28-mobile-advance-action-null-task-guards.md`
  - `E:\daodaorv\.omx\plans\test-spec-2026-04-28-mobile-advance-action-null-task-guards.md`
- mobile-admin 页面流单测已补强：
  - `E:\daodaorv\mobile-admin\tests\unit\task-page-flow.test.mjs`
  - 当前锁定：`handleAdvance(null)` 返回 `{ kind: 'invalid', reason: 'missing_task_id' }`；上述路径不弹确认框、不调用 `updateFulfillmentTaskStatus`、不刷新任务列表、不污染真实 `/ops/v1/tasks/:id/status` 请求。
- 最小实现调整：
  - `E:\daodaorv\mobile-admin\utils\task-page-logic.mjs`
  - 任务页推进入口在构造推进动作前先归一化 `task.id`，缺失或空白时直接返回 invalid；有效任务继续使用 trim 后的任务标识管理 busy 态，原有 pending -> accepted -> in_progress 推进链路保持不变。
- 已执行验证：
  - 红灯：`cd E:\daodaorv\mobile-admin && node --test tests/unit/task-page-flow.test.mjs` 曾失败于 `handleAdvance(null)` 返回 `{ kind: 'cancelled' }`。
  - 绿灯：`cd E:\daodaorv\mobile-admin && node --test tests/unit/task-page-flow.test.mjs`：25 tests passed。
- 结论：
  - mobile-admin 任务页推进、完成两个动作入口现在都具备一致的任务身份前置 guard；异常事件对象不会再绕到动作构造或 busy 态写入阶段。

## 2026-04-28 Mobile-admin Task List Pagination Payload Guards

- 本轮继续收口 mobile-admin 任务列表 payload 容错，不新增 backend 接口、不改变 `/ops/v1/tasks` 查询参数，只修正异常 `pagination.total` 可能原样写入任务页 `totalCount` 的风险。
- 计划与测试规格已落地：
  - `E:\daodaorv\.omx\plans\prd-2026-04-28-mobile-task-list-pagination-payload-guards.md`
  - `E:\daodaorv\.omx\plans\test-spec-2026-04-28-mobile-task-list-pagination-payload-guards.md`
- mobile-admin 页面流单测已补强：
  - `E:\daodaorv\mobile-admin\tests\unit\task-page-flow.test.mjs`
  - 当前锁定：`pagination.total` 为字符串、`Infinity` 等非法值时，`totalCount` 回落为有效 `tasks.length`；`tasks` 非数组时继续回落为空数组且 `totalCount=0`。
- 最小实现调整：
  - `E:\daodaorv\mobile-admin\utils\task-page-logic.mjs`
  - 任务页加载列表后通过 `normalizeTaskTotalCount` 只接受非负整数 total，非法 total 不再污染页面统计。
- 已执行验证：
  - 红灯：`cd E:\daodaorv\mobile-admin && node --test tests/unit/task-page-flow.test.mjs` 曾失败于 `totalCount` 被写成 `'2'` 和 `Infinity`。
  - 绿灯：`cd E:\daodaorv\mobile-admin && node --test tests/unit/task-page-flow.test.mjs`：27 tests passed。
- 结论：
  - mobile-admin 任务页现在对任务数组和分页总数都有页面级防线；异常列表 payload 不会再把非数字总数带入现场任务统计。

## 2026-04-28 Mobile-admin Hosting Pagination Payload Guards

- 本轮继续收口 mobile-admin 托管页分页 payload 容错，不新增 backend 接口、不改变 `/ops/v1/tasks` 查询参数，只修正异常 `pagination.pages` 可能导致托管页重复请求后续页的风险。
- 计划与测试规格已落地：
  - `E:\daodaorv\.omx\plans\prd-2026-04-28-mobile-hosting-pagination-payload-guards.md`
  - `E:\daodaorv\.omx\plans\test-spec-2026-04-28-mobile-hosting-pagination-payload-guards.md`
- mobile-admin 托管逻辑单测已补强：
  - `E:\daodaorv\mobile-admin\tests\unit\hosting-page-logic.test.mjs`
  - 当前锁定：`pagination.pages` 为字符串等非法值时，`loadAllOpsTasks` 只消费当前页有效任务并停止，不继续请求 page 2..maxPages。
- 最小实现调整：
  - `E:\daodaorv\mobile-admin\utils\hosting-page-logic.mjs`
  - 托管页分页加载通过 `normalizeTotalPages` 只接受非负整数页数，非法页数按 `0` 处理并触发当前页后停止。
- 已执行验证：
  - 红灯：`cd E:\daodaorv\mobile-admin && node --test tests/unit/hosting-page-logic.test.mjs` 曾失败于异常 `pages: '3'` 继续拉取 3 页。
  - 绿灯：`cd E:\daodaorv\mobile-admin && node --test tests/unit/hosting-page-logic.test.mjs`：6 tests passed。
- 结论：
  - mobile-admin 托管页现在不会因异常分页页数字段扩大真实任务列表请求量；正常数字页数仍按原逻辑分页加载。

## 2026-04-29 Mobile-admin Profile Payload Guards

- 本轮继续收口 mobile-admin 用户资料 payload 容错，不新增 backend 接口、不改变 `/v1/users/profile` 字段契约，只修正异常 profile 类型可能写入本地 session 或页面状态的风险。
- 计划与测试规格已落地：
  - `E:\daodaorv\.omx\plans\prd-2026-04-29-mobile-profile-payload-guards.md`
  - `E:\daodaorv\.omx\plans\test-spec-2026-04-29-mobile-profile-payload-guards.md`
- mobile-admin 会话、登录、我的、工作台单测已补强：
  - `E:\daodaorv\mobile-admin\tests\unit\session-core.test.mjs`
  - `E:\daodaorv\mobile-admin\tests\unit\login-page-logic.test.mjs`
  - `E:\daodaorv\mobile-admin\tests\unit\mine-page-logic.test.mjs`
  - `E:\daodaorv\mobile-admin\tests\unit\workbench-page-logic.test.mjs`
  - 当前锁定：profile payload 必须是非数组对象；异常 profile 不保存 hydrated session、不清 session，并以普通错误 `profile response malformed` 返回；历史 session 中异常 profile 会被丢弃但有效 token 仍可用。
- 最小实现调整：
  - `E:\daodaorv\mobile-admin\utils\session-core.mjs`
  - `E:\daodaorv\mobile-admin\utils\login-page-logic.mjs`
  - `E:\daodaorv\mobile-admin\utils\mine-page-logic.mjs`
  - `E:\daodaorv\mobile-admin\utils\workbench-page-logic.mjs`
  - 新增共享 `normalizeProfilePayload` / `requireProfilePayload`，login/mine/workbench 在写 session 或页面成功态前统一校验 profile 类型。
- 已执行验证：
  - 红灯：`cd E:\daodaorv\mobile-admin && node --test tests/unit/session-core.test.mjs tests/unit/login-page-logic.test.mjs tests/unit/mine-page-logic.test.mjs tests/unit/workbench-page-logic.test.mjs` 曾失败于异常 profile 被保存或返回成功。
  - 绿灯：同一 targeted 命令通过，22 tests passed。
- 结论：
  - mobile-admin 用户资料入口现在与 token/session guard 对齐；异常 profile payload 不会再污染登录态、本地会话或 mine/workbench 页面状态。

## 2026-04-29 Admin-console Profile Session Payload Guards

- 本轮将 mobile-admin 的用户资料 payload guard 横向对齐到 PC 管理端，不新增 backend 接口、不改变 `/v1/auth/login` 或 `/v1/users/profile` 字段契约，只修正异常 profile/session payload 可能污染 PC 管理端登录态的风险。
- 计划与测试规格已落地：
  - `E:\daodaorv\.omx\plans\prd-2026-04-29-admin-profile-session-payload-guards.md`
  - `E:\daodaorv\.omx\plans\test-spec-2026-04-29-admin-profile-session-payload-guards.md`
- admin-console 认证 API 与 store 单测已补强：
  - `E:\daodaorv\admin-console\tests\auth.api.spec.ts`
  - `E:\daodaorv\admin-console\tests\auth.store.spec.ts`
  - 当前锁定：`fetchProfile()` 与 `loginWithPassword()` 收到非对象或数组 profile 时抛出 `profile response malformed`；`hydrate()` 只恢复非空 token 且 profile 为对象或 `null` 的本地 session，异常 session 会返回 `false` 并清理 localStorage。
- 最小实现调整：
  - `E:\daodaorv\admin-console\src\api\auth.ts`
  - `E:\daodaorv\admin-console\src\stores\auth.ts`
  - 新增 `assertProfilePayload`，API profile 归一化和 store 本地 session 恢复入口统一复用该 guard；token 恢复时 trim，异常 refreshToken/profile/session 会被清理而不进入已登录态。
- 已执行验证：
  - 红灯：`cd E:\daodaorv\admin-console && npx vitest run tests/auth.api.spec.ts tests/auth.store.spec.ts` 曾失败于异常 profile 被 API 归一化为空字段对象、数组 user 被登录接口接受、malformed localStorage session 被恢复。
  - 绿灯：`cd E:\daodaorv\admin-console && npx vitest run tests/auth.api.spec.ts tests/auth.store.spec.ts`：6 tests passed。
  - `cd E:\daodaorv\admin-console && npm test`：通过，21 test files / 101 tests passed。
  - `cd E:\daodaorv && npm run lint`：通过。
  - `cd E:\daodaorv && npm run typecheck`：通过。
  - `cd E:\daodaorv && npm test`：通过，包含 backend 合同测试、admin-console 单测与 E2E、mobile-admin scaffold/smoke/real-api-smoke；backend 401/404 日志为预期异常路径覆盖，最终退出码为 0。
- 结论：
  - PC 管理端认证入口现在与移动管理端资料 payload 防线保持一致；异常 profile 或本地 session 不会再进入 admin-console 登录态或持久化状态。

## 2026-04-29 Admin-console Request Authorization Token Guards

- 本轮继续将 mobile-admin 请求层 token 兜底横向对齐到 PC 管理端，不新增 backend 接口、不改变 API 返回解析，只修正异常 `daodao-admin-auth.token` 可能污染真实 backend 鉴权头的风险。
- 计划与测试规格已落地：
  - `E:\daodaorv\.omx\plans\prd-2026-04-29-admin-request-authorization-token-guards.md`
  - `E:\daodaorv\.omx\plans\test-spec-2026-04-29-admin-request-authorization-token-guards.md`
- admin-console 请求层单测已补强：
  - `E:\daodaorv\admin-console\tests\http.spec.ts`
  - 当前锁定：localStorage token 为 `'  token-1  '` 时发送 `Authorization: Bearer token-1`；token 为空白字符串、对象、数组或数字时不发送 `Authorization`；带 body 的请求仍设置 JSON content-type；backend error payload 仍按原语义 reject。
- 最小实现调整：
  - `E:\daodaorv\admin-console\src\api\http.ts`
  - `getAuthToken` 只接受字符串 token，并在返回前 trim；trim 后为空或非字符串 token 统一视为无 token。
- 已执行验证：
  - 红灯：`cd E:\daodaorv\admin-console && npx vitest run tests/http.spec.ts` 曾失败于带空格 token 未 trim、空白 token 仍发送 header、非字符串 token 仍发送 header。
  - 绿灯：`cd E:\daodaorv\admin-console && npx vitest run tests/http.spec.ts`：5 tests passed。
  - `cd E:\daodaorv\admin-console && npm test`：通过，22 test files / 106 tests passed。
  - `cd E:\daodaorv && npm run lint`：通过。
  - `cd E:\daodaorv && npm run typecheck`：通过。
  - `cd E:\daodaorv && npm test`：通过，包含 Docker base image 防回归、backend 合同测试、admin-console 单测与 E2E、mobile-admin scaffold/smoke/real-api-smoke；backend 401/404 日志为预期异常路径覆盖，最终退出码为 0。
- 结论：
  - PC 管理端请求层现在成为 token 的最后一道兜底防线；即使本地 session 被异常 token 污染，也不会向真实 backend 发出空白或非字符串 Bearer token。

## 2026-04-29 Admin-console Order/Fulfillment API Parameter Guards

- 本轮继续将 mobile-admin API helper 参数防线横向对齐到 PC 管理端 P0/履约主链路，不新增 backend 接口、不改变订单/支付/履约状态枚举，只修正 order 与 fulfillment API helper 可能把空白 path、非法分页或空白 body 字段发到真实 backend 的风险。
- 计划与测试规格已落地：
  - `E:\daodaorv\.omx\plans\prd-2026-04-29-admin-order-fulfillment-api-parameter-guards.md`
  - `E:\daodaorv\.omx\plans\test-spec-2026-04-29-admin-order-fulfillment-api-parameter-guards.md`
- admin-console 订单与履约 API 单测已补强：
  - `E:\daodaorv\admin-console\tests\order.api.spec.ts`
  - `E:\daodaorv\admin-console\tests\fulfillment.api.spec.ts`
  - 当前锁定：订单/履约列表 query 会 trim 筛选项、忽略 `all` / 空白 / 非法分页 / 未知字段；订单详情、取消、删除、履约分配 path 参数会 trim 后编码，缺失时在请求前抛出字段级 `TypeError`；支付审核、订单取消、履约创建、履约分配 body 字段会按必填/可选语义 trim 并省略空白可选字段。
- 最小实现调整：
  - `E:\daodaorv\admin-console\src\api\params.ts`
  - `E:\daodaorv\admin-console\src\api\order.ts`
  - `E:\daodaorv\admin-console\src\api\fulfillment.ts`
  - 新增 PC API 参数归一化 helper，order/fulfillment 主链路复用同一套 required string、optional string、positive integer query、required path encoding 规则。
- 已执行验证：
  - 红灯：`cd E:\daodaorv\admin-console && npx vitest run tests/order.api.spec.ts tests/fulfillment.api.spec.ts` 曾失败于 query 未 trim、path 保留空格、空白可选 body 未省略、必填字段未在请求前抛出字段级错误。
  - 绿灯：`cd E:\daodaorv\admin-console && npx vitest run tests/order.api.spec.ts tests/fulfillment.api.spec.ts`：11 tests passed。
  - `cd E:\daodaorv\admin-console && npm test`：通过，22 test files / 112 tests passed。
  - `cd E:\daodaorv && npm run lint`：通过。
  - `cd E:\daodaorv && npm run typecheck`：通过。
  - `cd E:\daodaorv && npm test`：通过，包含 Docker base image 防回归、backend 合同测试、admin-console 单测与 E2E、mobile-admin scaffold/smoke/real-api-smoke；backend 401/404 日志为预期异常路径覆盖，最终退出码为 0。
- 结论：
  - PC 管理端订单与履约 API helper 现在具备与移动管理端一致的参数兜底；页面或未来调用方即使传入异常参数，也不会把空白订单号、空白任务 ID、非法分页或空白必填 body 字段污染真实 backend 请求。

## 2026-04-29 Admin-console P2 Review API Parameter Guards

- 本轮继续复用 PC 管理端 `params.ts` 参数防线，横向收口托管、钱包、众筹这些 P2 管理审核接口；不新增 backend 接口、不改变托管/钱包/众筹状态枚举，只修正列表 query、审核 path/body 可能把空白或非法参数发到真实 backend 的风险。
- 计划与测试规格已落地：
  - `E:\daodaorv\.omx\plans\prd-2026-04-29-admin-p2-review-api-parameter-guards.md`
  - `E:\daodaorv\.omx\plans\test-spec-2026-04-29-admin-p2-review-api-parameter-guards.md`
- admin-console 托管、钱包、众筹 API 单测已补强：
  - `E:\daodaorv\admin-console\tests\hosting.api.spec.ts`
  - `E:\daodaorv\admin-console\tests\wallet.api.spec.ts`
  - `E:\daodaorv\admin-console\tests\crowdfunding.api.spec.ts`
  - 当前锁定：列表 query 会 trim `status`，忽略 `all` / 空白 / 非法分页 / 未知字段；审核 path `id` 会 trim 后编码；审核 body `action` 会 trim 且必填，`remark` 会 trim 且空白时省略。
- 最小实现调整：
  - `E:\daodaorv\admin-console\src\api\hosting.ts`
  - `E:\daodaorv\admin-console\src\api\wallet.ts`
  - `E:\daodaorv\admin-console\src\api\crowdfunding.ts`
  - 三类 P2 审核 API 复用 `E:\daodaorv\admin-console\src\api\params.ts` 中的 required string、optional string、positive integer query、required path encoding 规则。
- 已执行验证：
  - 红灯：`cd E:\daodaorv\admin-console && npx vitest run tests/hosting.api.spec.ts tests/wallet.api.spec.ts tests/crowdfunding.api.spec.ts` 曾失败于 query 未 trim、path 保留空格、空白 remark 未省略、缺失 id/action 未在请求前抛字段级错误。
  - 绿灯：`cd E:\daodaorv\admin-console && npx vitest run tests/hosting.api.spec.ts tests/wallet.api.spec.ts tests/crowdfunding.api.spec.ts`：25 tests passed。
  - `cd E:\daodaorv\admin-console && npm test`：通过，22 test files / 121 tests passed。
  - `cd E:\daodaorv && npm run lint`：通过。
  - `cd E:\daodaorv && npm run typecheck`：通过。
  - `cd E:\daodaorv && npm test`：通过，包含 Docker base image 防回归、backend 合同测试、admin-console 单测与 E2E、mobile-admin scaffold/smoke/real-api-smoke；backend 401/404 日志为预期异常路径覆盖，最终退出码为 0。
- 结论：
  - PC 管理端托管、钱包、众筹审核类 API helper 现在具备与订单/履约主链路一致的参数兜底；异常列表筛选、空白审核 ID 或空白 action 不会再污染真实 backend 请求。

## 2026-04-29 Admin-console Light API Parameter Guards

- 本轮继续收口 PC 管理端剩余轻量 API helper：tour、campsite、store、content。不新增 backend 接口、不调整页面流程，只修正列表 query、门店 cityId、租车须知 productType 与内容保存 payload 可能把空白/异常值发到真实 backend 的风险。
- 计划与测试规格已落地：
  - `E:\daodaorv\.omx\plans\prd-2026-04-29-admin-light-api-parameter-guards.md`
  - `E:\daodaorv\.omx\plans\test-spec-2026-04-29-admin-light-api-parameter-guards.md`
- admin-console API 单测已补强：
  - `E:\daodaorv\admin-console\tests\tour.api.spec.ts`
  - `E:\daodaorv\admin-console\tests\campsite.api.spec.ts`
  - `E:\daodaorv\admin-console\tests\store.api.spec.ts`
  - `E:\daodaorv\admin-console\tests\content.api.spec.ts`
  - 当前锁定：tour/campsite booking query 会 trim 字符串筛选项、忽略 `all` 状态筛选、只透传正整数分页、丢弃未知字段；store `cityId` 会 trim 后编码，空白/缺失/非字符串不带 query；content `fetchRentalRules` 会 trim 必填 `productType`，保存 banner/notice 前要求数组，保存 rental rules 前要求 document 对象、非空 `productType`/`version` 和数组 `sections`。
- 最小实现调整：
  - `E:\daodaorv\admin-console\src\api\tour.ts`
  - `E:\daodaorv\admin-console\src\api\campsite.ts`
  - `E:\daodaorv\admin-console\src\api\store.ts`
  - `E:\daodaorv\admin-console\src\api\content.ts`
  - 复用 `E:\daodaorv\admin-console\src\api\params.ts` 的 required string、optional string、positive integer query 规则；content 仅增加请求层最小 shape guard，不深挖 banner/notice/rules section 内部业务字段。
- 已执行验证：
  - 红灯：`cd E:\daodaorv\admin-console && npx vitest run tests/tour.api.spec.ts tests/campsite.api.spec.ts tests/store.api.spec.ts tests/content.api.spec.ts` 曾失败于 query 未 trim、content body 未归一化、异常 payload 未请求前拦截。
  - 绿灯：同一 targeted 命令通过，4 test files / 12 tests passed。
  - `cd E:\daodaorv\admin-console && npm test` 通过，23 test files / 127 tests passed。
  - `cd E:\daodaorv && npm run lint` 通过。
  - `cd E:\daodaorv && npm run typecheck` 通过。
  - `cd E:\daodaorv && npm test` 通过，包含 workspace Docker base image guard、backend contract tests、admin-console 单测与 E2E、mobile-admin scaffold/smoke/real-api-smoke；backend 401/404 日志仍为既有异常路径覆盖，最终退出码为 0。
- 结论：
  - PC 管理端剩余轻量 API helper 现在与前序 order/fulfillment/P2 review guard 保持同一兜底语义；异常筛选、空白门店城市、空白租车须知产品类型和 malformed 内容配置不会再污染真实 backend 请求。

## 2026-04-30 Admin/Mobile Login Credential Guards

- 本轮继续收口 P0 认证主链路，覆盖 admin-console 与 mobile-admin 登录凭证请求前 guard。不新增 backend 接口、不调整登录 UI 或账号体系，只防止空白、未 trim 或非字符串 `phone` / `password` 污染真实 `/v1/auth/login` 请求。
- 计划与测试规格已落地：
  - `E:\daodaorv\.omx\plans\prd-2026-04-30-admin-mobile-login-credential-guards.md`
  - `E:\daodaorv\.omx\plans\test-spec-2026-04-30-admin-mobile-login-credential-guards.md`
- 单测已补强：
  - `E:\daodaorv\admin-console\tests\auth.api.spec.ts`
  - `E:\daodaorv\mobile-admin\tests\unit\api-logic.test.mjs`
  - `E:\daodaorv\mobile-admin\tests\unit\login-page-logic.test.mjs`
  - 当前锁定：admin-console `loginWithPassword()` 会 trim 登录 body；mobile-admin `buildLoginPayload()` 与 `submitLoginAndFetchProfile()` 会在调用真实登录前 trim 凭证；空白、缺失或非字符串 `phone` / `password` 会请求前抛出 `phone is required` / `password is required`。
- 最小实现调整：
  - `E:\daodaorv\admin-console\src\api\auth.ts`
  - `E:\daodaorv\mobile-admin\utils\api-logic.mjs`
  - `E:\daodaorv\mobile-admin\utils\api.js`
  - `E:\daodaorv\mobile-admin\utils\login-page-logic.mjs`
  - admin-console 复用 `normalizeRequiredStringParam()`；mobile-admin 新增并复用 `buildLoginPayload()`，让页面逻辑和公共 API helper 保持同一请求层 required string 语义。
- 已执行验证：
  - 红灯：`cd E:\daodaorv\admin-console && npx vitest run tests/auth.api.spec.ts` 曾失败于登录 body 未 trim、异常凭证仍落到 fetch；`cd E:\daodaorv\mobile-admin && node --test tests/unit/api-logic.test.mjs tests/unit/login-page-logic.test.mjs` 曾失败于缺少 `buildLoginPayload`、页面提交仍传原始凭证。
  - 绿灯：同一 targeted 命令通过，admin-console 1 test file / 4 tests passed；mobile-admin targeted 16 tests passed。
  - `cd E:\daodaorv\admin-console && npm test` 通过，23 test files / 129 tests passed。
  - `cd E:\daodaorv\mobile-admin && npm test` 通过，unit 133 tests passed，并通过 scaffold、toolchain、smoke、real-api-smoke。
  - `cd E:\daodaorv && npm run lint` 通过。
  - `cd E:\daodaorv && npm run typecheck` 通过。
  - `cd E:\daodaorv && npm test` 通过，包含 workspace Docker base image guard、backend contract tests、admin-console 单测与 E2E、mobile-admin scaffold/smoke/real-api-smoke；backend 401/404 日志仍为既有异常路径覆盖，最终退出码为 0。
- 结论：
  - 两个管理端登录入口现在都具备请求前凭证兜底；异常登录 payload 不会再打到真实 backend，也不会提前写入 mobile-admin session 或继续拉取 profile。

## 2026-04-30 Admin-console Review Action Runtime Guards

- 本轮继续收口 admin-console 审核类 API 的运行时 action guard，覆盖支付凭证审核、托管审核、钱包提现审核、众筹项目审核。不新增 backend 接口、不改变审核状态流转，只防止空白、缺失、非字符串或非法非空 action 污染真实审核请求。
- 计划与测试规格已落地：
  - `E:\daodaorv\.omx\plans\prd-2026-04-30-admin-review-action-runtime-guards.md`
  - `E:\daodaorv\.omx\plans\test-spec-2026-04-30-admin-review-action-runtime-guards.md`
- admin-console API 单测已补强：
  - `E:\daodaorv\admin-console\tests\order.api.spec.ts`
  - `E:\daodaorv\admin-console\tests\hosting.api.spec.ts`
  - `E:\daodaorv\admin-console\tests\wallet.api.spec.ts`
  - `E:\daodaorv\admin-console\tests\crowdfunding.api.spec.ts`
  - 当前锁定：审核 action 会在请求前 trim，并且只允许 `approve` / `reject`；空白、缺失、非字符串 action 抛出 `action is required`；非法非空 action 抛出 `action must be approve or reject`，且不会调用 fetch。
- 最小实现调整：
  - `E:\daodaorv\admin-console\src\api\params.ts`
  - `E:\daodaorv\admin-console\src\api\order.ts`
  - `E:\daodaorv\admin-console\src\api\hosting.ts`
  - `E:\daodaorv\admin-console\src\api\wallet.ts`
  - `E:\daodaorv\admin-console\src\api\crowdfunding.ts`
  - 新增并复用 `normalizeReviewActionParam(value, fieldName = 'action')`，让支付、托管、钱包、众筹审核入口共享同一套 action 白名单语义。
- 已执行验证：
  - 红灯：`cd E:\daodaorv\admin-console && npx vitest run tests/order.api.spec.ts tests/hosting.api.spec.ts tests/wallet.api.spec.ts tests/crowdfunding.api.spec.ts` 曾失败于非法 action 仍进入 fetch。
  - 绿灯：同一 targeted 命令通过，4 test files / 31 tests passed。
  - `cd E:\daodaorv\admin-console && npm test` 通过，23 test files / 129 tests passed。
  - `cd E:\daodaorv && npm run lint` 通过。
  - `cd E:\daodaorv && npm run typecheck` 通过。
  - `cd E:\daodaorv && npm test` 通过，包含 workspace Docker base image guard、backend contract tests、admin-console 单测与 E2E、mobile-admin scaffold/smoke/real-api-smoke；backend 401/404 日志仍为既有异常路径覆盖，最终退出码为 0。
- 结论：
  - PC 管理端审核类 action 参数现在有统一运行时白名单防线；页面或未来调用方即使传入异常 action，也不会把非法审核动作发送到真实 backend。

## 2026-04-30 Admin-console Crowdfunding Project Page Flow Guards

- 本轮继续收口 admin-console 众筹项目审核页的页面级状态机防线。不新增 backend 接口、不改变众筹状态流转、不调整页面视觉，只把列表加载、payload 写入和审核入口前置判断从 Vue 内联逻辑中抽成可单测的 page-flow 逻辑。
- 计划与测试规格已落地：
  - `E:\daodaorv\.omx\plans\prd-2026-04-30-admin-crowdfunding-project-page-flow-guards.md`
  - `E:\daodaorv\.omx\plans\test-spec-2026-04-30-admin-crowdfunding-project-page-flow-guards.md`
- admin-console 页面流单测已补强：
  - `E:\daodaorv\admin-console\tests\crowdfunding-project-page-flow.spec.ts`
  - 当前锁定：加载中重复刷新返回 busy；异常 `projects` / `pagination` payload 在写入页面状态前归一化；已有审核动作、缺失项目 ID、非 `pending` 项目会在确认框和 API 调用前被拦截；有效待审核项目会 trim `id` / `projectNo` 后进入 ready 计划。
- 最小实现调整：
  - `E:\daodaorv\admin-console\src\modules\crowdfunding\crowdfunding-project-page-logic.ts`
  - `E:\daodaorv\admin-console\src\modules\crowdfunding\pages\CrowdfundingProjectReviewPage.vue`
  - 新增 `evaluateCrowdfundingProjectLoad`、`normalizeCrowdfundingProjectListPayload`、`buildCrowdfundingProjectReviewPlan`，并让页面加载和审核入口复用同一套逻辑。
- 已执行验证：
  - 红灯：`cd E:\daodaorv\admin-console && npx vitest run tests/crowdfunding-project-page-flow.spec.ts` 曾失败于缺少 `@/modules/crowdfunding/crowdfunding-project-page-logic`。
  - 绿灯：同一 targeted 命令通过，1 test file / 8 tests passed。
  - `cd E:\daodaorv\admin-console && npm test` 通过，24 test files / 137 tests passed。
  - `cd E:\daodaorv && npm run lint` 通过。
  - `cd E:\daodaorv && npm run typecheck` 通过。
  - `cd E:\daodaorv && npm test` 通过，包含 workspace Docker base image guard、backend contract tests、admin-console 单测与 E2E、mobile-admin scaffold/smoke/real-api-smoke；backend 401/404 日志仍为既有异常路径覆盖，最终退出码为 0。
- 结论：
  - PC 管理端众筹项目审核页现在具备与订单审核、履约页面一致的 page-flow 测试防线；异常页面输入或异常 backend payload 不会直接污染页面状态或真实审核请求。

## 2026-04-30 Admin-console Home Content Page Flow Guards

- 本轮继续收口 P1 首页核心内容位的 PC 管理页防线，覆盖轮播图与公告配置页。不新增 backend 接口、不改变小程序首页内容契约、不调整页面视觉，只把加载防重入、payload 写入和保存前校验抽成可单测的 page-flow 逻辑。
- 计划与测试规格已落地：
  - `E:\daodaorv\.omx\plans\prd-2026-04-30-admin-home-content-page-flow-guards.md`
  - `E:\daodaorv\.omx\plans\test-spec-2026-04-30-admin-home-content-page-flow-guards.md`
- admin-console 页面流单测已补强：
  - `E:\daodaorv\admin-console\tests\home-content-page-flow.spec.ts`
  - 当前锁定：加载中重复刷新返回 busy；异常 banners/notices payload 在写入页面前归一化为空数组；轮播图和公告条目写入前统一补齐可编辑字符串字段；保存轮播图缺少图片地址、保存公告缺少文案会在真实请求前返回 invalid；有效保存 payload 会 trim 字段并写入 sort。
- 最小实现调整：
  - `E:\daodaorv\admin-console\src\modules\content\home-content-page-logic.ts`
  - `E:\daodaorv\admin-console\src\modules\content\pages\HomeContentPage.vue`
  - 新增 `evaluateHomeContentLoad`、`normalizeHomeContentPayload`、`buildBannerSavePlan`、`buildNoticeSavePlan`，并让页面加载和保存入口复用同一套逻辑。
- 已执行验证：
  - 红灯：`cd E:\daodaorv\admin-console && npx vitest run tests/home-content-page-flow.spec.ts` 曾失败于缺少 `@/modules/content/home-content-page-logic`。
  - 绿灯：同一 targeted 命令通过，1 test file / 10 tests passed。
  - `cd E:\daodaorv\admin-console && npm test` 通过，25 test files / 147 tests passed。
  - `cd E:\daodaorv && npm run lint` 通过。
  - `cd E:\daodaorv && npm run typecheck` 通过。
  - `cd E:\daodaorv && npm test` 通过，包含 workspace Docker base image guard、backend contract tests、admin-console 单测与 E2E、mobile-admin scaffold/smoke/real-api-smoke；backend 401/404 日志仍为既有异常路径覆盖，最终退出码为 0。
- 结论：
  - PC 管理端首页内容配置页现在具备与订单、履约、众筹页面一致的 page-flow 测试防线；异常内容 payload 或异常编辑输入不会直接污染页面状态或真实内容保存请求。

## 2026-04-30 Admin-console Rental Rules Page Flow Guards

- 本轮继续收口 P1 租车须知配置页的页面级防线，对应小程序订单确认页读取的 `/v1/rules/rental` 文档。不新增 backend 接口、不改变租车须知字段契约、不调整页面视觉，只把加载防重入、文档 payload 写入和保存前校验抽成可单测的 page-flow 逻辑。
- 计划与测试规格已落地：
  - `E:\daodaorv\.omx\plans\prd-2026-04-30-admin-rental-rules-page-flow-guards.md`
  - `E:\daodaorv\.omx\plans\test-spec-2026-04-30-admin-rental-rules-page-flow-guards.md`
- admin-console 页面流单测已补强：
  - `E:\daodaorv\admin-console\tests\rental-rules-page-flow.spec.ts`
  - 当前锁定：加载中重复刷新返回 busy；异常 sections/items/paragraphs payload 在写入页面前归一化为空数组或可编辑字符串；保存时版本号、区块 ID/标题、步骤标题/说明缺失会在真实请求前返回 invalid；有效保存 payload 会 trim 字段、丢弃空段落并保持 `RentalRuleDocument` 契约。
- 最小实现调整：
  - `E:\daodaorv\admin-console\src\modules\content\rental-rules-page-logic.ts`
  - `E:\daodaorv\admin-console\src\modules\content\pages\RentalRulesPage.vue`
  - 新增 `evaluateRentalRulesLoad`、`normalizeRentalRuleDocumentState`、`createEditableRentalRuleSection`、`createEditableRentalRuleItem`、`buildRentalRulesSavePlan`，并让页面加载、追加区块/步骤和保存入口复用同一套逻辑。
- 已执行验证：
  - 红灯：`cd E:\daodaorv\admin-console && npx vitest run tests/rental-rules-page-flow.spec.ts` 曾失败于缺少 `@/modules/content/rental-rules-page-logic`。
  - 绿灯：同一 targeted 命令通过，1 test file / 10 tests passed。
  - `cd E:\daodaorv\admin-console && npm test` 通过，26 test files / 157 tests passed。
  - `cd E:\daodaorv && npm run lint` 通过。
  - `cd E:\daodaorv && npm run typecheck` 通过。
  - `cd E:\daodaorv && npm test` 通过，包含 workspace Docker base image guard、backend contract tests、admin-console 单测与 E2E、mobile-admin scaffold/smoke/real-api-smoke；backend 401/404 日志仍为既有异常路径覆盖，最终退出码为 0。
- 结论：
  - PC 管理端租车须知配置页现在具备与首页内容、订单、履约、众筹页面一致的 page-flow 测试防线；异常规则文档 payload 或异常编辑输入不会直接污染页面状态或真实规则保存请求。

## 2026-04-30 Admin-console Store List Page Flow Guards

- 本轮继续收口 P0/P1 城市与门店主链路的 PC 管理页防线，覆盖城市卡片与门店列表联调页。不新增 backend 接口、不改变 `/v1/stores/cities` 与 `/v1/stores` 字段契约、不调整页面视觉，只把加载防重入、城市筛选归一化和城市/门店 payload 写入抽成可单测的 page-flow 逻辑。
- 计划与测试规格已落地：
  - `E:\daodaorv\.omx\plans\prd-2026-04-30-admin-store-list-page-flow-guards.md`
  - `E:\daodaorv\.omx\plans\test-spec-2026-04-30-admin-store-list-page-flow-guards.md`
- admin-console 页面流单测已补强：
  - `E:\daodaorv\admin-console\tests\store-list-page-flow.spec.ts`
  - 当前锁定：加载中重复请求返回 busy；异常城市/门店列表 payload 在写入页面前归一化为空数组；城市筛选值请求前 trim，空白或非字符串回落为 `undefined`；城市与门店条目的异常字符串/数字/数组字段会归一化为可渲染默认值。
- 最小实现调整：
  - `E:\daodaorv\admin-console\src\modules\stores\store-list-page-logic.ts`
  - `E:\daodaorv\admin-console\src\modules\stores\pages\StoreListPage.vue`
  - 新增 `evaluateStoreListLoad`、`normalizeSelectedCityId`、`normalizeCityPayload`、`normalizeStorePayload`、`normalizeStoreListPayload`，并让首次加载和筛选加载复用同一套逻辑。
- 已执行验证：
  - 红灯：`cd E:\daodaorv\admin-console && npx vitest run tests/store-list-page-flow.spec.ts` 曾失败于缺少 `@/modules/stores/store-list-page-logic`。
  - 绿灯：同一 targeted 命令通过，1 test file / 7 tests passed。
  - `cd E:\daodaorv\admin-console && npm test` 通过，27 test files / 164 tests passed。
  - `cd E:\daodaorv && npm run lint` 通过。
  - `cd E:\daodaorv && npm run typecheck` 通过。
  - `cd E:\daodaorv && npm test` 通过，包含 workspace Docker base image guard、backend contract tests、admin-console 单测与 E2E、mobile-admin scaffold/smoke/real-api-smoke；真实 smoke 输出包含 `cityCount` 与 `storeCount`，backend 401/404 日志仍为既有异常路径覆盖，最终退出码为 0。
- 结论：
  - PC 管理端城市与门店页现在具备与内容、订单、履约、众筹页面一致的 page-flow 测试防线；异常城市/门店 payload 或异常筛选值不会直接污染页面状态或真实门店请求。

## 2026-04-30 Admin-console Campsite Bookings Page Flow Guards

- 本轮继续收口 P2 营地预订管理页的页面级防线，对应真实 backend 的营地与预订列表接口。不新增 backend 接口、不改变营地预订字段契约、不调整页面视觉，只把加载防重入、筛选归一化、payload 写入和分页兜底抽成可单测的 page-flow 逻辑。
- 计划与测试规格已落地：
  - `E:\daodaorv\.omx\plans\prd-2026-04-30-admin-campsite-bookings-page-flow-guards.md`
  - `E:\daodaorv\.omx\plans\test-spec-2026-04-30-admin-campsite-bookings-page-flow-guards.md`
- admin-console 页面流单测已补强：
  - `E:\daodaorv\admin-console\tests\campsite-bookings-page-flow.spec.ts`
  - 当前锁定：加载中重复请求返回 busy；营地筛选值会 trim，空白、`all`、非字符串回落为 `undefined`；异常 `campsites` / `bookings` / `pagination` payload 在写入页面前归一化；异常字符串、数字、布尔字段会归一化为可渲染默认值；非法分页回落当前分页与 `bookings.length`。
- 最小实现调整：
  - `E:\daodaorv\admin-console\src\modules\campsite\campsite-bookings-page-logic.ts`
  - `E:\daodaorv\admin-console\src\modules\campsite\pages\CampsiteBookingsPage.vue`
  - 新增 `evaluateCampsiteBookingsLoad`、`normalizeCampsiteBookingFilter`、`normalizeCampsiteBookingsPagePayload` 等 helper，并让页面 `loadPage()`、`loadBookings()`、`handlePageChange()` 复用同一套逻辑。
- 已执行验证：
  - 红灯：`cd E:\daodaorv\admin-console && npx vitest run tests/campsite-bookings-page-flow.spec.ts` 曾失败于缺少 `@/modules/campsite/campsite-bookings-page-logic`。
  - 绿灯：同一 targeted 命令通过，1 test file / 8 tests passed。
  - `cd E:\daodaorv\admin-console && npm test` 通过，28 test files / 172 tests passed。
  - `cd E:\daodaorv && npm run lint` 通过。
  - `cd E:\daodaorv && npm run typecheck` 通过。
  - `cd E:\daodaorv && npm test` 通过，包含 workspace Docker base image guard、backend contract tests、admin-console 单测与 E2E、mobile-admin scaffold/smoke/real-api-smoke；backend 401/404 日志仍为既有异常路径覆盖，最终退出码为 0。
- 结论：
  - PC 管理端营地预订页现在具备与门店、内容、众筹等页面一致的 page-flow 测试防线；异常营地/预订 payload、异常筛选值或非法分页不会直接污染页面状态或真实营地预订请求。

## 2026-04-30 Admin-console Tour Bookings Page Flow Guards

- 本轮继续收口 P2 旅游预订管理页的页面级防线，对应真实 backend 的旅游路线与预订列表接口。不新增 backend 接口、不改变旅游预订字段契约、不调整页面视觉，只把加载防重入、筛选归一化、payload 写入和分页兜底抽成可单测的 page-flow 逻辑。
- 计划与测试规格已落地：
  - `E:\daodaorv\.omx\plans\prd-2026-04-30-admin-tour-bookings-page-flow-guards.md`
  - `E:\daodaorv\.omx\plans\test-spec-2026-04-30-admin-tour-bookings-page-flow-guards.md`
- admin-console 页面流单测已补强：
  - `E:\daodaorv\admin-console\tests\tour-bookings-page-flow.spec.ts`
  - 当前锁定：加载中重复请求返回 busy；旅游状态/路线筛选值会 trim，空白、`all`、非字符串回落为 `undefined`；异常 `tours` / `bookings` / `pagination` payload 在写入页面前归一化；异常字符串、数字、布尔字段会归一化为可渲染默认值；非法分页回落当前分页与 `bookings.length`。
- 最小实现调整：
  - `E:\daodaorv\admin-console\src\modules\tour\tour-bookings-page-logic.ts`
  - `E:\daodaorv\admin-console\src\modules\tour\pages\TourBookingsPage.vue`
  - 新增 `evaluateTourBookingsLoad`、`normalizeTourBookingFilter`、`normalizeTourBookingsPagePayload` 等 helper，并让页面 `loadPage()`、`loadBookingPage()`、`handlePageChange()` 复用同一套逻辑。
- 已执行验证：
  - 红灯：`cd E:\daodaorv\admin-console && npx vitest run tests/tour-bookings-page-flow.spec.ts` 失败于缺少 `@/modules/tour/tour-bookings-page-logic`。
  - 绿灯：同一 targeted 命令通过，1 test file / 8 tests passed。
  - `cd E:\daodaorv\admin-console && npm test` 通过，29 test files / 180 tests passed。
  - `cd E:\daodaorv && npm run lint` 通过。
  - `cd E:\daodaorv && npm run typecheck` 通过。
  - `cd E:\daodaorv && npm test` 通过，包含 workspace Docker base image guard、backend contract tests、admin-console 单测与 E2E、mobile-admin scaffold/smoke/real-api-smoke；真实 smoke 输出包含 `tourId`、`tourBookingNo`、`tourPaymentStatus`、`tourCancelledStatus`，backend 401/404 日志仍为既有异常路径覆盖，最终退出码为 0。
- 结论：
  - PC 管理端旅游预订页现在具备与营地、门店、内容、众筹等页面一致的 page-flow 测试防线；异常路线/预订 payload、异常筛选值或非法分页不会直接污染页面状态或真实旅游预订请求。

## 2026-04-30 Mobile-admin Task Status Normalization Guards

- 本轮继续收口移动管理端任务状态读取防线，覆盖任务中心与托管现场页共用的任务状态/类型 helper。不新增 backend 接口、不改变任务状态流转、不调整页面视觉，只让页面读取 backend payload 或本地状态时复用与请求参数一致的 trim/type guard 语义。
- 计划与测试规格已落地：
  - `E:\daodaorv\.omx\plans\prd-2026-04-30-mobile-task-status-normalization-guards.md`
  - `E:\daodaorv\.omx\plans\test-spec-2026-04-30-mobile-task-status-normalization-guards.md`
- mobile-admin 单元测试已补强：
  - `E:\daodaorv\mobile-admin\tests\unit\api-logic.test.mjs`
  - `E:\daodaorv\mobile-admin\tests\unit\task-page-logic.test.mjs`
  - `E:\daodaorv\mobile-admin\tests\unit\hosting-logic.test.mjs`
  - 当前锁定：`getTaskStatusCode()` trim 字符串状态、`status` 字符串和 `status.code` 字符串；非字符串 code 回落为空字符串；`getTaskStatusName()`、`getTaskTypeName()`、任务筛选、下一状态、完成按钮、hosting open/completed 汇总均使用归一化状态码。
- 最小实现调整：
  - `E:\daodaorv\mobile-admin\utils\api-logic.mjs`
  - `E:\daodaorv\mobile-admin\utils\task-page-logic.mjs`
  - 新增内部 `normalizeCode()`，并让任务状态/类型读取和任务筛选状态码统一 trim 与类型兜底。
- 已执行验证：
  - 红灯：`cd E:\daodaorv\mobile-admin && node --test tests/unit/api-logic.test.mjs tests/unit/task-page-logic.test.mjs tests/unit/hosting-logic.test.mjs` 失败于 padded status 未 trim、hosting open/completed 汇总为空、任务筛选回落 `all`。
  - 绿灯：同一 targeted 命令通过，25 tests passed。
  - `cd E:\daodaorv\mobile-admin && npm test` 通过，unit 135 tests passed，并通过 scaffold、toolchain、smoke、real-api-smoke；真实 smoke 输出包含 `selfUseApplicationNo`、`pickupTaskNo`、`returnTaskNo`、`ownerCarVerifyTaskNo`、`ownerCarVerifiedStatus`。
  - `cd E:\daodaorv && npm run lint` 通过。
  - `cd E:\daodaorv && npm run typecheck` 通过。
  - `cd E:\daodaorv && npm test` 通过，包含 workspace Docker base image guard、backend contract tests、admin-console 单测与 E2E、mobile-admin scaffold/smoke/real-api-smoke；backend 401/404 日志仍为既有异常路径覆盖，最终退出码为 0。
- 结论：
  - 移动管理端任务中心与托管现场页现在对任务状态 payload 的轻微空白噪音具备统一容错；异常状态 code 不会再误导筛选、汇总、下一步动作或 owner-car verification 完成按钮判断。

## 2026-04-30 Admin-console Wallet Withdrawal Page Flow Guards

- 本轮继续收口 P2 钱包提现审核页的页面级防线，对应真实 backend 的提现列表与审核接口。不新增 backend 接口、不改变提现状态流转、不调整页面视觉，只把加载防重入、筛选归一化、payload 写入、分页兜底和审核入口前置判断抽成可单测的 page-flow 逻辑。
- 计划与测试规格已落地：
  - `E:\daodaorv\.omx\plans\prd-2026-04-30-admin-wallet-withdrawal-page-flow-guards.md`
  - `E:\daodaorv\.omx\plans\test-spec-2026-04-30-admin-wallet-withdrawal-page-flow-guards.md`
- admin-console 页面流单测已补强：
  - `E:\daodaorv\admin-console\tests\wallet-withdrawal-page-flow.spec.ts`
  - 当前锁定：加载中重复请求返回 busy；提现状态筛选值会 trim，空白、`all`、非字符串回落为 `undefined`；异常 `withdrawals` / `pagination` payload 在写入页面前归一化；异常金额、字符串、applicant 字段会归一化为可渲染默认值；非法分页回落当前分页与 `withdrawals.length`；已有 active action、缺提现 ID、非 pending 提现会在确认框和真实 API 前被拦截。
- 最小实现调整：
  - `E:\daodaorv\admin-console\src\modules\wallet\withdrawal-review-page-logic.ts`
  - `E:\daodaorv\admin-console\src\modules\wallet\pages\WithdrawalReviewPage.vue`
  - 新增 `evaluateWalletWithdrawalLoad`、`normalizeWalletWithdrawalStatusFilter`、`normalizeWalletWithdrawalListPayload`、`buildWalletWithdrawalReviewPlan` 等 helper，并让页面 `loadWithdrawals()`、`handlePageChange()`、`handleReview()` 复用同一套逻辑。
- 已执行验证：
  - 红灯：`cd E:\daodaorv\admin-console && npx vitest run tests/wallet-withdrawal-page-flow.spec.ts` 失败于缺少 `@/modules/wallet/withdrawal-review-page-logic`。
  - 绿灯：同一 targeted 命令通过，1 test file / 12 tests passed。
  - `cd E:\daodaorv\admin-console && npm test` 通过，30 test files / 192 tests passed。
  - `cd E:\daodaorv && npm run lint` 通过。
  - `cd E:\daodaorv && npm run typecheck` 通过。
  - `cd E:\daodaorv && npm test` 通过，包含 workspace Docker base image guard、backend contract tests、admin-console 单测与 E2E、mobile-admin scaffold/smoke/real-api-smoke；真实 smoke 输出包含 `walletWithdrawalNo` 与 `hostingWithdrawReviewStatus`，backend 401/404 日志仍为既有异常路径覆盖，最终退出码为 0。
- 结论：
  - PC 管理端钱包提现审核页现在具备与订单审核、众筹审核、营地/旅游预订页一致的 page-flow 测试防线；异常提现 payload、异常筛选值、非法分页或非法审核入口不会直接污染页面状态或真实提现审核请求。

## 2026-05-01 Admin-console Hosting Purchase Page Flow Guards

- 本轮继续收口 P2 托管购车申请审核页的页面级防线，对应真实 backend 的托管购车申请列表与审核接口。不新增 backend 接口、不改变托管购车状态流转、不调整页面视觉，只把加载防重入、筛选归一化、payload 写入、分页兜底和审核入口前置判断抽成可单测的 page-flow 逻辑。
- 计划与测试规格已落地：
  - `E:\daodaorv\.omx\plans\prd-2026-05-01-admin-hosting-purchase-page-flow-guards.md`
  - `E:\daodaorv\.omx\plans\test-spec-2026-05-01-admin-hosting-purchase-page-flow-guards.md`
- admin-console 页面流单测已补强：
  - `E:\daodaorv\admin-console\tests\hosting-purchase-page-flow.spec.ts`
  - 当前锁定：加载中重复请求返回 busy；托管购车状态筛选值会 trim，空白、`all`、非字符串回落为 `undefined`；异常 `applications` / `pagination` payload 在写入页面前归一化；异常申请人、车型、预算、字符串字段会归一化为可渲染默认值；非法分页回落当前分页与 `applications.length`；已有 active action、缺申请 ID、非 pending 申请会在确认框和真实 API 前被拦截。
- 最小实现调整：
  - `E:\daodaorv\admin-console\src\modules\hosting\hosting-purchase-review-page-logic.ts`
  - `E:\daodaorv\admin-console\src\modules\hosting\pages\HostingPurchaseReviewPage.vue`
  - 新增 `evaluateHostingPurchaseLoad`、`normalizeHostingPurchaseStatusFilter`、`normalizeHostingPurchaseListPayload`、`buildHostingPurchaseReviewPlan` 等 helper，并让页面 `loadApplications()`、`handlePageChange()`、`handleReview()` 复用同一套逻辑。
- 已执行验证：
  - 红灯：`cd E:\daodaorv\admin-console && npx vitest run tests/hosting-purchase-page-flow.spec.ts` 失败于缺少 `@/modules/hosting/hosting-purchase-review-page-logic`。
  - 绿灯：同一 targeted 命令通过，1 test file / 12 tests passed。
  - `cd E:\daodaorv\admin-console && npm test` 通过，31 test files / 204 tests passed。
  - `cd E:\daodaorv && npm run lint` 先暴露 `updatedAt` nullable 归一化类型错误；收窄为 optional string 后通过。
  - `cd E:\daodaorv && npm run typecheck` 通过。
  - `cd E:\daodaorv && npm test` 通过，包含 workspace Docker base image guard、backend contract tests、admin-console 单测与 E2E、mobile-admin scaffold/smoke/real-api-smoke；真实 smoke 输出包含 `hostingApplicationNo`、`hostingBookingNo`，并实际访问 `/api/admin/v1/hosting/purchase-applications` 与审核接口，backend 401/404 日志仍为既有异常路径覆盖，最终退出码为 0。
- 结论：
  - PC 管理端托管购车申请审核页现在具备与钱包提现、众筹审核、营地/旅游预订页一致的 page-flow 测试防线；异常申请 payload、异常筛选值、非法分页或非法审核入口不会直接污染页面状态或真实托管购车审核请求。

## 2026-05-01 Mobile-admin Task Detail Expansion Guards

- 本轮继续收口移动管理端任务中心的页面级交互防线，对应真实 `GET /ops/v1/tasks` 返回的任务列表。不新增 backend 接口、不改变任务状态流转、不调整页面视觉，只把“查看详情/收起详情”的 `expandedTaskId` 写入抽成可单测的 page-flow 逻辑。
- 计划与测试规格已落地：
  - `E:\daodaorv\.omx\plans\prd-2026-05-01-mobile-task-detail-expansion-guards.md`
  - `E:\daodaorv\.omx\plans\test-spec-2026-05-01-mobile-task-detail-expansion-guards.md`
- mobile-admin 单元测试已补强：
  - `E:\daodaorv\mobile-admin\tests\unit\task-page-logic.test.mjs`
  - `E:\daodaorv\mobile-admin\tests\unit\task-page-flow.test.mjs`
  - 当前锁定：有效任务 id 会 trim 后展开；再次点击同一任务会收起；缺失任务对象、缺失 id、空白 id、非字符串 id 会返回 `invalid` 并保留当前 `expandedTaskId`；`createTaskPageFlow.toggleExpand()` 复用同一 helper，异常 payload 不会污染页面展开状态。
- 最小实现调整：
  - `E:\daodaorv\mobile-admin\utils\task-page-logic.mjs`
  - `E:\daodaorv\mobile-admin\pages\tasks\index.vue`
  - 新增 `buildTaskDetailExpansionPlan()`，并让 `createTaskPageFlow` 暴露 `toggleExpand()`；任务中心页面不再直接读写原始 `task.id`。
- 已执行验证：
  - 红灯：`cd E:\daodaorv\mobile-admin && node --test tests/unit/task-page-logic.test.mjs tests/unit/task-page-flow.test.mjs` 失败于缺少 `buildTaskDetailExpansionPlan` 与 `flow.toggleExpand()`。
  - 绿灯：同一 targeted 命令通过，37 tests passed。
  - `cd E:\daodaorv\mobile-admin && npm test` 通过，unit 138 tests passed，并通过 scaffold、toolchain、smoke、real-api-smoke；真实 smoke 输出包含 `selfUseApplicationNo`、`pickupTaskNo`、`returnTaskNo`、`ownerCarVerifyTaskNo`、`ownerCarVerifiedStatus`。
  - `cd E:\daodaorv && npm run lint` 通过。
  - `cd E:\daodaorv && npm run typecheck` 通过。
  - `cd E:\daodaorv && npm test` 通过，包含 workspace Docker base image guard、backend contract tests、admin-console 单测与 E2E、mobile-admin scaffold/smoke/real-api-smoke；backend 401/404 日志仍为既有异常路径覆盖，最终退出码为 0。
- 结论：
  - 移动管理端任务中心的详情展开状态现在具备与任务加载、筛选、动作提交一致的 task id 兜底语义；异常任务 payload 不会再把 `expandedTaskId` 写成空白或非字符串值。

## 2026-05-01 Admin-console Hosting Self-use Page Flow Guards

- 本轮继续收口 P2 托管自用审核页的页面级防线，对应真实 backend 的 `GET /admin/v1/hosting/self-use-requests` 与 `POST /admin/v1/hosting/self-use-requests/{id}/review`。不新增 backend 接口、不改变 self-use 扁平字段契约、不新增 mobile-admin 专属页面，只把加载防重入、筛选归一化、payload 写入、分页兜底、审核入口和审核成功结果记录抽成可单测 page-flow 逻辑。
- 计划与测试规格已落地：
  - `E:\daodaorv\.omx\plans\prd-2026-05-01-admin-hosting-self-use-page-flow-guards.md`
  - `E:\daodaorv\.omx\plans\test-spec-2026-05-01-admin-hosting-self-use-page-flow-guards.md`
- admin-console 页面流单测已补强：
  - `E:\daodaorv\admin-console\tests\hosting-self-use-page-flow.spec.ts`
  - 当前锁定：加载中重复请求返回 busy；self-use 状态筛选会 trim，空白、`all`、非字符串回落为 `undefined`；异常 `applications` / `pagination` payload 写入页面前归一化；车辆、门店、时间、费用、订单与履约任务字段按小程序 self-use 扁平契约兜底；已有 active action、缺申请 ID、非 pending 申请会在确认框和真实审核 API 前被拦截；审核通过结果会 trim 并记录 `orderNo` / `fulfillmentTaskNo` 供页面提示与列表刷新使用，驳回结果只触发列表刷新。
- 最小实现调整：
  - `E:\daodaorv\admin-console\src\modules\hosting\hosting-self-use-review-page-logic.ts`
  - `E:\daodaorv\admin-console\src\modules\hosting\pages\HostingSelfUseReviewPage.vue`
  - 新增 `evaluateHostingSelfUseLoad`、`normalizeHostingSelfUseStatusFilter`、`normalizeHostingSelfUseListPayload`、`buildHostingSelfUseReviewPlan`、`buildHostingSelfUseReviewSuccessPlan` 等 helper，并让页面 `loadApplications()` / `handlePageChange()` / `handleReview()` 复用同一套 guard-first 语义。
- 已执行验证：
  - 红灯：`cd E:\daodaorv\admin-console && npx vitest run tests/hosting-self-use-page-flow.spec.ts` 失败于缺少 `@/modules/hosting/hosting-self-use-review-page-logic`。
  - 绿灯：同一 targeted 命令通过，1 test file / 14 tests passed。
  - `cd E:\daodaorv\admin-console && npm test` 通过，33 test files / 231 tests passed。
  - `cd E:\daodaorv && npm run lint` 通过。
  - `cd E:\daodaorv && npm run typecheck` 通过。
  - `cd E:\daodaorv && npm test` 通过，包含 workspace Docker base image guard、backend contract tests、admin-console 单测与 E2E、mobile-admin scaffold/smoke/real-api-smoke；真实 smoke 输出包含 `selfUseApplicationNo`、`selfUseReviewStatus=approved`、`selfUseOrderNo`、`selfUseFulfillmentTaskNo`，backend 401/404 日志仍为既有异常路径覆盖，最终退出码为 0。
- 结论：
  - PC 管理端托管自用审核页现在具备与托管购车、自有车托管、钱包提现等页面一致的 page-flow 测试防线；异常 self-use payload、异常筛选值、非法分页或非法审核入口不会直接污染页面状态或真实审核请求，同时保持“审核通过生成标准订单与 pickup 履约任务，mobile-admin 继续复用任务工作台”的既有闭环。

## 2026-05-01 Admin-console Hosting Owner-Car Page Flow Guards

- 本轮继续收口 P2 自有车托管申请审核页的页面级防线，对应真实 backend 的自有车托管申请列表、审核接口和审核通过后的核验任务指派跳转。不新增 backend 接口、不改变自有车托管状态流转、不调整页面视觉，只把加载防重入、筛选归一化、payload 写入、分页兜底、审核入口和审核后跳转抽成可单测的 page-flow 逻辑。
- 计划与测试规格已落地：
  - `E:\daodaorv\.omx\plans\prd-2026-05-01-admin-hosting-owner-car-page-flow-guards.md`
  - `E:\daodaorv\.omx\plans\test-spec-2026-05-01-admin-hosting-owner-car-page-flow-guards.md`
- admin-console 页面流单测已补强：
  - `E:\daodaorv\admin-console\tests\hosting-owner-car-page-flow.spec.ts`
  - 当前锁定：加载中重复请求返回 busy；自有车托管状态筛选值会 trim，空白、`all`、非字符串回落为 `undefined`；异常 `applications` / `pagination` / `photos` payload 在写入页面前归一化；已有 active action、缺申请 ID、非 pending 申请会在确认框和真实 API 前被拦截；审核通过响应只有在 `fulfillmentTaskId` 为非空字符串时才生成 `fulfillment-tasks` 指派页跳转计划。
- 最小实现调整：
  - `E:\daodaorv\admin-console\src\modules\hosting\hosting-owner-car-review-page-logic.ts`
  - `E:\daodaorv\admin-console\src\modules\hosting\pages\HostingOwnerCarReviewPage.vue`
  - 新增 `evaluateHostingOwnerCarLoad`、`normalizeHostingOwnerCarStatusFilter`、`normalizeHostingOwnerCarListPayload`、`buildHostingOwnerCarReviewPlan`、`buildHostingOwnerCarReviewSuccessPlan` 等 helper，并让页面 `loadApplications()`、`handlePageChange()`、`handleReview()` 复用同一套逻辑。
- 已执行验证：
  - 红灯：`cd E:\daodaorv\admin-console && npx vitest run tests/hosting-owner-car-page-flow.spec.ts` 失败于缺少 `@/modules/hosting/hosting-owner-car-review-page-logic`。
  - 绿灯：同一 targeted 命令通过，1 test file / 13 tests passed。
  - `cd E:\daodaorv\admin-console && npm test` 通过，32 test files / 217 tests passed。
  - `cd E:\daodaorv && npm run lint` 通过。
  - `cd E:\daodaorv && npm run typecheck` 通过。
  - `cd E:\daodaorv && npm test` 通过，包含 workspace Docker base image guard、backend contract tests、admin-console 单测与 E2E、mobile-admin scaffold/smoke/real-api-smoke；真实 smoke 输出包含 `ownerCarApplicationNo`，并实际访问 `/api/admin/v1/hosting/owner-car-applications` 与审核接口，backend 401/404 日志仍为既有异常路径覆盖，最终退出码为 0。
- 结论：
  - PC 管理端自有车托管申请审核页现在具备与托管购车申请、钱包提现、众筹审核页一致的 page-flow 测试防线；异常申请 payload、异常筛选值、非法分页、非法审核入口或空核验任务跳转不会直接污染页面状态、真实审核请求或履约协同跳转。
## 2026-05-01 Mobile-admin Workbench Recent Task Payload Guards

- 本轮继续收口 mobile-admin 工作台最近任务区的页面级 payload 防线，对应真实 backend 工作台响应中的 `recentTasks`。不新增 backend 接口、不改变任务状态流转、不调整页面视觉，只把最近任务写入页面状态前的字段归一化抽成可单测逻辑。
- 计划与测试规格已落地：
  - `E:\daodaorv\.omx\plans\prd-2026-05-01-mobile-workbench-recent-task-payload-guards.md`
  - `E:\daodaorv\.omx\plans\test-spec-2026-05-01-mobile-workbench-recent-task-payload-guards.md`
- mobile-admin 单元测试已补强：
  - `E:\daodaorv\mobile-admin\tests\unit\workbench-page-logic.test.mjs`
  - `E:\daodaorv\mobile-admin\tests\unit\workbench-page-flow.test.mjs`
  - 当前锁定：`recentTasks` 只接收对象项，非对象项会被过滤；字符串字段统一 trim；`status` / `orderStatus` 同时兼容字符串和 `{ code, name }`；可空字段保留 `null`；`photos` 只保留字符串元素，避免异常 backend payload 污染工作台页面状态。
- 最小实现调整：
  - `E:\daodaorv\mobile-admin\utils\workbench-page-logic.mjs`
  - 新增 `normalizeWorkbenchTaskPayload()`，并让 `normalizeWorkbenchPayload()` 在写入页面状态前复用同一套最近任务归一化逻辑。
- 已执行验证：
  - 红灯：`cd E:\daodaorv\mobile-admin && node --test tests/unit/workbench-page-logic.test.mjs tests/unit/workbench-page-flow.test.mjs` 曾失败于缺少 `normalizeWorkbenchTaskPayload` 导出以及最近任务原样写入。
  - 绿灯：同一 targeted 命令通过，17 tests passed。
  - `cd E:\daodaorv\mobile-admin && npm test` 通过，unit 142 tests passed；单跑 real-api-smoke 在未启动本地 backend 时按预期跳过 `backend-not-ready`。
  - `cd E:\daodaorv && npm run lint` 通过。
  - `cd E:\daodaorv && npm run typecheck` 通过。
  - `cd E:\daodaorv\admin-console && npx playwright test tests/e2e/crowdfunding-project-review.spec.ts --grep "keeps approved project visible after reload"` 通过，用于复验上一轮 root 测试中 admin E2E 的临时失败点。
  - `cd E:\daodaorv && npm test` 通过，包含 workspace Docker base image guard、backend build/contract tests、admin-console unit/E2E、mobile-admin scaffold/smoke/real-api-smoke、miniprogram UI/contract/smoke。backend 401/404 日志仍为既有负路径覆盖，最终退出码为 0。
- Docker/Postgres 结论：
  - 本轮 root 测试首次失败不是 `node:24-alpine` 外网拉取问题；失败现场显示 admin E2E 页面内 backend 报 `Can't reach database server at 127.0.0.1:5432`。
  - 启动 Docker Desktop 并拉起 `docker compose up -d postgres` 后，`daodao-postgres` 为 healthy；`docker compose` 中 backend 容器 `DATABASE_URL` 指向 `postgres:5432`，且 workspace Docker guard 已覆盖“backend build arg 不再默认指向 public node image”和“Dockerfile 默认使用本地 backend base image alias”。
- 结论：
  - mobile-admin 工作台最近任务区现在与任务中心、托管现场等页面共用同一类 payload 防线；异常最近任务数据不会再把页面状态写成空白、未裁剪或非预期对象形态。

## 2026-05-01 Mobile-admin Ops Task List Payload Guards

- 本轮继续收口 mobile-admin `GET /ops/v1/tasks` 列表 payload 防线，同时覆盖任务中心和托管现场页。不新增 backend 接口、不改变任务状态流转、不调整页面视觉，只让真实任务列表在写入页面状态或跨页聚合前统一归一化。
- 计划与测试规格已落地：
  - `E:\daodaorv\.omx\plans\prd-2026-05-01-mobile-ops-task-list-payload-guards.md`
  - `E:\daodaorv\.omx\plans\test-spec-2026-05-01-mobile-ops-task-list-payload-guards.md`
- mobile-admin 单元测试已补强：
  - `E:\daodaorv\mobile-admin\tests\unit\api-logic.test.mjs`
  - `E:\daodaorv\mobile-admin\tests\unit\task-page-flow.test.mjs`
  - `E:\daodaorv\mobile-admin\tests\unit\hosting-page-logic.test.mjs`
  - 当前锁定：`tasks` 数组中的非对象项会被过滤；`id`、`taskNo`、`taskType`、`taskTypeName` 等核心字段 trim；`status` 同时兼容字符串和 `{ code, name }`；后端可空字段保留 `null`；`photos` 只保留字符串元素；任务中心 malformed `pagination.total` 会回退到归一化后的有效任务数。
- 最小实现调整：
  - `E:\daodaorv\mobile-admin\utils\api-logic.mjs`
  - `E:\daodaorv\mobile-admin\utils\task-page-logic.mjs`
  - `E:\daodaorv\mobile-admin\utils\hosting-page-logic.mjs`
  - 新增 `normalizeOpsTaskPayload()`，并让任务中心 `loadTasks()`、托管现场 `loadAllOpsTasks()` 在状态写入前复用同一套归一化语义。
- 已执行验证：
  - 红灯：`cd E:\daodaorv\mobile-admin && node --test tests/unit/api-logic.test.mjs tests/unit/task-page-flow.test.mjs tests/unit/hosting-page-logic.test.mjs` 曾失败于缺少 `normalizeOpsTaskPayload` 导出、托管页原样聚合异常任务、任务中心遇到 `null` task 触发展开态读取错误。
  - 绿灯：同一 targeted 命令通过，48 tests passed。
  - `cd E:\daodaorv\mobile-admin && npm test` 通过，unit 146 tests passed，并通过 scaffold、toolchain、smoke、real-api-smoke；真实 smoke 输出覆盖 `selfUseApplicationNo`、`pickupTaskNo`、`returnTaskNo`、`ownerCarVerifyTaskNo`、`ownerCarVerifiedStatus`。
  - `cd E:\daodaorv && npm run lint` 通过。
  - `cd E:\daodaorv && npm run typecheck` 通过。
  - `cd E:\daodaorv && npm test` 通过，包含 workspace Docker base image guard、backend build/contract tests、admin-console unit/E2E、mobile-admin scaffold/smoke/real-api-smoke、miniprogram UI/contract/smoke；backend 401/404 日志仍为既有负路径覆盖，最终退出码为 0。
- 结论：
  - mobile-admin 任务中心和托管现场页现在共用同一套 ops task list payload 防线；异常任务项不会再污染任务列表、展开态、托管任务聚合或后续动作判断。
## 2026-05-01 Mobile-admin Workbench Task Card Display Guards

- 本轮继续收口 mobile-admin 工作台最近任务卡片展示防线，对应真实 `/ops/v1/workbench` 返回的 `recentTasks`。不新增 backend 接口、不改变工作台加载、登录跳转或 session 刷新流程，只把任务类型、订单/车辆、状态、门店等页面展示字段抽成可单测 helper。
- 计划与测试规格已落地：
  - `E:\daodaorv\.omx\plans\prd-2026-05-01-mobile-workbench-task-card-display-guards.md`
  - `E:\daodaorv\.omx\plans\test-spec-2026-05-01-mobile-workbench-task-card-display-guards.md`
- mobile-admin 单元测试已补强：
  - `E:\daodaorv\mobile-admin\tests\unit\workbench-page-logic.test.mjs`
  - `E:\daodaorv\mobile-admin\tests\unit\workbench-page-flow.test.mjs`
  - 当前锁定：最近任务卡中的任务 id、任务号、任务类型、任务状态、订单号、车辆、门店会在渲染前 trim 并对空值/异常类型回落 `--`；`status` 同时兼容字符串和 `{ code, name }`，优先展示后端 `name`，否则回落共享状态字典；订单/车辆组合文案统一由 helper 生成。
- 最小实现调整：
  - `E:\daodaorv\mobile-admin\utils\workbench-page-logic.mjs`
  - `E:\daodaorv\mobile-admin\pages\workbench\index.vue`
  - 新增 `createWorkbenchTaskCardDisplay()`；工作台页面新增 `recentTaskCards` computed，模板不再直接读取 `task.orderNo`、`task.vehicleName`、`task.storeName` 或直接拼原始字段。
- 已执行验证：
  - 红灯：`cd E:\daodaorv\mobile-admin && node --test tests/unit/workbench-page-logic.test.mjs tests/unit/workbench-page-flow.test.mjs` 按预期失败于 `workbench-page-logic.mjs` 尚未导出 `createWorkbenchTaskCardDisplay`。
  - 绿灯：同一 targeted 命令通过，19 tests passed。
  - `cd E:\daodaorv\mobile-admin && npm test` 通过，unit 156 tests passed，并通过 scaffold、toolchain、smoke、real-api-smoke；真实 smoke 输出包含 `profilePhone`、`adminWorkbenchTotal`、`pickupWorkbenchPending`、`pickupWorkbenchAccepted`、`pickupWorkbenchCompleted`、`selfUseApplicationNo`、`pickupTaskNo`、`returnTaskNo`、`ownerCarVerifyTaskNo`、`ownerCarVerifiedStatus`、`finalOrderStatus`。
  - `cd E:\daodaorv && npm run lint` 通过。
  - `cd E:\daodaorv && npm run typecheck` 通过。
  - `cd E:\daodaorv && npm test` 通过，包含 workspace Docker base image guard、backend build/contracts、admin-console unit/E2E、mobile-admin scaffold/smoke/real-api-smoke、miniprogram UI/contract/smoke；真实 smoke 输出包含 `profilePhone`、`cityCount`、`storeCount`、`hostingApplicationNo`、`selfUseFulfillmentTaskNo`、`orderNo`、`uploadedProofUrl`、`updatedOrderNo` 等关键联调证据，最终退出码为 0。
- 结论：
  - mobile-admin 工作台最近任务卡现在与任务中心、托管现场页共享同类展示兜底语义；异常近期任务字段不会再把工作台卡片渲染成 `undefined`、空白或未裁剪状态。

## 2026-05-01 Mobile-admin Mine Profile Display Guards

- 本轮继续收口 P0 认证与用户资料主链路在 mobile-admin 个人中心页的展示防线。页面仍读取真实 session profile 与 `/ops/v1/profile` 刷新结果，不新增 backend 接口、不改变登录/session/退出流程，只把昵称、手机号、角色摘要的页面展示兜底抽成可单测 helper。
- 计划与测试规格已落地：
  - `E:\daodaorv\.omx\plans\prd-2026-05-01-mobile-mine-profile-display-guards.md`
  - `E:\daodaorv\.omx\plans\test-spec-2026-05-01-mobile-mine-profile-display-guards.md`
- mobile-admin 单元测试已补强：
  - `E:\daodaorv\mobile-admin\tests\unit\mine-page-logic.test.mjs`
  - `E:\daodaorv\mobile-admin\tests\unit\mine-page-flow.test.mjs`
  - 当前锁定：昵称优先 `nickname`，为空时回落 `realName`、`phone`、`--`；手机号空白/缺失/非字符串回落 `--`；角色摘要支持 `{ name }` 与字符串角色名，trim 后过滤空值并用 ` / ` 拼接，无有效角色时回落 `--`。
- 最小实现调整：
  - `E:\daodaorv\mobile-admin\utils\mine-page-logic.mjs`
  - `E:\daodaorv\mobile-admin\pages\mine\index.vue`
  - 新增 `createMineProfileDisplay()`；个人中心页面新增 `profileDisplay` computed，模板不再直接读取 `profile.nickname`、`profile.phone` 或内联拼接 `roles[].name`。
- 已执行验证：
  - 红灯：`cd E:\daodaorv\mobile-admin && node --test tests/unit/mine-page-logic.test.mjs tests/unit/mine-page-flow.test.mjs` 按预期失败于 `mine-page-logic.mjs` 尚未导出 `createMineProfileDisplay`。
  - 绿灯：同一 targeted 命令通过，14 tests passed。
  - `cd E:\daodaorv\mobile-admin && npm test` 通过，unit 154 tests passed，并通过 scaffold、toolchain、smoke、real-api-smoke；真实 smoke 输出包含 `profilePhone`、`selfUseApplicationNo`、`pickupTaskNo`、`returnTaskNo`、`ownerCarVerifyTaskNo`、`ownerCarVerifiedStatus`、`finalOrderStatus`。
  - `cd E:\daodaorv && npm run lint` 通过。
  - `cd E:\daodaorv && npm run typecheck` 通过。
  - `cd E:\daodaorv && npm test` 通过，包含 workspace Docker base image guard、backend build/contracts、admin-console unit/E2E、mobile-admin scaffold/smoke/real-api-smoke、miniprogram UI/contract/smoke；真实 smoke 输出包含 `profilePhone`、`cityCount`、`storeCount`、`hostingApplicationNo`、`selfUseFulfillmentTaskNo`、`orderNo`、`uploadedProofUrl` 等关键联调证据，最终退出码为 0。
- 结论：
  - mobile-admin 个人中心资料展示现在与登录/profile 刷新流程解耦：真实资料仍按原链路获取与保存，但页面展示统一兜底，异常缓存或异常角色结构不会把账号页渲染成空白、未裁剪或脏角色摘要。

## 2026-05-01 Mobile-admin Hosting Task Card Display Guards

- 本轮继续收口 mobile-admin 托管现场页的任务卡展示与按钮 busy 态防线，对应真实 `GET /ops/v1/tasks` 返回后经托管页聚合筛选的任务列表。不新增 backend 接口、不改变托管任务状态流转、不调整页面视觉，只把托管卡片摘要、详情字段和 `activeTaskId` 比较抽成可单测 helper。
- 计划与测试规格已落地：
  - `E:\daodaorv\.omx\plans\prd-2026-05-01-mobile-hosting-task-card-display-guards.md`
  - `E:\daodaorv\.omx\plans\test-spec-2026-05-01-mobile-hosting-task-card-display-guards.md`
- mobile-admin 单元测试已补强：
  - `E:\daodaorv\mobile-admin\tests\unit\hosting-page-logic.test.mjs`
  - `E:\daodaorv\mobile-admin\tests\unit\hosting-page-flow.test.mjs`
  - 当前锁定：托管任务卡中的任务号、申请单号、订单号、车辆、门店、联系人、电话会在渲染前 trim 并对空值/异常类型回落 `--`；截止时间、更新时间复用 `formatHostingTime()`；更新时间优先 `updatedAt`，否则使用 `createdAt`；`activeTaskId` 与任务 id 使用归一化后的字符串比较，带空白 id 可匹配，缺失、空白或非字符串 id 不会误命中。
- 最小实现调整：
  - `E:\daodaorv\mobile-admin\utils\hosting-page-logic.mjs`
  - `E:\daodaorv\mobile-admin\pages\hosting\index.vue`
  - 新增 `createHostingTaskCardDisplay()` 与 `isHostingTaskBusy()`；托管现场页新增 `visibleTaskCards`，页面模板改为使用 helper 返回的 display 字段和归一化 busy 判断，不再直接拼接易脏原始字段或比较原始 `task.id`。
- 已执行验证：
  - 红灯：`cd E:\daodaorv\mobile-admin && node --test tests/unit/hosting-page-logic.test.mjs tests/unit/hosting-page-flow.test.mjs` 按预期失败于 `hosting-page-logic.mjs` 尚未导出 `createHostingTaskCardDisplay`。
  - 绿灯：同一 targeted 命令通过，25 tests passed。
  - `cd E:\daodaorv\mobile-admin && npm test` 通过，unit 152 tests passed，并通过 scaffold、toolchain、smoke、real-api-smoke；真实 smoke 输出包含 `selfUseApplicationNo`、`pickupTaskNo`、`returnTaskNo`、`ownerCarVerifyTaskNo`、`ownerCarVerifiedStatus`、`finalOrderStatus`。
  - `cd E:\daodaorv && npm run lint` 通过。
  - `cd E:\daodaorv && npm run typecheck` 通过。
  - `cd E:\daodaorv && npm test` 通过，包含 workspace Docker base image guard、backend build/contracts、admin-console unit/E2E、mobile-admin scaffold/smoke/real-api-smoke、miniprogram UI/contract/smoke；真实 smoke 输出包含 `hostingApplicationNo`、`hostingBookingNo`、`ownerCarApplicationNo`、`selfUseApplicationNo`、`selfUseFulfillmentTaskNo`、`orderNo`、`updatedOrderNo` 等关键联调证据，最终退出码为 0。
- 结论：
  - mobile-admin 托管现场页现在与任务中心卡片展示、任务列表 payload guard、动作提交 guard 保持同一套展示兜底和 task id 比较语义；异常托管任务字段不会再把页面卡片渲染为空白/未裁剪状态，也不会让核验按钮 busy 态误判。

## 2026-05-01 Mobile-admin Task Card Display Guards

- 本轮继续收口 mobile-admin 任务中心卡片展示与交互态比较防线，对应真实 `GET /ops/v1/tasks` 返回的任务列表。不新增 backend 接口、不改变任务状态流转、不调整页面视觉，只把任务卡摘要、详情字段和 `expandedTaskId` / `busyTaskId` 比较抽成可单测的展示 helper，避免异常 payload 直接污染页面渲染。
- 计划与测试规格已落地：
  - `E:\daodaorv\.omx\plans\prd-2026-05-01-mobile-task-card-display-guards.md`
  - `E:\daodaorv\.omx\plans\test-spec-2026-05-01-mobile-task-card-display-guards.md`
- mobile-admin 单元测试已补强：
  - `E:\daodaorv\mobile-admin\tests\unit\task-page-logic.test.mjs`
  - `E:\daodaorv\mobile-admin\tests\unit\task-page-flow.test.mjs`
  - 当前锁定：`taskNo`、`orderNo`、`vehicleName`、`storeName`、联系人、备注、说明等展示字段会在渲染前 trim 并对空值/异常类型回落 `--`；时间字段复用 `formatTaskPageTime()`；`orderStatus` 同时兼容字符串和 `{ code, name }`；`expandedTaskId` / `busyTaskId` 使用归一化后的任务 id 比较，带空白 id 可匹配，缺失、空白或非字符串 id 不会误命中。
- 最小实现调整：
  - `E:\daodaorv\mobile-admin\utils\task-page-logic.mjs`
  - `E:\daodaorv\mobile-admin\pages\tasks\index.vue`
  - 新增 `createTaskCardDisplay()`、`isTaskExpanded()`、`isTaskBusy()`，并让任务中心页面摘要/详情渲染、展开态和忙碌态判断都复用同一套归一化语义。
- 已执行验证：
  - 红灯：`cd E:\daodaorv\mobile-admin && node --test tests/unit/task-page-logic.test.mjs tests/unit/task-page-flow.test.mjs` 先暴露测试语法兜底文本问题，修正后按预期失败于缺少 `createTaskCardDisplay` 导出；实现后又暴露 `orderStatusName` 未 trim，随后收口 helper。
  - 绿灯：同一 targeted 命令通过，41 tests passed。
  - `cd E:\daodaorv\mobile-admin && npm test` 通过，unit 149 tests passed，并通过 scaffold、toolchain、smoke、real-api-smoke；真实 smoke 输出包含 `selfUseApplicationNo`、`pickupTaskNo`、`returnTaskNo`、`ownerCarVerifyTaskNo`、`ownerCarVerifiedStatus`、`finalOrderStatus`。
  - `cd E:\daodaorv && npm run lint` 通过。
  - `cd E:\daodaorv && npm run typecheck` 通过。
  - `cd E:\daodaorv && npm test` 通过，包含 workspace Docker base image guard、backend build/contracts、admin-console unit/E2E、mobile-admin real smoke、miniprogram UI/contract/smoke；backend 401/404 日志仍为既有负路径覆盖，最终退出码为 0。
- 结论：
  - mobile-admin 任务中心卡片展示现在与任务列表 payload guard、详情展开 guard、动作提交 guard 形成同一条 task id 与展示字段兜底语义；异常任务字段不会再把页面渲染成空白、未裁剪或错误比较状态。

## 2026-05-01 Mobile-admin Orphan Index Page Cleanup

- 本轮继续收口 mobile-admin 页面注册与脚手架一致性。经核对 `pages.json`，真实移动管理端入口为 `pages/workbench/index`，遗留的 `pages/index/index.vue` 未注册、未接入真实 backend、也不参与现有 tab/workbench 流程；因此本轮按最小 MVP 原则删除孤儿静态壳，并把“页面文件必须注册”固化为自动化守卫。
- 计划与测试规格已落地：
  - `E:\daodaorv\.omx\plans\prd-2026-05-01-mobile-orphan-index-page-cleanup.md`
  - `E:\daodaorv\.omx\plans\test-spec-2026-05-01-mobile-orphan-index-page-cleanup.md`
- mobile-admin 脚手架测试已补强：
  - `E:\daodaorv\mobile-admin\tests\unit\scaffold-page-registration.test.mjs`
  - 当前锁定：`pages.json` 中注册的页面必须能找到对应 `.vue` 文件；`pages/**/*.vue` 中未注册的页面文件会被识别并在 scaffold 校验中失败；后续新增页面不能再绕过真实路由、真实联调与 smoke 覆盖。
- 最小实现调整：
  - `E:\daodaorv\mobile-admin\scripts\scaffold-page-registration.mjs`
  - `E:\daodaorv\mobile-admin\scripts\validate-scaffold.mjs`
  - `E:\daodaorv\mobile-admin\package.json`
  - 删除 `E:\daodaorv\mobile-admin\pages\index\index.vue`
  - 当前注册页面仅保留真实入口与业务页：`pages/workbench/index`、`pages/tasks/index`、`pages/hosting/index`、`pages/mine/index`、`pages/login/index`。
- 已执行验证：
  - 红灯：`cd E:\daodaorv\mobile-admin && node --test tests/unit/scaffold-page-registration.test.mjs` 曾失败于缺少 `scripts/scaffold-page-registration.mjs`。
  - 红灯：实现 helper 后，`cd E:\daodaorv\mobile-admin && node scripts/validate-scaffold.mjs test` 按预期失败并报告未注册页面 `pages/index/index`。
  - 绿灯：删除孤儿页面后，`cd E:\daodaorv\mobile-admin && node --test tests/unit/scaffold-page-registration.test.mjs` 通过，4 tests passed。
  - 绿灯：`cd E:\daodaorv\mobile-admin && node scripts/validate-scaffold.mjs test` 通过。
  - `cd E:\daodaorv\mobile-admin && npm test` 通过，unit 160 tests passed，并通过 scaffold、toolchain、smoke、real-api-smoke；真实 smoke 输出包含 `profilePhone`、`adminWorkbenchTotal`、`selfUseApplicationNo`、`pickupTaskNo`、`returnTaskNo`、`ownerCarVerifyTaskNo`、`ownerCarVerifiedStatus`、`finalOrderStatus`。
  - `cd E:\daodaorv && npm run lint` 通过。
  - `cd E:\daodaorv && npm run typecheck` 通过。
  - `cd E:\daodaorv && npm test` 通过，包含 workspace Docker base image guard、backend build/contracts、admin-console unit/E2E、mobile-admin scaffold/smoke/real-api-smoke、miniprogram UI/contract/smoke；backend 401/404 日志仍为既有负路径覆盖，最终退出码为 0。
- Docker/base image 结论：
  - 本节点未新增 Docker 构建路径；root 测试继续覆盖 backend base image guard，确认 backend build arg 不再默认依赖 public `node:24-alpine` 拉取，Dockerfile 默认使用本地 backend base image alias。
- 结论：
  - mobile-admin 不再保留未注册、未联调、不可 smoke 的静态首页壳；未来新增页面必须先进入 `pages.json` 和 scaffold 校验，减少“页面看似存在但真实入口不可达”的联调盲区。

## 2026-05-01 Mobile-admin Login Credential Exposure Guard

- 本轮继续收口 mobile-admin 登录页的生产迁移风险。`pages/login/index.vue` 原先直接预填并展示 seed 联调账号密码；该账号仍用于本地真实 API smoke，但不应进入页面源码或可被开发者工具直接加载的生成缓存。本轮不改变 backend 登录接口、session 保存或 profile 刷新流程，只把页面初始凭证改为显式 env 驱动，并把凭证泄露扫描接入 scaffold。
- 计划与测试规格已落地：
  - `E:\daodaorv\.omx\plans\prd-2026-05-01-mobile-login-credential-exposure-guard.md`
  - `E:\daodaorv\.omx\plans\test-spec-2026-05-01-mobile-login-credential-exposure-guard.md`
- mobile-admin 单元测试和 scaffold 守卫已补强：
  - `E:\daodaorv\mobile-admin\tests\unit\login-page-logic.test.mjs`
  - `E:\daodaorv\mobile-admin\tests\unit\scaffold-page-registration.test.mjs`
  - 当前锁定：`createLoginInitialState()` 默认返回空手机号、空密码、空提示；只有显式设置 `VITE_MOBILE_ADMIN_LOGIN_PHONE`、`VITE_MOBILE_ADMIN_LOGIN_PASSWORD` 和 `VITE_MOBILE_ADMIN_SHOW_LOGIN_HINT=true` 时才会预填并展示提示；`pages/**/*.vue` 若硬编码 seed 密码或内联账号密码提示会在 scaffold 阶段失败。
- 最小实现调整：
  - `E:\daodaorv\mobile-admin\utils\login-page-logic.mjs`
  - `E:\daodaorv\mobile-admin\pages\login\index.vue`
  - `E:\daodaorv\mobile-admin\scripts\scaffold-page-registration.mjs`
  - `E:\daodaorv\mobile-admin\scripts\validate-scaffold.mjs`
  - `E:\daodaorv\mobile-admin\.env.example`
  - `E:\daodaorv\mobile-admin\.env`
  - `E:\daodaorv\mobile-admin\README.md`
  - 同步清理旧 HBuilderX 生成缓存：`E:\daodaorv\mobile-admin\unpackage\dist\dev\mp-weixin\pages\login\index.js`、`E:\daodaorv\mobile-admin\unpackage\dist\dev\mp-weixin\pages\login\index.wxml`，并删除过期 sourcemap `E:\daodaorv\mobile-admin\unpackage\dist\dev\.sourcemap\mp-weixin\pages\login\index.js.map`。
- 已执行验证：
  - 红灯：`cd E:\daodaorv\mobile-admin && node --test tests/unit/login-page-logic.test.mjs tests/unit/scaffold-page-registration.test.mjs` 曾失败于缺少 `createLoginInitialState` 和 `findForbiddenPageCredentialExposures` 导出。
  - 红灯：实现 helper 后，`cd E:\daodaorv\mobile-admin && node scripts/validate-scaffold.mjs test` 按预期失败并报告 `pages/login/index.vue: hardcoded seed password` 与 `inline credential hint`。
  - 绿灯：同一 targeted 单测通过，16 tests passed。
  - 绿灯：`cd E:\daodaorv\mobile-admin && node scripts/validate-scaffold.mjs test` 通过。
  - `cd E:\daodaorv\mobile-admin && npm test` 通过，unit 165 tests passed，并通过 scaffold、toolchain、smoke、real-api-smoke；真实 smoke 输出包含 `profilePhone`、`adminWorkbenchTotal`、`selfUseApplicationNo`、`pickupTaskNo`、`returnTaskNo`、`ownerCarVerifyTaskNo`、`ownerCarVerifiedStatus`、`finalOrderStatus`。
  - `cd E:\daodaorv && npm run lint` 通过。
  - `cd E:\daodaorv && npm run typecheck` 通过。
  - `cd E:\daodaorv && npm test` 通过，包含 workspace Docker base image guard、backend build/contracts、admin-console unit/E2E、mobile-admin scaffold/smoke/real-api-smoke、miniprogram UI/contract/smoke；backend 401/404 日志仍为既有负路径覆盖，最终退出码为 0。
- Docker/base image 结论：
  - 本节点未新增 Docker 构建路径；root 测试继续覆盖 backend base image guard，确认 backend build arg 不再默认依赖 public `node:24-alpine` 拉取，Dockerfile 默认使用本地 backend base image alias。
- 结论：
  - mobile-admin 登录页默认不再暴露 seed 账号密码；seed 凭证仍可保留在测试脚本和单测样本中用于真实联调，但不能回流到页面源码、页面注册产物或 scaffold 可扫描路径。

## 2026-05-01 Admin-console Order List Payload Guards

- 本轮按只读扫描结果收口 PC 管理端订单列表页的最高风险 payload 缺口。`normalizeOrderListPayload()` 原先只判断 `orders/list` 是否为数组，然后直接强转为 `OrderRecord[]`；页面和动作入口会继续消费原始 `id/orderNo/status/amount/store/vehicle/paymentSummary/transferProofs` 字段，异常 `id` 类型还会在 `.trim()` 处崩溃。本轮不新增 backend 接口、不改变订单状态流转、不调整视觉，只把列表写入页面状态前的逐字段归一化和操作 busy id 比较抽成可测逻辑。
- 计划与测试规格已落地：
  - `E:\daodaorv\.omx\plans\prd-2026-05-01-admin-order-list-payload-guards.md`
  - `E:\daodaorv\.omx\plans\test-spec-2026-05-01-admin-order-list-payload-guards.md`
- admin-console 页面流测试已补强：
  - `E:\daodaorv\admin-console\tests\order-list-page-flow.spec.ts`
  - 当前锁定：`orders/list` 只接收对象项，非对象项会被过滤；订单核心字符串字段统一 trim；`status` 兼容字符串和 `{ code, name }`；金额和 transfer proof 计数只保留有限数字；`vehicle/pickupStore/returnStore/paymentSummary/transferProofs` 按对象结构逐字段归一化；异常订单 id 会返回 invalid 而不是抛异常；busy 态用归一化后的订单 id 比较。
- 最小实现调整：
  - `E:\daodaorv\admin-console\src\modules\orders\order-list-page-logic.ts`
  - `E:\daodaorv\admin-console\src\modules\orders\pages\OrderListPage.vue`
  - 新增 `getOrderListRowId()`、`isOrderListActionBusy()` 与订单记录/支付摘要/转账凭证归一化 helper；列表页按钮 loading 和确认弹窗改为复用 action plan 的归一化 id/orderNo。
- 已执行验证：
  - 红灯：`cd E:\daodaorv\admin-console && npx vitest run tests/order-list-page-flow.spec.ts` 曾失败于 `normalizeOrderListPayload()` 原样强转、`options.order.id.trim is not a function`、缺少 `getOrderListRowId()`。
  - 绿灯：同一 targeted 命令通过，1 test file / 14 tests passed。
  - `cd E:\daodaorv\admin-console && npm run typecheck` 首次失败于 `paymentSummary` 与 `transferProofs` 的宽松 cast；随后改为逐字段归一化并通过。
  - `cd E:\daodaorv\admin-console && npm test` 通过，33 test files / 234 tests passed。
  - `cd E:\daodaorv && npm run lint` 通过。
  - `cd E:\daodaorv && npm run typecheck` 通过。
  - `cd E:\daodaorv && npm test` 通过，包含 workspace Docker base image guard、backend build/contracts、admin-console unit/E2E、mobile-admin scaffold/smoke/real-api-smoke、miniprogram UI/contract/smoke；真实 smoke 输出包含 `orderNo`、`channelOrderNo`、`channelPaymentNo`、`transferOrderNo`、`uploadedProofUrl`、`updatedOrderNo` 等订单/支付/履约联调证据，最终退出码为 0。
- Docker/base image 结论：
  - 本节点未新增 Docker 构建路径；root 测试继续覆盖 backend base image guard，确认 backend build arg 不再默认依赖 public `node:24-alpine` 拉取，Dockerfile 默认使用本地 backend base image alias。
- 结论：
  - PC 管理端订单列表页现在不会把异常订单列表 payload 原样写入表格状态，也不会因异常 `id` 类型导致详情/取消/删除入口崩溃；下一批订单侧高风险点仍是订单详情页和订单审核页的同类逐字段 payload 防线。
## 2026-05-02 Admin-console Order Detail Payload Guards

- 本轮收口 PC 管理端订单详情页 payload 防线，对齐订单列表页已经落地的 `normalizeOrderRecord()` 语义，避免详情页继续把原始 backend payload 直接写入页面状态或动作入口。
- 计划与测试规格已落地：
  - `E:\daodaorv\.omx\plans\prd-2026-05-02-admin-order-detail-payload-guards.md`
  - `E:\daodaorv\.omx\plans\test-spec-2026-05-02-admin-order-detail-payload-guards.md`
- 最小实现调整：
  - `E:\daodaorv\admin-console\src\modules\orders\order-list-page-logic.ts` 导出并增强 `normalizeOrderRecord()` / `normalizeNamedItem()`，保留车辆和门店可选字段。
  - `E:\daodaorv\admin-console\src\modules\orders\order-detail-page-logic.ts` 复用订单列表页归一化语义，并在详情动作前校验有效订单详情与订单 id。
  - `E:\daodaorv\admin-console\src\modules\orders\pages\OrderDetailPage.vue` 的确认文案与真实动作改为使用 action plan 中的归一化 `orderNo/orderId`。
  - `E:\daodaorv\admin-console\tests\order-detail-page-flow.spec.ts` 增加脏 payload、异常 `id/orderNo`、动作入口 guard 的回归测试。
- 已执行验证：
  - 红灯：`cd E:\daodaorv\admin-console && npx vitest run tests/order-detail-page-flow.spec.ts tests/order-list-page-flow.spec.ts` 曾失败于详情 payload 原样保留、`order.id?.trim` 崩溃、异常 detail id 动作入口崩溃。
  - 绿灯：同一 targeted 命令通过，`2 test files / 30 tests passed`。
  - `cd E:\daodaorv\admin-console && npm test` 通过，`33 test files / 236 tests passed`。
  - `cd E:\daodaorv && npm run lint` 通过。
  - `cd E:\daodaorv && npm run typecheck` 通过。
  - `cd E:\daodaorv && npm test` 通过，继续覆盖 backend Docker base image guard、backend contracts、admin-console unit/E2E、mobile-admin smoke/real-api-smoke、miniprogram smoke；真实 smoke 输出包含 `orderNo`、`channelOrderNo`、`channelPaymentNo`、`transferOrderNo`、`rejectedTransferOrderNo`、`uploadedProofUrl`、`updatedOrderNo`。
- Docker/base image 结论：
  - 本节点未新增 Docker 构建路径；根测试继续证明 backend compose 不再默认依赖 public `node:24-alpine` 拉取，Dockerfile 默认使用本地 backend base image alias。
- 结论：
  - PC 管理端订单详情页现在与订单列表页共享同一套订单 payload 防线；异常订单详情、异常 `id/orderNo` 或脏车辆/门店字段不会再绕过 guard 污染详情页动作入口。

## 2026-05-02 Admin-console Order Review Payload Guards

- 本轮继续收口 PC 管理端订单审核页 payload 防线，对齐订单列表页和订单详情页已经落地的 `normalizeOrderRecord()` 语义，避免 `/orders/review` 继续把原始 `orders/list` payload、空白 `orderNo` 或脏支付状态直接带入确认框与真实审核 API。
- 计划与测试规格已落地：
  - `E:\daodaorv\.omx\plans\prd-2026-05-02-admin-order-review-payload-guards.md`
  - `E:\daodaorv\.omx\plans\test-spec-2026-05-02-admin-order-review-payload-guards.md`
- 最小实现调整：
  - `E:\daodaorv\admin-console\src\modules\orders\order-review-page-logic.ts` 复用 `normalizeOrderRecord()` 清洗订单记录，过滤非对象与缺少稳定 `id/orderNo` 的异常项；新增 `getOrderReviewRowKey()`、`isOrderReviewActionBusy()`，并让 `buildOrderReviewActionPlan()` 在确认框/API 前校验有效 `orderNo`。
  - `E:\daodaorv\admin-console\src\modules\orders\pages\OrderReviewPage.vue` 的按钮 loading 改用归一化 `actionReviewKey`，确认文案和 `reviewTransferProof()` 改用 action plan 中的 `orderNo/action`。
  - `E:\daodaorv\admin-console\tests\order-review-page-flow.spec.ts` 增加脏 payload、空白订单号、trim 后可审核、row key 与 busy 状态比较的回归测试。
- 已执行验证：
  - 红灯：`cd E:\daodaorv\admin-console && npx vitest run tests/order-review-page-flow.spec.ts tests/order-list-page-flow.spec.ts` 曾失败于脏 payload 原样保留、空白 `orderNo` 仍进入 ready、带空白支付/订单状态被判为不可审核、缺少 `getOrderReviewRowKey()` / `isOrderReviewActionBusy()`。
  - 绿灯：同一 targeted 命令通过，`2 test files / 27 tests passed`。
  - `cd E:\daodaorv\admin-console && npm test` 通过，`33 test files / 241 tests passed`。
  - `cd E:\daodaorv && npm run lint` 通过。
  - `cd E:\daodaorv && npm run typecheck` 通过。
  - `cd E:\daodaorv && npm test` 通过，继续覆盖 backend Docker base image guard、backend build/contracts、admin-console unit/E2E、mobile-admin scaffold/smoke/real-api-smoke、miniprogram UI/contract/smoke；真实 smoke 输出包含 `orderNo`、`channelOrderNo`、`channelPaymentNo`、`transferOrderNo`、`rejectedTransferOrderNo`、`uploadedProofUrl`、`updatedOrderNo`。
- Docker/base image 结论：
  - 本节点未新增 Docker 构建路径；根测试继续证明 backend compose 不再默认依赖 public `node:24-alpine` 拉取，Dockerfile 默认使用本地 backend base image alias。
- 结论：
  - PC 管理端订单审核页现在与订单列表/详情共享同一套订单 payload 归一化防线；异常订单项、空白订单号、带空白支付状态或重复订单号不会再污染审核按钮 loading、确认框或真实 `reviewTransferProof` 请求。

## 2026-05-02 Admin-console Dashboard Task Display Guards

- 本轮继续收口 PC 管理端首页工作台最近履约任务展示防线，对应真实 `GET /api/admin/v1/workbench` 返回的 `recentTasks`。不新增 backend 接口、不改变履约状态机，只把最近任务写入页面状态与渲染前的字段归一化抽成可测试 helper。
- 计划与测试规格已落地：
  - `E:\daodaorv\.omx\plans\prd-2026-05-02-admin-dashboard-task-display-guards.md`
  - `E:\daodaorv\.omx\plans\test-spec-2026-05-02-admin-dashboard-task-display-guards.md`
- 最小实现调整：
  - `E:\daodaorv\admin-console\src\modules\dashboard\workbench-page-logic.ts` 新增 `normalizeAdminWorkbenchTask()` 与 `createAdminWorkbenchTaskDisplay()`；`recentTasks` 逐项过滤非对象，任务 id、任务号、类型、订单号、车辆、门店、执行人、时间字段统一 trim/兜底，`status` 同时兼容字符串与 `{ code, name }`。
  - `E:\daodaorv\admin-console\src\modules\dashboard\pages\DashboardPage.vue` 新增 `recentTaskDisplays` computed，最近任务行使用展示 helper 的 `rowKey/title/subtitle/storeName/assigneeName/statusName`，不再直接读取 `task.status.name`。
  - `E:\daodaorv\admin-console\tests\dashboard-workbench-page-flow.spec.ts` 增加脏 `recentTasks` payload、异常 status、展示 helper row key 与展示兜底回归测试。
- 已执行验证：
  - 红灯：`cd E:\daodaorv\admin-console && npx vitest run tests/dashboard-workbench-page-flow.spec.ts` 曾失败于非对象任务被原样保留、缺少 `createAdminWorkbenchTaskDisplay()`。
  - 绿灯：同一 targeted 命令通过，`1 test file / 7 tests passed`。
  - `cd E:\daodaorv\admin-console && npm test` 通过，`33 test files / 243 tests passed`。
  - `cd E:\daodaorv && npm run lint` 通过。
  - `cd E:\daodaorv && npm run typecheck` 通过。
  - `cd E:\daodaorv && npm test` 通过，继续覆盖 backend Docker base image guard、backend build/contracts、admin-console unit/E2E、mobile-admin scaffold/smoke/real-api-smoke、miniprogram UI/contract/smoke；真实 smoke 输出包含 `selfUseFulfillmentTaskNo`、`orderNo`、`transferOrderNo`、`uploadedProofUrl`、`updatedOrderNo` 等履约/订单/支付联调证据。
- Docker/base image 结论：
  - 本节点未新增 Docker 构建路径；根测试继续证明 backend compose 不再默认依赖 public `node:24-alpine` 拉取，Dockerfile 默认使用本地 backend base image alias。
- 结论：
  - PC 管理端首页工作台现在不会再因异常最近任务 payload、缺失 `status.name` 或未裁剪字段把首页渲染成 `undefined`/空白，或在 `task.status.name` 上触发运行时错误。

## 2026-05-02 Admin-console Fulfillment Task Display Guards

- 本轮继续收口 PC 管理端履约任务协同页展示防线，对应真实 `GET /api/admin/v1/fulfillment/tasks` 返回的 `tasks`。不新增 backend 接口、不改变履约任务创建/指派/完成状态机，只把任务列表写入页面状态与渲染前的字段归一化抽成可测试 helper，并让表格使用稳定 `display.rowKey`。
- 计划与测试规格已落地：
  - `E:\daodaorv\.omx\plans\prd-2026-05-02-admin-fulfillment-task-display-guards.md`
  - `E:\daodaorv\.omx\plans\test-spec-2026-05-02-admin-fulfillment-task-display-guards.md`
- 最小实现调整：
  - `E:\daodaorv\admin-console\src\modules\fulfillment\task-page-logic.ts` 新增 `normalizeFulfillmentTaskListPayload()` 与 `createFulfillmentTaskCardDisplay()`；`tasks` 逐项过滤非对象和缺少稳定 `id` 的异常项，任务 id、任务号、类型、订单号、车辆、门店、执行人、时间字段统一 trim/兜底，`status` 与 `orderStatus` 同时兼容字符串和 `{ code, name }`。
  - `E:\daodaorv\admin-console\src\modules\fulfillment\pages\FulfillmentTasksPage.vue` 新增 `taskRows` computed，表格渲染改用 `display.title/orderReference/vehicleStoreSummary/assigneeName/assigneePhone/statusName/orderStatusName/canAssign`，不再直接读取 `task.status.name`；指派/改派仍使用归一化后的真实 `task` 对象。
  - `E:\daodaorv\admin-console\tests\fulfillment-task-page-flow.spec.ts` 增加脏 `tasks` payload、异常 status、展示 helper 与可指派状态回归测试。
- 已执行验证：
  - 红灯：`cd E:\daodaorv\admin-console && npx vitest run tests/fulfillment-task-page-flow.spec.ts` 曾按预期失败于缺少 `normalizeFulfillmentTaskListPayload()` 与 `createFulfillmentTaskCardDisplay()`。
  - 绿灯：同一 targeted 命令通过，`1 test file / 5 tests passed`。
  - `cd E:\daodaorv\admin-console && npm test` 通过，`34 test files / 248 tests passed`。
  - `cd E:\daodaorv && npm run lint` 通过。
  - `cd E:\daodaorv && npm run typecheck` 通过。
  - `cd E:\daodaorv && npm test` 通过，继续覆盖 workspace Docker base image guard、backend build/contracts、admin-console unit/E2E、mobile-admin scaffold/smoke/real-api-smoke、miniprogram UI/contract/smoke；真实 smoke 输出包含 `selfUseFulfillmentTaskNo`、`orderNo`、`channelOrderNo`、`channelPaymentNo`、`transferOrderNo`、`rejectedTransferOrderNo`、`uploadedProofUrl`、`updatedOrderNo` 等履约/订单/支付联调证据。
- Docker/base image 结论：
  - 本节点未新增 Docker 构建路径；根测试继续证明 backend compose 不再默认依赖 public `node:24-alpine` 拉取，Dockerfile 默认使用本地 backend base image alias。
- 结论：
  - PC 管理端履约任务协同页现在不会再因异常任务 payload、缺失 `status.name`、字符串状态或未裁剪字段把表格渲染成 `undefined`/空白，也不会让已完成/已取消任务继续露出指派入口。

## 2026-05-03 Admin-console Store List Display Guards

- 本轮继续收口 P0 城市/门店主链路的 PC 管理端展示防线，对应真实 `fetchCities()` / `fetchStores()` 返回的城市与门店列表。既有实现只做浅层数组判断，数组内非对象项、空 id 项和未裁剪字段仍可能进入页面状态；本轮不新增 backend 接口、不改变小程序城市/门店契约，只补齐列表级 payload guard 与 display helper。
- 计划与测试规格已落地：
  - `E:\daodaorv\.omx\plans\prd-2026-05-03-admin-store-list-display-guards.md`
  - `E:\daodaorv\.omx\plans\test-spec-2026-05-03-admin-store-list-display-guards.md`
- 最小实现调整：
  - `E:\daodaorv\admin-console\src\modules\stores\store-list-page-logic.ts` 增强 `normalizeStoreListPayload()`，城市/门店列表逐项过滤非对象和缺少稳定 `id` 的异常项；核心字符串字段与图片/设施/服务数组项统一 trim；新增 `createCityCardDisplay()` 与 `createStoreTableRowDisplay()`，空展示字段统一回落 `--`。
  - `E:\daodaorv\admin-console\src\modules\stores\pages\StoreListPage.vue` 新增 `cityCards` 与 `storeRows` computed，城市筛选、城市卡片和门店表格改用 display 字段渲染；门店表格绑定稳定 `display.rowKey`。
  - `E:\daodaorv\admin-console\tests\store-list-page-flow.spec.ts` 增加脏城市/门店 payload、trim、空 id 过滤、城市卡片 display 与门店表格 display 回归测试。
- 已执行验证：
  - 红灯：`cd E:\daodaorv\admin-console && npx vitest run tests/store-list-page-flow.spec.ts` 曾按预期失败于旧实现保留非对象/空 id/未 trim 字段，并缺少 `createCityCardDisplay()` / `createStoreTableRowDisplay()`。
  - 绿灯：同一 targeted 命令通过，`1 test file / 9 tests passed`。
  - `cd E:\daodaorv\admin-console && npm test` 通过，`34 test files / 250 tests passed`。
  - `cd E:\daodaorv && npm run lint` 通过。
  - `cd E:\daodaorv && npm run typecheck` 通过。
  - `cd E:\daodaorv && npm test` 通过，继续覆盖 workspace Docker base image guard、backend build/contracts、admin-console unit/E2E、mobile-admin scaffold/smoke/real-api-smoke、miniprogram UI/contract/smoke；真实 smoke 输出包含 `cityCount`、`storeCount`、`selfUseFulfillmentTaskNo`、`orderNo`、`channelOrderNo`、`channelPaymentNo`、`transferOrderNo`、`rejectedTransferOrderNo`、`uploadedProofUrl`、`updatedOrderNo` 等城市/门店与订单/支付/履约联调证据。
- Docker/base image 结论：
  - 本节点未新增 Docker 构建路径；根测试继续证明 backend compose 不再默认依赖 public `node:24-alpine` 拉取，Dockerfile 默认使用本地 backend base image alias。
- 结论：
  - PC 管理端城市/门店页现在不会再把异常列表项、空 id 项或未裁剪字段写入页面渲染层；城市卡片和门店表格都有稳定展示兜底与 row key，继续对齐小程序 P0 城市/门店真实契约。

## 2026-05-03 Admin-console Home Content Display Guards

- 本轮继续收口 P1 首页核心内容位的 PC 管理端展示防线，对应真实 `fetchBanners()` / `fetchNotices()` 返回的首页轮播与公告列表。既有实现只做浅层数组判断，数组内非对象项会被转成空编辑项，带空白字段的 payload 也会直接进入编辑态；本轮不新增 backend 接口、不改变小程序首页内容契约，只补齐加载归一化和编辑列表 display helper。
- 计划与测试规格已落地：
  - `E:\daodaorv\.omx\plans\prd-2026-05-03-admin-home-content-display-guards.md`
  - `E:\daodaorv\.omx\plans\test-spec-2026-05-03-admin-home-content-display-guards.md`
- 最小实现调整：
  - `E:\daodaorv\admin-console\src\modules\content\home-content-page-logic.ts` 增强 `normalizeHomeContentPayload()`，轮播/公告列表逐项过滤非对象项；加载归一化时统一 trim `id/title/image/link/content`；新增 `createBannerEditorDisplay()` 与 `createNoticeEditorDisplay()`，生成稳定 `rowKey` 和编辑标题。
  - `E:\daodaorv\admin-console\src\modules\content\pages\HomeContentPage.vue` 新增 `bannerRows` 与 `noticeRows` computed，编辑列表 `v-for` 改用 `display.rowKey`，列表 header 改用 display 标题；输入框仍绑定真实 `row.item`，保存计划和校验语义保持不变。
  - `E:\daodaorv\admin-console\tests\home-content-page-flow.spec.ts` 增加脏轮播/公告 payload、trim、非对象过滤、编辑 display row key 与标题回归测试。
- 已执行验证：
  - 红灯：`cd E:\daodaorv\admin-console && npx vitest run tests/home-content-page-flow.spec.ts` 曾按预期失败于旧实现保留非对象/未 trim 字段，并缺少 `createBannerEditorDisplay()` / `createNoticeEditorDisplay()`。
  - 绿灯：同一 targeted 命令通过，`1 test file / 12 tests passed`。
  - `cd E:\daodaorv\admin-console && npm test` 通过，`34 test files / 252 tests passed`。
  - `cd E:\daodaorv && npm run lint` 通过。
  - `cd E:\daodaorv && npm run typecheck` 通过。
  - `cd E:\daodaorv && npm test` 通过，继续覆盖 workspace Docker base image guard、backend build/contracts、admin-console unit/E2E、mobile-admin scaffold/smoke/real-api-smoke、miniprogram UI/contract/smoke；真实 smoke 输出包含 `cityCount`、`storeCount`、`selfUseFulfillmentTaskNo`、`orderNo`、`channelOrderNo`、`channelPaymentNo`、`transferOrderNo`、`rejectedTransferOrderNo`、`uploadedProofUrl`、`updatedOrderNo` 等首页/门店与订单/支付/履约联调证据。
- Docker/base image 结论：
  - 本节点未新增 Docker 构建路径；根测试继续证明 backend compose 不再默认依赖 public `node:24-alpine` 拉取，Dockerfile 默认使用本地 backend base image alias。
- 结论：
  - PC 管理端首页内容配置页现在不会再把异常轮播/公告项或未裁剪字段写入编辑态；编辑列表拥有稳定 row key 和标题，同时保留既有“轮播图片必填、公告文案必填”的保存校验。

## 2026-05-03 Admin-console Rental Rules Display Guards

- 本轮继续收口 P1 租车须知配置页的展示防线，对应小程序订单确认页读取的真实 `GET /api/v1/rules/rental` 文档。既有实现已具备基础 page-flow guard，但加载归一化仍会把非对象 section/item 转为空编辑项，并保留未裁剪字段和空白段落；本轮不新增 backend 接口、不改变 `RentalRuleDocument` 契约，只补齐加载清洗和编辑列表 display helper。
- 计划与测试规格已落地：
  - `E:\daodaorv\.omx\plans\prd-2026-05-03-admin-rental-rules-display-guards.md`
  - `E:\daodaorv\.omx\plans\test-spec-2026-05-03-admin-rental-rules-display-guards.md`
- 最小实现调整：
  - `E:\daodaorv\admin-console\src\modules\content\rental-rules-page-logic.ts` 增强 `normalizeRentalRuleDocumentState()` 与 editable helper，加载时过滤非对象 section/item，统一 trim `version`、区块、步骤和段落文案，并丢弃空白段落；新增 `createRentalRuleSectionDisplay()`、`createRentalRuleItemDisplay()`、`createRentalRuleParagraphDisplay()` 生成稳定 `rowKey` 与标题兜底。
  - `E:\daodaorv\admin-console\src\modules\content\pages\RentalRulesPage.vue` 新增 `sectionRows` computed，区块/步骤/段落列表改用 display helper 的稳定 key 与标题；输入仍绑定真实 editable state，保存校验和真实 `saveRentalRules()` payload 不变。
  - `E:\daodaorv\admin-console\tests\rental-rules-page-flow.spec.ts` 增加脏租车须知文档、trim、非对象过滤、空段落过滤、section/item/paragraph display helper 回归测试。
- 已执行验证：
  - 红灯：`cd E:\daodaorv\admin-console && npx vitest run tests/rental-rules-page-flow.spec.ts` 曾按预期失败于旧实现保留空白段落、未 trim 字段、非对象项被转成空编辑项，并缺少 `createRentalRuleSectionDisplay()`。
  - 绿灯：同一 targeted 命令通过，`1 test file / 12 tests passed`。
  - `cd E:\daodaorv\admin-console && npm test` 通过，`34 test files / 254 tests passed`。
  - `cd E:\daodaorv && npm run lint` 通过。
  - `cd E:\daodaorv && npm run typecheck` 通过。
  - `cd E:\daodaorv && npm test` 通过，继续覆盖 workspace Docker base image guard、backend build/contracts、admin-console unit/E2E、mobile-admin scaffold/smoke/real-api-smoke、miniprogram UI/contract/smoke；真实 smoke 输出包含 `cityCount`、`storeCount`、`selfUseFulfillmentTaskNo`、`orderNo`、`channelOrderNo`、`channelPaymentNo`、`transferOrderNo`、`rejectedTransferOrderNo`、`uploadedProofUrl`、`updatedOrderNo` 等联调证据。
- Docker/base image 结论：
  - 本节点未新增 Docker 构建路径；根测试继续覆盖 backend base image guard，确认 compose 不再默认依赖 public `node:24-alpine` 拉取，Dockerfile 默认使用本地 backend base image alias。
- 结论：
  - PC 管理端租车须知配置页现在不会再把异常规则区块、异常步骤项、空白段落或未裁剪字段写入编辑态；区块、步骤和段落列表拥有稳定 row key 与标题兜底，继续对齐小程序 P1 租车须知真实契约。

## 2026-05-03 Mobile-admin Task Identity Display Guards

- 本轮继续收口 P1 履约协同移动端任务中心展示防线，对应真实 `fetchOpsTasks()` / `updateFulfillmentTaskStatus()`。既有实现已能过滤非对象任务并归一化字段，但缺少稳定 `id` 的任务仍会写入页面状态，模板也直接以 `task.id` 作为 key；本轮不新增 backend 接口、不改变任务状态机，只补齐任务列表身份过滤与 row helper。
- 计划与测试规格已落地：
  - `E:\daodaorv\.omx\plans\prd-2026-05-03-mobile-task-identity-display-guards.md`
  - `E:\daodaorv\.omx\plans\test-spec-2026-05-03-mobile-task-identity-display-guards.md`
- 最小实现调整：
  - `E:\daodaorv\mobile-admin\utils\task-page-logic.mjs` 新增 `createTaskCardRow()` 与 `createTaskCardRows()`，任务卡片 row 统一输出真实 `task`、现有 `display` 和稳定 `rowKey`；缺少稳定 `id` 的任务返回 `null`。`loadTasks()` 写入页面状态前改用 row helper 过滤无效任务，并让 `totalCount` 继续以有效任务数兜底。
  - `E:\daodaorv\mobile-admin\pages\tasks\index.vue` 新增 `taskRows` computed，任务列表渲染改用 `row.rowKey` 与 `row.display`，展开、推进、完成动作仍传入真实 normalized `row.task`。
  - `E:\daodaorv\mobile-admin\tests\unit\task-page-logic.test.mjs` 与 `E:\daodaorv\mobile-admin\tests\unit\task-page-flow.test.mjs` 增加缺失 id 过滤、row helper、状态写入与 totalCount 兜底回归测试。
- 已执行验证：
  - 红灯：`cd E:\daodaorv\mobile-admin && node --test tests/unit/task-page-logic.test.mjs tests/unit/task-page-flow.test.mjs` 曾按预期失败于缺少 `createTaskCardRow()` 导出，并显示旧实现会把 `id: ''` 的任务写入 `state.tasks`。
  - 绿灯：同一 targeted 命令通过，`42 tests passed`。
  - `cd E:\daodaorv\mobile-admin && npm test` 通过，包含 scaffold、`166 tests passed`、toolchain smoke、页面 smoke 与真实 API smoke；真实 smoke 输出包含 `pickupTaskNo`、`returnTaskNo`、`ownerCarVerifyTaskNo`、`ownerCarVerifiedStatus`、`finalOrderStatus`。
  - `cd E:\daodaorv && npm run lint` 通过。
  - `cd E:\daodaorv && npm run typecheck` 通过。
  - `cd E:\daodaorv && npm test` 通过，继续覆盖 workspace Docker base image guard、backend build/contracts、admin-console unit/E2E、mobile-admin scaffold/smoke/real-api-smoke、miniprogram UI/contract/smoke；真实 smoke 输出包含 `cityCount`、`storeCount`、`selfUseFulfillmentTaskNo`、`orderNo`、`channelOrderNo`、`channelPaymentNo`、`transferOrderNo`、`rejectedTransferOrderNo`、`uploadedProofUrl`、`updatedOrderNo` 等联调证据。
- Docker/base image 结论：
  - 本节点未新增 Docker 构建路径；根测试继续覆盖 backend base image guard，确认 compose 不再默认依赖 public `node:24-alpine` 拉取，Dockerfile 默认使用本地 backend base image alias。
- 结论：
  - mobile-admin 任务中心现在不会再把缺少稳定任务 id 的脏 payload 写入可见任务列表，也不会继续使用不稳定 `task.id` 直接作为渲染 key；现场任务推进和完成入口仍沿用原有真实 task/action guard。

## 2026-05-04 Four-end User Training FAQ

- 本轮新增面向后期培训的四端集中 FAQ 文档，不改变 backend 接口、状态机、页面路由、权限模型或 seed 数据。
- 计划与测试规格已落地：
  - `E:\daodaorv\.omx\plans\prd-2026-05-04-four-end-training-faq.md`
  - `E:\daodaorv\.omx\plans\test-spec-2026-05-04-four-end-training-faq.md`
- 新增文档：
  - `E:\daodaorv\docs\四端用户培训FAQ.md`
- 文档覆盖范围：
  - 小程序端：登录、首页、租车、订单、支付、线下转账凭证、续租、事故/故障申报、联系人、钱包、优惠券、会员、帮助、评价、社区、推广、托管、众筹、营地、旅游、特惠租车等用户培训问题。
  - PC 管理端：工作台、城市/门店、订单列表/详情、支付审核、履约任务指派、提现审核、托管审核、车主自用审核、众筹项目审核、营地/旅游工作台、首页内容和租车须知配置等运营培训问题。
  - 移动管理端：登录、工作台、任务中心、取还车任务、自有车现场核验、我的、会话失效、无任务和环境问题等现场执行培训问题。
  - 后端/培训运维：`/api/v1`、`/api/admin/v1`、`/api/ops/v1` 前缀、ready 检查、Docker base image 约束、上传、金额单位、seed 凭据安全、合同测试和常见联调故障。
- 安全口径：
  - FAQ 明确培训账号由环境管理员发放，不写入 seed 明文密码，不鼓励把测试凭据放进页面源码、公开课件或生产配置。
- 验证结论：
  - 按测试规格完成文档存在性、章节关键词、接口前缀和 seed 明文密码检查。
  - `cd E:\daodaorv && npm run lint` 通过。
  - `cd E:\daodaorv && npm run typecheck` 通过。
  - `cd E:\daodaorv && npm test` 通过，继续覆盖 workspace Docker base image guard、backend build/contracts、admin-console unit/E2E、mobile-admin scaffold/smoke/real-api-smoke、miniprogram UI/contract/smoke；本轮真实 smoke 输出包含 `cityCount`、`storeCount`、`selfUseFulfillmentTaskNo`、`orderNo`、`transferOrderNo`、`uploadedProofUrl`、`updatedOrderNo` 等联调证据。

## 2026-05-04 Mobile-admin WeChat Render Array Guards

- 本轮继续收口移动管理端微信小程序运行态渲染崩溃，针对微信开发者工具/HBuilder X 中反复出现的 `[渲染层错误] object null is not iterable (cannot read property Symbol(Symbol.iterator))`。问题不在中文编码，也不在 `pages/login/index.vue` 模板损坏；实际风险点是多个页面把列表数据直接喂给 `v-for` / `wx:for`，此前虽已对后端任务数组做 guard，但卡片列表、状态 chip、托管范围说明、检查清单等“理论上应该总是数组”的来源仍可能在热更新、缓存或异常模块状态下退化为 `null`，从而触发微信渲染层 iterable 崩溃。
- 最小实现调整：
  - `E:\daodaorv\mobile-admin\utils\array-guard.mjs` 新增 `ensureArray()`，统一把非数组值收口为 `[]`，并打印带页面标签的 `console.warn`，便于后续线程根据标签快速回溯。
  - `E:\daodaorv\mobile-admin\pages\workbench\index.vue`：`cards`、`recentTaskList`、`recentTaskCards` 全部改为显式数组归一化。
  - `E:\daodaorv\mobile-admin\pages\tasks\index.vue`：`statusChips`、`taskList`、`taskRows` 全部改为显式数组归一化。
  - `E:\daodaorv\mobile-admin\pages\hosting\index.vue`：`scopeItems`、`checklistItems`、`viewChips`、`cards`、`visibleTasks`、`visibleTaskList`、`visibleTaskCards` 全部改为显式数组归一化。
  - `E:\daodaorv\mobile-admin\tests\unit\array-guard.test.mjs` 新增 null/plain-object 到空数组的回归测试；`package.json` 的 `test:unit` 已纳入该测试。
- 已执行验证：
  - `cd E:\daodaorv\mobile-admin && npm run lint` 通过。
  - `cd E:\daodaorv\mobile-admin && npm run test:unit` 通过，`169 tests passed`。
  - `cd E:\daodaorv\mobile-admin && npm run build` 通过。
- 结论：
  - mobile-admin 现已对所有主要页面的列表渲染输入做统一数组收口，不再只依赖“接口正常返回数组”这一单点假设；后续若微信运行态再出现同类告警，可直接根据 `console.warn` 标签回溯到具体页面数据源。

## 2026-05-04 Miniprogram Runtime Hygiene, Upload Auth, and Map Config Guards

- 本轮按 P0/P1/P2 优先级收口小程序真实体验与请求边界风险，不新增 backend 接口、不改变既有订单/社区/会员/支付状态机，重点修复用户可见乱码、H5 表单控件样式风险、残留 mock/占位、上传鉴权和地图 key 硬编码。
- 计划与测试规格已落地：
  - `E:\daodaorv\.omx\plans\prd-2026-05-04-miniprogram-runtime-hygiene.md`
  - `E:\daodaorv\.omx\plans\test-spec-2026-05-04-miniprogram-runtime-hygiene.md`
- 最小实现调整：
  - `E:\daodaorv\miniprogram\tests\unit\source-hygiene.test.ts` 新增源码卫生测试，锁定乱码片段、H5 `box-sizing` 风险、残留 mock、上传封装和地图 key 配置。
  - `E:\daodaorv\miniprogram\tests\unit\request-data.test.ts` 补嵌套 `undefined` 清洗回归；`E:\daodaorv\miniprogram\utils\request-data.ts` 改为递归清洗对象和数组，继续保留 `null`。
  - `E:\daodaorv\miniprogram\pages\index\index.vue`、`E:\daodaorv\miniprogram\pages\community-sub\publish.vue`、`E:\daodaorv\miniprogram\pages\community-sub\detail.vue`、`E:\daodaorv\miniprogram\pages\community-sub\user.vue` 修复用户可见中文乱码。
  - `E:\daodaorv\miniprogram\pages\community-sub\publish.vue` 删除页面内静态关联产品候选和 `getMockProducts()`；后续如要恢复关联产品，应由真实产品页带入或新增后端契约，不再本地伪造。
  - `E:\daodaorv\miniprogram\pages\order\list.vue` 补真实分页加载更多，传 `page/limit` 并按后端 `pagination` 更新 `hasMore`。
  - `E:\daodaorv\miniprogram\pages\business\membership\purchase.vue` 删除未调用的 mock 微信/支付宝支付参数函数和模拟支付成功函数。
  - `E:\daodaorv\miniprogram\api\upload.ts` 导出统一 `uploadAsset()`；`E:\daodaorv\miniprogram\api\rating.ts` 与 `E:\daodaorv\miniprogram\pages\order\transfer-pay.vue` 复用该封装，上传继续使用 `API_BASE_URL` 并携带 `Authorization: Bearer <token>`。
  - `E:\daodaorv\miniprogram\config\map.ts` 新增地图配置与 `reverseGeocodeLocation()`；`E:\daodaorv\miniprogram\pages\order\report.vue` 不再写死腾讯地图 WebService key，优先支持 `VITE_MAP_REVERSE_GEOCODE_PROXY_URL` 后端代理，未配置时回落到统一地图 key。
  - `E:\daodaorv\miniprogram\.env.example` 补 `VITE_TENCENT_MAP_H5_KEY`、`VITE_TENCENT_MAP_WEBSERVICE_KEY`、`VITE_MAP_REVERSE_GEOCODE_PROXY_URL` 示例。
  - `E:\daodaorv\miniprogram\pages\community-sub\publish.vue`、`E:\daodaorv\miniprogram\pages\hosting-sub\crowdfunding\participate.vue`、`E:\daodaorv\miniprogram\pages\hosting-sub\crowdfunding\create.vue`、`E:\daodaorv\miniprogram\pages\business\tour\booking.vue`、`E:\daodaorv\miniprogram\pages\hosting-sub\old-car\index.vue` 移除真实 input/textarea 选择器上的 `box-sizing: border-box`。
- 已执行验证：
  - 红灯：`cd E:\daodaorv\miniprogram && node --no-warnings --experimental-strip-types --test tests/unit/source-hygiene.test.ts tests/unit/request-data.test.ts` 曾按预期失败于嵌套 `undefined` 未清洗、乱码片段、`box-sizing`、`getMockProducts`、`Mock load more`、mock 支付参数、上传相对 URL/缺统一封装、地图 key 硬编码。
  - 绿灯：同一 targeted 命令通过，`10 tests passed`。
  - `cd E:\daodaorv\miniprogram && npm run test:ui` 通过，`60 tests passed`。
  - `cd E:\daodaorv\miniprogram && npm test` 通过，包含 `60` 个 UI/unit 测试和 P0/P1/P2 小程序 contract 测试。
  - `cd E:\daodaorv && npm run lint` 通过。
  - `cd E:\daodaorv && npm run typecheck` 通过。
  - `cd E:\daodaorv && npm test` 通过，继续覆盖 workspace Docker base image guard、backend build/contracts、admin-console unit/E2E、mobile-admin scaffold/smoke/real-api-smoke、miniprogram UI/contract/smoke；本轮真实 smoke 输出包含 `cityCount`、`storeCount`、`selfUseFulfillmentTaskNo`、`orderNo`、`channelOrderNo`、`channelPaymentNo`、`transferOrderNo`、`rejectedTransferOrderNo`、`uploadedProofUrl`、`updatedOrderNo` 等联调证据。
- Docker/base image 结论：
  - 本节点未改 Docker 构建路径；根测试继续覆盖 backend base image guard，确认 compose 不再默认依赖 public `node:24-alpine` 拉取，Dockerfile 默认使用本地 backend base image alias。
- 剩余风险：
  - `VITE_MAP_REVERSE_GEOCODE_PROXY_URL` 当前只是可选配置入口；生产若需要隐藏腾讯 WebService key，应由 backend 增加真实逆地理编码代理并在环境中启用。
  - 评价图片上传已统一 base URL 与鉴权封装，但后端当前主契约仍是通用上传和社区上传；若评价图片入口进入主链路，需要补后端 `/v1/ratings/upload-image` contract 或改为明确复用通用上传路径。

## 2026-05-05 Admin Coupon Template & Stock Management

- 本轮继续补齐 PC 管理端 P2 营销治理缺口，新增优惠券中心最小闭环：可查看优惠券模板、库存、有效期、标签和启停状态，并执行启用/停用操作。后端新增 `/api/admin/v1/coupons` 列表、详情和状态更新接口，前端同步挂载路由、菜单和页面。
- 计划与测试规格已落地：
  - `E:\daodaorv\.omx\plans\prd-2026-05-04-admin-management-gap-closure.md`
  - `E:\daodaorv\.omx\plans\test-spec-2026-05-04-admin-management-gap-closure.md`
- 最小实现调整：
  - `E:\daodaorv\backend\src\routes\admin-coupons.ts` 新增优惠券管理路由，支持列表、详情与状态更新。
  - `E:\daodaorv\backend\src\app.ts` 注册 admin coupons route。
  - `E:\daodaorv\backend\tests\admin-coupons.contract.test.ts` 覆盖优惠券列表、详情与状态切换契约。
  - `E:\daodaorv\admin-console\src\api\coupons.ts`、`src\modules\coupons\coupons-page-logic.ts`、`src\modules\coupons\pages\AdminCouponsPage.vue` 新增后台 API、页面逻辑与 UI。
  - `E:\daodaorv\admin-console\src\router\routes.ts`、`src\layouts\AppShell.vue`、`tests\router.spec.ts` 接入新路由与菜单。
  - `E:\daodaorv\admin-console\src\api\types.ts`、`tests\admin-coupons.api.spec.ts`、`tests\admin-coupons-page-flow.spec.ts` 补齐类型与前端回归测试。
- 已执行验证：
  - `cd E:\daodaorv\backend && npm test -- tests/admin-coupons.contract.test.ts` 通过。
  - `cd E:\daodaorv\backend && npm test` 通过，`30 test files / 88 tests passed`。
  - `cd E:\daodaorv\admin-console && npm test -- tests/admin-coupons.api.spec.ts tests/admin-coupons-page-flow.spec.ts tests/router.spec.ts` 通过。
  - `cd E:\daodaorv\admin-console && npm test` 通过，`44 test files / 278 tests passed`。
  - `cd E:\daodaorv && npm run lint` 通过。
  - `cd E:\daodaorv && npm run typecheck` 通过。
  - `cd E:\daodaorv && npm test` 通过，继续覆盖 workspace Docker base image guard、backend build/contracts、admin-console unit/E2E、mobile-admin scaffold/smoke/real-api-smoke、miniprogram UI/contract/smoke；本轮真实 smoke 输出继续包含 `cityCount`、`storeCount`、`selfUseFulfillmentTaskNo`、`orderNo`、`channelOrderNo`、`channelPaymentNo`、`transferOrderNo`、`rejectedTransferOrderNo`、`uploadedProofUrl`、`updatedOrderNo` 等联调证据。
- 结论：
  - PC 管理端现在多了一个可操作的优惠券模板中心，不再只停留在用户/车辆/售后/财务四个核心闭环；后续可继续向优惠券编辑、库存治理、会员与营销规则管理扩展。

## 2026-05-05 Admin Store Configuration Minimum Loop

- 本轮继续补齐 PC 管理端 P1 城市门店中心缺口，把 `/stores` 从用户侧只读门店查询升级为 PC 管理端门店配置最小闭环：支持按城市/关键字查询门店、查看运营摘要、打开门店配置详情，并维护联系电话、营业时间、开业日期、说明、设施和服务范围。小程序侧城市/门店公开查询仍保持 `/api/v1/stores*`，PC 管理配置新增在 `/api/admin/v1/stores*`。
- 最小实现调整：
  - `E:\daodaorv\backend\src\routes\admin-stores.ts` 新增 PC admin 门店路由：`GET /api/admin/v1/stores`、`GET /api/admin/v1/stores/:id`、`PATCH /api/admin/v1/stores/:id`，返回城市、基础资料、服务设施和运营摘要计数。
  - `E:\daodaorv\backend\src\app.ts` 注册 admin stores route。
  - `E:\daodaorv\backend\tests\admin-stores.contract.test.ts` 覆盖门店列表、详情与配置更新契约，并修正测试夹具，避免污染特惠套餐依赖的种子门店名。
  - `E:\daodaorv\admin-console\src\api\store.ts` 增加 `fetchAdminStores`、`fetchAdminStoreDetail`、`updateAdminStoreProfile`，同时保留小程序/用户侧 `fetchCities`、`fetchStores`。
  - `E:\daodaorv\admin-console\src\api\types.ts` 增加 `AdminStoreRecord`、`AdminStoreSummary`、`AdminStoreListPayload`、`UpdateAdminStoreProfileParams` 等门店管理类型。
  - `E:\daodaorv\admin-console\src\modules\stores\store-list-page-logic.ts` 增加 admin 门店 payload/pagination 归一、表格展示、编辑草稿和更新计划守卫。
  - `E:\daodaorv\admin-console\src\modules\stores\pages\StoreListPage.vue` 改接 `/admin/v1/stores`，新增关键字筛选、分页、运营摘要、配置抽屉与保存动作。
  - `E:\daodaorv\admin-console\tests\store.api.spec.ts`、`E:\daodaorv\admin-console\tests\store-list-page-flow.spec.ts` 扩展 admin 门店 API 与页面逻辑回归。
- 已执行验证：
  - `cd E:\daodaorv\backend && npm test -- tests/admin-stores.contract.test.ts` 通过，`2 tests passed`。
  - `cd E:\daodaorv\backend && npm test -- tests/special-offers.contract.test.ts` 通过，确认门店测试夹具不会污染特惠详情。
  - `cd E:\daodaorv\admin-console && npm test -- tests/store.api.spec.ts tests/store-list-page-flow.spec.ts` 通过，`16 tests passed`。
  - `cd E:\daodaorv\admin-console && npm run typecheck` 通过。
  - `cd E:\daodaorv\backend && npm run typecheck` 通过。
  - `cd E:\daodaorv\backend && npm test` 通过，`31 test files / 90 tests passed`。
  - `cd E:\daodaorv\admin-console && npm test` 通过，`44 test files / 284 tests passed`。
  - `cd E:\daodaorv && npm run lint` 通过。
  - `cd E:\daodaorv && npm run typecheck` 通过。
  - `cd E:\daodaorv && npm test` 通过，继续覆盖 workspace Docker base image guard、backend build/contracts、admin-console unit/E2E、mobile-admin scaffold/smoke/real-api-smoke、miniprogram UI/contract/smoke；本轮真实 smoke 输出包含 `cityCount`、`storeCount`、`selfUseFulfillmentTaskNo`、`orderNo`、`channelOrderNo`、`channelPaymentNo`、`transferOrderNo`、`rejectedTransferOrderNo`、`uploadedProofUrl`、`updatedOrderNo` 等联调证据。
- 结论：
  - PC 管理端现在已具备门店配置最小运营闭环，不再只复用小程序公开查询接口。后续仍需继续扩展城市/门店 CRUD、坐标维护、服务费模板、异地还车规则、通知接收人、默认指派人员和门店数据权限。

## 2026-05-05 Admin Campsite Resource Configuration

- 本轮继续补齐 PC 管理端 P1 商品/资源配置缺口。原 PC 端只有 `/campsite/bookings` 营地预订监控台，缺少营地、设施、须知、取消规则和营位库存/价格维护。本轮新增“营地资源”最小配置闭环，保持小程序公开营地查询和预订仍走 `/api/v1/campsites*`，PC 管理配置动作走 `/api/admin/v1/campsites*`。
- 最小实现调整：
  - `E:\daodaorv\backend\src\routes\campsites.ts` 扩展 admin campsites route：`GET /api/admin/v1/campsites?status&keyword`、`GET /api/admin/v1/campsites/:id`、`PATCH /api/admin/v1/campsites/:id`、`PATCH /api/admin/v1/campsites/site-types/:siteTypeId`。
  - `E:\daodaorv\backend\src\services\campsite-service.ts` 新增 admin detail payload，返回封面、图片、标签、特色、设施、入住须知、取消规则、营位类型、上下架状态和库存/价格。
  - `E:\daodaorv\backend\tests\admin-campsites.contract.test.ts` 覆盖营地资源列表、详情、营地配置更新、营位价格/库存/状态更新，并在测试前后复位种子营地和营位。
  - `E:\daodaorv\admin-console\src\api\campsite.ts` 新增 `fetchAdminCampsiteDetail`、`updateAdminCampsiteProfile`、`updateAdminCampsiteSiteType`，同时保留原预订监控 API。
  - `E:\daodaorv\admin-console\src\api\types.ts` 增加 `AdminCampsiteDetailPayload`、`AdminCampsiteSiteTypeRecord`、设施、取消规则和更新参数类型。
  - `E:\daodaorv\admin-console\src\modules\campsite\campsite-resources-page-logic.ts` 新增营地资源 payload 归一、编辑表单、营地/营位更新计划守卫。
  - `E:\daodaorv\admin-console\src\modules\campsite\pages\CampsiteResourcesPage.vue` 新增营地资源配置页面，支持状态/关键字筛选、营地配置抽屉、营位价格/库存/上下架编辑。
  - `E:\daodaorv\admin-console\src\router\routes.ts`、`E:\daodaorv\admin-console\src\layouts\AppShell.vue`、`tests\router.spec.ts`、`tests\app-shell-navigation.spec.ts` 接入 `/campsite/resources` 路由和菜单。
  - `E:\daodaorv\admin-console\tests\campsite.api.spec.ts`、`tests\campsite-resources-page-flow.spec.ts` 扩展 API 与页面逻辑回归。
- 已执行验证：
  - `cd E:\daodaorv\backend && npm run typecheck` 通过。
  - `cd E:\daodaorv\backend && npm test -- tests/admin-campsites.contract.test.ts` 通过，`3 tests passed`。
  - `cd E:\daodaorv\admin-console && npm test -- tests/campsite.api.spec.ts tests/campsite-resources-page-flow.spec.ts tests/router.spec.ts tests/app-shell-navigation.spec.ts` 通过，`24 tests passed`。
  - `cd E:\daodaorv\admin-console && npm run typecheck` 通过。
  - `cd E:\daodaorv\backend && npm test` 通过，`32 test files / 93 tests passed`。
  - `cd E:\daodaorv\admin-console && npm test` 通过，`45 test files / 294 tests passed`。
  - `cd E:\daodaorv && npm run lint` 通过。
  - `cd E:\daodaorv && npm run typecheck` 通过。
  - `cd E:\daodaorv && npm test` 通过，继续覆盖 workspace Docker base image guard、backend build/contracts、admin-console unit/E2E、mobile-admin scaffold/smoke/real-api-smoke、miniprogram UI/contract/smoke；本轮真实 smoke 输出包含 `cityCount`、`storeCount`、`selfUseFulfillmentTaskNo`、`orderNo`、`channelOrderNo`、`channelPaymentNo`、`transferOrderNo`、`rejectedTransferOrderNo`、`uploadedProofUrl`、`updatedOrderNo` 等联调证据。
- 结论：
  - PC 管理端现在已具备营地资源最小配置闭环，不再只是营地预订监控。后续仍需扩展营地新增/删除、营地图片上传、日历价、库存日历、退款审核和更完整的资源审计。

## 2026-05-05 Admin Tour Resource Configuration

- 本轮继续补齐 PC 管理端 P1 商品/资源配置缺口。原 PC 端只有 `/tour/bookings` 旅游订单监控台，缺少旅游路线、价格、人数规则、公告须知、取消规则和团期容量/状态配置。本轮新增“旅游资源”最小配置闭环，保持小程序旅游列表、详情、批次、下单和支付继续走 `/api/v1/tours*`，PC 管理配置动作走 `/api/admin/v1/tours*`。
- 计划与测试规格已落地：
  - `E:\daodaorv\.omx\plans\prd-2026-05-05-admin-tour-resource-config.md`
  - `E:\daodaorv\.omx\plans\test-spec-2026-05-05-admin-tour-resource-config.md`
- 最小实现调整：
  - `E:\daodaorv\backend\src\routes\tours.ts` 扩展 admin tours route：`GET /api/admin/v1/tours?status&keyword`、`GET /api/admin/v1/tours/:id`、`PATCH /api/admin/v1/tours/:id`、`PATCH /api/admin/v1/tours/batches/:batchId`。
  - `E:\daodaorv\backend\src\services\tour-service.ts` 新增 admin detail payload，返回封面、图片、标签、价格、人数、公告、费用说明、预订须知、取消规则、团期、上下架状态和订单摘要。
  - `E:\daodaorv\backend\tests\admin-tours.contract.test.ts` 覆盖旅游资源列表、详情、路线配置更新、团期状态/容量更新，以及团期最大人数不能低于当前报名人数的 guard。
  - `E:\daodaorv\admin-console\src\api\tour.ts` 新增 `fetchAdminTourDetail`、`updateAdminTourProfile`、`updateAdminTourBatch`，同时保留原旅游订单监控 API。
  - `E:\daodaorv\admin-console\src\api\types.ts` 增加 `AdminTourDetailPayload`、`AdminTourBatchRecord`、取消规则和更新参数类型，并扩展 `AdminTourRecord` 的状态、人数和价格字段。
  - `E:\daodaorv\admin-console\src\modules\tour\tour-resources-page-logic.ts` 新增旅游资源 payload 归一、编辑表单、路线/团期更新计划守卫。
  - `E:\daodaorv\admin-console\src\modules\tour\pages\TourResourcesPage.vue` 新增旅游资源配置页面，支持状态/关键字筛选、路线配置抽屉、团期出发日/最大人数/状态编辑。
  - `E:\daodaorv\admin-console\src\router\routes.ts`、`E:\daodaorv\admin-console\src\layouts\AppShell.vue`、`tests\router.spec.ts`、`tests\app-shell-navigation.spec.ts` 接入 `/tour/resources` 路由和菜单。
  - `E:\daodaorv\admin-console\tests\tour.api.spec.ts`、`tests\tour-resources-page-flow.spec.ts`、`tests\tour-bookings-page-flow.spec.ts` 扩展 API 与页面逻辑回归，确保新增路线字段不会破坏订单监控页。
- 已执行验证：
  - `cd E:\daodaorv && npm --prefix backend run typecheck` 通过。
  - `cd E:\daodaorv && npm --prefix backend test -- tests/admin-tours.contract.test.ts` 通过，`3 tests passed`。
  - `cd E:\daodaorv && npm --prefix admin-console run typecheck` 通过。
  - `cd E:\daodaorv && npm --prefix admin-console test -- tests/tour.api.spec.ts tests/tour-resources-page-flow.spec.ts tests/router.spec.ts tests/app-shell-navigation.spec.ts` 通过，`26 tests passed`。
  - `cd E:\daodaorv && npm --prefix backend test` 通过，`33 test files / 96 tests passed`。
  - `cd E:\daodaorv && npm --prefix admin-console test` 通过，`46 test files / 304 tests passed`。
  - `cd E:\daodaorv && npm run lint` 通过。
  - `cd E:\daodaorv && npm run typecheck` 通过。
  - `cd E:\daodaorv && npm test` 通过，继续覆盖 workspace Docker base image guard、backend build/contracts、admin-console unit/E2E、mobile-admin scaffold/smoke/real-api-smoke、miniprogram UI/contract/smoke；本轮真实 smoke 输出包含 `tourId`、`tourBatchId`、`tourBookingNo`、`tourPaymentNo`、`tourPaymentStatus`、`tourCancelledStatus`、`selfUseFulfillmentTaskNo`、`channelPaymentNo`、`transferOrderNo`、`uploadedProofUrl`、`updatedOrderNo` 等联调证据。
- 结论：
  - PC 管理端现在已具备旅游路线与团期最小配置闭环，不再只是旅游订单监控。后续仍需扩展路线/团期新增删除、图片上传、日历价、退款审核、改期和更完整的配置审计。

## 2026-05-05 Admin Community Moderation

- 本轮继续补齐 PC 管理端 P1/P2 内容治理缺口。小程序社区已支持发帖、详情、点赞、收藏、评论和关注，但 PC 端此前没有帖子审核、驳回、下架和精选治理入口。本轮新增“社区内容审核”最小闭环，保持小程序社区浏览与互动继续走 `/api/v1/community*`，PC 管理审核动作新增在 `/api/admin/v1/community*`。
- 计划与测试规格已落地：
  - `E:\daodaorv\.omx\plans\prd-2026-05-05-admin-community-moderation.md`
  - `E:\daodaorv\.omx\plans\test-spec-2026-05-05-admin-community-moderation.md`
- 最小实现调整：
  - `E:\daodaorv\backend\src\routes\admin-community.ts` 新增 PC admin 社区审核路由：`GET /api/admin/v1/community/posts?status&type&keyword&page&pageSize`、`GET /api/admin/v1/community/posts/:id`、`PATCH /api/admin/v1/community/posts/:id/review`。
  - `E:\daodaorv\backend\src\app.ts` 注册 admin community route。
  - `E:\daodaorv\backend\tests\admin-community.contract.test.ts` 覆盖社区帖子列表、详情、通过/驳回审核和精选开关契约。
  - `E:\daodaorv\admin-console\src\api\community.ts` 新增社区审核 API client。
  - `E:\daodaorv\admin-console\src\api\types.ts` 增加 `AdminCommunityPostRecord`、`AdminCommunityPostDetailPayload`、`ReviewAdminCommunityPostParams` 等社区审核类型。
  - `E:\daodaorv\admin-console\src\modules\community\community-posts-page-logic.ts` 新增帖子列表 payload 归一、详情草稿、审核计划和状态展示 helper。
  - `E:\daodaorv\admin-console\src\modules\community\pages\CommunityPostsPage.vue` 新增社区帖子审核页面，支持状态/类型/关键字筛选、详情抽屉、通过、驳回、下架和精选切换。
  - `E:\daodaorv\admin-console\src\router\routes.ts`、`E:\daodaorv\admin-console\src\layouts\AppShell.vue`、`tests\router.spec.ts`、`tests\app-shell-navigation.spec.ts` 接入 `/community/posts` 路由和菜单。
  - `E:\daodaorv\admin-console\tests\community.api.spec.ts`、`tests\community-posts-page-flow.spec.ts` 覆盖 API 请求路径、参数守卫和页面主流程。
- 已执行验证：
  - `cd E:\daodaorv && npm --prefix backend run typecheck` 通过。
  - `cd E:\daodaorv && npm --prefix backend test -- tests/admin-community.contract.test.ts` 通过，`4 tests passed`。
  - `cd E:\daodaorv && npm --prefix admin-console run typecheck` 通过。
  - `cd E:\daodaorv && npm --prefix admin-console test -- tests/community.api.spec.ts tests/community-posts-page-flow.spec.ts tests/router.spec.ts tests/app-shell-navigation.spec.ts` 通过，`24 tests passed`。
  - `cd E:\daodaorv && npm --prefix backend test` 通过，`34 test files / 100 tests passed`。
  - `cd E:\daodaorv && npm --prefix admin-console test` 通过，`48 test files / 313 tests passed`。
- 边界说明：
  - 本轮不做评论删除、举报处置和敏感词/AI 审核辅助，因为当前数据模型缺少评论审核状态与举报处理模型；直接硬删评论会削弱治理审计。后续应单独补 `admin-community-comment-report-moderation` 节点，先补 schema、审计字段和处理记录，再接 PC 页面。
- 结论：
  - PC 管理端现在已具备社区帖子审核最小治理闭环，不再只依赖小程序端自由发布与用户互动。后续仍需扩展评论审核、举报处理、话题/标签/推荐位、内容奖励规则和完整内容审计。

## 2026-05-05 Admin Help Article Management

- 本轮继续补齐 PC 管理端 P2 通知与帮助中心缺口。小程序端已通过 `miniprogram/api/help.ts` 使用帮助分类、文章列表、详情、热门文章、搜索和“有帮助”反馈，但后端此前由静态数组提供帮助内容，PC 端也没有帮助/协议文章维护入口。本轮新增“帮助文章管理”最小闭环，把帮助分类与文章提升为 Prisma 持久化数据，并保持小程序读取契约继续走 `/api/v1/help*`，PC 管理动作新增在 `/api/admin/v1/help*`。
- 计划与测试规格已落地：
  - `E:\daodaorv\.omx\plans\prd-2026-05-05-admin-help-article-management.md`
  - `E:\daodaorv\.omx\plans\test-spec-2026-05-05-admin-help-article-management.md`
- 最小实现调整：
  - `E:\daodaorv\backend\prisma\schema.prisma` 新增 `HelpCategory`、`HelpArticle` 模型。
  - `E:\daodaorv\backend\prisma\migrations\20260505090000_admin_help_article_management\migration.sql` 新增帮助分类/文章表、索引和外键。
  - `E:\daodaorv\backend\prisma\seed.ts` 新增帮助分类、常见问题、用户协议、隐私政策种子内容。
  - `E:\daodaorv\backend\src\routes\v1\help.ts` 改为读取 Prisma 数据，继续支持分类、文章列表、详情、热门、搜索和 helpful 反馈，并在空库时补基础帮助内容。
  - `E:\daodaorv\backend\src\routes\admin-help.ts` 新增 PC admin 帮助中心路由：`GET /api/admin/v1/help/categories`、`PATCH /api/admin/v1/help/categories/:id`、`GET /api/admin/v1/help/articles`、`GET /api/admin/v1/help/articles/:id`、`PATCH /api/admin/v1/help/articles/:id`。
  - `E:\daodaorv\backend\src\app.ts` 注册 admin help route。
  - `E:\daodaorv\backend\tests\admin-help.contract.test.ts` 覆盖 admin 权限、分类/文章列表详情、文章发布/隐藏、分类启停和小程序 v1 同步读取。
  - `E:\daodaorv\admin-console\src\api\help.ts` 新增 PC 帮助中心 API client；`E:\daodaorv\admin-console\src\api\types.ts` 增加帮助分类/文章类型。
  - `E:\daodaorv\admin-console\src\modules\content\help-articles-page-logic.ts` 新增帮助文章 payload 归一、编辑草稿和更新计划守卫。
  - `E:\daodaorv\admin-console\src\modules\content\pages\HelpArticlesPage.vue` 新增帮助文章管理页面，支持分类/状态/关键字筛选、文章编辑、发布/隐藏、热门开关、分类启停和排序维护。
  - `E:\daodaorv\admin-console\src\router\routes.ts`、`E:\daodaorv\admin-console\src\layouts\AppShell.vue`、`tests\router.spec.ts`、`tests\app-shell-navigation.spec.ts` 接入 `/content/help` 路由和菜单。
  - `E:\daodaorv\admin-console\tests\help.api.spec.ts`、`tests\help-articles-page-flow.spec.ts` 覆盖 API 参数清洗、更新 body、页面 payload 归一和更新计划守卫。
- 已执行验证：
  - `cd E:\daodaorv && npm --prefix backend run prisma:generate` 通过。
  - `cd E:\daodaorv && npm --prefix backend run prisma:deploy` 通过，应用 `20260505090000_admin_help_article_management`。
  - `cd E:\daodaorv && npm --prefix backend run prisma:seed` 通过。
  - `cd E:\daodaorv && npm --prefix backend run typecheck` 通过。
  - `cd E:\daodaorv && npm --prefix backend test -- tests/admin-help.contract.test.ts tests/membership-help.contract.test.ts` 通过，`2 test files / 7 tests passed`。
  - `cd E:\daodaorv && npm --prefix admin-console run typecheck` 通过。
  - `cd E:\daodaorv && npm --prefix admin-console test -- tests/help.api.spec.ts tests/help-articles-page-flow.spec.ts tests/router.spec.ts tests/app-shell-navigation.spec.ts` 通过，`4 test files / 28 tests passed`。
  - `cd E:\daodaorv && npm --prefix backend test` 通过，`35 test files / 104 tests passed`。
  - `cd E:\daodaorv && npm --prefix admin-console test` 通过，`50 test files / 324 tests passed`。
- 边界说明：
  - 本轮不做富文本编辑器、文章新增/删除、协议签署记录、通知模板或服务通知触发规则；当前先把小程序已使用的帮助/协议内容从静态数组升级为可运营维护的持久化配置。
- 结论：
  - PC 管理端现在已具备帮助分类与帮助文章最小管理闭环，小程序帮助中心、协议文章和热门问题不再依赖代码内静态数组。后续仍需扩展文章新增/删除、协议版本签署记录、通知模板、发送日志和用户反馈工单。

## 2026-05-05 Admin Special Offer Product Configuration

- 本轮继续补齐 PC 管理端 P1 商品/资源配置缺口。小程序端已有特惠租车列表、详情、日期可订、试算和下单链路，过去特惠套餐只由后端静态 catalog 支撑，PC 管理端没有套餐、价格、库存、可售日期、门店、车辆、上下架和退款规则维护入口。本轮把特惠套餐提升为 Prisma 持久化配置，并保持小程序端继续走 `/api/v1/special-offers*`，PC 管理端配置动作新增在 `/api/admin/v1/special-offers*`。
- 计划与测试规格已落地：
  - `E:\daodaorv\.omx\plans\prd-2026-05-05-admin-special-offer-product-config.md`
  - `E:\daodaorv\.omx\plans\test-spec-2026-05-05-admin-special-offer-product-config.md`
- 最小实现调整：
  - `E:\daodaorv\backend\prisma\schema.prisma` 新增 `SpecialOfferProduct` 模型，并在 `Vehicle`、`Store` 上补齐 Prisma 反向关系。
  - `E:\daodaorv\backend\prisma\migrations\20260505130000_admin_special_offer_product_config\migration.sql` 新增特惠套餐表、索引和车辆/门店外键。
  - `E:\daodaorv\backend\prisma\seed.ts` 新增 `seedSpecialOffers()`，将 `offer_hz_qdh_3d`、`offer_sh_hz_4d` 作为可编辑种子套餐写入数据库。
  - `E:\daodaorv\backend\src\services\special-offer-service.ts` 改为数据库驱动，统一公共列表/详情/可订名额、订单备注标记、管理端 payload 与金额元/分转换。
  - `E:\daodaorv\backend\src\routes\v1\special-offers.ts` 继续保留小程序端 `/api/v1/special-offers*` 契约，但数据源改为 `SpecialOfferProduct`。
  - `E:\daodaorv\backend\src\routes\admin-special-offers.ts` 新增 PC admin 列表、详情、配置更新接口，支持状态/关键词筛选、车辆/门店引用校验、上下架、价格、库存、可售日期、套餐包含、预订须知和退款规则维护。
  - `E:\daodaorv\backend\src\app.ts` 注册 admin special-offers route。
  - `E:\daodaorv\backend\tests\admin-special-offers.contract.test.ts` 覆盖 admin 权限、列表/详情、配置更新、上下架后小程序端公开详情不可见。
  - `E:\daodaorv\admin-console\src\api\special-offers.ts` 新增 PC 特惠套餐 API client，并清洗 query、路径参数与 PATCH body。
  - `E:\daodaorv\admin-console\src\api\types.ts` 增加特惠套餐管理类型。
  - `E:\daodaorv\admin-console\src\modules\special-offers\special-offer-page-logic.ts` 新增列表 payload 归一、编辑草稿、文本行转结构化配置和更新计划守卫。
  - `E:\daodaorv\admin-console\src\modules\special-offers\pages\AdminSpecialOffersPage.vue` 新增特惠套餐配置页，支持关键词/状态筛选、详情抽屉、编辑抽屉、车辆/门店选择、价格/库存/日期/规则配置与上下架。
  - `E:\daodaorv\admin-console\src\router\routes.ts`、`E:\daodaorv\admin-console\src\layouts\AppShell.vue`、`tests\router.spec.ts`、`tests\app-shell-navigation.spec.ts` 接入 `/special-offers` 路由和菜单。
  - `E:\daodaorv\admin-console\tests\special-offers.api.spec.ts`、`E:\daodaorv\admin-console\tests\special-offers-page-flow.spec.ts` 覆盖 API 请求拼装、payload 清洗、页面归一化和编辑计划。
- 四端边界：
  - 小程序端继续使用既有 `miniprogram/api/special-offer.ts` 和 `/api/v1/special-offers*`，本轮不改页面路径，但现在消费数据库中的可运营配置。
  - PC 管理端新增配置入口 `/special-offers`。
  - backend 新增持久化表、admin 接口和公共接口数据源切换。
  - mobile-admin 不承接特惠套餐配置或审核职责，本轮无需新增移动管理端页面。
- 已执行验证：
  - `cd E:\daodaorv\backend && npm run prisma:generate` 通过。
  - `cd E:\daodaorv\backend && npm run prisma:deploy` 通过，应用 `20260505130000_admin_special_offer_product_config`。
  - `cd E:\daodaorv\backend && npm run prisma:seed` 通过。
  - `cd E:\daodaorv\backend && npm run typecheck` 通过。
  - `cd E:\daodaorv\backend && npm test -- tests/special-offers.contract.test.ts tests/admin-special-offers.contract.test.ts` 通过，`2 test files / 6 tests passed`。
  - `cd E:\daodaorv\admin-console && npm run typecheck` 通过。
  - `cd E:\daodaorv\admin-console && npm test -- tests/special-offers.api.spec.ts tests/special-offers-page-flow.spec.ts` 通过，`2 test files / 6 tests passed`。
  - `cd E:\daodaorv && npm run lint` 通过。
  - `cd E:\daodaorv && npm run typecheck` 通过。
  - `cd E:\daodaorv && npm test` 通过，继续覆盖 workspace Docker base image guard、backend build/contracts、admin-console unit/E2E、mobile-admin scaffold/smoke/real-api-smoke、miniprogram UI/contract/smoke。
- 结论：
  - PC 管理端现在已具备特惠套餐最小配置闭环，不再依赖后端静态 catalog 或小程序端硬编码套餐。后续仍需扩展新增/删除套餐、图片上传、日历价、库存日历、订单侧特惠类型显式统计、配置审计和更完整的优惠券/退款联动。

## 2026-05-05 Admin Finance Payment Refund Ledger

- 本轮继续补齐 PC 管理端 P1 财务基础补口。小程序端已经通过 `/api/v1/payments*`、`/api/v1/users/wallet`、`/api/v1/wallet/transactions`、`/api/v1/wallet/withdraw`、`/api/v1/wallet/recharge` 承接用户支付与钱包流水；PC 管理端此前只有支付单/钱包流水只读列表和独立的线下转账审核、提现审核，没有支付详情追溯、退款单、退款入账和对账导出。现在新增 `PaymentRefund` 持久化退款单，并把 PC 财务动作继续收口到 `/api/admin/v1/finance/*`。
- 计划与测试规格已落地：
  - `E:\daodaorv\.omx\plans\prd-2026-05-05-admin-finance-payment-refund-ledger.md`
  - `E:\daodaorv\.omx\plans\test-spec-2026-05-05-admin-finance-payment-refund-ledger.md`
- 最小实现调整：
  - `E:\daodaorv\backend\prisma\schema.prisma` 新增 `PaymentRefund` 模型，并补齐 `Account`、`Order`、`Payment`、`WalletTransaction` 关系。
  - `E:\daodaorv\backend\prisma\migrations\20260505150000_admin_finance_payment_refund_ledger\migration.sql` 新增退款单表、索引与外键。
  - `E:\daodaorv\backend\src\services\wallet-service.ts` 新增 `applyWalletPaymentRefund()`，退款审核通过后写入用户钱包 `INCOME / REFUND / payment_refund` 流水。
  - `E:\daodaorv\backend\src\routes\admin-finance.ts` 扩展 `GET /api/admin/v1/finance/payments/:idOrNo`、`GET /api/admin/v1/finance/refunds`、`POST /api/admin/v1/finance/refunds`、`PATCH /api/admin/v1/finance/refunds/:id/review`、`GET /api/admin/v1/finance/reconciliation/export`。
  - `E:\daodaorv\backend\tests\admin-finance.contract.test.ts` 覆盖支付详情、退款创建、退款审核、超额退款 guard、对账导出，以及退款后小程序既有钱包流水接口可见的联动证据。
  - `E:\daodaorv\admin-console\src\api\finance.ts`、`E:\daodaorv\admin-console\src\api\types.ts` 扩展财务详情、退款与对账导出 API client。
  - `E:\daodaorv\admin-console\src\modules\finance\finance-page-logic.ts` 新增支付详情、退款列表、退款创建/审核计划和对账导出 payload 归一化。
  - `E:\daodaorv\admin-console\src\modules\finance\pages\AdminFinancePage.vue` 从只读支付/流水表扩展为支付单、退款单、钱包流水、对账导出四个操作面，支持支付详情、发起退款、审核退款与生成 CSV 文本。
  - `E:\daodaorv\admin-console\tests\admin-finance.api.spec.ts`、`E:\daodaorv\admin-console\tests\admin-finance-page-flow.spec.ts` 覆盖 PC API 参数清洗、路径编码、退款请求体、审核请求体和页面逻辑 guard。
- 四端边界：
  - 小程序端继续使用既有 `/api/v1/payments*` 与 `/api/v1/wallet*`，本轮不改页面路径；退款通过现有钱包流水接口回流。
  - PC 管理端 `/finance` 承接支付追溯、退款创建/审核、钱包流水与对账导出。
  - mobile-admin 不新增财务审核或退款处理入口，继续只承接履约现场任务。
  - backend 新增持久化退款单、admin-only finance API 和钱包退款入账服务。
- 已执行验证：
  - 红灯：`cd E:\daodaorv\backend && npm test -- tests/admin-finance.contract.test.ts` 曾失败于新增详情/退款/导出接口 404。
  - 红灯：`cd E:\daodaorv\admin-console && npm test -- tests/admin-finance.api.spec.ts tests/admin-finance-page-flow.spec.ts` 曾失败于缺少新增 API/页面逻辑导出函数。
  - 绿灯：`cd E:\daodaorv\backend && npm run prisma:generate` 通过。
  - 绿灯：`cd E:\daodaorv\backend && npm run prisma:deploy` 通过，已应用 `20260505150000_admin_finance_payment_refund_ledger`。
  - 绿灯：`cd E:\daodaorv\backend && npm run typecheck` 通过。
  - 绿灯：`cd E:\daodaorv\backend && npm test -- tests/admin-finance.contract.test.ts tests/payments.contract.test.ts tests/wallet.contract.test.ts` 通过，3 files / 16 tests passed。
  - 绿灯：`cd E:\daodaorv\admin-console && npm run typecheck` 通过。
  - 绿灯：`cd E:\daodaorv\admin-console && npm test -- tests/admin-finance.api.spec.ts tests/admin-finance-page-flow.spec.ts tests/router.spec.ts tests/app-shell-navigation.spec.ts` 通过，4 files / 31 tests passed。
  - 绿灯：`cd E:\daodaorv && npm run lint` 通过。
  - 绿灯：`cd E:\daodaorv && npm run typecheck` 通过。
  - 绿灯：`cd E:\daodaorv && npm test` 通过，覆盖 workspace Docker guard、backend build/contracts、admin-console unit/E2E、mobile-admin scaffold/smoke/real-api-smoke、miniprogram UI/contract/smoke。
- 结论：
  - PC 管理端财务中心现在具备支付详情、退款单、退款审核、钱包退款流水和最小对账导出闭环；不再只有支付/流水只读列表。后续仍需独立补押金/违章保证金、第三方原路退款、托管/众筹/邀请收益结算、通用审计日志和更完整的财务报表下载。

## 2026-05-05 Admin Store Capability Fee Rules

- 本轮继续补齐 PC 管理端 P1 城市门店中心缺口。小程序端已有城市、门店列表和门店详情查询，并且租赁、托管、自用、履约任务都依赖门店；PC 管理端此前只有基础资料编辑，没有服务能力、服务费模板、异店还车规则、通知接收人与默认指派配置。本轮复用现有 `/stores` 页面，新增 admin-only 门店运营配置闭环。
- 计划与测试规格已落地：
  - `E:\daodaorv\.omx\plans\prd-2026-05-05-admin-store-capability-fee-rules.md`
  - `E:\daodaorv\.omx\plans\test-spec-2026-05-05-admin-store-capability-fee-rules.md`
- 最小实现调整：
  - `E:\daodaorv\backend\prisma\schema.prisma` 在 `Store` 上新增 `serviceCapabilities`、`serviceFeeRules`、`crossStoreReturnRules`、`notificationReceivers`、`defaultAssignees` 可空 JSON 配置字段。
  - `E:\daodaorv\backend\prisma\migrations\20260505160000_admin_store_capability_fee_rules\migration.sql` 新增门店运营配置字段。
  - `E:\daodaorv\backend\prisma\seed.ts` 为杭州西湖、千岛湖、上海虹桥门店补齐服务能力、服务费、异店还车、通知接收人与默认指派种子配置。
  - `E:\daodaorv\backend\src\routes\admin-stores.ts` 扩展 admin 门店 payload，并新增 `PATCH /api/admin/v1/stores/:id/configuration`，用 zod 校验配置结构。
  - `E:\daodaorv\backend\tests\admin-stores.contract.test.ts` 覆盖 admin 列表/详情配置返回和运营配置更新。
  - `E:\daodaorv\backend\tests\stores.contract.test.ts` 覆盖 `/api/v1/stores` 与 `/api/v1/stores/:id` 不返回内部费用/异店/通知/默认指派配置。
  - `E:\daodaorv\admin-console\src\api\store.ts` 新增 `updateAdminStoreConfiguration()`，清洗配置 payload 并调用 admin-only 配置接口。
  - `E:\daodaorv\admin-console\src\api\types.ts` 增加门店能力、服务费、异店还车、通知接收人与默认指派类型。
  - `E:\daodaorv\admin-console\src\modules\stores\store-list-page-logic.ts` 增加配置 payload 归一化、配置摘要、配置表单和更新计划守卫。
  - `E:\daodaorv\admin-console\src\modules\stores\pages\StoreListPage.vue` 在现有门店配置抽屉内补齐服务能力、服务费、异店还车、通知和默认指派编辑区，不新增路由。
- 四端边界：
  - 小程序端继续使用既有 `/api/v1/stores/cities`、`/api/v1/stores`、`/api/v1/stores/:id`，本轮不改小程序页面，不暴露内部费用规则、通知接收人或默认指派。
  - PC 管理端 `/stores` 承接门店运营配置维护。
  - mobile-admin 不新增门店配置职责；后续履约任务派发可由 backend 读取已落库的默认指派规则。
  - backend 将配置字段收口在 `/api/admin/v1/stores/*`，保持 `/api/v1/*` 只读展示契约兼容。
- 已执行验证：
  - 红灯：`cd E:\daodaorv\backend && npm test -- tests/admin-stores.contract.test.ts tests/stores.contract.test.ts` 曾失败于 Prisma `Store` 缺少 `serviceCapabilities` 等配置字段。
  - 红灯：`cd E:\daodaorv\admin-console && npm test -- tests/store.api.spec.ts tests/store-list-page-flow.spec.ts` 曾失败于缺少 `updateAdminStoreConfiguration` 与配置归一化函数。
  - 绿灯：`cd E:\daodaorv\backend && npm run prisma:generate` 通过。
  - 绿灯：`cd E:\daodaorv\backend && npm run prisma:deploy` 通过，已应用 `20260505160000_admin_store_capability_fee_rules`。
  - 绿灯：`cd E:\daodaorv\backend && npm run prisma:seed` 通过。
  - 绿灯：`cd E:\daodaorv\backend && npm run typecheck` 通过。
  - 绿灯：`cd E:\daodaorv\backend && npm test -- tests/admin-stores.contract.test.ts tests/stores.contract.test.ts` 通过，2 files / 5 tests passed。
  - 绿灯：`cd E:\daodaorv\admin-console && npm run typecheck` 通过。
  - 绿灯：`cd E:\daodaorv\admin-console && npm test -- tests/store.api.spec.ts tests/store-list-page-flow.spec.ts` 通过，2 files / 18 tests passed。
  - 绿灯：`cd E:\daodaorv && npm run lint` 通过。
  - 绿灯：`cd E:\daodaorv && npm run typecheck` 通过。
  - 绿灯：`cd E:\daodaorv && npm test` 通过，覆盖 workspace Docker guard、backend build/contracts、admin-console unit/E2E、mobile-admin scaffold/smoke/real-api-smoke、miniprogram UI/contract/smoke。
- 结论：
  - PC 管理端门店中心现在具备门店运营配置最小闭环，不再只有基础资料编辑。后续仍需单独补城市/门店 CRUD、门店维度数据权限、配置审计、真实下单计价接入、人员排班与任务 SLA 联动。

## 2026-05-05 Admin Store CRUD Scope Audit

- 本轮继续补齐 PC 管理端 P1 城市门店中心缺口。上一节点已补齐门店服务能力、服务费、异店还车、通知接收人与默认指派配置，本轮继续把 `/stores` 从配置维护扩展为城市/门店最小管理闭环：城市 upsert、门店新增、基础资料与坐标维护、服务范围维护、启停状态和门店操作审计。admin-only 动作继续收口在 `/api/admin/v1/stores*`，小程序端继续只消费公开 `/api/v1/stores*`。
- 计划与测试规格已落地：
  - `E:\daodaorv\.omx\plans\prd-2026-05-05-admin-store-crud-scope-audit.md`
  - `E:\daodaorv\.omx\plans\test-spec-2026-05-05-admin-store-crud-scope-audit.md`
- 最小实现调整：
  - `E:\daodaorv\backend\prisma\schema.prisma` 在 `Store` 上新增 `status`、`serviceArea`、`operationLogs` 关系，并新增 `StoreOperationLog` 模型记录 `create`、`update_profile`、`update_status`、`update_configuration` 等动作。
  - `E:\daodaorv\backend\prisma\migrations\20260505170000_admin_store_crud_scope_audit\migration.sql` 新增门店状态、服务范围和审计日志表/索引。
  - `E:\daodaorv\backend\prisma\seed.ts` 为种子门店补齐启用状态和服务范围。
  - `E:\daodaorv\backend\src\routes\admin-stores.ts` 新增 `POST /api/admin/v1/stores/cities`、`POST /api/admin/v1/stores`、`PATCH /api/admin/v1/stores/:id/status`，并扩展列表、详情、资料更新和配置更新接口返回/写入状态、服务范围与审计日志。
  - `E:\daodaorv\backend\src\routes\v1\stores.ts` 过滤停用门店，公开列表/详情继续不暴露 `serviceArea`、`auditLogs`、内部配置字段或 admin-only 状态操作。
  - `E:\daodaorv\backend\tests\admin-stores.contract.test.ts`、`E:\daodaorv\backend\tests\stores.contract.test.ts` 覆盖城市/门店创建、资料更新、启停审计和公开端停用过滤。
  - `E:\daodaorv\admin-console\src\api\store.ts`、`E:\daodaorv\admin-console\src\api\types.ts` 新增城市创建、门店创建、状态切换 API client 与类型，并扩展门店资料更新参数。
  - `E:\daodaorv\admin-console\src\modules\stores\store-list-page-logic.ts` 增加状态、服务范围、审计日志归一化，新增门店创建表单/提交计划和状态切换计划。
  - `E:\daodaorv\admin-console\src\modules\stores\pages\StoreListPage.vue` 在既有 `/stores` 页面补齐新增城市、新增门店、启停操作、坐标/服务范围/原因编辑和审计日志展示，不新增独立路由。
  - `E:\daodaorv\admin-console\tests\store.api.spec.ts`、`E:\daodaorv\admin-console\tests\store-list-page-flow.spec.ts` 覆盖 PC API 参数清洗、创建/更新/状态计划和页面流守卫。
- 四端边界：
  - 小程序端继续使用 `/api/v1/stores/cities`、`/api/v1/stores`、`/api/v1/stores/:id`，本轮不改页面路径；停用门店不再出现在公开列表和公开详情。
  - PC 管理端 `/stores` 承接城市/门店新增、资料维护、服务范围、启停和审计查看。
  - mobile-admin 不新增门店配置或城市门店 CRUD 职责，继续聚焦履约现场任务。
  - backend 负责持久化状态、服务范围和审计日志，并保护 `/api/v1/*` 公开契约兼容。
- 已执行验证：
  - 红灯：`cd E:\daodaorv\backend && npm test -- tests/admin-stores.contract.test.ts tests/stores.contract.test.ts` 曾失败于缺少 admin 城市/门店创建路由和 `Store.status` 字段。
  - 红灯：`cd E:\daodaorv\admin-console && npm test -- tests/store.api.spec.ts tests/store-list-page-flow.spec.ts` 曾失败于缺少新增城市/门店、状态切换 API 与页面流工具。
  - 绿灯：`cd E:\daodaorv\backend && npm run prisma:generate` 通过。
  - 绿灯：`cd E:\daodaorv\backend && npm run prisma:deploy` 通过，已应用 `20260505170000_admin_store_crud_scope_audit`。
  - 绿灯：`cd E:\daodaorv\backend && npm run prisma:seed` 通过。
  - 绿灯：`cd E:\daodaorv\backend && npm run typecheck` 通过。
  - 绿灯：`cd E:\daodaorv\backend && npm test -- tests/admin-stores.contract.test.ts tests/stores.contract.test.ts` 通过，2 files / 7 tests passed。
  - 绿灯：`cd E:\daodaorv\admin-console && npm run typecheck` 通过。
  - 绿灯：`cd E:\daodaorv\admin-console && npm test -- tests/store.api.spec.ts tests/store-list-page-flow.spec.ts` 通过，2 files / 23 tests passed。
  - 绿灯：`cd E:\daodaorv && npm run lint` 通过。
  - 绿灯：`cd E:\daodaorv && npm run typecheck` 通过。
  - 绿灯：`cd E:\daodaorv && npm test` 通过，backend 汇总 `37 test files / 119 tests passed`，并继续覆盖 workspace Docker guard、backend build/contracts、admin-console unit/E2E、mobile-admin scaffold/smoke/real-api-smoke、miniprogram UI/contract/smoke。
- 结论：
  - PC 管理端门店中心现在具备城市/门店最小 CRUD、门店启停、坐标/服务范围维护和审计日志闭环；小程序端仍保持公开查询契约，只看到启用门店。后续仍需继续补门店维度数据权限、人员排班、任务 SLA、真实下单计价读取服务范围/费用规则、配置差异对比和更完整的通用审计中心。

## 2026-05-05 Admin System RBAC Audit

- 本轮继续补齐 PC 管理端 P0/P1 横向基座缺口。当前 PC 路由已有 `moduleCode`、`actionCode`、`dataScopeType` 静态 meta，登录 JWT 也携带 `roles`，但此前没有可运营的系统账号管理、角色权限配置和通用后台审计日志。本轮新增系统账号、角色权限和审计日志最小闭环，为后续财务、用户、门店、内容等敏感动作提供统一追踪底座。
- 计划与测试规格已落地：
  - `E:\daodaorv\.omx\plans\prd-2026-05-05-admin-system-rbac-audit.md`
  - `E:\daodaorv\.omx\plans\test-spec-2026-05-05-admin-system-rbac-audit.md`
- 最小实现调整：
  - `E:\daodaorv\backend\prisma\schema.prisma` 新增 `AdminRolePermission` 与 `AdminAuditLog` 模型。
  - `E:\daodaorv\backend\prisma\migrations\20260505180000_admin_system_rbac_audit\migration.sql` 新增角色权限表、审计日志表和审计查询索引。
  - `E:\daodaorv\backend\src\routes\admin-system.ts` 新增 PC admin 系统路由：`GET /api/admin/v1/system/accounts`、`PATCH /api/admin/v1/system/accounts/:id/status`、`PATCH /api/admin/v1/system/accounts/:id/roles`、`GET /api/admin/v1/system/roles`、`PATCH /api/admin/v1/system/roles/:code/permissions`、`GET /api/admin/v1/system/audit-logs`。
  - `E:\daodaorv\backend\src\app.ts` 注册 admin system route。
  - `E:\daodaorv\backend\tests\admin-system.contract.test.ts` 覆盖 PC admin 鉴权、非 PC admin 拒绝、系统账号列表、账号状态变更审计、账号角色变更审计、角色权限更新审计。
  - `E:\daodaorv\admin-console\src\api\system.ts`、`E:\daodaorv\admin-console\src\api\types.ts` 新增系统账号、角色权限、审计日志 API client 与类型。
  - `E:\daodaorv\admin-console\src\modules\system\system-accounts-page-logic.ts`、`system-roles-page-logic.ts`、`system-audit-logs-page-logic.ts` 新增 payload 归一化和变更计划 guard。
  - `E:\daodaorv\admin-console\src\modules\system\pages\SystemAccountsPage.vue`、`SystemRolesPage.vue`、`SystemAuditLogsPage.vue` 新增系统账号、角色权限和审计日志页面。
  - `E:\daodaorv\admin-console\src\router\routes.ts`、`E:\daodaorv\admin-console\src\layouts\AppShell.vue`、`tests\router.spec.ts`、`tests\app-shell-navigation.spec.ts` 接入 `/system/accounts`、`/system/roles`、`/system/audit-logs` 路由和菜单。
  - `E:\daodaorv\admin-console\tests\system.api.spec.ts`、`system-accounts-page-flow.spec.ts`、`system-roles-page-flow.spec.ts`、`system-audit-logs-page-flow.spec.ts` 覆盖 PC API 参数清洗、路径编码、角色/权限去重、账号状态原因 guard 和审计日志归一化。
- 四端边界：
  - PC 管理端新增系统管理入口，承接账号状态、角色绑定、角色权限和审计查询。
  - backend 新增 admin-only `/api/admin/v1/system/*`，继续使用 `pc_admin` 鉴权；本轮不把所有业务路由改成数据库动态 RBAC 拦截。
  - 小程序端 `/api/v1/*` 契约不改变，不暴露系统账号、角色权限或审计日志。
  - mobile-admin 不新增系统配置职责，继续只承接履约现场任务。
- 已执行验证：
  - 红灯：`cd E:\daodaorv\backend && npm test -- tests/admin-system.contract.test.ts` 曾失败于 `/api/admin/v1/system/*` 路由 404。
  - 红灯：`cd E:\daodaorv\admin-console && npm test -- tests/system.api.spec.ts tests/system-accounts-page-flow.spec.ts tests/system-roles-page-flow.spec.ts tests/system-audit-logs-page-flow.spec.ts tests/router.spec.ts tests/app-shell-navigation.spec.ts` 曾失败于缺少 `@/api/system`、system page-flow 模块和系统路由/菜单。
  - 绿灯：`cd E:\daodaorv\backend && npm run prisma:generate` 通过。
  - 绿灯：`cd E:\daodaorv\backend && npm run prisma:deploy` 通过，已应用 `20260505180000_admin_system_rbac_audit`。
  - 绿灯：`cd E:\daodaorv\backend && npm run prisma:seed` 通过。
  - 绿灯：`cd E:\daodaorv\backend && npm run typecheck` 通过。
  - 绿灯：`cd E:\daodaorv\backend && npm test -- tests/admin-system.contract.test.ts` 通过，1 file / 5 tests passed。
  - 绿灯：`cd E:\daodaorv\admin-console && npm run typecheck` 通过。
  - 绿灯：`cd E:\daodaorv\admin-console && npm test -- tests/system.api.spec.ts tests/system-accounts-page-flow.spec.ts tests/system-roles-page-flow.spec.ts tests/system-audit-logs-page-flow.spec.ts tests/router.spec.ts tests/app-shell-navigation.spec.ts` 通过，6 files / 34 tests passed。
  - 绿灯：`cd E:\daodaorv && npm run lint` 通过。
  - 绿灯：`cd E:\daodaorv && npm run typecheck` 通过。
  - 绿灯：`cd E:\daodaorv && npm test` 通过，backend 汇总 `38 test files / 124 tests passed`，并继续覆盖 workspace Docker guard、backend build/contracts、admin-console unit/E2E、mobile-admin scaffold/smoke/real-api-smoke、miniprogram UI/contract/smoke。
- 结论：
  - PC 管理端现在具备系统账号、角色权限和审计日志最小基座，后续敏感业务节点可以复用 `AdminAuditLog` 做统一追踪。后续仍需扩展动态 RBAC 拦截、门店/城市/数据范围授权、管理员创建与重置密码、权限变更对现有 JWT/session 的即时失效策略，以及跨业务通用审计 helper 接入。

## 2026-05-05 Admin Community Comment Report Moderation

- 本轮继续补齐 PC 管理端内容治理缺口。上一轮社区节点已完成帖子审核、驳回、下架和精选，但评论仍即时公开且举报没有持久化处理台。本轮新增“评论治理 + 举报处理”最小闭环，保持小程序社区主链路继续走 `/api/v1/community*`，PC 管理端治理动作继续收口到 `/api/admin/v1/community*`。
- 计划与测试规格已落地：
  - `E:\daodaorv\.omx\plans\prd-2026-05-05-admin-community-comment-report-moderation.md`
  - `E:\daodaorv\.omx\plans\test-spec-2026-05-05-admin-community-comment-report-moderation.md`
- 最小实现调整：
  - `E:\daodaorv\backend\prisma\schema.prisma` 在 `CommunityComment` 上新增 `status`、`reviewReason`、`reviewedAt`、`reviewedById` 字段，并新增 `CommunityReport` 模型。
  - `E:\daodaorv\backend\prisma\migrations\20260505190000_admin_community_comment_report_moderation\migration.sql` 新增评论审核字段、举报表、索引和外键。
  - `E:\daodaorv\backend\src\routes\v1\community.ts` 新增 `POST /api/v1/community/reports`，支持登录用户举报帖子或评论；公开评论列表只返回 `PUBLISHED` 评论，隐藏评论不再出现在小程序评论区。
  - `E:\daodaorv\backend\src\routes\admin-community.ts` 扩展 PC admin 社区治理路由：`GET /api/admin/v1/community/comments`、`PATCH /api/admin/v1/community/comments/:id/review`、`GET /api/admin/v1/community/reports`、`PATCH /api/admin/v1/community/reports/:id/handle`。
  - `E:\daodaorv\backend\tests\admin-community-reports.contract.test.ts` 覆盖非 PC admin 拒绝、评论隐藏/恢复、公开评论过滤、重复举报去重、举报处理联动隐藏评论/下架帖子。
  - `E:\daodaorv\miniprogram\api\community.ts` 新增 `reportCommunityTarget()` API 封装，供小程序帖子详情或后续举报入口调用。
  - `E:\daodaorv\admin-console\src\api\community.ts`、`E:\daodaorv\admin-console\src\api\types.ts` 新增评论治理与举报处理 API client 和类型。
  - `E:\daodaorv\admin-console\src\modules\community\community-reports-page-logic.ts` 新增评论/举报 payload 归一化与处理计划 guard。
  - `E:\daodaorv\admin-console\src\modules\community\pages\CommunityReportsPage.vue` 新增“评论举报”页面，支持评论筛选、隐藏/恢复、举报筛选、标记处理、驳回、隐藏评论和下架帖子。
  - `E:\daodaorv\admin-console\src\router\routes.ts`、`E:\daodaorv\admin-console\src\layouts\AppShell.vue`、`tests\router.spec.ts`、`tests\app-shell-navigation.spec.ts` 接入 `/community/reports` 路由和菜单。
  - `E:\daodaorv\admin-console\tests\community-reports.api.spec.ts`、`tests\community-reports-page-flow.spec.ts` 覆盖 PC API 请求拼装、路径编码、action guard、列表归一化和处理计划。
- 四端边界：
  - 小程序端继续使用 `/api/v1/community/posts*` 浏览、发布、评论、点赞、收藏；新增举报 API 封装但不承接审核职责。
  - PC 管理端新增 `/community/reports`，承接评论治理和举报处理。
  - mobile-admin 不新增内容治理职责，继续聚焦履约现场任务。
  - backend 负责评论状态、举报持久化、公开评论过滤、举报处理和 `AdminAuditLog` 写入。
- 已执行验证：
  - 红灯：`cd E:\daodaorv\backend && npm test -- tests/admin-community-reports.contract.test.ts` 曾失败于 `/api/admin/v1/community/comments*` 与 `/api/v1/community/reports` 404。
  - 红灯：`cd E:\daodaorv\admin-console && npm test -- tests/community-reports.api.spec.ts tests/community-reports-page-flow.spec.ts tests/router.spec.ts tests/app-shell-navigation.spec.ts` 曾失败于缺少评论/举报 API、页面逻辑、路由和菜单。
  - 绿灯：`cd E:\daodaorv\backend && npm run prisma:generate` 通过。
  - 绿灯：`cd E:\daodaorv\backend && npm run prisma:deploy` 通过，已应用 `20260505190000_admin_community_comment_report_moderation`。
  - 绿灯：`cd E:\daodaorv\backend && npm run typecheck` 通过。
  - 绿灯：`cd E:\daodaorv\backend && npm test -- tests/admin-community-reports.contract.test.ts tests/community.contract.test.ts` 通过，2 files / 9 tests passed。
  - 绿灯：`cd E:\daodaorv\admin-console && npm run typecheck` 通过。
  - 绿灯：`cd E:\daodaorv\admin-console && npm test -- tests/community-reports.api.spec.ts tests/community-reports-page-flow.spec.ts tests/router.spec.ts tests/app-shell-navigation.spec.ts` 通过，4 files / 35 tests passed。
  - 绿灯：`cd E:\daodaorv && npm run lint` 通过。
  - 绿灯：`cd E:\daodaorv && npm run typecheck` 通过。
  - 绿灯：`cd E:\daodaorv && npm test` 通过，继续覆盖 workspace Docker guard、backend build/contracts、admin-console unit/E2E、mobile-admin scaffold/smoke/real-api-smoke、miniprogram UI/contract/smoke；本轮真实 smoke 仍输出 `hostingApplicationNo`、`ownerCarApplicationNo`、`selfUseOrderNo`、`crowdfundingSubscriptionNo`、`tourBookingNo`、`channelPaymentNo`、`transferOrderNo`、`walletWithdrawalNo`、`uploadedProofUrl`、`updatedOrderNo` 等联调证据。
- 结论：
  - PC 管理端现在具备社区评论隐藏/恢复、用户举报持久化、举报处理和目标内容联动处置闭环；公开小程序评论区会自动过滤隐藏评论。后续仍需扩展评论点赞治理、举报证据上传、敏感词/AI 辅助、话题/标签/推荐位、内容奖励规则和账号处罚体系。

## 2026-05-05 Admin Vehicles Profile Maintenance Locks

- 本轮继续补齐 PC 管理端 P1 车辆与资源中心缺口。此前 `/vehicles` 已有车辆列表、详情和状态切换，但车辆台账仍缺车牌/VIN、证照/保险/年检、门店归属调整、手动不可售日历、维保/清洁/事故记录和敏感操作审计。本轮在既有车辆中心上扩展资料维护、手动锁车、运营记录和 `AdminAuditLog`。
- 计划与测试规格已落地：
  - `E:\daodaorv\.omx\plans\prd-2026-05-05-admin-vehicles-profile-maintenance-locks.md`
  - `E:\daodaorv\.omx\plans\test-spec-2026-05-05-admin-vehicles-profile-maintenance-locks.md`
- 最小实现调整：
  - `E:\daodaorv\backend\prisma\schema.prisma` 在 `Vehicle` 上新增车牌、VIN、来源、运营证、保险/年检/维保日期、资产归属、后台备注字段；在 `VehicleLock` 上新增锁定类型、原因、创建人；新增 `VehicleOperationRecord` 运营记录模型。
  - `E:\daodaorv\backend\prisma\migrations\20260505200000_admin_vehicles_profile_maintenance_locks\migration.sql` 新增车辆资产字段、手动锁字段、运营记录表、索引和外键。
  - `E:\daodaorv\backend\prisma\seed.ts` 为种子车辆补齐车牌、VIN、运营证、保险/年检/维保日期和资产归属。
  - `E:\daodaorv\backend\src\routes\admin-vehicles.ts` 扩展 admin 车辆 payload，并新增 `PATCH /api/admin/v1/vehicles/:id/profile`、`POST /api/admin/v1/vehicles/:id/locks`、`PATCH /api/admin/v1/vehicles/:id/locks/:lockId/release`、`POST /api/admin/v1/vehicles/:id/operation-records`；状态、资料、锁定、释放和运营记录动作写入 `AdminAuditLog`。
  - `E:\daodaorv\backend\tests\admin-vehicles-profile-locks.contract.test.ts` 覆盖非 PC 管理员拒绝、车辆资料更新、审计日志、手动锁创建/重叠拒绝/释放、公开可售过滤、运营记录和小程序公开字段保护。
  - `E:\daodaorv\admin-console\src\api\vehicles.ts`、`E:\daodaorv\admin-console\src\api\types.ts` 新增车辆资料、手动锁、释放锁和运营记录 API client 与类型。
  - `E:\daodaorv\admin-console\src\modules\vehicles\admin-vehicles-page-logic.ts` 新增资产字段、锁定日历、运营记录归一化，以及资料更新、手动锁、运营记录提交计划 guard。
  - `E:\daodaorv\admin-console\src\modules\vehicles\pages\AdminVehiclesPage.vue` 在 `/vehicles` 页面补齐车牌/VIN/证照展示、资料编辑抽屉、手动不可售抽屉、运营记录抽屉、锁定释放和详情追踪。
  - `E:\daodaorv\admin-console\tests\admin-vehicles.api.spec.ts`、`tests\admin-vehicles-page-flow.spec.ts` 覆盖 PC API 请求拼装、payload 清洗、锁定/记录计划和资产字段归一化。
- 四端边界：
  - 小程序端继续使用既有 `/api/v1/vehicles*` 浏览、收藏和库存锁定；本轮不改页面路径，公开列表会自动避让 PC 创建的手动不可售锁，公开详情不暴露车牌/VIN/运营证/后台备注/运营记录。
  - PC 管理端 `/vehicles` 承接车辆资料、证照、门店归属、手动不可售和运营记录。
  - mobile-admin 不新增车辆台账管理职责，继续聚焦履约现场任务。
  - backend 负责 admin-only 车辆资产字段、手动锁冲突校验、公开契约保护和统一审计日志写入。
- 已执行验证：
  - 红灯：`cd E:\daodaorv\backend && npm test -- tests/admin-vehicles-profile-locks.contract.test.ts` 曾失败于新增 profile、locks、operation-records 接口 404。
  - 红灯：`cd E:\daodaorv\admin-console && npm test -- tests/admin-vehicles.api.spec.ts tests/admin-vehicles-page-flow.spec.ts` 曾失败于缺少新增 API client、资产字段归一化和页面流计划函数。
  - 绿灯：`cd E:\daodaorv\backend && npm run prisma:generate` 通过。
  - 绿灯：`cd E:\daodaorv\backend && npm run prisma:deploy` 通过，已应用 `20260505200000_admin_vehicles_profile_maintenance_locks`。
  - 绿灯：`cd E:\daodaorv\backend && npm run prisma:seed` 通过。
  - 绿灯：`cd E:\daodaorv\backend && npm run typecheck` 通过。
  - 绿灯：`cd E:\daodaorv\backend && npm test -- tests/admin-vehicles-profile-locks.contract.test.ts tests/admin-vehicles.contract.test.ts tests/vehicles.contract.test.ts` 通过，3 files / 11 tests passed。
  - 绿灯：`cd E:\daodaorv\admin-console && npm run typecheck` 通过。
  - 绿灯：`cd E:\daodaorv\admin-console && npm test -- tests/admin-vehicles.api.spec.ts tests/admin-vehicles-page-flow.spec.ts` 通过，2 files / 6 tests passed。
  - 绿灯：`cd E:\daodaorv\admin-console && npm test -- tests/admin-vehicles.api.spec.ts tests/admin-vehicles-page-flow.spec.ts tests/router.spec.ts tests/app-shell-navigation.spec.ts` 通过，4 files / 33 tests passed。
  - 绿灯：`cd E:\daodaorv && npm run lint` 通过。
  - 绿灯：`cd E:\daodaorv && npm run typecheck` 通过。
  - 绿灯：`cd E:\daodaorv && npm test` 通过，继续覆盖 workspace Docker guard、backend build/contracts、admin-console unit/E2E、mobile-admin scaffold/smoke/real-api-smoke、miniprogram UI/contract/smoke；本轮真实 smoke 继续输出车辆列表/详情/收藏/锁定、订单、支付、转账凭证、钱包提现、托管、众筹、旅游等联调证据。
- 结论：
  - PC 管理端车辆中心现在具备车辆资产资料、证照/保险/年检字段、手动不可售锁定、运营记录和审计追踪最小闭环；小程序公开可租结果会自动受手动锁影响，同时不泄露后台资产字段。后续仍需补车型库 CRUD、车辆新增/删除、图片上传、维修工单/保险理赔全流程、车辆调拨和门店数据范围授权。

## 2026-05-05 Admin Vehicle Transfer Retire Audit

- 本轮继续补齐 PC 管理端车辆与资源中心缺口。前两轮已经完成车辆资料、证照、手动不可售、运营记录、车型库和新增车辆入库；本轮补上“跨门店调拨 + 退役/下线原因链路 + 审计追踪”最小闭环，不扩展为完整审批中心、维修工单或保险理赔流程。
- 计划与测试规格已落地：
  - `E:\daodaorv\.omx\plans\prd-2026-05-05-admin-vehicle-transfer-retire-audit.md`
  - `E:\daodaorv\.omx\plans\test-spec-2026-05-05-admin-vehicle-transfer-retire-audit.md`
- 最小实现调整：
  - `E:\daodaorv\backend\prisma\schema.prisma` 新增 `VehicleTransferRecord`，并在 `Vehicle`、`Store` 上建立调拨记录关系。
  - `E:\daodaorv\backend\prisma\migrations\20260505220000_admin_vehicle_transfer_retire_audit\migration.sql` 新增车辆调拨记录表、索引和外键。
  - `E:\daodaorv\backend\src\routes\admin-vehicles.ts` 新增 `POST /api/admin/v1/vehicles/:id/transfers` 与 `POST /api/admin/v1/vehicles/:id/retire`，调拨会更新车辆所属门店并写入 `VehicleTransferRecord` 与 `AdminAuditLog`；退役/下线会更新车辆状态、创建 `VehicleOperationRecord(recordType=retire)` 并写入 `AdminAuditLog`。
  - `E:\daodaorv\backend\tests\admin-vehicle-transfer-retire.contract.test.ts` 覆盖非 PC 管理员拒绝、跨店调拨、同店调拨拒绝、退役后公开可售隔离、详情记录和审计日志。
  - `E:\daodaorv\admin-console\src\api\vehicles.ts`、`E:\daodaorv\admin-console\src\api\types.ts` 新增调拨/退役 API client、类型与请求体清洗。
  - `E:\daodaorv\admin-console\src\modules\vehicles\admin-vehicles-page-logic.ts` 新增 `transferRecords` 归一化、`buildVehicleTransferPlan()` 与 `buildVehicleRetirePlan()` 表单守卫。
  - `E:\daodaorv\admin-console\src\modules\vehicles\pages\AdminVehiclesPage.vue` 在 `/vehicles` 页面新增调拨、退役入口与抽屉，并在详情中展示调拨记录。
  - `E:\daodaorv\admin-console\tests\admin-vehicles.api.spec.ts`、`E:\daodaorv\admin-console\tests\admin-vehicles-page-flow.spec.ts` 覆盖 PC API 路径编码、payload 清洗、调拨/退役计划和详情记录归一化。
- 四端边界：
  - 小程序端继续使用既有 `/api/v1/vehicles*`；本轮不改小程序页面与 API client，公开列表只会看到仍为 `available` 且未被锁定的车辆，退役/下线车辆自动退出可售结果。
  - PC 管理端 `/vehicles` 承接调拨、退役/下线原因采集和历史查看。
  - mobile-admin 不新增车辆调拨或退役职责，继续聚焦履约现场任务。
  - backend 负责 admin-only 持久化、状态变更、公开契约隔离和 `AdminAuditLog`。
- 已执行验证：
  - 红灯：`cd E:\daodaorv\backend && npm test -- tests/admin-vehicle-transfer-retire.contract.test.ts` 曾失败于新调拨/退役接口 404。
  - 红灯：`cd E:\daodaorv\admin-console && npm test -- tests/admin-vehicles.api.spec.ts tests/admin-vehicles-page-flow.spec.ts` 曾失败于缺少 `transferAdminVehicle()`、`retireAdminVehicle()` 与 `transferRecords` 归一化。
  - 绿灯：`cd E:\daodaorv\backend && npm run prisma:generate` 通过。
  - 绿灯：`cd E:\daodaorv\backend && npm run prisma:deploy` 通过，已应用 `20260505220000_admin_vehicle_transfer_retire_audit`。
  - 绿灯：`cd E:\daodaorv\backend && npm run typecheck` 通过。
  - 绿灯：`cd E:\daodaorv\backend && npm test -- tests/admin-vehicle-transfer-retire.contract.test.ts tests/admin-vehicles-profile-locks.contract.test.ts tests/admin-vehicles.contract.test.ts tests/vehicles.contract.test.ts` 通过，4 files / 15 tests passed。
  - 绿灯：`cd E:\daodaorv\admin-console && npm run typecheck` 通过。
  - 绿灯：`cd E:\daodaorv\admin-console && npm test -- tests/admin-vehicles.api.spec.ts tests/admin-vehicles-page-flow.spec.ts tests/router.spec.ts tests/app-shell-navigation.spec.ts` 通过，4 files / 37 tests passed。
  - 绿灯：`cd E:\daodaorv && npm run lint` 通过。
  - 绿灯：`cd E:\daodaorv && npm run typecheck` 通过。
  - 绿灯：`cd E:\daodaorv && npm test` 通过，继续覆盖 workspace Docker guard、backend build/contracts、admin-console unit/E2E、mobile-admin scaffold/smoke/real-api-smoke、miniprogram UI/contract/smoke；真实 smoke 输出仍包含车辆、订单、支付、转账凭证、钱包提现、托管、众筹、旅游等联调证据。
- 结论：
  - PC 管理端车辆中心现在具备车型库、车辆台账、车辆资料/证照、手动不可售、运营记录、新增入库、跨店调拨、退役/下线和审计追踪的最小闭环。后续仍需单独补车型停用联动、车辆删除/报废审批、批量导入、图片上传、维修工单、保险理赔、上架审核流和门店数据范围授权。

## 2026-05-05 Admin Vehicle Model Catalog Create

- 本轮继续补齐 PC 管理端车辆与资源中心缺口。上一节点已补车辆资料、证照、手动不可售和运营记录，但 `/vehicles` 仍只能维护已有车辆；本轮新增“车型库 + 新增车辆入库”最小闭环，让 PC 管理端可沉淀车型模板并基于模板创建车辆资产。
- 计划与测试规格已落地：
  - `E:\daodaorv\.omx\plans\prd-2026-05-05-admin-vehicle-model-catalog-create.md`
  - `E:\daodaorv\.omx\plans\test-spec-2026-05-05-admin-vehicle-model-catalog-create.md`
- 最小实现调整：
  - `E:\daodaorv\backend\prisma\schema.prisma` 新增 `VehicleModelCatalog` 车型模板模型，并在 `Vehicle` 上新增可选 `modelCatalogId` 关系。
  - `E:\daodaorv\backend\prisma\migrations\20260505210000_admin_vehicle_model_catalog_create\migration.sql` 新增车型模板表、车辆车型关系、索引和外键。
  - `E:\daodaorv\backend\prisma\seed.ts` 为现有两台种子车辆补齐车型模板，并把车辆绑定到模板。
  - `E:\daodaorv\backend\src\routes\admin-vehicles.ts` 新增 `GET /api/admin/v1/vehicles/models`、`POST /api/admin/v1/vehicles/models`、`PATCH /api/admin/v1/vehicles/models/:id`、`POST /api/admin/v1/vehicles`，支持车型查询/创建/更新和基于模板新增车辆；车型和车辆创建/更新写入 `AdminAuditLog`。
  - `E:\daodaorv\backend\tests\admin-vehicle-model-catalog.contract.test.ts` 覆盖非 PC 管理员拒绝、车型创建/更新/查询、基于车型新增车辆、公开端字段保护和审计日志。
  - `E:\daodaorv\admin-console\src\api\vehicles.ts`、`E:\daodaorv\admin-console\src\api\types.ts` 新增车型库和车辆创建 API client 与类型。
  - `E:\daodaorv\admin-console\src\modules\vehicles\admin-vehicles-page-logic.ts` 新增车型列表归一化、车型表单计划和车辆入库计划 guard。
  - `E:\daodaorv\admin-console\src\modules\vehicles\pages\AdminVehiclesPage.vue` 在 `/vehicles` 页面新增车型库列表、新增/编辑车型抽屉和新增车辆抽屉。
  - `E:\daodaorv\admin-console\tests\admin-vehicles.api.spec.ts`、`tests\admin-vehicles-page-flow.spec.ts` 覆盖车型 API、车辆创建 API、车型列表归一化、车型表单 guard 和车辆入库 guard。
- 四端边界：
  - 小程序端继续使用既有 `/api/v1/vehicles*`；可租且无锁的新入库车辆会出现在公开列表，但公开详情不暴露车牌/VIN/后台备注/车型模板内部字段。
  - PC 管理端 `/vehicles` 承接车型模板和车辆入库。
  - mobile-admin 不新增车型或车辆创建职责。
  - backend 负责车型模板、车辆台账入库、公开契约保护和审计。
- 已执行验证：
  - 红灯：`cd E:\daodaorv\backend && npm test -- tests/admin-vehicle-model-catalog.contract.test.ts` 曾失败于车型/车辆创建接口 404。
  - 红灯：`cd E:\daodaorv\admin-console && npm test -- tests/admin-vehicles.api.spec.ts tests/admin-vehicles-page-flow.spec.ts` 曾失败于缺少车型 API、车辆创建 API 和页面流函数。
  - 绿灯：`cd E:\daodaorv\backend && npm run prisma:generate` 通过。
  - 绿灯：`cd E:\daodaorv\backend && npm run prisma:deploy` 通过，已应用 `20260505210000_admin_vehicle_model_catalog_create`。
  - 绿灯：`cd E:\daodaorv\backend && npm run prisma:seed` 通过。
  - 绿灯：`cd E:\daodaorv\backend && npm run typecheck` 通过。
  - 绿灯：`cd E:\daodaorv\backend && npm test -- tests/admin-vehicle-model-catalog.contract.test.ts tests/admin-vehicles.contract.test.ts tests/vehicles.contract.test.ts` 通过，3 files / 8 tests passed。
  - 绿灯：`cd E:\daodaorv\admin-console && npm run typecheck` 通过。
  - 绿灯：`cd E:\daodaorv\admin-console && npm test -- tests/admin-vehicles.api.spec.ts tests/admin-vehicles-page-flow.spec.ts tests/router.spec.ts tests/app-shell-navigation.spec.ts` 通过，4 files / 35 tests passed。
  - 绿灯：`cd E:\daodaorv && npm run lint` 通过。
  - 绿灯：`cd E:\daodaorv && npm run typecheck` 通过。
  - 绿灯：`cd E:\daodaorv && npm test` 通过，继续覆盖 workspace Docker guard、backend build/contracts、admin-console unit/E2E、mobile-admin scaffold/smoke/real-api-smoke、miniprogram UI/contract/smoke；真实 smoke 继续输出车辆、订单、支付、转账凭证、钱包提现、托管、众筹、旅游等联调证据。
- 结论：
  - PC 管理端车辆中心现在具备车型模板配置和车辆入库最小闭环，不再只能维护已有种子车辆。后续仍需补车型删除/停用联动、车辆删除/报废审批、批量导入、图片上传、车辆调拨和上架审核流。

## 2026-05-05 Admin Crowdfunding Operations Ledger

- 本轮继续补齐 PC 管理端众筹中心缺口。此前 `/crowdfunding/projects` 已能审核用户发起的众筹项目，但 PC 端仍缺众筹车型维护、认购订单查看和份额台账；本轮补上“车型维护 + 认购订单 + 份额台账”最小闭环，不扩展为二期份额交易、收益分配或提现审核。
- 计划与测试规格已落地：
  - `E:\daodaorv\.omx\plans\prd-2026-05-05-admin-crowdfunding-operations-ledger.md`
  - `E:\daodaorv\.omx\plans\test-spec-2026-05-05-admin-crowdfunding-operations-ledger.md`
- 最小实现调整：
  - `E:\daodaorv\backend\src\routes\crowdfunding-projects.ts` 新增 `GET /api/admin/v1/crowdfunding/models`、`POST /api/admin/v1/crowdfunding/models`、`PATCH /api/admin/v1/crowdfunding/models/:id`、`GET /api/admin/v1/crowdfunding/subscriptions`、`GET /api/admin/v1/crowdfunding/share-ledger`；车型创建/更新写入 `AdminAuditLog(module=crowdfunding)`，金额继续按数据库分、API 元换算。
  - `E:\daodaorv\backend\tests\admin-crowdfunding-operations.contract.test.ts` 覆盖非 PC 管理员拒绝、车型创建/更新、公开小程序 active 车型隔离、审计日志、认购订单查询和按项目 + 用户聚合份额台账。
  - `E:\daodaorv\admin-console\src\api\crowdfunding.ts`、`E:\daodaorv\admin-console\src\api\types.ts` 新增众筹车型、认购订单、份额台账 API client 与类型。
  - `E:\daodaorv\admin-console\src\modules\crowdfunding\crowdfunding-project-page-logic.ts` 新增车型、认购订单、份额台账 payload 归一化和车型表单 guard。
  - `E:\daodaorv\admin-console\src\modules\crowdfunding\pages\CrowdfundingProjectReviewPage.vue` 将既有页面扩展为“项目审核 / 车型维护 / 认购订单 / 份额台账”四个运营视图。
  - `E:\daodaorv\admin-console\src\router\routes.ts`、`E:\daodaorv\admin-console\src\layouts\AppShell.vue` 将众筹入口职责更新为“众筹运营”。
- 四端边界：
  - 小程序端继续使用 `/api/v1/crowdfunding/models*`、`/api/v1/crowdfunding/projects*`、`/api/v1/crowdfunding/participate`；PC 新建的 active 车型会进入公开车型来源，inactive 车型不会出现在小程序公开列表。
  - PC 管理端 `/crowdfunding/projects` 承接车型维护、项目审核、认购订单查询和份额台账。
  - mobile-admin 不新增众筹资产运营职责，继续聚焦现场履约任务。
  - backend 负责 admin-only 查询/写入、金额换算、公开契约隔离和审计日志。
- 已执行验证：
  - 红灯：`cd E:\daodaorv\backend && npm test -- tests/admin-crowdfunding-operations.contract.test.ts` 曾失败于新增 models/subscriptions/share-ledger admin 接口 404。
  - 红灯：`cd E:\daodaorv\admin-console && npm test -- tests/crowdfunding.api.spec.ts tests/crowdfunding-project-page-flow.spec.ts` 曾失败于缺少新增 PC API client 和页面逻辑函数。
  - 绿灯：`cd E:\daodaorv\backend && npm test -- tests/admin-crowdfunding-operations.contract.test.ts tests/crowdfunding.contract.test.ts` 通过，2 files / 5 tests passed。
  - 绿灯：`cd E:\daodaorv\backend && npm run typecheck` 通过。
  - 绿灯：`cd E:\daodaorv\admin-console && npm run typecheck` 通过。
  - 绿灯：`cd E:\daodaorv\admin-console && npm test -- tests/crowdfunding.api.spec.ts tests/crowdfunding-project-page-flow.spec.ts tests/router.spec.ts tests/app-shell-navigation.spec.ts` 通过，4 files / 45 tests passed。
  - 绿灯：`cd E:\daodaorv && npm run lint` 通过。
  - 绿灯：`cd E:\daodaorv && npm run typecheck` 通过。
  - 绿灯：`cd E:\daodaorv && npm test` 通过，继续覆盖 workspace Docker guard、backend build/contracts、admin-console unit/E2E、mobile-admin scaffold/smoke/real-api-smoke、miniprogram UI/contract/smoke；真实 smoke 输出包含 `crowdfundingProjectNo`、`crowdfundingReviewStatus=funding`、`crowdfundingSubscriptionNo`、`crowdfundingStatsProjectCount` 等众筹链路证据。
- 结论：
  - PC 管理端众筹中心现在具备车型维护、项目审核、认购订单查看和份额聚合台账最小闭环；后续仍需单独补份额挂单/成交/取消、真实收益记录、收益提现审核、众筹成功后的购车/车辆入库和车主自用预约运营流。

## 2026-05-05 Admin Hosting Operations Ledger

- 本轮继续补齐 PC 管理端托管中心缺口。小程序端已有车主托管车辆、托管收益总览、收益明细和提现入口，PC 管理端此前只有托管购车、车主自有车和自用申请审核队列，缺少审核后的托管车辆绑定、合同元数据、运营状态和跨车主收益台账。本轮新增“托管运营台账”最小闭环，保持小程序端继续使用现有 `/api/v1/hosting/*`，PC 管理端新增 admin-only `/api/admin/v1/hosting/*`。
- 计划与测试规格已落地：
  - `E:\daodaorv\.omx\plans\prd-2026-05-05-admin-hosting-operations-ledger.md`
  - `E:\daodaorv\.omx\plans\test-spec-2026-05-05-admin-hosting-operations-ledger.md`
- 最小实现调整：
  - `E:\daodaorv\backend\prisma\schema.prisma` 在 `HostingVehicleBinding` 上新增 `contractNo`、`contractStatus`、`contractSignedAt`、`contractStartDate`、`contractEndDate`、`contractFileUrl`、`revenueSharePercent` 等合同和分成字段。
  - `E:\daodaorv\backend\prisma\migrations\20260505230000_admin_hosting_operations_ledger\migration.sql` 新增托管绑定合同字段迁移。
  - `E:\daodaorv\backend\src\routes\hosting-operations.ts` 新增 `GET /api/admin/v1/hosting/vehicle-bindings`、`POST /api/admin/v1/hosting/vehicle-bindings`、`PATCH /api/admin/v1/hosting/vehicle-bindings/:id`、`GET /api/admin/v1/hosting/income-ledger`，统一限制 PC 管理端角色访问，并写入 `AdminAuditLog(module=hosting, targetType=hosting_vehicle_binding)`。
  - `E:\daodaorv\backend\src\app.ts` 注册 `registerAdminHostingOperationsRoutes`。
  - `E:\daodaorv\backend\tests\admin-hosting-operations.contract.test.ts` 覆盖非 PC 管理员拒绝、托管绑定创建/更新、审计日志、小程序车主端可见但不泄露后台合同文件、收益台账排除自用订单等契约。
  - `E:\daodaorv\admin-console\src\api\hosting.ts`、`E:\daodaorv\admin-console\src\api\types.ts` 新增托管车辆绑定和收益台账 API client 与类型。
  - `E:\daodaorv\admin-console\src\modules\hosting\hosting-operations-page-logic.ts` 新增 payload 归一化和提交 guard。
  - `E:\daodaorv\admin-console\src\modules\hosting\pages\HostingOperationsPage.vue` 新增 `/hosting/operations` 托管运营台账页面。
  - `E:\daodaorv\admin-console\src\router\routes.ts`、`E:\daodaorv\admin-console\src\layouts\AppShell.vue` 接入路由、权限码 `hosting.operations.manage`、侧边栏和标题映射。
  - `E:\daodaorv\admin-console\tests\hosting.api.spec.ts`、`E:\daodaorv\admin-console\tests\hosting-operations-page-flow.spec.ts`、`E:\daodaorv\admin-console\tests\router.spec.ts`、`E:\daodaorv\admin-console\tests\app-shell-navigation.spec.ts` 覆盖 API、页面逻辑、路由和菜单。
- 四端边界：
  - 小程序端：继续使用 `/api/v1/hosting/vehicles`、`/api/v1/hosting/vehicles/:id`、`/api/v1/hosting/income`、`/api/v1/hosting/income/detail`；PC 创建或激活的托管绑定会通过既有车主端接口可见，但不暴露 `contractFileUrl`、审计日志等 admin-only 字段。
  - PC 管理端：新增 `/hosting/operations` 承接托管车辆绑定、合同元数据、运营状态和收益台账。
  - mobile-admin：本轮不新增页面或接口，继续只承接 PC 指派后的 `hosting_verify` 现场核验任务。
  - backend：负责 admin-only 权限边界、持久化、收益台账聚合、自用订单隔离和审计日志。
- 已执行验证：
  - 红灯：`cd E:\daodaorv\backend && npm test -- tests/admin-hosting-operations.contract.test.ts` 曾按预期失败于新增 admin 托管运营接口 404。
  - 红灯：`cd E:\daodaorv\admin-console && npm test -- tests/hosting.api.spec.ts tests/hosting-operations-page-flow.spec.ts` 曾按预期失败于缺少托管运营 API client、页面逻辑、路由和菜单。
  - 绿灯：`cd E:\daodaorv\backend && npm run prisma:generate` 通过。
  - 绿灯：`cd E:\daodaorv\backend && npm run prisma:deploy` 通过，已应用 `20260505230000_admin_hosting_operations_ledger`。
  - 绿灯：`cd E:\daodaorv\backend && npm run typecheck` 通过。
  - 绿灯：`cd E:\daodaorv\backend && npm test -- tests/admin-hosting-operations.contract.test.ts tests/hosting.contract.test.ts` 通过，`2` 个文件 / `13` 个测试通过。
  - 绿灯：`cd E:\daodaorv\admin-console && npm test -- tests/hosting.api.spec.ts tests/hosting-operations-page-flow.spec.ts tests/router.spec.ts tests/app-shell-navigation.spec.ts` 通过，`4` 个文件 / `49` 个测试通过。
  - 绿灯：`cd E:\daodaorv\admin-console && npm run typecheck` 通过。
  - 根闸：`cd E:\daodaorv && npm run lint` 通过。
  - 根闸：`cd E:\daodaorv && npm run typecheck` 通过。
  - 根闸：`cd E:\daodaorv && npm test` 通过；真实 smoke 输出包含 `hostingApplicationNo`、`hostingBookingNo`、`ownerCarApplicationNo`、`selfUseApplicationNo`、`selfUseOrderNo`、`selfUseFulfillmentTaskNo`、`hostingWithdrawNo`、`crowdfundingProjectNo` 等跨端联调证据。
- 结论：
  - PC 管理端托管中心现在具备审核后托管车辆运营台账、轻量合同字段、运营状态维护和跨车主收益台账最小闭环；小程序端沿用既有车主端托管接口并保持 admin-only 字段隔离，mobile-admin 职责不扩张。
  - 后续仍需单独补全电子签约全流程、月度结算单、结算审核、终止/提前退回流程、托管合同文件上传与权限化下载、以及如有现场运营需求时再扩展 mobile-admin 专属托管运营页面。
## 2026-05-05 Admin Users Driver License Review

- 本轮继续补齐 PC 管理端第一批业务中断点中的用户与账号中心。当前代码已经具备 `/users` 页面、`/api/admin/v1/users*` admin-only 接口、用户列表/详情、驾驶证审核和账号状态更新；本轮把该节点补齐为有计划文件、有测试规格、有动作审计的可交接闭环。
- 计划与测试规格已落地：
  - `E:\daodaorv\.omx\plans\prd-2026-05-05-admin-users-driver-license-review.md`
  - `E:\daodaorv\.omx\plans\test-spec-2026-05-05-admin-users-driver-license-review.md`
- 最小实现调整：
  - `E:\daodaorv\backend\src\routes\admin-users.ts` 暴露 `GET /api/admin/v1/users`、`GET /api/admin/v1/users/:id`、`POST /api/admin/v1/users/:id/driver-license/review`、`PATCH /api/admin/v1/users/:id/status`，继续限制 PC 管理端访问。
  - `E:\daodaorv\backend\src\routes\admin-users.ts` 本轮新增 `AdminAuditLog(module=users)` 写入：驾驶证审核写 `action=users.driver_license.review`、`targetType=driver_license`；账号状态更新写 `action=users.account.status.update`、`targetType=account`，并记录 before/after 状态与审核原因。
  - `E:\daodaorv\backend\tests\admin-users.contract.test.ts` 锁定用户列表、用户详情、驾驶证审核、账号冻结/恢复和两类审计日志。
  - `E:\daodaorv\admin-console\src\api\users.ts`、`E:\daodaorv\admin-console\src\api\types.ts` 承接用户列表/详情/驾照审核/状态更新 API client 与类型，并清洗 query、path 和 body。
  - `E:\daodaorv\admin-console\src\modules\users\admin-users-page-logic.ts`、`E:\daodaorv\admin-console\src\modules\users\pages\AdminUsersPage.vue` 承接用户中心页面、payload 归一化、重复加载 guard、非 pending 驾照 guard 和账号状态 guard。
  - `E:\daodaorv\admin-console\src\router\routes.ts`、`E:\daodaorv\admin-console\src\layouts\AppShell.vue` 已接入 `/users` 路由、权限码 `users.manage`、侧边栏和标题映射。
- 四端边界：
  - 小程序端：继续通过既有 `/api/v1/auth*`、`/api/v1/users*`、联系人、钱包、优惠券、分享、订单等接口沉淀用户资料与资产；本轮不改变用户端上传/查看契约。
  - PC 管理端：`/users` 承接用户检索、资料详情、驾驶证审核、冻结/恢复和业务资产摘要。
  - mobile-admin：不新增用户审核或风控职责，继续聚焦现场履约任务。
  - backend：负责 admin-only 聚合查询、驾驶证/账号状态变更、PC 管理端权限守卫和审计日志。
- 已执行验证：
  - 红灯：`cd E:\daodaorv\backend && npm test -- tests/admin-users.contract.test.ts` 曾按预期失败于新增审计断言，驾驶证审核日志为 `null`、账号状态更新日志数量为 `0`。
  - 绿灯：`cd E:\daodaorv\backend && npm test -- tests/admin-users.contract.test.ts` 通过，`1` 个文件 / `4` 个测试通过。
  - 绿灯：`cd E:\daodaorv\backend && npm run typecheck` 通过。
  - 绿灯：`cd E:\daodaorv\admin-console && npm test -- tests/admin-users.api.spec.ts tests/admin-users-page-flow.spec.ts tests/router.spec.ts tests/app-shell-navigation.spec.ts` 通过，`4` 个文件 / `35` 个测试通过。
  - 绿灯：`cd E:\daodaorv\admin-console && npm run typecheck` 通过。
- 结论：
  - PC 管理端用户中心现在具备用户检索、详情聚合、驾驶证审核、账号冻结/恢复和审计追踪最小闭环；这补上了小程序端用户资料/驾驶证上传后 PC 风控承接的关键断点。
  - 后续仍需单独补 B 端账号审核、用户标签/风险等级、钱包冻结专门流水、实名资料细项审核、邀请关系治理、批量导出和更细粒度 RBAC 数据范围。
## 2026-05-05 Admin Order Aftersale Renewal Incident

- 本轮继续补齐 PC 管理端第一批业务中断点中的订单售后补口。小程序端已经能提交续租申请和事故/故障异常申报；PC 管理端已有 `/orders/aftersale` 页面和 admin-only 售后接口，本轮把该节点补齐为有计划文件、有测试规格、有续租/异常处理动作审计的最小闭环。
- 计划与测试规格已落地：
  - `E:\daodaorv\.omx\plans\prd-2026-05-05-admin-order-aftersale-renewal-incident.md`
  - `E:\daodaorv\.omx\plans\test-spec-2026-05-05-admin-order-aftersale-renewal-incident.md`
- 最小实现调整：
  - `E:\daodaorv\backend\src\routes\admin-order-aftersale.ts` 暴露 `GET /api/admin/v1/orders/renewals`、`POST /api/admin/v1/orders/renewals/:id/review`、`GET /api/admin/v1/orders/incidents`、`PATCH /api/admin/v1/orders/incidents/:id/status`，继续限制 PC 管理端访问。
  - `E:\daodaorv\backend\src\routes\admin-order-aftersale.ts` 本轮新增 `AdminAuditLog(module=orders)` 写入：续租审核写 `action=orders.renewal.review`、`targetType=order_extension_request`；异常单状态更新写 `action=orders.incident.status.update`、`targetType=order_incident_report`，并记录 before/after 状态、处理原因和可选 follow-up 任务元数据。
  - `E:\daodaorv\backend\tests\admin-order-aftersale.contract.test.ts` 锁定续租列表/审核、订单还车时间更新、异常单列表/状态更新、移动端 `incident_followup` 任务创建和两类审计日志。
  - `E:\daodaorv\admin-console\src\api\aftersale.ts`、`E:\daodaorv\admin-console\src\api\types.ts` 承接续租与异常单 API client/类型，并清洗 query、path 和 body。
  - `E:\daodaorv\admin-console\src\modules\aftersale\aftersale-page-logic.ts`、`E:\daodaorv\admin-console\src\modules\aftersale\pages\AdminAftersalePage.vue` 承接 `/orders/aftersale` 页面、payload 归一化、重复加载 guard 和动作计划 guard。
  - `E:\daodaorv\admin-console\src\router\routes.ts`、`E:\daodaorv\admin-console\src\layouts\AppShell.vue` 已接入 `/orders/aftersale` 路由、权限码 `orders.aftersale`、侧边栏和标题映射。
- 四端边界：
  - 小程序端：继续通过既有 `/api/v1/orders/:id/renewal*` 和 `/api/v1/orders/:id/incidents` 提交售后诉求；本轮不改变用户端契约。
  - PC 管理端：`/orders/aftersale` 承接续租审核、异常单处理和可选现场跟进任务创建。
  - mobile-admin：不直接审核续租/异常单，只在 PC 创建 `incident_followup` 任务后承接现场跟进。
  - backend：负责 admin-only 售后列表/动作、订单还车时间更新、状态日志、移动任务创建和审计日志。
- 已执行验证：
  - 红灯：`cd E:\daodaorv\backend && npm test -- tests/admin-order-aftersale.contract.test.ts` 曾按预期失败于新增审计断言，续租审核与异常单状态更新审计日志均为 `null`。
  - 绿灯：`cd E:\daodaorv\backend && npm test -- tests/admin-order-aftersale.contract.test.ts` 通过，`1` 个文件 / `2` 个测试通过。
  - 绿灯：`cd E:\daodaorv\backend && npm run typecheck` 通过。
  - 绿灯：`cd E:\daodaorv\admin-console && npm test -- tests/admin-aftersale.api.spec.ts tests/admin-aftersale-page-flow.spec.ts tests/router.spec.ts tests/app-shell-navigation.spec.ts` 通过，`4` 个文件 / `33` 个测试通过。
  - 绿灯：`cd E:\daodaorv\admin-console && npm run typecheck` 通过。
- 结论：
  - PC 管理端订单售后现在具备续租审核、事故/故障异常单处理、可选移动端跟进任务和审计追踪最小闭环；小程序端已发起的售后诉求不再只停留在用户侧真相表。
  - 后续仍需单独补退款/押金/违章保证金深度联动、维修/清洁/巡检完整任务类型、售后费用追偿、图片证据归档和客服协商记录。
## 2026-05-05 Admin Membership Package Management

- 本轮继续补齐 PC 管理端营销与会员中心缺口。小程序端已经使用真实 `/api/v1/membership/*` 会员信息、套餐、权益、购买/续费和自动续费接口；PC 管理端已新增 `/membership/packages` 页面与 `/api/admin/v1/membership/*` 管理接口，本轮补齐套餐/权益更新审计并同步为可交接节点。
- 计划与测试规格已落地：
  - `E:\daodaorv\.omx\plans\prd-2026-05-05-admin-membership-package-management.md`
  - `E:\daodaorv\.omx\plans\test-spec-2026-05-05-admin-membership-package-management.md`
- 最小实现调整：
  - `E:\daodaorv\backend\src\routes\admin-membership.ts` 暴露 `GET /api/admin/v1/membership/packages`、`PATCH /api/admin/v1/membership/packages/:id`、`GET /api/admin/v1/membership/benefits`、`PATCH /api/admin/v1/membership/benefits/:id`，继续限制 PC 管理端访问。
  - `E:\daodaorv\backend\src\routes\admin-membership.ts` 本轮新增 `AdminAuditLog(module=membership)` 写入：套餐更新写 `action=membership.package.update`、`targetType=membership_package`；权益更新写 `action=membership.benefit.update`、`targetType=membership_benefit`，并记录 before/after 与更新字段。
  - `E:\daodaorv\backend\tests\admin-membership.contract.test.ts` 锁定 admin 访问控制、套餐/权益列表、套餐更新后小程序公开套餐同步、会员购买、权益停用后公开接口隔离和两类审计日志。
  - `E:\daodaorv\admin-console\src\api\membership.ts`、`E:\daodaorv\admin-console\src\api\types.ts` 承接会员套餐/权益 API client 与类型，并清洗 query、path 和 body。
  - `E:\daodaorv\admin-console\src\modules\membership\membership-page-logic.ts`、`E:\daodaorv\admin-console\src\modules\membership\pages\MembershipPackagesPage.vue` 承接 `/membership/packages` 页面、payload 归一化、编辑草稿和更新计划 guard。
  - `E:\daodaorv\admin-console\src\router\routes.ts`、`E:\daodaorv\admin-console\src\layouts\AppShell.vue` 已接入 `/membership/packages` 路由、权限码 `membership.packages.manage`、侧边栏和标题映射。
- 四端边界：
  - 小程序端：继续消费 `/api/v1/membership/info`、`/api/v1/membership/packages`、`/api/v1/membership/benefits`、`purchase/renew` 和自动续费接口；PC 启停/编辑会通过共享真相表影响公开可见套餐和权益。
  - PC 管理端：`/membership/packages` 承接套餐、权益、价格、推荐、自动续费说明、上下架、排序和权益组合维护。
  - mobile-admin：不新增会员运营职责。
  - backend：负责持久化模型、公开读取契约、admin-only 管理接口和审计日志。
- 已执行验证：
  - 红灯：`cd E:\daodaorv\backend && npm test -- tests/admin-membership.contract.test.ts` 曾按预期失败于新增审计断言，套餐/权益更新审计日志均为 `null`。
  - 绿灯：`cd E:\daodaorv\backend && npm test -- tests/admin-membership.contract.test.ts` 通过，`1` 个文件 / `4` 个测试通过。
  - 绿灯：`cd E:\daodaorv\backend && npm run typecheck` 通过。
  - 绿灯：`cd E:\daodaorv\admin-console && npm test -- tests/admin-membership.api.spec.ts tests/admin-membership-page-flow.spec.ts tests/router.spec.ts tests/app-shell-navigation.spec.ts` 通过，`4` 个文件 / `38` 个测试通过。
  - 绿灯：`cd E:\daodaorv\admin-console && npm run typecheck` 通过。
- 结论：
  - PC 管理端会员中心现在具备套餐/权益模板维护、公开小程序契约联动和审计追踪最小闭环；会员价、权益描述、推荐套餐和自动续费展示不再只能由代码或种子数据静态控制。
  - 后续仍需单独补会员订单列表、续费账单、会员退款/对账、成长值体系、权益领取/发放/核销和邀请奖励规则管理。
## 2026-05-05 Admin Share Invite Reward Management

- This round closes the PC admin marketing gap for share promotion and invite rewards. The miniprogram continues to own the user flow through `/api/v1/share/*` and `/api/v1/invite/*`; PC admin now owns operational review and rule maintenance through `/api/admin/v1/marketing/*`.
- Plan and test spec:
  - `E:\daodaorv\.omx\plans\prd-2026-05-05-admin-share-invite-reward-management.md`
  - `E:\daodaorv\.omx\plans\test-spec-2026-05-05-admin-share-invite-reward-management.md`
- Backend changes:
  - `E:\daodaorv\backend\src\routes\admin-marketing-share-invite.ts` adds `GET /api/admin/v1/marketing/share-invite/summary`, `GET /api/admin/v1/marketing/share-records`, `GET /api/admin/v1/marketing/invite-rewards`, `PATCH /api/admin/v1/marketing/invite-rewards/:id/status`, `GET /api/admin/v1/marketing/share-achievements`, and `PATCH /api/admin/v1/marketing/share-achievements/:id`.
  - `E:\daodaorv\backend\src\app.ts` registers the admin marketing route group under `/api/admin/v1/*`.
  - Invite reward status updates write `AdminAuditLog(module=marketing, action=marketing.invite_reward.status.update, targetType=invite_reward_ledger)`.
  - Share achievement rule updates write `AdminAuditLog(module=marketing, action=marketing.share_achievement.update, targetType=share_achievement_definition)`.
- PC admin changes:
  - `E:\daodaorv\admin-console\src\api\share-invite.ts` and `E:\daodaorv\admin-console\src\api\types.ts` add the marketing API client and types.
  - `E:\daodaorv\admin-console\src\modules\share-invite\share-invite-page-logic.ts` and `E:\daodaorv\admin-console\src\modules\share-invite\pages\AdminShareInvitePage.vue` add summary cards, invite reward ledger review, share records, and share achievement rule editing.
  - `E:\daodaorv\admin-console\src\router\routes.ts` and `E:\daodaorv\admin-console\src\layouts\AppShell.vue` add `/marketing/share-invite`, permission metadata `marketing.share_invite.manage`, sidebar entry, and page title mapping.
- Four-end boundary:
  - Miniprogram: unchanged; existing promotion center and share achievements keep consuming `/api/v1/share/*` and `/api/v1/invite/*`.
  - PC admin: new operational surface for share records, invite reward status, and achievement rules.
  - Mobile admin: unchanged; this is a platform marketing operation, not a field fulfillment responsibility.
  - Backend: owns admin-only permissions, persistence, audit logs, and shared response normalization.
- Verification:
  - Red: `npm --prefix backend test -- tests/admin-share-invite.contract.test.ts` failed with 404 for the missing admin marketing endpoints.
  - Red: `npm --prefix admin-console test -- tests/admin-share-invite.api.spec.ts tests/admin-share-invite-page-flow.spec.ts tests/admin-share-invite-navigation.spec.ts` failed because the API module, page logic, route, and sidebar entry were absent.
  - Green: `npm --prefix backend test -- tests/admin-share-invite.contract.test.ts tests/share-invite.contract.test.ts` passed, 2 files / 6 tests.
  - Green: `npm --prefix admin-console test -- tests/admin-share-invite.api.spec.ts tests/admin-share-invite-page-flow.spec.ts tests/admin-share-invite-navigation.spec.ts tests/router.spec.ts tests/app-shell-navigation.spec.ts` passed, 5 files / 40 tests.
  - Green: `npm --prefix backend run typecheck` and `npm --prefix admin-console run typecheck` passed after explicitly allowing the admin invite-reward list filter to accept `all` while keeping reward status updates on the strict enum.
  - Green: root `npm run lint`, `npm run typecheck`, and `npm test` passed on 2026-05-05.
- Remaining gaps:
  - Invite reward rule creation, coupon issuance linkage, and first-order reward settlement were closed by the follow-up node below. Anti-abuse scoring, batch export, wallet cash crediting, and finance-grade commission settlement still need separate nodes.

## 2026-05-05 Admin Invite Reward Rule Settlement

- This round closes the next PC admin marketing gap for configurable invite reward rules, coupon-type reward linkage, and first paid rental order settlement. Miniprogram/public invite flows continue to use `/api/v1/*`; PC admin rule operations stay under `/api/admin/v1/marketing/*`.
- Plan and test spec:
  - `E:\daodaorv\.omx\plans\prd-2026-05-05-admin-invite-reward-rule-settlement.md`
  - `E:\daodaorv\.omx\plans\test-spec-2026-05-05-admin-invite-reward-rule-settlement.md`
- Backend changes:
  - `E:\daodaorv\backend\prisma\schema.prisma` adds `InviteRewardRule`, links rules to coupons, extends `InviteRewardLedger` with `rewardType`, `ruleId`, `couponId`, order metadata, `settledAt`, and `riskStatus`, and changes ledger idempotency to `@@unique([invitedAccountId, rewardSource])`.
  - `E:\daodaorv\backend\prisma\migrations\20260505233000_admin_invite_reward_rule_settlement\migration.sql` creates the rule table, ledger metadata columns/indexes, the new composite unique key, and the default register invite reward rule.
  - `E:\daodaorv\backend\prisma\seed.ts` now idempotently seeds `invite-rule-register-default`.
  - `E:\daodaorv\backend\src\services\invite-reward-service.ts` centralizes active rule lookup, registration settlement, first-order settlement, idempotent ledger creation, coupon issuance through `claimCoupon`, and risk statuses.
  - `E:\daodaorv\backend\src\routes\v1\share.ts` and `E:\daodaorv\backend\src\routes\v1\auth.ts` now settle registration invite rewards through the shared service; invite stats/records aggregate multiple ledgers per invited account.
  - `E:\daodaorv\backend\src\routes\v1\payments.ts` and `E:\daodaorv\backend\src\routes\payment-review.ts` settle `first_order_completed` invite rewards after the invited user's first paid vehicle rental order is paid or transfer-approved.
  - `E:\daodaorv\backend\src\routes\admin-marketing-share-invite.ts` adds `GET /api/admin/v1/marketing/invite-reward-rules`, `POST /api/admin/v1/marketing/invite-reward-rules`, and `PATCH /api/admin/v1/marketing/invite-reward-rules/:id`; create/update actions write `AdminAuditLog(module=marketing, action=marketing.invite_reward_rule.create|update, targetType=invite_reward_rule)`.
- PC admin changes:
  - `E:\daodaorv\admin-console\src\api\types.ts` adds invite reward rule trigger/reward types, rule records, list payloads, and create/update params; invite reward ledger types now allow rule/order/coupon/risk metadata.
  - `E:\daodaorv\admin-console\src\api\share-invite.ts` adds `fetchAdminInviteRewardRules`, `createAdminInviteRewardRule`, and `updateAdminInviteRewardRule` with path/body sanitization and malformed payload guards.
  - `E:\daodaorv\admin-console\src\modules\share-invite\share-invite-page-logic.ts` adds rule payload normalization plus guarded create/update plans.
  - `E:\daodaorv\admin-console\src\modules\share-invite\pages\AdminShareInvitePage.vue` adds the invite reward rule tab and editor drawer on the existing `/marketing/share-invite` page.
- Four-end boundary:
  - Miniprogram: unchanged route surface; registration invite binding, invite stats, and invite records keep consuming `/api/v1/invite/*`, now backed by rule-aware ledgers.
  - PC admin: owns rule list/create/update and existing reward review under `/marketing/share-invite`.
  - Mobile admin: unchanged; invite reward configuration is a platform marketing operation, not a field fulfillment workflow.
  - Backend: owns persistence, rule resolution, idempotency, coupon linkage, order settlement hooks, admin permissions, and audit logs.
- Verification:
  - Red: `npm --prefix backend test -- tests/admin-invite-reward-rule-settlement.contract.test.ts` initially failed on missing `/api/admin/v1/marketing/invite-reward-rules` and missing Prisma `inviteRewardRule` delegate/table.
  - Red: `npm --prefix admin-console test -- tests/admin-share-invite.api.spec.ts tests/admin-share-invite-page-flow.spec.ts` initially failed because rule API functions and page-logic helpers were absent.
  - Migration applied: `npm --prefix backend run prisma:generate` passed; `npm --prefix backend run prisma:deploy` applied `20260505233000_admin_invite_reward_rule_settlement`.
  - Green: `npm --prefix backend test -- tests/admin-invite-reward-rule-settlement.contract.test.ts tests/admin-share-invite.contract.test.ts tests/share-invite.contract.test.ts tests/auth.contract.test.ts` passed, 4 files / 12 tests.
  - Green: `npm --prefix admin-console test -- tests/admin-share-invite.api.spec.ts tests/admin-share-invite-page-flow.spec.ts tests/admin-share-invite-navigation.spec.ts tests/router.spec.ts tests/app-shell-navigation.spec.ts` passed, 5 files / 42 tests.
  - Green: `npm --prefix backend run typecheck` and `npm --prefix admin-console run typecheck` passed.
  - Green: root `npm run lint`, `npm run typecheck`, and `npm test` passed on 2026-05-05.
- Remaining gaps:
  - This node intentionally does not auto-credit cash rewards into wallet balance, implement full anti-abuse scoring, add batch CSV export, or produce finance-grade commission settlement statements.

## 2026-05-05 Admin Notification Template Send Log

- This round closes the PC admin notification gap for durable in-app notification templates, public/miniprogram inbox APIs, manual sends, and send-log review. Miniprogram keeps the existing `/api/v1/notifications*` contract declared by `miniprogram/api/notification.ts`; PC admin owns template and log operations under `/api/admin/v1/notifications*`.
- Plan and test spec:
  - `E:\daodaorv\.omx\plans\prd-2026-05-05-admin-notification-template-send-log.md`
  - `E:\daodaorv\.omx\plans\test-spec-2026-05-05-admin-notification-template-send-log.md`
- Backend changes:
  - `E:\daodaorv\backend\prisma\schema.prisma` adds `NotificationTemplate` and `NotificationMessage`, with optional recipient account, store, and template relations plus read/sent/status metadata.
  - `E:\daodaorv\backend\prisma\migrations\20260505234500_admin_notification_template_send_log\migration.sql` creates the notification tables/indexes, relations, and default `order_payment_success` template.
  - `E:\daodaorv\backend\prisma\seed.ts` idempotently seeds `notification-template-order-payment-success`.
  - `E:\daodaorv\backend\src\services\notification-service.ts` centralizes metadata normalization, `{{token}}` interpolation, and message persistence.
  - `E:\daodaorv\backend\src\routes\v1\notifications.ts` adds `POST /api/v1/notifications/send`, `POST /api/v1/notifications/notify-store`, `GET /api/v1/notifications`, `PUT /api/v1/notifications/:id/read`, and `GET /api/v1/notifications/unread-count`.
  - `E:\daodaorv\backend\src\routes\admin-notifications.ts` adds `GET/POST/PATCH /api/admin/v1/notifications/templates`, `GET /api/admin/v1/notifications/messages`, and `POST /api/admin/v1/notifications/messages/send`.
  - Admin create/update/send actions write `AdminAuditLog(module=notifications, action=notifications.template.create|update|notifications.message.send)`.
- PC admin changes:
  - `E:\daodaorv\admin-console\src\api\types.ts` adds notification template, message, query, create/update, and send types.
  - `E:\daodaorv\admin-console\src\api\notifications.ts` adds the PC admin notification API client with query/path/body sanitization and malformed payload guards.
  - `E:\daodaorv\admin-console\src\modules\notifications\notifications-page-logic.ts` adds payload normalization, duplicate-load guard, template create/update plans, and manual-send plan parsing for JSON metadata.
  - `E:\daodaorv\admin-console\src\modules\notifications\pages\AdminNotificationsPage.vue` adds `/notifications` for template maintenance, send-log filtering, and manual in-app sends.
  - `E:\daodaorv\admin-console\src\router\routes.ts` and `E:\daodaorv\admin-console\src\layouts\AppShell.vue` add `/notifications`, permission metadata `notifications.manage`, sidebar entry, and title mapping.
- Four-end boundary:
  - Miniprogram: existing client calls under `/api/v1/notifications*` now persist/read real notification messages; no route rename.
  - PC admin: new `/notifications` surface owns template CRUD, message filtering, and manual sends.
  - Mobile admin: unchanged; this node does not add mobile-admin notification operations.
  - Backend: owns notification persistence, public recipient read boundary, PC admin template/log/send permissions, token interpolation, and audit logs.
- Verification:
  - Red: `npm --prefix backend test -- tests/admin-notifications.contract.test.ts tests/notifications.contract.test.ts` failed with 6 expected 404s before implementation.
  - Red: `npm --prefix admin-console test -- tests/notifications.api.spec.ts tests/notifications-page-flow.spec.ts tests/router.spec.ts tests/app-shell-navigation.spec.ts` failed because the API module, page logic, route, and sidebar entry were absent.
  - Migration applied: `npm --prefix backend run prisma:generate` passed; `npm --prefix backend run prisma:deploy` applied `20260505234500_admin_notification_template_send_log`.
  - Green: `npm --prefix backend test -- tests/admin-notifications.contract.test.ts tests/notifications.contract.test.ts` passed, 2 files / 6 tests.
  - Green: `npm --prefix admin-console test -- tests/notifications.api.spec.ts tests/notifications-page-flow.spec.ts tests/router.spec.ts tests/app-shell-navigation.spec.ts` passed, 4 files / 40 tests.
  - Green: `npm --prefix backend run typecheck` and `npm --prefix admin-console run typecheck` passed.
- Remaining gaps:
  - This node intentionally does not add external SMS, WeChat service-message, push providers, retries, delivery callbacks, scheduling, segmentation, batch marketing sends, or a mobile-admin notification UI.

## 2026-05-05 Admin Aftersale Work Order Cost Link

- This round closes the next PC admin aftersale/fulfillment gap: incident reports can now be converted into typed follow-up work orders and linked vehicle operation cost records. It builds on the existing renewal/incident aftersale page instead of introducing the broader deposit, violation guarantee, insurance-claim, or finance compensation model.
- Plan and test spec:
  - `E:\daodaorv\.omx\plans\prd-2026-05-05-admin-aftersale-work-order-cost-link.md`
  - `E:\daodaorv\.omx\plans\test-spec-2026-05-05-admin-aftersale-work-order-cost-link.md`
- Backend changes:
  - `E:\daodaorv\backend\prisma\schema.prisma` links `OrderIncidentReport` to optional `FulfillmentTask` and `VehicleOperationRecord` records through `followUpTaskId` and `operationRecordId`.
  - `E:\daodaorv\backend\prisma\migrations\20260505235500_admin_aftersale_work_order_cost_link\migration.sql` adds the nullable incident links, unique indexes, and foreign keys.
  - `E:\daodaorv\backend\src\routes\admin-order-aftersale.ts` extends `PATCH /api/admin/v1/orders/incidents/:id/status` with `taskType`, `vehicleStatus`, and optional `operationRecord`, then returns linked `followUpTask` and `operationRecord` summaries in mutation/list payloads.
  - `E:\daodaorv\backend\src\routes\fulfillment.ts` recognizes `incident_followup`, `repair`, `cleaning`, `maintenance`, and `inspection` task types so PC and mobile task lists can filter and display them.
  - Incident actions continue to write `AdminAuditLog(module=orders, action=orders.incident.status.update)` with created task, operation record, vehicle, and vehicle-status metadata.
- PC admin changes:
  - `E:\daodaorv\admin-console\src\api\aftersale.ts` and `E:\daodaorv\admin-console\src\api\types.ts` send typed incident work-order, vehicle-status, and operation-record payloads.
  - `E:\daodaorv\admin-console\src\modules\aftersale\aftersale-page-logic.ts` normalizes linked operation records and guards work-order form payloads.
  - `E:\daodaorv\admin-console\src\modules\aftersale\pages\AdminAftersalePage.vue` adds repair, cleaning, and maintenance work-order actions on the existing aftersale incident table with a drawer for task/cost details.
- Four-end boundary:
  - Miniprogram: unchanged. Existing incident/fault reporting remains on current public order APIs and receives no new page or route requirement.
  - PC admin: owns incident decision, typed work-order creation, optional vehicle status linkage, and vehicle operation cost record creation.
  - Mobile admin: existing task center now displays the new task type labels and can continue accepting, progressing, and completing those tasks through `/api/ops/v1/tasks`.
  - Backend: owns persistence links, admin permissions, audit logs, fulfillment task filtering, and public-contract isolation.
- Verification:
  - Red: `npm --prefix backend test -- tests/admin-order-aftersale.contract.test.ts tests/fulfillment.contract.test.ts` initially failed because incidents still created only `incident_followup`, lacked linked operation records, and fulfillment filters ignored `repair`.
  - Red: `npm --prefix admin-console test -- tests/admin-aftersale.api.spec.ts tests/admin-aftersale-page-flow.spec.ts` initially failed because the API client omitted `taskType`/`vehicleStatus`/`operationRecord` and the page-flow helper was absent.
  - Red: `npm --prefix mobile-admin test -- tests/unit/api-logic.test.mjs` initially failed because new task type labels fell back to raw codes.
  - Migration applied: `npm --prefix backend run prisma:generate` passed; `npm --prefix backend run prisma:deploy` applied `20260505235500_admin_aftersale_work_order_cost_link`.
  - Green: `npm --prefix backend test -- tests/admin-order-aftersale.contract.test.ts tests/fulfillment.contract.test.ts` passed, 2 files / 8 tests.
  - Green: `npm --prefix admin-console test -- tests/admin-aftersale.api.spec.ts tests/admin-aftersale-page-flow.spec.ts tests/router.spec.ts tests/app-shell-navigation.spec.ts` passed, 4 files / 39 tests.
  - Green: `npm --prefix mobile-admin test -- tests/unit/api-logic.test.mjs` passed via the mobile-admin full script, 170 unit tests plus scaffold/toolchain/smoke/real-api smoke.
  - Green: `npm --prefix backend run typecheck` and `npm --prefix admin-console run typecheck` passed.
  - Green: root `npm run lint`, `npm run typecheck`, and `npm test` passed on 2026-05-05.
- Remaining gaps:
  - Full deposit and violation guarantee ledgers, insurance claims, customer compensation negotiation records, third-party vendor settlement, repair invoice review, and finance-grade refund/compensation automation remain separate nodes.

## 2026-05-06 Admin Finance Deposit Violation Ledger

- This round closes the next PC admin finance gap for rental deposits and violation guarantee ledgers. It builds on the existing payment/refund/wallet finance center and the aftersale work-order node, but keeps real third-party fund freezing, insurance claims, and compensation settlement as separate future work.
- Plan and test spec:
  - `E:\daodaorv\.omx\plans\prd-2026-05-06-admin-finance-deposit-violation-ledger.md`
  - `E:\daodaorv\.omx\plans\test-spec-2026-05-06-admin-finance-deposit-violation-ledger.md`
- Backend changes:
  - `E:\daodaorv\backend\prisma\schema.prisma` adds `OrderGuaranteeLedger` and links it to `Order`, `Account`, and optional operator `Account`.
  - `E:\daodaorv\backend\prisma\migrations\20260506011000_admin_finance_deposit_violation_ledger\migration.sql` creates the guarantee ledger table, indexes, unique guarantee number, and foreign keys.
  - `E:\daodaorv\backend\src\routes\admin-finance.ts` adds `GET /api/admin/v1/finance/guarantees`, `POST /api/admin/v1/finance/guarantees`, and `PATCH /api/admin/v1/finance/guarantees/:id/action`.
  - Guarantee ledger amounts are stored in cents and returned in yuan. `rental_deposit` and `violation_deposit` are supported. Actions are `release` and `deduct`; they update frozen, deducted, and released balances without mutating wallet balance or calling third-party payment freeze APIs.
  - Create/release/deduct actions write `AdminAuditLog(module=finance, action=finance.guarantee.create|release|deduct, targetType=order_guarantee_ledger)`.
- PC admin changes:
  - `E:\daodaorv\admin-console\src\api\finance.ts` and `E:\daodaorv\admin-console\src\api\types.ts` add the guarantee ledger API client, query types, create params, and action params.
  - `E:\daodaorv\admin-console\src\modules\finance\finance-page-logic.ts` adds guarantee payload normalization plus guarded create/action plans.
  - `E:\daodaorv\admin-console\src\modules\finance\pages\AdminFinancePage.vue` adds the "保证金台账" tab on `/finance`, including create, release, and deduct workflows.
- Four-end boundary:
  - Miniprogram: unchanged. Public `/api/v1/*` order, payment, and wallet contracts do not gain guarantee operations in this node.
  - PC admin: owns guarantee freeze ledger creation, release, deduct, and audit review under `/finance`.
  - Mobile admin: unchanged. Field fulfillment tasks do not receive finance guarantee operations.
  - Backend: owns admin-only guarantee persistence, amount/state guards, and audit traceability under `/api/admin/v1/*`.
- Verification:
  - Red: `npm --prefix backend test -- tests/admin-finance.contract.test.ts` failed with 404 for missing guarantee ledger endpoints before implementation.
  - Red: `npm --prefix admin-console test -- tests/admin-finance.api.spec.ts tests/admin-finance-page-flow.spec.ts` failed because guarantee API functions and page-flow helpers were absent.
  - Migration applied: `npm --prefix backend run prisma:generate` passed; `npm --prefix backend run prisma:deploy` applied `20260506011000_admin_finance_deposit_violation_ledger`.
  - Green: `npm --prefix backend test -- tests/admin-finance.contract.test.ts` passed, 1 file / 9 tests.
  - Green: `npm --prefix admin-console test -- tests/admin-finance.api.spec.ts tests/admin-finance-page-flow.spec.ts tests/router.spec.ts tests/app-shell-navigation.spec.ts` passed, 4 files / 45 tests.
  - Green: `npm --prefix backend run typecheck` and `npm --prefix admin-console run typecheck` passed.
  - Green: `npm --prefix mobile-admin test -- tests/unit/api-logic.test.mjs` passed via the mobile-admin full script, including 170 unit tests plus scaffold, toolchain, smoke, and real-api smoke.
  - Green: `npm --prefix miniprogram run test:contract` passed all miniprogram contract suites after hardening test cleanup to tolerate already non-cancellable historical orders.
  - Green: root `npm run lint`, `npm run typecheck`, and `npm test` passed on 2026-05-06.
- Remaining gaps:
  - Real third-party fund freeze/unfreeze, wallet cash mutation for guarantee deductions, customer-visible guarantee summaries, insurance claims, compensation negotiation records, repair invoice review, and finance-grade settlement statements remain separate nodes.

## 2026-05-06 Admin Aftersale Insurance Compensation Ledger

- This round closes the next PC admin aftersale gap for insurance-claim, customer-compensation, responsibility, and negotiation ledgers. It builds on the existing `/orders/aftersale` renewal/incident/work-order page and the finance guarantee ledger, but keeps actual refunds, wallet credits, coupon issuance, insurer integration, and guarantee deductions as separate finance-grade nodes.
- Plan and test spec:
  - `E:\daodaorv\.omx\plans\prd-2026-05-06-admin-aftersale-insurance-compensation-ledger.md`
  - `E:\daodaorv\.omx\plans\test-spec-2026-05-06-admin-aftersale-insurance-compensation-ledger.md`
- Backend changes:
  - `E:\daodaorv\backend\prisma\schema.prisma` adds `OrderIncidentResolutionLedger` and links it to `OrderIncidentReport`, `Order`, customer `Account`, and optional operator `Account`.
  - `E:\daodaorv\backend\prisma\migrations\20260506014500_admin_aftersale_insurance_compensation_ledger\migration.sql` creates the resolution ledger table, indexes, unique resolution number, and foreign keys.
  - `E:\daodaorv\backend\src\routes\admin-order-aftersale.ts` adds `GET /api/admin/v1/orders/incidents/resolutions`, `POST /api/admin/v1/orders/incidents/:id/resolution`, and `PATCH /api/admin/v1/orders/incidents/resolutions/:id/status`.
  - Resolution ledger amounts are stored in cents and returned in yuan. Supported fields include responsibility, claim status, claim amount, approved claim amount, compensation type, compensation amount, intended guarantee deduction, resolution text, negotiation summary, attachments, and status.
  - Create/status actions write `AdminAuditLog(module=orders, action=orders.incident.resolution.create|orders.incident.resolution.status.update, targetType=order_incident_resolution_ledger)`.
- PC admin changes:
  - `E:\daodaorv\admin-console\src\api\aftersale.ts` and `E:\daodaorv\admin-console\src\api\types.ts` add resolution ledger list/create/status APIs and types.
  - `E:\daodaorv\admin-console\src\modules\aftersale\aftersale-page-logic.ts` adds resolution ledger normalization plus guarded create/status plans.
  - `E:\daodaorv\admin-console\src\modules\aftersale\pages\AdminAftersalePage.vue` adds the "理赔/赔付台账" tab and an incident-side "理赔/赔付" drawer for responsibility, claim, compensation, negotiation, and attachment entry.
- Four-end boundary:
  - Miniprogram: unchanged. Existing accident/fault reporting remains under public `/api/v1/*`; no customer-visible claim summary is added in this node.
  - PC admin: owns claim/compensation/responsibility/negotiation ledger creation and status updates under `/orders/aftersale`.
  - Mobile admin: unchanged. Field staff continue to receive only fulfillment/repair/cleaning/inspection tasks, not compensation decisions.
  - Backend: owns admin-only persistence, amount conversion, immutable closed-ledger guards, and audit logs under `/api/admin/v1/*`.
- Verification:
  - Red: `npm --prefix backend test -- tests/admin-order-aftersale.contract.test.ts` failed with 404 for the missing incident resolution endpoint before implementation.
  - Red: `npm --prefix admin-console test -- tests/admin-aftersale.api.spec.ts tests/admin-aftersale-page-flow.spec.ts` failed because resolution API functions and page-flow helpers were absent.
  - Migration applied: `npm --prefix backend run prisma:generate` passed; `npm --prefix backend run prisma:deploy` applied `20260506014500_admin_aftersale_insurance_compensation_ledger`.
  - Green: `npm --prefix backend test -- tests/admin-order-aftersale.contract.test.ts` passed, 1 file / 4 tests.
  - Green: `npm --prefix backend test -- tests/admin-order-aftersale.contract.test.ts tests/fulfillment.contract.test.ts` passed, 2 files / 9 tests.
  - Green: `npm --prefix admin-console test -- tests/admin-aftersale.api.spec.ts tests/admin-aftersale-page-flow.spec.ts tests/router.spec.ts tests/app-shell-navigation.spec.ts` passed, 4 files / 42 tests.
  - Green: `npm --prefix backend run typecheck` and `npm --prefix admin-console run typecheck` passed.
  - Green: `npm --prefix mobile-admin test -- tests/unit/api-logic.test.mjs` passed via the mobile-admin full script, including 170 unit tests plus scaffold, toolchain, smoke, and real-api smoke.
  - Green: `npm --prefix miniprogram run test:contract` passed all miniprogram contract suites.
- Remaining gaps:
  - Real insurer claim submission/callbacks, repair invoice review, third-party vendor settlement, actual wallet/coupon/refund/guarantee financial posting, customer-visible claim summaries, and finance-grade compensation settlement statements remain separate nodes.

## 2026-05-06 Admin Aftersale Repair Invoice Review

- This round closes the next PC admin aftersale gap for repair invoices, repair quotes, cleaning invoices, inspection reports, and other expense evidence review. It builds on incident work orders, vehicle operation cost records, and the claim/compensation ledger, but keeps supplier settlement, tax validation, refund posting, wallet posting, and guarantee deductions as separate finance nodes.
- Plan and test spec:
  - `E:\daodaorv\.omx\plans\prd-2026-05-06-admin-aftersale-repair-invoice-review.md`
  - `E:\daodaorv\.omx\plans\test-spec-2026-05-06-admin-aftersale-repair-invoice-review.md`
- Backend changes:
  - `E:\daodaorv\backend\prisma\schema.prisma` adds `OrderIncidentExpenseReview` and links it to `OrderIncidentReport`, `Order`, customer `Account`, optional `VehicleOperationRecord`, and optional reviewer `Account`.
  - `E:\daodaorv\backend\prisma\migrations\20260506020500_admin_aftersale_repair_invoice_review\migration.sql` creates the expense review table, indexes, unique expense number, and foreign keys.
  - `E:\daodaorv\backend\src\routes\admin-order-aftersale.ts` adds `GET /api/admin/v1/orders/incidents/expenses`, `POST /api/admin/v1/orders/incidents/:id/expenses`, and `PATCH /api/admin/v1/orders/incidents/expenses/:id/review`.
  - Expense amounts are stored in cents and returned in yuan. Supported expense types are `repair_invoice`, `repair_quote`, `cleaning_invoice`, `inspection_report`, and `other`.
  - Create/review actions write `AdminAuditLog(module=orders, action=orders.incident.expense.create|orders.incident.expense.review, targetType=order_incident_expense_review)`.
- PC admin changes:
  - `E:\daodaorv\admin-console\src\api\aftersale.ts` and `E:\daodaorv\admin-console\src\api\types.ts` add expense review list/create/review APIs and types.
  - `E:\daodaorv\admin-console\src\modules\aftersale\aftersale-page-logic.ts` adds expense payload normalization plus guarded create/review plans.
  - `E:\daodaorv\admin-console\src\modules\aftersale\pages\AdminAftersalePage.vue` adds the "费用凭证审核" tab and an incident-side "费用凭证" drawer for vendor, invoice, amount, tax, operation-record link, description, and attachment entry.
- Four-end boundary:
  - Miniprogram: unchanged. Customers still report incidents and upload incident evidence only through existing public order APIs.
  - PC admin: owns expense evidence creation, invoice/quote review, approval/rejection, and audit under `/orders/aftersale`.
  - Mobile admin: unchanged. Field staff continue to execute tasks and upload field evidence; they do not review supplier invoices.
  - Backend: owns admin-only persistence, amount conversion, pending-only review guards, and audit traceability.
- Verification:
  - Red: `npm --prefix backend test -- tests/admin-order-aftersale.contract.test.ts` failed with 404 for the missing expense endpoint before implementation.
  - Red: `npm --prefix admin-console test -- tests/admin-aftersale.api.spec.ts tests/admin-aftersale-page-flow.spec.ts` failed because expense API functions and page-flow helpers were absent.
  - Migration applied: `npm --prefix backend run prisma:generate` passed; `npm --prefix backend run prisma:deploy` applied `20260506020500_admin_aftersale_repair_invoice_review`.
  - Green: `npm --prefix backend test -- tests/admin-order-aftersale.contract.test.ts` passed, 1 file / 5 tests.
  - Green: `npm --prefix backend test -- tests/admin-order-aftersale.contract.test.ts tests/fulfillment.contract.test.ts` passed, 2 files / 10 tests.
  - Green: `npm --prefix admin-console test -- tests/admin-aftersale.api.spec.ts tests/admin-aftersale-page-flow.spec.ts tests/router.spec.ts tests/app-shell-navigation.spec.ts` passed, 4 files / 44 tests.
  - Green: `npm --prefix backend run typecheck` and `npm --prefix admin-console run typecheck` passed.
  - Green: `npm --prefix mobile-admin test -- tests/unit/api-logic.test.mjs` passed via the mobile-admin full script, including 170 unit tests plus scaffold, toolchain, smoke, and real-api smoke.
  - Green: `npm --prefix miniprogram run test:contract` passed all miniprogram contract suites.
- Remaining gaps:
  - Supplier payable settlement, CSV/export reconciliation, tax invoice validation, actual insurer reimbursement, customer-visible claim/expense summaries, and finance-grade refund/compensation/guarantee posting remain separate nodes.

## 2026-05-06 Admin Aftersale Vendor Settlement Ledger

- This round closes the next PC admin aftersale gap for supplier/vendor payable settlement after repair invoice review. Approved incident expense reviews can now produce a vendor settlement ledger with payee metadata, planned pay time, attachments, and guarded status updates, while still avoiding real payment, wallet, refund, guarantee, tax-validation, or export side effects.
- Plan and test spec:
  - `E:\daodaorv\.omx\plans\prd-2026-05-06-admin-aftersale-vendor-settlement-ledger.md`
  - `E:\daodaorv\.omx\plans\test-spec-2026-05-06-admin-aftersale-vendor-settlement-ledger.md`
- Backend changes:
  - `E:\daodaorv\backend\prisma\schema.prisma` adds `OrderIncidentVendorSettlementLedger`, linked to `OrderIncidentExpenseReview`, `OrderIncidentReport`, `Order`, customer account, optional vehicle operation record, and operator account. `expenseId` is unique to prevent duplicate settlement ledgers for the same approved expense.
  - `E:\daodaorv\backend\prisma\migrations\20260506023000_admin_aftersale_vendor_settlement_ledger\migration.sql` creates the ledger table, indexes, unique constraints, and foreign keys.
  - `E:\daodaorv\backend\src\routes\admin-order-aftersale.ts` adds:
    - `GET /api/admin/v1/orders/incidents/vendor-settlements`
    - `POST /api/admin/v1/orders/incidents/expenses/:id/vendor-settlement`
    - `PATCH /api/admin/v1/orders/incidents/vendor-settlements/:id/status`
  - Amounts are stored as cents and returned as yuan. Only approved expenses can create a settlement. `paid` and `cancelled` are closed states. Audit actions are `orders.incident.vendor_settlement.create` and `orders.incident.vendor_settlement.status.update` with `targetType=order_incident_vendor_settlement_ledger`.
- PC admin changes:
  - `E:\daodaorv\admin-console\src\api\types.ts` adds vendor settlement types, list query, create params, and status update params.
  - `E:\daodaorv\admin-console\src\api\aftersale.ts` adds list/create/status APIs and request-body/query sanitization.
  - `E:\daodaorv\admin-console\src\modules\aftersale\aftersale-page-logic.ts` adds vendor settlement payload normalization plus guarded create/status plans.
  - `E:\daodaorv\admin-console\src\modules\aftersale\pages\AdminAftersalePage.vue` adds the "供应商结算台账" tab and a "生成结算" action on approved expense rows.
- Four-end boundary:
  - Miniprogram: unchanged. Customers still report incidents and upload evidence through existing public `/api/v1/*`; no customer-visible supplier settlement summary is added in this node.
  - PC admin: owns vendor payable ledger creation and status tracking under `/orders/aftersale`.
  - Mobile admin: unchanged. Field staff continue to execute follow-up tasks and upload field evidence; they do not review supplier settlement.
  - Backend: owns admin-only persistence, amount conversion, duplicate settlement guard, approved-expense guard, closed-state guard, and audit traceability.
- Verification:
  - Red: `npm --prefix backend test -- tests/admin-order-aftersale.contract.test.ts` failed with 404 for the missing vendor-settlement endpoint before implementation.
  - Red: `npm --prefix admin-console test -- tests/admin-aftersale.api.spec.ts tests/admin-aftersale-page-flow.spec.ts` failed because vendor settlement API functions and page-flow helpers were absent.
  - Green: `npm --prefix backend run prisma:generate` and `npm --prefix backend run prisma:deploy` passed and applied migration `20260506023000_admin_aftersale_vendor_settlement_ledger`.
  - Green: `npm --prefix backend test -- tests/admin-order-aftersale.contract.test.ts` passed, 1 file / 6 tests.
  - Green: `npm --prefix backend test -- tests/admin-order-aftersale.contract.test.ts tests/fulfillment.contract.test.ts` passed, 2 files / 11 tests.
  - Green: `npm --prefix admin-console test -- tests/admin-aftersale.api.spec.ts tests/admin-aftersale-page-flow.spec.ts` passed, 2 files / 13 tests.
  - Green: `npm --prefix admin-console test -- tests/admin-aftersale.api.spec.ts tests/admin-aftersale-page-flow.spec.ts tests/router.spec.ts tests/app-shell-navigation.spec.ts` passed, 4 files / 46 tests.
  - Green: `npm --prefix backend run typecheck` and `npm --prefix admin-console run typecheck` passed.
- Remaining gaps:
  - CSV/export reconciliation, tax invoice validation, actual supplier payment integration, insurer reimbursement, customer-visible claim/expense summaries, and finance-grade refund/compensation/guarantee posting remain separate nodes.

## 2026-05-06 Admin Aftersale Reconciliation Export

- This round closes the next PC admin aftersale gap for CSV/export reconciliation across incident expense reviews and vendor settlement ledgers. It keeps the export as an admin-only JSON payload with `csvText`, `rows`, `summary`, and `exportBatchNo`, without adding a long-lived export table or triggering supplier payment, wallet, refund, guarantee, insurer, or tax side effects.
- Plan and test spec:
  - `E:\daodaorv\.omx\plans\prd-2026-05-06-admin-aftersale-reconciliation-export.md`
  - `E:\daodaorv\.omx\plans\test-spec-2026-05-06-admin-aftersale-reconciliation-export.md`
- Backend changes:
  - `E:\daodaorv\backend\src\routes\admin-order-aftersale.ts` adds `GET /api/admin/v1/orders/incidents/reconciliation/export`.
  - The export reads `OrderIncidentExpenseReview` and `OrderIncidentVendorSettlementLedger`, filters by created-time range, status, expense type, order number, and vendor name, then returns normalized reconciliation rows.
  - Export rows use stable categories: `incident_expense` and `vendor_settlement`.
  - Amounts are returned in yuan; `summary` includes expense count/amount, settlement count/payable amount, and total tax amount across exported rows.
  - CSV escaping handles commas, quotes, and newlines. Each export writes `AdminAuditLog(module=orders, action=orders.incident.reconciliation.export, targetType=order_incident_reconciliation_export)`.
- PC admin changes:
  - `E:\daodaorv\admin-console\src\api\types.ts` adds incident reconciliation export query, row, summary, and payload types.
  - `E:\daodaorv\admin-console\src\api\aftersale.ts` adds `exportAdminIncidentReconciliation()` and query sanitization.
  - `E:\daodaorv\admin-console\src\modules\aftersale\aftersale-page-logic.ts` adds export payload normalization and guarded export query planning.
  - `E:\daodaorv\admin-console\src\modules\aftersale\pages\AdminAftersalePage.vue` adds a "导出对账" action in `/orders/aftersale` that downloads returned `csvText` as a CSV file.
- Four-end boundary:
  - Miniprogram: unchanged. Customers still report incidents and upload evidence through existing public `/api/v1/*`; no customer-visible claim, expense, or supplier-settlement summary is added.
  - PC admin: owns aftersale expense and vendor-settlement reconciliation export under `/orders/aftersale`.
  - Mobile admin: unchanged. Field staff continue to execute tasks and upload evidence; no export or finance review capability is added.
  - Backend: owns admin-only query, row normalization, CSV text generation, and audit traceability under `/api/admin/v1/*`.
- Verification:
  - Red: `npm --prefix backend test -- tests/admin-order-aftersale.contract.test.ts` failed with 404 for the missing reconciliation export endpoint before implementation.
  - Red: `npm --prefix admin-console test -- tests/admin-aftersale.api.spec.ts tests/admin-aftersale-page-flow.spec.ts` failed because the export API function and page-flow helpers were absent.
  - Green: `npm --prefix backend test -- tests/admin-order-aftersale.contract.test.ts` passed, 1 file / 7 tests.
  - Green: `npm --prefix admin-console test -- tests/admin-aftersale.api.spec.ts tests/admin-aftersale-page-flow.spec.ts` passed, 2 files / 15 tests.
  - Green: `npm --prefix backend test -- tests/admin-order-aftersale.contract.test.ts tests/fulfillment.contract.test.ts` passed, 2 files / 12 tests.
  - Green: `npm --prefix admin-console test -- tests/admin-aftersale.api.spec.ts tests/admin-aftersale-page-flow.spec.ts tests/router.spec.ts tests/app-shell-navigation.spec.ts` passed, 4 files / 48 tests.
  - Green: `npm --prefix backend run typecheck` and `npm --prefix admin-console run typecheck` passed.
  - Green: `npm --prefix mobile-admin test -- tests/unit/api-logic.test.mjs` passed via the mobile-admin full script, including 170 unit tests plus scaffold, toolchain, smoke, and real-api smoke.
  - Green: `npm --prefix miniprogram run test:contract` passed all miniprogram contract suites.
  - Green: root `npm run lint`, `npm run typecheck`, and `npm test` passed on 2026-05-06.
- Remaining gaps:
  - Tax invoice validation, actual supplier payment integration, insurer reimbursement, customer-visible claim/expense summaries, and finance-grade refund/compensation/guarantee posting remain separate nodes.

## 2026-05-06 Admin Aftersale Tax Invoice Validation

- This round closes the next PC admin aftersale gap for manual tax invoice validation on approved incident expense reviews. It deliberately remains a human admin validation marker and does not add OCR, third-party tax bureau verification, supplier payment, refund, wallet, guarantee, insurer, or customer-facing side effects.
- Plan and test spec:
  - `E:\daodaorv\.omx\plans\prd-2026-05-06-admin-aftersale-tax-invoice-validation.md`
  - `E:\daodaorv\.omx\plans\test-spec-2026-05-06-admin-aftersale-tax-invoice-validation.md`
- Backend changes:
  - `E:\daodaorv\backend\prisma\schema.prisma` adds tax validation fields to `OrderIncidentExpenseReview`: `taxValidationStatus`, `taxValidationRemark`, `taxValidationAttachments`, `taxValidatedAt`, and `taxValidatedById`.
  - `E:\daodaorv\backend\prisma\migrations\20260506074500_admin_aftersale_tax_invoice_validation\migration.sql` adds those columns plus the tax-validation status index.
  - `E:\daodaorv\backend\src\routes\admin-order-aftersale.ts` adds `PATCH /api/admin/v1/orders/incidents/expenses/:id/tax-validation`.
  - Only approved expense reviews can be marked. `valid` requires a non-empty invoice number. Supported states are `unchecked`, `valid`, `invalid`, and `not_applicable`.
  - Each update writes `AdminAuditLog(module=orders, action=orders.incident.expense.tax_validation.update, targetType=order_incident_expense_review)` with before/after tax validation state.
- PC admin changes:
  - `E:\daodaorv\admin-console\src\api\types.ts` adds tax validation fields on expense records plus `UpdateAdminIncidentExpenseTaxValidationParams`.
  - `E:\daodaorv\admin-console\src\api\aftersale.ts` adds `updateAdminIncidentExpenseTaxValidation()` with sanitized request body handling.
  - `E:\daodaorv\admin-console\src\modules\aftersale\aftersale-page-logic.ts` normalizes tax validation fields and adds guarded tax validation planning.
  - `E:\daodaorv\admin-console\src\modules\aftersale\pages\AdminAftersalePage.vue` shows the tax validation status on the expense review table and adds `税票有效`, `税票异常`, and `无需税票` actions for approved expenses.
- Four-end boundary:
  - Miniprogram: unchanged. Customers still submit incident reports and evidence through existing public `/api/v1/*`; no customer-visible tax validation summary is added.
  - PC admin: owns manual tax validation marking under `/orders/aftersale`.
  - Mobile admin: unchanged. Field staff still execute tasks and upload field evidence; they do not validate tax invoices.
  - Backend: owns admin-only tax validation persistence, approved-expense guard, invoice-number guard, and audit traceability under `/api/admin/v1/*`.
- Verification:
  - Red: `npm --prefix backend test -- tests/admin-order-aftersale.contract.test.ts` failed before implementation because the tax-validation endpoint was missing.
  - Red: `npm --prefix admin-console test -- tests/admin-aftersale.api.spec.ts tests/admin-aftersale-page-flow.spec.ts` failed before implementation because the API function and page-flow helper were absent.
  - Green: `npm --prefix backend run prisma:generate` and `npm --prefix backend run prisma:deploy` passed and applied migration `20260506074500_admin_aftersale_tax_invoice_validation`.
  - Green: `npm --prefix backend test -- tests/admin-order-aftersale.contract.test.ts` passed, 1 file / 8 tests.
  - Green: `npm --prefix admin-console test -- tests/admin-aftersale.api.spec.ts tests/admin-aftersale-page-flow.spec.ts` passed, 2 files / 16 tests.
  - Green: `npm --prefix backend test -- tests/admin-order-aftersale.contract.test.ts tests/fulfillment.contract.test.ts` passed, 2 files / 13 tests.
  - Green: `npm --prefix admin-console test -- tests/admin-aftersale.api.spec.ts tests/admin-aftersale-page-flow.spec.ts tests/router.spec.ts tests/app-shell-navigation.spec.ts` passed, 4 files / 49 tests.
  - Green: `npm --prefix backend run typecheck` and `npm --prefix admin-console run typecheck` passed.
  - Green: `npm --prefix mobile-admin test -- tests/unit/api-logic.test.mjs` passed via the mobile-admin full script, including 170 unit tests plus scaffold, toolchain, smoke, and real-api smoke.
  - Green: `npm --prefix miniprogram run test:contract` passed all miniprogram contract suites.
  - Green: root `npm run lint`, `npm run typecheck`, and `npm test` passed on 2026-05-06.
- Remaining gaps:
  - Real tax invoice verification/OCR/third-party tax API, actual supplier payment integration, insurer reimbursement, customer-visible claim/expense/tax summaries, and finance-grade refund/compensation/guarantee posting remain separate nodes.

## 2026-05-06 Admin Aftersale Vendor Settlement Payment Proof

- This round closes the next PC admin aftersale gap after vendor settlement ledger creation and tax invoice validation: confirmed supplier/vendor settlement ledgers can now record structured offline payment proof. The node remains a manual PC admin registration flow and intentionally does not perform real supplier payment, wallet mutation, customer refund, guarantee posting, insurer reimbursement, bank API calls, or third-party payment verification.
- Plan and test spec:
  - `E:\daodaorv\.omx\plans\prd-2026-05-06-admin-aftersale-vendor-payment-proof.md`
  - `E:\daodaorv\.omx\plans\test-spec-2026-05-06-admin-aftersale-vendor-payment-proof.md`
- Backend changes:
  - `E:\daodaorv\backend\prisma\schema.prisma` adds payment-proof fields on `OrderIncidentVendorSettlementLedger`: `paidAmount`, `paymentMethod`, `paymentReferenceNo`, `paymentProofAttachments`, `paymentRemark`, `paidAt`, and `paidById`, plus an index on `status, paidAt`.
  - `E:\daodaorv\backend\prisma\migrations\20260506080500_admin_aftersale_vendor_payment_proof\migration.sql` adds the payment-proof columns and index.
  - `E:\daodaorv\backend\src\routes\admin-order-aftersale.ts` adds `PATCH /api/admin/v1/orders/incidents/vendor-settlements/:id/payment-proof`.
  - Only `confirmed` settlement ledgers can receive payment proof. `paidAmount` must be positive and cannot exceed `payableAmount`. Amounts are stored in cents and returned in yuan.
  - Payment-proof registration sets the settlement status to `paid`, fills `paidAt/paidById`, updates `settledAt/operatedAt/operatedById`, and writes `AdminAuditLog(module=orders, action=orders.incident.vendor_settlement.payment_proof.update, targetType=order_incident_vendor_settlement_ledger)`.
- PC admin changes:
  - `E:\daodaorv\admin-console\src\api\types.ts` adds payment-proof fields and `UpdateAdminIncidentVendorSettlementPaymentProofParams`.
  - `E:\daodaorv\admin-console\src\api\aftersale.ts` adds `updateAdminIncidentVendorSettlementPaymentProof()` with trimmed strings, filtered proof attachments, required payment method/reference no, and positive paid amount validation.
  - `E:\daodaorv\admin-console\src\modules\aftersale\aftersale-page-logic.ts` normalizes payment-proof fields and adds guarded payment-proof planning.
  - `E:\daodaorv\admin-console\src\modules\aftersale\pages\AdminAftersalePage.vue` shows payment-proof summary fields in the supplier settlement ledger and replaces direct `paid` marking with a "登记付款" drawer for confirmed settlements.
- Four-end boundary:
  - Miniprogram: unchanged. Customer incident reporting, expense visibility, and order flows remain under public `/api/v1/*`; no customer-visible supplier payment proof is added.
  - PC admin: owns manual payment-proof registration under `/orders/aftersale` and `/api/admin/v1/*`.
  - Mobile admin: unchanged. Field staff continue to execute operational tasks only; they do not register supplier payments.
  - Backend: owns admin-only validation, persistence, amount conversion, status transition to `paid`, and audit traceability. No refund, guarantee, wallet, payment, or insurer tables are mutated by this node.
- Verification:
  - Red: `npm --prefix admin-console test -- tests/admin-aftersale.api.spec.ts tests/admin-aftersale-page-flow.spec.ts` failed before implementation because the payment-proof API function, normalization fields, and page-flow helper were absent.
  - Red: `npm --prefix backend test -- tests/admin-order-aftersale.contract.test.ts` failed before implementation with 404 for the missing payment-proof endpoint.
  - Green: `npm --prefix backend run prisma:generate` passed.
  - Green: `npm --prefix backend run prisma:deploy` passed and applied migration `20260506080500_admin_aftersale_vendor_payment_proof`.
  - Green: `npm --prefix admin-console test -- tests/admin-aftersale.api.spec.ts tests/admin-aftersale-page-flow.spec.ts` passed, 2 files / 18 tests.
  - Green: `npm --prefix backend test -- tests/admin-order-aftersale.contract.test.ts` passed, 1 file / 9 tests.
  - Green: `npm --prefix backend run typecheck` and `npm --prefix admin-console run typecheck` passed.
  - Green: `npm --prefix mobile-admin test -- tests/unit/api-logic.test.mjs` passed via the mobile-admin full script, including 170 unit tests plus scaffold, toolchain, smoke, and real-api smoke.
  - Green: `npm --prefix miniprogram run test:contract` passed all miniprogram contract suites.
  - Green: `npm --prefix backend test -- tests/admin-order-aftersale.contract.test.ts tests/fulfillment.contract.test.ts` passed, 2 files / 14 tests.
  - Green: `npm --prefix admin-console test -- tests/admin-aftersale.api.spec.ts tests/admin-aftersale-page-flow.spec.ts tests/router.spec.ts tests/app-shell-navigation.spec.ts` passed, 4 files / 51 tests.
  - Green: root `npm run lint`, `npm run typecheck`, and `npm test` passed on 2026-05-06.
- Remaining gaps:
  - Real supplier payment integration, bank/payment-channel callbacks, third-party proof verification, supplier-facing payment notifications, insurer reimbursement posting, customer-visible claim/expense/payment summaries, and finance-grade refund/compensation/guarantee posting remain separate nodes.

## 2026-05-06 Customer-visible Aftersale Summary

- This round closes the customer-visible aftersale summary gap after the PC admin aftersale ledgers were completed. User-owned order detail payloads now include a sanitized `aftersaleSummary`, and the miniprogram order detail page renders a compact "售后进展" card when renewal, incident, claim/compensation, expense, guarantee, or vendor-settlement progress exists.
- Plan and test spec:
  - `E:\daodaorv\.omx\plans\prd-2026-05-06-customer-visible-aftersale-summary.md`
  - `E:\daodaorv\.omx\plans\test-spec-2026-05-06-customer-visible-aftersale-summary.md`
- Backend changes:
  - `E:\daodaorv\backend\src\routes\v1\orders.ts` extends detail-only `GET /api/v1/orders/:orderIdOrOrderNo` enrichment with `aftersaleSummary`.
  - The summary reads existing `OrderExtensionRequest`, `OrderIncidentReport`, `OrderIncidentResolutionLedger`, `OrderIncidentExpenseReview`, `OrderGuaranteeLedger`, and `OrderIncidentVendorSettlementLedger` records for the current order.
  - List payloads stay lightweight. Order ownership checks stay unchanged; non-owner users still receive 404 through `assertOrderAccess`.
  - The public payload returns yuan amounts and status/count summaries, but deliberately omits supplier account names/numbers/banks, payment reference numbers, payment proof attachments, tax validation attachments, internal negotiation summaries, operator ids, and audit logs.
- Miniprogram changes:
  - `E:\daodaorv\miniprogram\types\order.ts` adds `OrderAftersaleSummary` and nested public summary types.
  - `E:\daodaorv\miniprogram\pages\order\aftersale-summary.ts` builds the safe display rows for renewal, incident, claim/compensation, expense review, guarantee, and processing progress.
  - `E:\daodaorv\miniprogram\pages\order\detail.vue` keeps the existing order/payment cards and adds the "售后进展" card only when `hasAftersale` is true.
  - `E:\daodaorv\miniprogram\tests\ui\aftersale-summary.test.ts` locks the display copy and verifies sensitive fields are not rendered.
- PC admin changes:
  - No new PC operation was added. `/orders/aftersale` remains the source of truth for creating/reviewing/settling aftersale ledgers.
  - Existing PC aftersale API/page-flow/router tests were rerun to guard against regression.
- Four-end boundary:
  - Miniprogram: reads sanitized aftersale progress through public `/api/v1/orders/:orderIdOrOrderNo` only; no new user-side aftersale mutation is added.
  - PC admin: continues to own renewal review, incident processing, claim/compensation, expense review, guarantee, vendor settlement, reconciliation, tax validation, and payment-proof registration under `/api/admin/v1/*`.
  - Mobile admin: unchanged. Field staff still execute operational tasks and do not receive finance, supplier-payment, or compensation decision operations.
  - Backend: owns the read-only public summary projection and keeps admin-only ledgers/actions behind `/api/admin/v1/*`.
- Verification:
  - Red: `npm --prefix backend test -- tests/orders.contract.test.ts` failed before implementation because detail payloads lacked `aftersaleSummary`.
  - Red: `npm --prefix miniprogram run test:ui` failed before implementation because `pages/order/aftersale-summary.ts` did not exist.
  - Green: `npm --prefix backend test -- tests/orders.contract.test.ts` passed, 1 file / 9 tests.
  - Green: `npm --prefix miniprogram run test:ui` passed, 73 tests.
  - Green: `npm --prefix backend run typecheck` and `npm --prefix admin-console run typecheck` passed.
  - Green: `npm --prefix admin-console test -- tests/admin-aftersale.api.spec.ts tests/admin-aftersale-page-flow.spec.ts tests/router.spec.ts tests/app-shell-navigation.spec.ts` passed, 4 files / 51 tests.
  - Green: `npm --prefix mobile-admin test -- tests/unit/api-logic.test.mjs` passed via the mobile-admin full script, including 170 unit tests plus scaffold, toolchain, smoke, and real-api smoke.
  - Green: `npm --prefix miniprogram run test:contract` passed all miniprogram contract suites.
  - Green: `npm --prefix backend test -- tests/admin-order-aftersale.contract.test.ts tests/fulfillment.contract.test.ts` passed, 2 files / 14 tests.
  - Green: root `npm run lint`, `npm run typecheck`, and `npm test` passed on 2026-05-06.
- Remaining gaps:
  - Real supplier payment integration, bank/payment-channel callbacks, third-party proof verification, insurer reimbursement posting, finance-grade refund/compensation/guarantee posting, and customer-facing detailed aftersale timelines remain separate future nodes.

## 2026-05-06 Customer-visible Aftersale Timeline

- This round closes the customer-facing detailed aftersale timeline gap that remained after the compact summary node. User-owned order detail payloads now include a sanitized `aftersaleTimeline` array, and the miniprogram order detail page renders a "售后时间线" card when public timeline events exist.
- Plan and test spec:
  - `E:\daodaorv\.omx\plans\prd-2026-05-06-customer-visible-aftersale-timeline.md`
  - `E:\daodaorv\.omx\plans\test-spec-2026-05-06-customer-visible-aftersale-timeline.md`
- Backend changes:
  - `E:\daodaorv\backend\src\routes\v1\orders.ts` extends detail-only `GET /api/v1/orders/:orderIdOrOrderNo` enrichment with `aftersaleTimeline`.
  - The timeline reads existing `OrderStatusLog`, `OrderExtensionRequest`, `OrderIncidentReport`, `FulfillmentTask` / `FulfillmentTaskLog`, `VehicleOperationRecord`, `OrderIncidentResolutionLedger`, `OrderIncidentExpenseReview`, `OrderGuaranteeLedger`, and `OrderIncidentVendorSettlementLedger` records for the current order.
  - List payloads stay lightweight and do not include the timeline. Existing ownership checks stay unchanged; non-owner users still receive 404 through `assertOrderAccess`.
  - Timeline rows use public categories: `order_status`, `renewal`, `incident_reported`, `fulfillment_task`, `vehicle_operation`, `resolution`, `expense_review`, `guarantee`, and `vendor_settlement`.
  - Timeline rows are sorted by `occurredAt` descending and capped per order. Amounts are returned in yuan.
  - Initial pending creation logs are excluded so the card focuses on meaningful order/aftersale progress.
- Miniprogram changes:
  - `E:\daodaorv\miniprogram\types\order.ts` adds `OrderAftersaleTimelineItem` and `OrderRecord.aftersaleTimeline`.
  - `E:\daodaorv\miniprogram\pages\order\aftersale-summary.ts` adds `buildAftersaleTimelineCard()` and keeps display output restricted to title, description, occurred time, amount text, and status.
  - `E:\daodaorv\miniprogram\pages\order\detail.vue` preserves the returned timeline and renders the "售后时间线" card below the compact "售后进展" card.
  - `E:\daodaorv\miniprogram\tests\ui\aftersale-summary.test.ts` locks display formatting and verifies injected sensitive fields in `meta` are not rendered.
- PC admin changes:
  - No new PC operation was added. `/orders/aftersale` remains the source of truth for creating/reviewing/settling aftersale ledgers.
  - Existing PC aftersale API/page-flow/router tests should be rerun as regression evidence.
- Four-end boundary:
  - Miniprogram: reads sanitized aftersale timeline through public `/api/v1/orders/:orderIdOrOrderNo` only; no new user-side aftersale mutation is added.
  - PC admin: continues to own renewal review, incident processing, claim/compensation, expense review, guarantee, vendor settlement, reconciliation, tax validation, and payment-proof registration under `/api/admin/v1/*`.
  - Mobile admin: unchanged. Field staff still execute operational tasks and do not receive finance, supplier-payment, or compensation decision operations.
  - Backend: owns the read-only public timeline projection and keeps admin-only ledgers/actions behind `/api/admin/v1/*`.
- Verification:
  - Red: `npm --prefix backend test -- tests/orders.contract.test.ts` failed before implementation because detail payloads lacked `aftersaleTimeline`.
  - Red: `npm --prefix miniprogram run test:ui` failed before implementation because `buildAftersaleTimelineCard()` was not exported.
  - Green: `npm --prefix backend test -- tests/orders.contract.test.ts` passed, 1 file / 9 tests.
  - Green: `npm --prefix miniprogram run test:ui` passed, 75 tests.
- Remaining gaps:
  - Real supplier payment integration, bank/payment-channel callbacks, third-party proof verification, insurer reimbursement posting, finance-grade refund/compensation/guarantee posting, and richer customer-service messaging remain separate future nodes.

## 2026-05-06 Admin System Audit Log Export

- This round closes the next system/audit management gap for PC admin: audit logs can now be exported with the same filters used by the audit-log page. It builds on the existing `AdminAuditLog` table and does not add async export jobs, object storage, email delivery, or new RBAC semantics.
- Plan and test spec:
  - `E:\daodaorv\.omx\plans\prd-2026-05-06-admin-system-audit-log-export.md`
  - `E:\daodaorv\.omx\plans\test-spec-2026-05-06-admin-system-audit-log-export.md`
- Backend changes:
  - `E:\daodaorv\backend\src\routes\admin-system.ts` adds `GET /api/admin/v1/system/audit-logs/export`.
  - The endpoint supports `module`, `action`, `actorId`, `targetType`, `targetId`, `from`, `to`, and `pageSize`.
  - The response includes `exportBatchNo`, `generatedAt`, `range`, `summary`, `rows`, and `csvText`.
  - CSV escaping handles commas, quotes, and newlines. Single export calls are capped at 1000 rows and sorted by `createdAt desc, id desc`.
  - Each export writes `AdminAuditLog(module=system, action=system.audit_logs.export, targetType=admin_audit_log_export)`.
- PC admin changes:
  - `E:\daodaorv\admin-console\src\api\types.ts` adds audit export row and payload types.
  - `E:\daodaorv\admin-console\src\api\system.ts` adds `exportSystemAuditLogs()` with the same query sanitization as the list API.
  - `E:\daodaorv\admin-console\src\modules\system\system-audit-logs-page-logic.ts` adds guarded export query planning.
  - `E:\daodaorv\admin-console\src\modules\system\pages\SystemAuditLogsPage.vue` adds a "导出" action that downloads returned CSV text.
- Four-end boundary:
  - Miniprogram: unchanged. Customer-facing app never receives admin audit export capability.
  - PC admin: owns audit-log lookup and export under `/system/audit-logs`.
  - Mobile admin: unchanged. Field staff do not receive audit-log export capability.
  - Backend: owns admin-only audit-log filtering, CSV generation, export batch numbering, and export audit traceability under `/api/admin/v1/*`.
- Verification:
  - Red: `npm --prefix backend test -- tests/admin-system.contract.test.ts` failed with 404 before implementation because the audit export endpoint was missing.
  - Red: `npm --prefix admin-console test -- tests/system.api.spec.ts tests/system-audit-logs-page-flow.spec.ts` failed before implementation because `exportSystemAuditLogs()` and `buildSystemAuditLogExportPlan()` were absent.
  - Green: `npm --prefix backend test -- tests/admin-system.contract.test.ts` passed, 1 file / 6 tests.
  - Green: `npm --prefix admin-console test -- tests/system.api.spec.ts tests/system-audit-logs-page-flow.spec.ts` passed, 2 files / 6 tests.
  - Green: `npm --prefix backend run typecheck` and `npm --prefix admin-console run typecheck` passed.
  - Green: `npm --prefix admin-console test -- tests/system.api.spec.ts tests/system-audit-logs-page-flow.spec.ts tests/router.spec.ts tests/app-shell-navigation.spec.ts` passed.
  - Green: `npm --prefix mobile-admin test -- tests/unit/api-logic.test.mjs` passed.
  - Green: `npm --prefix miniprogram run test:contract` passed.
  - Green: `npm --prefix backend test -- tests/payments.contract.test.ts` passed after confirming Docker Postgres/backend were healthy; this cleared the transient full-suite `P1001` rerun blocker.
  - Green: root `npm run lint`, `npm run typecheck`, and `npm test` passed on 2026-05-06.
- Remaining gaps:
  - Full audit retention policies, audit detail redaction rules, export background jobs, role-based permission enforcement beyond current PC admin checks, approval-flow configuration, and sensitive-operation second-factor confirmation remain separate nodes.

## 2026-05-06 Admin System Audit Log Redaction

- This round closes the audit detail redaction gap left after audit-log export. Stored `AdminAuditLog` rows remain unchanged, but system audit list/detail and export projections now redact sensitive nested payload fields before they reach PC admin page state or CSV text.
- Plan and test spec:
  - `E:\daodaorv\.omx\plans\prd-2026-05-06-admin-system-audit-log-redaction.md`
  - `E:\daodaorv\.omx\plans\test-spec-2026-05-06-admin-system-audit-log-redaction.md`
- Backend changes:
  - `E:\daodaorv\backend\src\routes\admin-system.ts` adds recursive audit payload redaction for `GET /api/admin/v1/system/audit-logs` and `GET /api/admin/v1/system/audit-logs/export`.
  - Redacted key families include identity documents, driver licenses, bank/payment account data, payment proof attachments, tax validation attachments, tokens, secrets, and passwords.
  - Export `beforeText`, `afterText`, `metadataText`, and `csvText` now contain the redacted projection while export filters, summaries, batch numbers, and export audit trace remain unchanged.
- PC admin changes:
  - `E:\daodaorv\admin-console\src\modules\system\system-audit-logs-page-logic.ts` adds the same defensive recursive redaction before audit payloads are written into page state and displayed in the detail drawer.
- Four-end boundary:
  - Miniprogram: unchanged. Customer-facing APIs never receive admin audit logs.
  - PC admin: owns sanitized audit-log lookup, detail inspection, and export under `/system/audit-logs`.
  - Mobile admin: unchanged. Field staff do not receive audit-log lookup/export capability.
  - Backend: owns admin-only audit-log projection redaction and CSV generation under `/api/admin/v1/*`; stored audit rows are not rewritten by this node.
- Verification:
  - Red: `npm --prefix backend test -- tests/admin-system.contract.test.ts` failed before implementation because list/export responses exposed `idCard`, `driverLicenseNo`, bank account, token, proof URL, and tax attachment values.
  - Red: `npm --prefix admin-console test -- tests/system-audit-logs-page-flow.spec.ts` failed before implementation because page normalization preserved raw sensitive payload fields.
  - Green: `npm --prefix backend test -- tests/admin-system.contract.test.ts` passed, 1 file / 7 tests.
  - Green: `npm --prefix admin-console test -- tests/system-audit-logs-page-flow.spec.ts` passed, 1 file / 3 tests.
  - Green: `npm --prefix admin-console test -- tests/system.api.spec.ts tests/system-audit-logs-page-flow.spec.ts tests/router.spec.ts tests/app-shell-navigation.spec.ts` passed, 4 files / 40 tests.
  - Green: `npm --prefix backend run typecheck` and `npm --prefix admin-console run typecheck` passed.
  - Green: `npm --prefix mobile-admin test -- tests/unit/api-logic.test.mjs` passed via the mobile-admin full script, including 170 unit tests plus scaffold, toolchain, smoke, and real-api smoke.
  - Green: `npm --prefix miniprogram run test:contract` passed all miniprogram contract suites.
  - Green: root `npm run lint`, `npm run typecheck`, and `npm test` passed on 2026-05-06. The first root `npm test` rerun hit a transient `P1001` database connection interruption in `tests/e2e/hosting-self-use-review.spec.ts`; Docker Postgres/backend were healthy afterward, the targeted E2E passed, and the full root test passed on rerun.
- Remaining gaps:
  - Full audit retention policy, object-storage/background export jobs, dynamic RBAC enforcement beyond current PC admin checks, approval-flow configuration, sensitive-operation second-factor confirmation, and encryption-at-rest for historical raw audit payloads remain separate nodes.

## 2026-05-06 Admin User Risk Tags

- This round closes the remaining user-center risk-marker gap after the PC admin user list/detail, driver-license review, and account freeze/restore nodes. PC admins can now mark user risk level, tags, and internal risk remark with audit traceability.
- Plan and test spec:
  - `E:\daodaorv\.omx\plans\prd-2026-05-06-admin-user-risk-tags.md`
  - `E:\daodaorv\.omx\plans\test-spec-2026-05-06-admin-user-risk-tags.md`
- Backend changes:
  - `E:\daodaorv\backend\prisma\schema.prisma` adds `riskLevel`, `riskTags`, `riskRemark`, `riskUpdatedAt`, and `riskUpdatedById` on `Account`, plus an index on `riskLevel, riskUpdatedAt`.
  - `E:\daodaorv\backend\prisma\migrations\20260506100000_admin_user_risk_tags\migration.sql` adds the risk marker columns and index.
  - `E:\daodaorv\backend\src\routes\admin-users.ts` includes normalized risk fields in PC admin user list/detail payloads and adds `PATCH /api/admin/v1/users/:id/risk`.
  - Risk levels are `normal`, `watch`, `restricted`, and `blocked`. Tags are trimmed, deduplicated, capped, and stored as JSON. Each update writes `AdminAuditLog(module=users, action=users.risk.update, targetType=account)` with before/after risk state and the required reason.
- PC admin changes:
  - `E:\daodaorv\admin-console\src\api\types.ts` adds risk marker fields and `UpdateAdminUserRiskParams`.
  - `E:\daodaorv\admin-console\src\api\users.ts` adds `updateAdminUserRisk()` with account id, risk level, tag, remark, and reason normalization.
  - `E:\daodaorv\admin-console\src\modules\users\admin-users-page-logic.ts` normalizes risk fields and adds guarded `buildAdminUserRiskUpdatePlan()`.
  - `E:\daodaorv\admin-console\src\modules\users\pages\AdminUsersPage.vue` shows risk level/tags in the user table and adds a "风险标记" dialog for updating level, tags, remark, and reason.
- Four-end boundary:
  - Miniprogram: unchanged. Customer-facing `/api/v1/*` does not expose or mutate user risk marker fields.
  - PC admin: owns manual user risk marker lookup/update under `/users` and `/api/admin/v1/*`.
  - Mobile admin: unchanged. Field staff do not update user risk markers in this node.
  - Backend: owns admin-only persistence, validation, normalization, and audit traceability. This node does not add automatic scoring, order/payment enforcement, wallet freeze mutation, or invite-relation governance.
- Verification:
  - Red: `npm --prefix backend test -- tests/admin-users.contract.test.ts` failed before implementation because `Account` lacked the risk marker fields.
  - Red: `npm --prefix admin-console test -- tests/admin-users.api.spec.ts tests/admin-users-page-flow.spec.ts` failed before implementation because `updateAdminUserRisk()` and `buildAdminUserRiskUpdatePlan()` were absent and user payload normalization lacked risk fields.
  - Green: `npm --prefix backend run prisma:generate` passed.
  - Green: `npm --prefix backend run prisma:deploy` passed and applied migration `20260506100000_admin_user_risk_tags`.
  - Green: `npm --prefix backend test -- tests/admin-users.contract.test.ts` passed, 1 file / 5 tests.
  - Green: `npm --prefix admin-console test -- tests/admin-users.api.spec.ts tests/admin-users-page-flow.spec.ts` passed, 2 files / 6 tests.
  - Green: `npm --prefix backend run typecheck` and `npm --prefix admin-console run typecheck` passed.
  - Green: `npm --prefix admin-console test -- tests/admin-users.api.spec.ts tests/admin-users-page-flow.spec.ts tests/router.spec.ts tests/app-shell-navigation.spec.ts` passed, 4 files / 39 tests.
  - Green: `npm --prefix mobile-admin test -- tests/unit/api-logic.test.mjs` passed via the mobile-admin full script, including 170 unit tests plus scaffold, toolchain, smoke, and real-api smoke.
  - Green: `npm --prefix miniprogram run test:contract` passed all miniprogram contract suites after rerunning sequentially. The first attempt was run concurrently with mobile-admin real-api smoke and failed in the shared payment proof fixture with "当前订单没有待审核的转账凭证"; the sequential rerun passed, so the issue was verification data contention rather than this node.
  - Green: root `npm run lint`, `npm run typecheck`, and `npm test` passed on 2026-05-06.
- Remaining gaps:
  - Automatic risk scoring, enforcement in order/payment/wallet flows, wallet or reward balance freeze ledger, invite relation governance, batch user export, B端/员工账号审核, and richer user asset aggregation remain separate nodes.

## 2026-05-06 Admin User Export

- This round closes the PC admin user-center batch export gap after risk markers. PC admins can export filtered customer/user rows for offline operations review, risk follow-up, and asset reconciliation without exposing sensitive document, bank, payment-proof, or contact identity details.
- Plan and test spec:
  - `E:\daodaorv\.omx\plans\prd-2026-05-06-admin-user-export.md`
  - `E:\daodaorv\.omx\plans\test-spec-2026-05-06-admin-user-export.md`
- Backend changes:
  - `E:\daodaorv\backend\src\routes\admin-users.ts` adds `GET /api/admin/v1/users/export`.
  - Export filters support `keyword`, `userType`, `status`, `riskLevel`, and `pageSize`; `riskLevel` is also supported by the shared admin user query builder.
  - Export rows include account summary fields, status, risk level/tags/remark, balance, membership summary, invite code, driver-license status, and business summary counts.
  - The response includes `exportBatchNo`, `generatedAt`, `summary`, `rows`, and `csvText`. CSV values escape commas, quotes, and newlines.
  - Each export writes `AdminAuditLog(module=users, action=users.export, targetType=account_export)` with filter metadata and row count.
- PC admin changes:
  - `E:\daodaorv\admin-console\src\api\types.ts` adds user export row/payload types.
  - `E:\daodaorv\admin-console\src\api\users.ts` adds `exportAdminUsers()` with sanitized query handling.
  - `E:\daodaorv\admin-console\src\modules\users\admin-users-page-logic.ts` adds `buildAdminUserExportPlan()`.
  - `E:\daodaorv\admin-console\src\modules\users\pages\AdminUsersPage.vue` adds risk-level filtering and a "导出" button that downloads the returned CSV text.
- Four-end boundary:
  - Miniprogram: unchanged. Customer-facing `/api/v1/*` does not expose export or risk-marker capabilities.
  - PC admin: owns filtered user export under `/users` and `/api/admin/v1/*`.
  - Mobile admin: unchanged. Field staff do not export user lists.
  - Backend: owns admin-only CSV generation, safe field projection, export batch numbering, and audit traceability.
- Verification:
  - Red: `npm --prefix backend test -- tests/admin-users.contract.test.ts` failed before implementation because `/api/admin/v1/users/export` was missing and `/export` fell through to the user detail route.
  - Red: `npm --prefix admin-console test -- tests/admin-users.api.spec.ts tests/admin-users-page-flow.spec.ts` failed before implementation because `exportAdminUsers()` and `buildAdminUserExportPlan()` were absent.
  - Green: `npm --prefix backend test -- tests/admin-users.contract.test.ts` passed, 1 file / 6 tests.
  - Green: `npm --prefix admin-console test -- tests/admin-users.api.spec.ts tests/admin-users-page-flow.spec.ts` passed, 2 files / 7 tests.
  - Green: `npm --prefix backend run typecheck` and `npm --prefix admin-console run typecheck` passed.
  - Green: `npm --prefix admin-console test -- tests/admin-users.api.spec.ts tests/admin-users-page-flow.spec.ts tests/router.spec.ts tests/app-shell-navigation.spec.ts` passed, 4 files / 40 tests.
  - Green: `npm --prefix mobile-admin test -- tests/unit/api-logic.test.mjs` passed via the mobile-admin full script, including 170 unit tests plus scaffold, toolchain, smoke, and real-api smoke.
  - Green: `npm --prefix miniprogram run test:contract` passed all miniprogram contract suites.
  - Green: root `npm run lint`, `npm run typecheck`, and `npm test` passed on 2026-05-06.
- Remaining gaps:
  - Automatic risk scoring, risk enforcement in order/payment/wallet flows, wallet or reward balance freeze ledger, invite relation governance, B端/员工账号审核, richer user asset aggregation, and async/object-storage export jobs remain separate nodes.

## 2026-05-06 Admin User Asset Aggregation

- This round closes the next read-only user-center asset aggregation gap. PC admin user detail now shows more assets already produced by miniprogram/backend flows instead of leaving operators to infer them from separate raw tables.
- Plan and test spec:
  - `E:\daodaorv\.omx\plans\prd-2026-05-06-admin-user-asset-aggregation.md`
  - `E:\daodaorv\.omx\plans\test-spec-2026-05-06-admin-user-asset-aggregation.md`
- Backend changes:
  - `E:\daodaorv\backend\src\routes\admin-users.ts` extends `GET /api/admin/v1/users/:id` with:
    - `assetOverview`: wallet transaction count, invite reward ledger count, rating review count, share record count, share view/conversion counts, and rating reward points.
    - `walletTransactions`: latest wallet ledger rows with yuan `amount` and `balanceAfter`.
    - `invite`: referrer summary and recently invited accounts.
    - `inviteRewardLedgers`: latest invite reward ledger rows with yuan `rewardAmount`.
    - `ratingReviews`: latest rating records and reward points.
    - `shareRecords`: latest share records with view/conversion counts.
  - Lists are capped to keep detail payloads bounded. This node is read-only and does not mutate wallet, rewards, invite relations, ratings, or shares.
- PC admin changes:
  - `E:\daodaorv\admin-console\src\modules\users\admin-users-page-logic.ts` adds `normalizeAdminUserDetailPayload()` and `buildUserDetailSections()`.
  - `E:\daodaorv\admin-console\src\modules\users\pages\AdminUsersPage.vue` replaces the raw JSON-only detail drawer with readable sections for asset overview, wallet, invite, ratings, and shares.
- Four-end boundary:
  - Miniprogram: unchanged. Existing `/api/v1/*` flows continue to create orders, wallet transactions, shares, ratings, and invite relations.
  - PC admin: owns read-only user asset aggregation in `/users`.
  - Mobile admin: unchanged. Field staff do not receive these customer asset views.
  - Backend: owns safe admin-only aggregation under `/api/admin/v1/users/:id`; no public payload is expanded.
- Verification:
  - Red: `npm --prefix backend test -- tests/admin-users.contract.test.ts` failed before implementation because detail payloads lacked `assetOverview`, `walletTransactions`, `invite`, `inviteRewardLedgers`, `ratingReviews`, and `shareRecords`.
  - Red: `npm --prefix admin-console test -- tests/admin-users-page-flow.spec.ts tests/admin-users.api.spec.ts` failed before implementation because detail normalization and display-section builders were absent.
  - Green: `npm --prefix backend test -- tests/admin-users.contract.test.ts` passed, 1 file / 6 tests.
  - Green: `npm --prefix admin-console test -- tests/admin-users-page-flow.spec.ts tests/admin-users.api.spec.ts` passed, 2 files / 8 tests.
  - Green: `npm --prefix backend run typecheck` and `npm --prefix admin-console run typecheck` passed.
  - Green: `npm --prefix admin-console test -- tests/admin-users.api.spec.ts tests/admin-users-page-flow.spec.ts tests/router.spec.ts tests/app-shell-navigation.spec.ts` passed, 4 files / 41 tests.
  - Green: `npm --prefix mobile-admin test -- tests/unit/api-logic.test.mjs` passed via the mobile-admin full script, including 170 unit tests plus scaffold, toolchain, smoke, and real-api smoke.
  - Green: `npm --prefix miniprogram run test:contract` passed all miniprogram contract suites.
  - Green: root `npm run lint`, `npm run typecheck`, and `npm test` passed on 2026-05-06.
- Remaining gaps:
  - Automatic risk scoring, risk enforcement in order/payment/wallet flows, wallet or reward balance freeze ledger, invite relation governance mutation, B端/员工账号审核, and deeper cross-module drill-through pages remain separate nodes.

## 2026-05-06 Admin Finance Invite Reward Settlement

- This round closes the finance-center gap between invite reward ledgers and wallet payout. PC finance can now list pending invite rewards, settle eligible cash rewards into the inviter wallet, and trace the resulting wallet transaction through reconciliation export and audit logs.
- Plan and test spec:
  - `E:\daodaorv\.omx\plans\prd-2026-05-06-admin-finance-invite-reward-settlement.md`
  - `E:\daodaorv\.omx\plans\test-spec-2026-05-06-admin-finance-invite-reward-settlement.md`
- Backend changes:
  - `E:\daodaorv\backend\src\routes\admin-finance.ts` adds `GET /api/admin/v1/finance/invite-rewards` and `POST /api/admin/v1/finance/invite-rewards/:id/settle`.
  - Eligible settlement requires `rewardStatus=pending`, `rewardType=cash`, `riskStatus=clear`, positive `rewardAmount`, and no existing `WalletTransaction(relatedType=invite_reward_ledger, relatedId=reward.id)`.
  - Settlement reuses `InviteRewardLedger`, updates the ledger to `granted` with `settledAt`, increments the inviter wallet balance, writes `WalletTransaction(type=INCOME, source=INVITE_REWARD, relatedType=invite_reward_ledger)`, and records `AdminAuditLog(module=finance, action=finance.invite_reward.settle, targetType=invite_reward_ledger)`.
  - Reconciliation export already includes wallet transactions, so invite reward income appears in existing finance export rows without a separate export pipeline.
- PC admin changes:
  - `E:\daodaorv\admin-console\src\api\finance.ts` adds `fetchAdminFinanceInviteRewards()` and `settleAdminFinanceInviteReward()` under `/admin/v1/finance/invite-rewards`.
  - `E:\daodaorv\admin-console\src\api\types.ts` extends invite reward records with optional wallet trace and adds finance settlement params.
  - `E:\daodaorv\admin-console\src\modules\finance\finance-page-logic.ts` adds invite reward normalization plus guarded settlement planning.
  - `E:\daodaorv\admin-console\src\modules\finance\pages\AdminFinancePage.vue` adds an invite reward settlement tab and settlement dialog.
- Four-end boundary:
  - Miniprogram: unchanged. Existing wallet transaction APIs show the resulting `INVITE_REWARD` income to the inviter; no customer-facing settlement action is added.
  - PC admin: owns finance reward settlement review/action under `/finance` and `/api/admin/v1/*`.
  - Mobile admin: unchanged. Field staff do not settle invite rewards.
  - Backend: owns admin-only eligibility checks, wallet mutation, idempotency guard, audit log, and reconciliation traceability.
- Verification:
  - Red: `npm --prefix backend test -- tests/admin-finance.contract.test.ts` failed before implementation because finance invite reward list/settle routes returned 404.
  - Red: `npm --prefix admin-console test -- tests/admin-finance.api.spec.ts tests/admin-finance-page-flow.spec.ts` failed before implementation because finance invite reward API and page-logic functions were missing.
  - Green: `npm --prefix backend test -- tests/admin-finance.contract.test.ts` passed, 1 file / 11 tests.
  - Green: `npm --prefix admin-console test -- tests/admin-finance.api.spec.ts tests/admin-finance-page-flow.spec.ts` passed, 2 files / 15 tests.
  - Green: `npm --prefix backend run typecheck` and `npm --prefix admin-console run typecheck` passed.
  - Green: `npm --prefix mobile-admin test -- tests/unit/api-logic.test.mjs` passed via the mobile-admin full script, including 170 unit tests plus scaffold, toolchain, smoke, and real-api smoke.
  - Green: `npm --prefix miniprogram run test:contract` passed all miniprogram contract suites.
  - Green: root `npm run lint`, `npm run typecheck`, and `npm test` passed on 2026-05-06.
- Remaining gaps:
  - Bulk invite reward settlement, coupon reward fulfillment, reward risk scoring/enforcement, invite relation governance mutation, wallet balance freeze ledger, and payout channels outside wallet remain separate nodes.

---
## 2026-05-11 DDR-54 财务渠道回调验签、重试队列与总账映射生产化

### 范围收口
- 本轮只扩展 PC 管理端 `/api/admin/v1/finance/*`，不改小程序 `/api/v1/*` 与移动运营 `/api/ops/v1/*` 响应结构。
- 新增可配置支付/保险/银行回调验签层：默认 `mode=production`，不得隐式降级到 mock；`mock`/`local_mock` 必须显式传入并使用本地 SHA-256 canonical payload digest；`production` 使用 HMAC-SHA256 canonical payload，读取 `FINANCE_PAYMENT_CALLBACK_SECRET`、`FINANCE_INSURANCE_CALLBACK_SECRET`、`FINANCE_BANK_CALLBACK_SECRET`，未配置时明确返回未启用/拒绝。
- `ChannelCallbackJob` 持久化失败原因、重试次数、下次重试时间、最终失败时间，并通过 admin audit 记录 verify/reject/retry/final_fail。
- `FinancialPostingLedger` 提供最小总账科目映射：租赁支付 `6001`、退款冲减 `6001-REFUND`、钱包往来 `2241`；对账导出行返回 `businessCategory`、`glAccountCode`、`glAccountName`、`postingNo` 与 ledger payload。
- `ReconciliationFile` 从占位 CSV 文本收束为真实文件元数据与下载契约，导出时保存 checksum、sizeBytes、rowCount、storageKey、downloadUrl 与 content。

### 接口变化（仅 PC 管理端）
- `GET /api/admin/v1/finance/channel-callback-jobs?channel&businessType&signatureStatus&processingStatus&page&pageSize`
- `POST /api/admin/v1/finance/channel-callback-jobs/verify`：默认生产验签，payload 先按 JSON key 递归排序形成 canonical 文本后计算签名。
- `POST /api/admin/v1/finance/channel-callback-jobs/{id}/retry`
- `GET /api/admin/v1/finance/reconciliation/files?channel&status&from&to&page&pageSize`
- `GET /api/admin/v1/finance/reconciliation/files/{idOrName}/download`
- `GET /api/admin/v1/finance/reconciliation/export` 继续返回 `csvText`，并新增 `file` 与 ledger mapping 字段。

### 代码与契约锚点
- `backend/prisma/schema.prisma` 新增 `FinancialPostingLedger`、`ChannelCallbackJob`、`ReconciliationFile`。
- `backend/prisma/migrations/20260511143000_admin_finance_channel_productionization/migration.sql` 新增生产化表、索引和外键。
- `backend/src/routes/admin-finance.ts` 承接验签、重试、对账文件、总账映射与审计。
- `backend/tests/admin-finance.contract.test.ts` 覆盖 mock/production 验签、重试最终失败、ledger mapping、文件列表/下载。
- `admin-console/src/api/finance.ts`、`admin-console/src/api/types.ts` 同步 PC 管理端调用字段；用户侧不受影响。
---
## 2026-05-11 DDR-55 PC Admin Ops Maturity Phase 2

- This round delivers two low-risk/high-value PC admin maturity nodes after DDR-46~DDR-52 Phase 1: home content preview/publish/rollback and notification template variable/retry operations. It does not duplicate existing coupon, membership, share-invite, or finance Phase 1 flows.
- Plan and test spec:
  - `E:\daodaorv\.omx\plans\prd-ddr-55-pc-ops-maturity-phase2.md`
  - `E:\daodaorv\.omx\plans\test-spec-ddr-55-pc-ops-maturity-phase2.md`
- Prisma model assessment:
  - No new Prisma model or migration is introduced.
  - Home content reuses existing `ContentBanner`, `ContentNotice`, and `AdminAuditLog` records for preview diff, publish audit, and rollback audit.
  - Notification operations reuse existing `NotificationTemplate`, `NotificationMessage`, and `AdminAuditLog`; retry re-renders and marks an existing failed message as sent with before/after audit evidence instead of mutating customer-side `/api/v1/*` flows.
- Backend contract changes:
  - `E:\daodaorv\backend\src\routes\admin-content.ts` adds admin-only `POST /api/admin/v1/content/home/preview`, `POST /api/admin/v1/content/home/publish`, and `POST /api/admin/v1/content/home/rollback`.
  - Home preview validates draft banners/notices, reports diff counts/details, and exposes publish impact scope for mini-program home visitors. Publish replaces active home content and records `AdminAuditLog(module=content, action=content.home.publish)`. Rollback restores a previous snapshot and records `content.home.rollback`.
  - `E:\daodaorv\backend\src\routes\admin-notifications.ts` extends `/api/admin/v1/notifications/*` with template variable validation, failed-message `failureReason` filtering, and `POST /messages/:id/retry` with audit log `notifications.message.retry`.
  - Admin endpoints remain under `/api/admin/v1/*`; user notification routes under `/api/v1/*` are unchanged.
- PC admin changes:
  - `E:\daodaorv\admin-console\src\api\content.ts` and `E:\daodaorv\admin-console\src\api\notifications.ts` add the new admin API helpers with request payload normalization.
  - `E:\daodaorv\admin-console\src\api\types.ts` adds home preview/publish/rollback and notification validation/retry payload types.
  - `E:\daodaorv\admin-console\src\modules\content\pages\HomeContentPage.vue` adds preview difference, validation issue, impact scope, publish snapshot, and rollback reason UI with publish permission guard.
  - `E:\daodaorv\admin-console\src\modules\notifications\pages\AdminNotificationsPage.vue` adds template variable validation guidance, failure reason filtering, and failed-message retry entry with permission-aware operator feedback.
- Four-end boundary:
  - Miniprogram: unchanged. Home content and notifications continue to consume existing user-side semantics; no customer action is added.
  - PC admin: owns content publishing/rollback and notification template/retry operations under `/content/home`, `/notifications`, and `/api/admin/v1/*`.
  - Mobile admin: unchanged. Field staff do not publish content or retry notification templates in this node.
  - Backend: owns admin-only validation, persistence, audit logs, and route boundary enforcement.
- Verification:
  - Green: `npm --prefix backend run prisma:generate` passed before backend typecheck after confirming existing models are sufficient.
  - Green: `npm --prefix backend run typecheck` passed.
  - Green: `npm --prefix admin-console run typecheck` passed.
  - Green: `npm --prefix admin-console run test -- content.api.spec.ts home-content-page-flow.spec.ts notifications.api.spec.ts notifications-page-flow.spec.ts` passed, 4 files / 30 tests.
  - Green: `npm --prefix backend run test -- admin-content-home.contract.test.ts admin-notifications.contract.test.ts` passed, 2 files / 9 tests.
- Remaining gaps:
  - Content gray-release segmentation, full visual page-builder version diff, notification provider delivery callbacks, bulk retry, and cross-module campaign conversion analytics remain separate nodes.
---
## 2026-05-11 DDR-56 小程序帮助/社区真实接口收束

- 本轮收束小程序帮助中心和社区评论点赞边界，保持用户侧接口只走 `/api/v1/*`。
- 帮助中心：`miniprogram/api/help.ts` 移除历史 `Mock 数据` 标记；`GET /api/v1/help/search`、`GET /api/v1/help/hot`、`POST /api/v1/help/articles/{id}/helpful` 继续对齐后端真实契约，端侧不新增 mock 回退。
- 社区评论点赞：核对 `backend/src/routes/v1/community.ts` 与 `backend/prisma/schema.prisma` 后，当前只有评论 `likeCount` 字段，没有评论 like/unlike 持久化关系或 `/api/v1/community/comments/{id}/like|unlike` 路由；小程序详情页改为“后端暂未提供评论点赞接口”的不可用说明，不伪造本地点赞成功。
- 测试同步：`miniprogram/tests/unit/source-hygiene.test.ts` 新增 help mock marker 与评论点赞不可伪造断言；`miniprogram/tests/contract/p1-community-contract.test.mjs`、`backend/tests/community.contract.test.ts` 新增评论点赞接口缺口断言，避免端侧先行伪造成功态。
---
## 2026-05-11 Mobile Admin Weak-Network Draft Compensation

- This round strengthens mobile-admin on-site reliability for `/api/ops/v1/*` only. It does not switch field workflows to PC `/api/admin/v1/*` APIs.
- Mobile-admin changes:
  - `mobile-admin/utils/task-action-drafts.mjs` and `mobile-admin/utils/task-action-drafts.js` add local draft storage under `mobileAdminTaskActionDrafts`.
  - `mobile-admin/utils/task-page-logic.mjs` saves retryable failed task status advance/completion attempts as local drafts and exposes manual retry through the existing ops status API.
  - `mobile-admin/utils/hosting-page-logic.mjs` applies the same draft/retry flow to owner-car `hosting_verify` completion.
  - `mobile-admin/pages/tasks/index.vue` and `mobile-admin/pages/hosting/index.vue` surface a Chinese weak-network draft card and manual retry button instead of silently dropping field data.
- Preserved field evidence:
  - Drafts preserve `completionResult`, `photos`, `VIN`, `signature`, `contract`, and hosting `entryResult` when those fields are present on the task/action payload.
  - Drafts also preserve replayable `submitPayload` with `completionResult` and `assetIntake`; manual retry calls `PUT /api/ops/v1/tasks/{id}/status` with the same structured payload and never marks completion locally without a real ops response.
  - Auth failures and explicit non-retryable 4xx responses are not stored as weak-network drafts; users are redirected or shown the real failure.
- Real backend contract alignment:
  - The running backend now requires `assetIntake` when completing `hosting_verify`; `mobile-admin/scripts/real-api-smoke.mjs` submits `completionResult + assetIntake` and verifies owner-car applications reach `assetStatus=onboarded` with VIN.
  - The smoke seed helpers require `MOBILE_ADMIN_SMOKE_DATABASE_URL` or `DATABASE_URL` (or local `backend/.env`) for Prisma access; they do not fall back to `.env.example` credentials and do not use unsafe raw SQL.
  - If future backend idempotency keys or server-side draft sync are needed, they should be added as an ops contract extension rather than faking success on the mobile side.
- Verification:
  - Red/green targeted coverage: `node --test mobile-admin/tests/unit/api-logic.test.mjs mobile-admin/tests/unit/task-page-flow.test.mjs mobile-admin/tests/unit/hosting-page-flow.test.mjs` passed, 64 tests.

---
## 2026-05-12 DDR-60 总集成 DDR-54~DDR-57 主线收束

- 集成范围：在独立分支 `codex/ddr-60-integrate-ddr-54-57` 合入 `ddr-54-finance-channel-productionization`、`codex/ddr-55-pc-ops-maturity-phase2`、`ddr-56-miniprogram-help-community-contract`、`ddr-57-mobile-admin-weak-network-drafts`，保留四端边界：用户侧 `/api/v1/*`、PC 管理 `/api/admin/v1/*`、移动运营 `/api/ops/v1/*`。
- 冲突收束：`docs/contract-sync.md` 的四段同步记录全部保留；Prisma migration、PC 管理端、小程序、移动管理端代码未出现内容冲突。
- 集成修复：`backend/tests/admin-content-home.contract.test.ts` 隔离首页内容夹具，避免全局种子内容影响 DDR-55 预览 diff 断言；`backend/prisma/seed.ts` 将会员权益/套餐/关系种子改为 upsert，保证小程序真实契约多轮 reseed 幂等。
- 验证通过：`git diff --check origin/main...HEAD`、`git diff --check`、`npm --prefix backend run typecheck`、`npm --prefix backend run lint`、`npm --prefix admin-console run typecheck`、`npm --prefix mobile-admin run typecheck`。
- 关联测试通过：`npm --prefix backend run test -- tests/admin-finance.contract.test.ts tests/admin-content-home.contract.test.ts tests/admin-notifications.contract.test.ts tests/community.contract.test.ts`，4 files / 29 tests；`npm --prefix admin-console run test -- admin-finance.api.spec.ts content.api.spec.ts home-content-page-flow.spec.ts notifications.api.spec.ts notifications-page-flow.spec.ts`，5 files / 40 tests；`node --test mobile-admin/tests/unit/api-logic.test.mjs mobile-admin/tests/unit/task-page-flow.test.mjs mobile-admin/tests/unit/hosting-page-flow.test.mjs`，64 tests；`node --no-warnings --experimental-strip-types --test tests/unit/source-hygiene.test.ts`，9 tests。
- 总契约通过：启动本地后端 `http://127.0.0.1:3001` 后运行 `npm run test:contract`，backend 3 files / 6 tests，小程序 P0/P1/P2 全部真实契约通过，无 Docker/DB 阻塞遗留。
