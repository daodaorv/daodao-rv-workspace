# 认证模块变更记录

## v2026.12.15-account-session-revocation · 2026-12-15

- 更新 `docs/contract-sync.md`。两类账号状态写入接口复用账号行锁，并在一个事务中写入状态、吊销会话和记录审计。统一令牌与合作方、服务商门户令牌使用现有 Session 表，数据库结构及登录接口字段沿用原契约。
- 验收用例 `backend/tests/account-session-revocation.contract.test.ts` 覆盖客户、企业客户、合作方和员工访问与刷新、并发刷新和限制状态变更、恢复后重新登录、历史会话和旧门户令牌。用例写入前核验本次隔离 MySQL 库身份。
- `npm --prefix backend test -- account-session-revocation.contract.test.ts` 通过四项，测试库精确清理已核验。
- `npm run lint`、`npm run typecheck`、`npm run build --prefix admin-console`、`npm test` 按顺序复跑通过。后端 231 个测试文件通过，1362 项通过、4 项跳过。Chromium 40 项通过、8 项跳过，小程序 HTTP 契约和移动管理端 API 探针通过，隔离测试库均已按名称清理。
- 统一受保护请求按账号和会话主键执行一次数据库查询。门户请求额外检查当前合作方绑定。状态变更提交前已经通过鉴权的请求可能继续完成。
- 兼容和回滚：既有有效统一登录令牌继续使用。旧门户令牌上线时统一失效。回退本批代码无需结构迁移，已经落库的吊销与审计保留，回退会恢复原来的请求鉴权规则。

## v2026.12.01-ui-direction-b-batch15 · 2026-12-01

- 按已确认的第十五批线框收口小程序登录、注册、绑定手机号、重置密码，以及 PC 公开登录和移动管理端员工登录。小程序四页沿用白底黑字顶栏，页面用暖白底，链接用旅途蓝，登录子页签选中用浅橙底。登录与注册的品牌位使用官方注册字标原件。
- 小程序表单「登录」和平台一键登录各在本区保留一个橙色实心按钮。四页「获取验证码」改用描边，协议勾选保留源码暖橙。「立即注册」「确认绑定」「确认重置」为各自表单的唯一实心按钮。绑定页「暂不绑定」用描边，微信页内「绑定微信手机号」保留微信绿，页内「暂不绑定」保留透明无描边。
- PC 英雄区改用旅途蓝和暖白字，主标题及首期说明沿用源码，「进入工作台」为唯一实心。移动端「登录」顶栏为旅途蓝白字，员工登录页沿用已收口子页的卡片和按钮样式，「登录」为唯一实心。
- 保留三端各自用词及 H5 提示里的「平台」，保留业务脚本、接口、数据库结构和原有预填行为。记录中省略密码、验证码和演示账号取值。
- 本批更新认证和移动管理端模块 CHANGELOG。验证命令、退出码与定向测试结果见第十五批仓外交付说明。小程序与移动管理端需在 HBuilderX 中人工编译验证。
- 撤销本条页面改动提交后，这些页面可回到 `4789ad10b6210228722329884b864900402f6a10`。方向 B 工作树回滚点为 `a8df0fee6115b02e426ec4ccbeb790651b604701`。

## 2026-11-29 · v2026.11.29-w1-finance-auth · 短信、账号与会话

- 变更：账号验证码仅在短信发送成功后可消费。注册和邀请奖励同事务提交，省略注册密码时生成随机凭据。短信及微信绑号同步写账号与客户身份，号码被占用时拒绝写入。停用账号拒绝新会话，刷新凭据通过条件更新一次性轮换。修改支付密码沿用付款的失败计数与锁定，首次设置及短信重置通过条件写入拒绝过期并发请求。
- 文档：更新本模块 CHANGELOG 与 `docs/contract-sync.md`。
- 验证范围：auth.contract.test.ts、payment-password.unit.test.ts。本次运行结果见 W1 交付证据报告。
- 兼容边界：保留现有路由。生产账号验证码需要已批准的账号验证码模板配置，支付密码重置模板沿用现有配置。验证码仍限当前进程。
- 回滚：按批次回退到 `41d3711538de1e3a4ff2126e221ed856b71ce857` 的代码，已落账的业务流水需单独核对。

