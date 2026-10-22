# 新 API 分层与约定

## API 分层

- `/api/app/v1/*`：小程序公开业务和当前用户业务。
- `/api/admin/v1/*`：PC 管理端业务工作台和审核操作。
- `/api/field/v1/*`：现场人员执行任务所需的最小接口。
- `/api/system/v1/*`：系统管理、权限、字典、日志和配置。

## 约定

- API 只暴露领域服务能力，不直接暴露数据库表 CRUD。
- 列表统一返回 `items`、`total`、`page`、`pageSize`。
- 状态变更使用动作接口，例如 `/review`、`/approve`、`/assign`、`/complete`，不接受任意状态覆盖。
- 资金和订单操作必须支持幂等键。
- 错误响应统一包含机器可读 `code`、用户可见 `message`、追踪 ID。
- 内部字段、证件原文、支付密钥和供应商隐私不能进入小程序响应。
- OpenAPI 文档、权限标识和小程序端类型定义必须同批更新。

## 租赁优惠券下单契约（Phase 3）

`POST /api/v1/rentals/quote` 和 `POST /api/v1/rentals` 可选接收 `couponCode`。试算响应同时返回 `subtotalAmount`、`discountAmount`、`totalAmount` 和 `couponId`；下单必须提交与本次试算一致的 `totalAmount` 和 `priceVersion`。

服务端按当前登录用户查询可用且适用于 `rental` 的优惠券。创建订单时条件核销优惠券，并在同一事务内保存订单头的 `coupon_grant_id`、`discount_amount` 以及原价、折扣、应付金额快照。任何校验、核销或后续写入失败都会回滚，不代表真实支付已经完成。
