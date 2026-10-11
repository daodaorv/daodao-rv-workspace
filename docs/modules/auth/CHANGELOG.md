# 认证模块变更记录
## v0.7.0 - 2026-10-08

- 后端：`Account.avatar` URL 字段删除，新增可空唯一 `avatarAssetId` 关联 `FileAsset`；个人资料只接受当前账号上传的公共 OSS 头像资产 ID，校验 OSS、图片 MIME、`public/users/{accountId}/avatar` 目录和引用替换事务。
- 读模型：用户、社区、评价、众筹、会员、邀请、管理端等头像统一从关联资产派生展示 URL，并返回 `avatarAssetId`；第三方登录不再写入默认外部头像 URL。
- 小程序：头像上传、完善资料和编辑资料只保存资产 ID，临时路径只用于本地预览；跳过完善资料不写默认 URL。
- 验证：头像契约测试 2/2、小程序 source-hygiene 21/21、backend typecheck 通过；真实 OSS、真机和微信开发者工具仍需外部验收。
- 兼容边界：仅处理新上传头像；历史头像 URL 不迁移、不双写；未注册的旧 `modules/auth` 实现不作为当前 API 入口。
- 回滚：回退头像字段迁移、资料接口和小程序头像提交代码；不删除既有媒体对象。


## v0.6.0 - 2026-10-06

- 小程序：微信一键登录成功后，检测平台占位手机号并显示独立的微信手机号授权按钮；授权成功后再按新用户/已有用户分别进入资料完善或首页。
- 小程序：已有微信身份和 active customer account 的用户继续直接登录，不重复进入注册流程；会话失效后重新执行同一身份登录，账号状态由后端校验。
- 小程序：新用户资料页清除后端占位头像和“微信用户”默认昵称，恢复 `chooseAvatar` 与 `type="nickname"` 的用户确认流程；微信 `wx.login` 不会静默返回头像昵称，必须通过这些官方组件获取或允许用户自行设置。
- 验证：后端平台登录专项 3/3、backend typecheck 通过；真实微信登录链路返回 200/token。小程序完整构建需在项目既有微信构建入口执行，未运行生成物补丁。
- 回滚：回退登录页、资料页和本记录；无数据库迁移。

## v0.5.0 - 2026-10-06

- 后端/API：微信 `code2Session`、获取 access token、手机号兑换统一捕获网络不可达、超时和非法 JSON；微信上游不可达返回 503，响应无效返回 502，不再被全局错误处理器错误包装成 500。
- 小程序：微信基础登录继续只依赖 `wx.login` code；手机号授权仍是登录后的独立流程，手机号接口成功以返回 `phone` 判断，不依赖不存在的 token 字段。
- 验证：`platform-login.contract.test.ts` 3/3 通过；backend typecheck 通过；本机对微信接口的 `EACCES connect ...:443` 已复现并得到明确 503。真实微信网络、真机和开发者工具联调仍需外部环境验证。
- 回滚：回退本版本认证路由、前端 composable 和专项测试；无数据库迁移。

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
