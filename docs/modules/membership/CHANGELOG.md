# 会员模块变更记录

## 2026-10-03

- 版本：online-payment-refund-membership-wallet-parking-2026-10-03
- 代码/API：会员购买和续费的微信/支付宝支付改为先建立待支付订单，渠道支付成功回调后才延长会员期限并发放权益；退款服务支持会员订单原路退款成功后撤销权益并恢复退款前状态。统一支付表 `BusinessOnlinePayment` 与退款表 `BusinessOnlineRefund` 同步覆盖钱包充值和静态停放扩展类型。
- 验证：`npm.cmd run prisma:generate --prefix backend`、`npm.cmd run typecheck --prefix backend` 通过；微信/支付宝真机和宝塔公网回调尚未验证。
- 兼容边界：新车、二手车、寄售、商城、众筹仅保留未开放业务类型，不创建渠道支付单；钱包充值要求 `Idempotency-Key`，支付成功前不增加余额。
- 回滚：回滚应用版本前需保留两张统一支付/退款表及已产生的渠道通知记录；不得删除真实财务流水。

## 2026-09-27

- 版本：console-governance-redesign-2026-09-27
- 代码/API：会员套餐与会员权益新增真实创建接口、审计记录和控制台新增表单；套餐创建时强制绑定已有权益。
- 验证：admin-console API 测试、前端类型检查；后端创建 schema 与 Prisma 关系写入已接入。
- 兼容边界：既有套餐/权益 PATCH 编辑和会员订单、退款、权益核销流程保持不变。
- 回滚：移除新增 POST 接口和新增表单，不影响既有记录。
