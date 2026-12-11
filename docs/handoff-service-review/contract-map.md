# 旧入口、新服务与历史数据对照

这份对照用于阶段 1 的开发交接，不是历史数据迁移规则。旧单由原引擎收尾；以下同义字段不应据此批量复制。

| 使用方 | 原入口或模块 | 新入口或模块 |
| --- | --- | --- |
| 管理台 | `/cooperation-services/rules` | 旧书签重定向至 `/value-fees/handoff-services`；开发环境默认展示新版服务项目与服务单；旧规则页仅用于显式兼容回退，不作为开发交付。路由定义见 `admin-console/src/router/routes.ts`。 |
| 门店及平台代录 | `backend/src/routes/cooperation-service-orders.ts` | `handoff-orders.ts` 处理服务单，`handoff-execution.ts` 处理现场履约，`handoff-parking.ts` 处理实际进出场。 |
| 合作商自助 | `backend/src/routes/v1/cooperation-partner-services.ts` | `v1/partner-handoff-services.ts`；合作方身份来自账号绑定，不由前端自报。 |
| 财务及对账 | `backend/src/routes/cooperation-finance.ts` | `handoff-finance.ts`；按执行店和服务行核对，不将历史合作账单视为新流水。 |

| 旧数据（Prisma 模型） | 新单的对应概念 | 不可直接迁移的原因 |
| --- | --- | --- |
| `CooperationBusinessRule.businessType/version/config`、`CooperationServiceOrder.ruleId/handoverAmountCents` | `HandoffProjectRevision.projectCode/version` 锁定项目；`externalCents/storeCents` 是同一币种下的两套单价 | 一个旧组价不包含各项目的两套价格。 |
| `CooperationServiceOrder.partnerId/storeId` | `HandoffServiceOrder.payerPartnerId` 或 `temporaryPayer`；执行店在 `HandoffServiceLine.storeId` | 付款方不是执行店；同一新单可以跨店。 |
| `CooperationServiceOrder.orderId/externalOrderNo` | `HandoffServiceOrder.platformOrderId/externalOrderNo` | 前者关联平台订单，外部编号不充当写入幂等键；外部建单按 `creatorId/requestKey` 去重并校验 `requestHash`。 |
| `CooperationParkingInterval` | `HandoffParkingInterval` | 旧开放停车段保留原归属，不得在切换时重开一个新段。 |

合成核对样本：外部临时付款方在 A 店仅办理还车，项目对外 100 元、门店标准价 50 元，无折扣。履约后付款方应付 100 元、A 店应结 50 元、平台差额 50 元；不生成发车费，也不据此认定已收款或已付门店。此例不是生产样本或业务签字。

生产数据量与在途单数由获授权的负责人使用[旧数据盘点 SQL](./legacy-inventory.sql)采集：记录观测时间、各来源和状态的数量、旧开放停车段数量，再按业务确认的在途状态汇总。实际接口消费者需结合调用日志核对；隔离库种子数量不代表生产现状。
