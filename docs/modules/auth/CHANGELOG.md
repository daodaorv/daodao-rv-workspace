# 认证模块变更记录

## v0.1.0 - 2026-10-04

- 变更文档：`docs/modules/auth/CHANGELOG.md`。
- 后端：微信登录通过小程序 `jscode2session` 校验真实 code；支付宝登录通过 `alipay.system.oauth.token` 校验授权码；平台身份写入 `CustomerIdentity` 并创建/复用用户会话。
- 小程序：继续使用 `uni.login` 的登录 code 与手机号授权 code 分离传递。
- 验证：已完成代码级链路审查；当前工作副本依赖未安装，根级 typecheck 无法执行，真实第三方凭证和真机联调未验证。
- 兼容边界：未配置平台 AppID/AppSecret/支付宝密钥时返回明确配置错误，不再返回固定测试账号登录成功。
- 回滚：恢复 `backend/src/routes/v1/auth.ts` 至上一版本即可回退本次平台登录逻辑。

- 审查边界：平台 ID 暂存手机号字段、支付宝登录依赖支付配置、身份绑定并发事务与专项测试仍待完成；本分支仅供审查，不满足合并或发布条件。
