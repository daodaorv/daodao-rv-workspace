# 认证模块变更记录

## v0.1.0 - 2026-10-04

- 变更文档：本记录；同步真实平台登录与本地 Docker 配置事实。
- 后端/API：微信登录通过 jscode2session 和手机号兑换；支付宝登录通过 alipay.system.oauth.token；不再使用固定测试账号。
- Docker：传递微信 AppID/AppSecret；启动前执行数据库迁移，失败不启动服务。无新增 schema 或迁移。
- 验证：Compose 配置和 diff 检查通过；完整测试未取得最终结果，不标记通过；真实平台凭证、设备联调未验收。
- 已知边界：平台身份暂存手机号字段、支付宝登录依赖支付配置、身份绑定并发和认证专项测试仍待完善；不得据此认定正式登录已验收。
- 配置：AppID 已从微信工具读取并同步本地 .env；AppSecret 仅通过后端环境配置，不进入版本库。
- 回滚：回退本批认证/Docker代码；保留已创建账号和身份记录，不删除数据库数据。


## v0.2.0 - 2026-10-04

- 后端/API：平台账号使用基于渠道身份的确定性内部占位手机号，避免把 OpenID 当真实手机号；身份写入包含微信 AppID/UnionID；串行化身份创建并对 Prisma 并发冲突重试。
- 后端/API：绑定手机号要求登录、校验 bind 验证码、检查手机号归属并写入 Account 与 CustomerIdentity；绑定微信身份只依赖小程序身份配置，不再要求支付商户证书。
- 小程序：微信手机号按钮分别取得登录 code 和手机号 code，删除重复登录回退；日志不再输出授权码。
- 验证：backend typecheck 通过；platform-login.contract.test.ts 2/2 通过。真实 AppSecret、支付宝签名和真机验收仍未完成。
- 回滚：回退本版本认证路由、前端调用和专项测试；不删除已有 Account/CustomerIdentity 数据。

## v0.3.0 - 2026-10-04

- 小程序运行时：将微信基础库 `3.15.2` 固定到 `manifest.json` 源配置；隔离构建现在会拒绝空 `libVersion` 或残留 HBuilderX 运行时 socket，避免 HBuilderX 重编译后再次出现全局点击失效。
- 微信登录：继续遵循官方 `wx.login` → `auth.code2Session`，手机号授权 code 仅通过 `getuserphonenumber` 兑换，两个 code 不混用。
- 配置事实：当前 Docker 容器的 `WECHAT_MINIPROGRAM_APP_ID` 已注入，`WECHAT_MINIPROGRAM_APP_SECRET` 为空，因此 `/v1/auth/wechat-login` 返回 503 是配置门禁，不是接口参数解析错误。
- 验证：微信隔离构建与基础库/运行时门禁通过；官方文档核对完成；真实登录仍需填入当前 AppID 对应的 AppSecret。

## v0.4.0 - 2026-10-04

- 完善资料页：使用微信 chooseAvatar 与 nickname 输入组件由用户确认资料；头像上传增加独立状态，未完成前禁止保存，保留本地选择图片预览。
- 移除上传流程的全局 showLoading/hideLoading，避免成功 toast 与加载提示冲突。上传失败保留已保存头像。
- 边界：微信不支持登录时静默获取真实头像昵称；worker reportRealtimeAction 和 wasm WindowInfoChanged 警告尚无业务泄漏证据；本地上传 URL 使用 HTTP，正式环境需 HTTPS PUBLIC_BASE_URL。
- 回滚：回退 complete-info.vue；数据库无变化。
