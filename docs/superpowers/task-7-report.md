# Task 7：租赁取消退款与会员权益返还审查报告

## 已确认

- 取消流程已在用户端与管理端统一读取订单 `pricingSnapshot.membershipBenefits`，返还对象只来自原订单快照；没有把权益转移到新订单或按后续出租重组。
- 返还改为复用会员权益统一 `restore` 操作：按 `rental_order + orderId` 校验业务归属、版本和已核销数量，并使用 `rental:<orderId>:restore:<entitlementId>` 幂等键，重复取消不会重复增加权益。
- 会员订单退款与租赁取消返还仍是两条独立路径；本任务只处理租赁取消的非现金权益台账，不折算现金。
- 权益过期、撤销、版本冲突或已被其他业务消耗时，租赁返还台账记录为 `needs_manual_review`，并将取消结算标记为人工复核；失败原因保留在 `errorMessage`。

## 影响范围

- `backend/src/services/membership-service.ts`
- `backend/src/routes/v1/orders.ts`
- `backend/src/routes/admin-orders.ts`

未修改准驾规则、取消金额计算、支付渠道或新订单创建逻辑。

## 验证

- 已完成静态调用方核对：用户端和管理端均传入原订单 ID，权益返还业务 ID 不会指向新订单。
- 已验证：`rental-order-rules` 隔离测试 19/19 通过；后端 typecheck 已由主 Agent 复核通过。新增取消合同断言覆盖已有 settlement 回放、会员权益快照 settlement 条件及人工复核时跳过现金退款。
- 未覆盖：真实支付渠道、生产数据和跨端浏览器验收。

## 回滚边界

仅回滚上述代码和本报告；不得删除已产生的权益事件、返还台账或支付退款记录。
