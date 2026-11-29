## 2026-11-29 · v2026.11.29-w0-quality-gates

- 本记录对应分享入口 PC 管理归因契约回归。测试使用专属受邀账户及台账夹具，验证成功支付 180 元扣除成功退款 30 元后净归因 150 元，以及 ROI、成本率和奖励汇总。
- `npm --prefix backend test -- admin-share-invite.contract.test.ts` 在隔离 MySQL 通过 5 项。运营 API、金额口径、奖励行为及数据库结构延续原版。
- 可将对应契约测试文件回滚至基线。回滚会恢复对共享账户夹具的依赖。

# 营销模块变更记录

## 2026-11-23 · v2026.11.23-share-delivery

- 车辆、营地、特价、优惠券和托管页面按操作时的数据分享。微信面板提供好友卡片，经授权可复制微信 URL Link 或生成带真实小程序码的海报。推广中心使用邀请码对应的注册页。
- 小程序和后端增加能力查询、链接签发及票据落地契约。账户和场景以服务器签发的 24 字符票据为准，票据有效期 30 天。租车详情打开后下单，订单归因快照记录有效票据，转化统计在创建订单事务内更新。分享接口受理、访问和下单分别统计。本次沿用既有分享记录和订单快照，无新增分享表。
- 后端读取微信系统配置。按真实开通情况设定 `WECHAT_SHARE_POSTER_ENABLED=true` 和 `WECHAT_SHARE_LINK_ENABLED=true`，未启用时不显示对应入口。确认媒体域名、当前小程序正式版本和平台配额后，用另一台真机验证卡片、链接和扫码落地。
- 验证：`node --experimental-strip-types --test miniprogram/tests/unit/share.test.ts` 13 项通过，隔离库 `npm --prefix backend test -- share-invite.contract.test.ts` 7 项通过；`share-delivery.test.ts` 签发请求参数与合成图片像素断言 1 项通过；`orders.contract.test.ts -t "attributes a real rental order"` 订单归因断言 1 项通过。未在正式应用签发链接或执行真机扫码。需在 HBuilderX 中人工编译验证。
- 回滚：关闭链接、海报能力开关可停止签发。仍在有效期的分享票据需保留落地解析直至过期；已写入订单快照的归因字段可保留。


## 2026-10-12 · invite-reward-refund-policy-document-correction

- 版本/日期：`2026.10.12-invite-reward-refund-policy-document-correction-v1`，2026-10-12。
- 文档：修正 `docs/后续开发目标与执行计划.md` 首页“退款政策未定、不得自动扣回”的过时口径，以及 `docs/项目现状总览.md` 将退款追回写成未实现的歧义；明确现有首单现金奖励追回、待追回重试和外部验收边界。代码、schema、API、数据库未修改。
- 验证：当前追回服务被租赁、销售、营地、旅游退款路径调用；独立契约测试覆盖分次退款、幂等、余额不足和不适用奖励。根 lint/typecheck 已通过；本条未运行可写契约测试，不能据此宣称真实渠道或生产对账已验收。
- 兼容与回滚：保留现行奖励台账和钱包流水，不新建政策分支；若未来业务政策调整，须同时审查退款事务、财务入口、四端契约和历史记录，不能仅回滚文案。

## 2026-10-12 · miniprogram-share-orphan-api-removal

- 版本/日期：`2026.10.12-miniprogram-share-orphan-api-removal-v1`，2026-10-12。
- 代码/API：从 `miniprogram/api/share.ts` 删除四个无当前页面、组件、store 或测试调用的包装方法：`getShareHistory`、`bindInviteRelation`、`verifyShare`、`reportAbnormalShare`。后两者指向后端未注册的路径；前两者对应后端仍有注册和契约测试的路由，后端路由未删除。
- 验证：使用索引定位 `verifyShare` 无调用方，并以当前源码精确检索复核四方法；小程序 UI/单元测试 133/133 通过，根 lint 检查 823 文件、阻断项与警告均为 0；索引刷新后当前分支 `main` 为 `ready`、健康检查无陈旧条目。写入型契约测试未对连接开发库的 3001 后端运行。
- 兼容边界：仅删小程序内部空闲包装，不改变分享记录、邀请关系或后端安全规则；防作弊/异常上报若确有未来需求，应重新设计服务端契约，不恢复失效路径。
- 回滚：可从 Git 历史恢复端侧方法；恢复前必须核对真实路由和调用方。

## 2026-09-27

- 版本：console-governance-redesign-2026-09-27
- 代码/API：优惠券中心新增真实创建草稿接口与新增表单；新建模板默认进入草稿状态，沿用现有发布、暂停、归档和作废生命周期。
- 验证：admin-console API 测试、前端类型检查；后端创建 schema 与审计日志路径已接入。
- 兼容边界：既有优惠券复制和生命周期接口保持不变；金额仍按分存储、按元展示。
- 回滚：移除新增 POST 接口和新增表单即可恢复原有复制流程。