## 2026-11-23 · v2026.11.23-mini-http-session

- 小程序公共请求层 `miniprogram/utils/request.ts` 统一处理成功和失败回调中的 HTTP 响应。支付宝收藏读取返回 401 时保留服务端提示，只有请求携带当前登录令牌才清理会话。真实网络超时沿用本地离线冷却。
- `node --test miniprogram/tests/unit/request-auth-session.test.ts` 通过 7 项，覆盖两种状态字段、迟到与匿名请求、业务错误、超时和账号不存在。回退范围为公共请求层和对应测试，无数据库和 API 契约变更。

## 2026-10-12 · remove-unregistered-auth-implementation

- 版本/日期：`2026.10.12-remove-unregistered-auth-implementation-v1`，2026-10-12。
- 代码/API：删除旧 `backend/src/modules/auth/` 中剩余的 `service.ts`、`schemas.ts`，以及仅供旧 service 使用的 `backend/src/utils/password.ts`、`tokens.ts`；不更改当前 `backend/src/routes/v1/auth.ts`、`backend/src/lib/auth.ts`、会话服务或已注册接口。
- 证据：旧 `modules/auth/routes.ts` 已在前批删除；当前 `backend/src/app.ts` 注册 `routes/v1/auth.ts`。全仓精确引用检索未发现四文件被当前源码、测试、seed 或脚本调用；旧 service 还包含与当前认证政策不一致的默认密码路径。
- 验证（历史快照）：后端类型检查通过；认证契约测试在 `daodao_test` 经当时 187 条迁移状态核对、隔离 seed 后 7/7 通过；根 lint 检查 823 文件，阻断项与警告均为 0。当前迁移状态和索引状态以项目治理基线及实时命令为准。
- 兼容边界：仅清除未注册的旧实现；不删除 `backend/src/lib/auth.ts` 或认证安全契约。若发现仓库外依赖，先确认调用入口与授权边界，再决定是否恢复。
- 回滚：可从 Git 历史恢复四文件；不得直接恢复已删除的旧路由或默认密码登录行为。

## v0.7.0 - 2026-10-08

- 后端：`Account.avatar` URL 字段删除，新增可空唯一 `avatarAssetId` 关联 `FileAsset`；个人资料只接受当前账号上传的公共 OSS 头像资产 ID，校验 OSS、图片 MIME、`public/users/{accountId}/avatar` 目录和引用替换事务。
- 读模型：用户、社区、评价、众筹、会员、邀请、管理端等头像统一从关联资产派生展示 URL，并返回 `avatarAssetId`；第三方登录不再写入默认外部头像 URL。
- 小程序：头像上传、完善资料和编辑资料只保存资产 ID，临时路径只用于本地预览；跳过完善资料不写默认 URL。
- 验证：头像契约测试 2/2、小程序 source-hygiene 21/21、backend typecheck 通过；真实 OSS、真机和微信开发者工具仍需外部验收。
- 兼容边界：仅处理新上传头像；历史头像 URL 不迁移、不双写；未注册的旧 `modules/auth` 实现不作为当前 API 入口。

# 2026-10-11（删除未注册认证旧实现）

- 版本：auth-cleanup-2026.10.11.1
- 代码：删除未被应用注册、且全仓无调用方的 `backend/src/modules/auth/routes.ts`；当前认证入口保持为 `backend/src/routes/v1/auth.ts`。
- 验证：已核对应用注册入口、源码、测试、seed、脚本和文档路径引用；删除后执行后端类型检查和认证相关契约测试。
- 兼容边界：未修改当前认证路由、数据库、登录协议或第三方回调；历史计划文档中的路径仅作为清理记录保留。
- 回滚：恢复被删除文件即可；不涉及数据库回滚。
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
