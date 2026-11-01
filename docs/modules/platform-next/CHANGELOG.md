# Next 重建体系退役历史记录

## 2026-11-01 · v2026.11.01-next-retirement

- 状态：按用户明确选择退役独立 Next 体系；删除 `backend-next`、`admin-console-next` 及其 gitlink，移除小程序专属配置、路由适配和测试，现有四端继续维护。
- 数据边界：本批不删除、迁移或重置数据库，不执行历史 Next 验证/清理脚本，不承诺恢复未获取的 gitlink 主体源码。
- 文档：现行导航、环境、治理、契约及小程序 API 删除 Next 操作依赖；本文件承接两份 2026-10-18 专属实施计划的历史决议与验收边界；原计划已删除，不再保留失效实施步骤。下方版本中的路径、配置、回滚切换和验收数字仅描述当时结果，不再是现行入口。
- 验证：本批最终执行证据见[系统记录](../system/CHANGELOG.md)；本条不将历史 Maven、浏览器或 HTTP 验证计入本批。
- 回滚：可从回收站恢复两套目录，或按 Git 恢复同批删除的目录、gitlink、客户端和配置改动；历史 gitlink 指向的主体源码仍需独立可获取的源仓库，单靠空目录不可恢复运行。不涉及数据库回滚。

## 两份 2026-10-18 专属计划的结果承接

- 原文档：`2026-10-18-daodao-rv-next-foundation.md` 与 `2026-10-18-daodao-rv-next-admin-complete-implementation-plan.md`，已随 2026-11-01 退役批次删除。两份文档无独立法律原文、数据库恢复包或唯一恢复命令；任务步骤不再执行，详细版本证据继续保留在下方原 CHANGELOG。
- 历史架构决议：以小程序业务流程倒推新平台，使用 RuoYi Spring Boot/Java 17、MySQL、Redis 及 RuoYi-Vue3 TypeScript；与原 Node/Prisma 四端隔离，独立开发库 `daodao_rv_next_dev`，当时后端/PC 端口为 3811/5181，隔离 HTTP 为 3812 与随机 `daodao_test_run_*`。这些均是退役体系的历史边界，不是现行启动配置。
- 历史业务范围：平台认证、菜单、权限、审计和真实工作台；客户、门店、车辆、媒体；租赁与履约；营地、旅游和其他服务产品；托管、静态停放、众筹；内部财务资金与售后；内容增长和系统治理。历史要求使用服务端状态动作、金额快照、幂等、不可变流水及权限控制，不复制旧 schema 或建立兼容双写；不能据此认定现有四端已实现这些能力。
- 原计划截至 2026-10-20 声称已有 Maven/PC 构建、主要后台模块、本地小程序显式适配、随机临时库认证及车辆/租赁/履约/营地/旅游/托管/静态停放/众筹闭环和主要 PC 工作台只读浏览器证据；逐版本计数与闭环标识以本文件原始记录为准。本批未重跑或恢复这些环境，不将历史“已实现”声明计入本次通过。
- 原验收未覆盖边界继续保留：管理端浏览器写入动作、小程序微信运行时/真机、真实支付退款和银行、OSS/短信/电子签生产渠道、生产数据库迁移与发布。开发端保留人工验证码，禁止以伪造 token、绕过验证码或对开发库写入替代隔离验收；当时旧 PostgreSQL 编排器不可连接及真实 HTTP 跳过的结果也不等于根全量通过。
- 原计划曾要求独立数据库、秘密仅存本地、中文界面、角色与数据范围隔离；本批仅退役源码/配置/适配和专属测试，不删除历史数据库或外部对象，不产生新的生产或第三方授权。恢复边界见本文件退役记录及系统记录。

## 历史版本（以下原始记录保留）

# 新 PC 管理端平台模块变更记录

## 2.50.0 - 2026-10-19

- 扩展小程序基础租赁新后端迁移：登录用户订单列表和订单详情在显式新后端配置下读取新 API，并将若依分页响应归一化为小程序订单契约。
- 新增租赁列表归一化测试，覆盖 `rows/total/pageNum/pageSize` 到 `orders/list/pagination` 的转换。

### 验证证据

- 小程序完整 UI/契约回归：`166/166` 通过。
- H5 构建、根级 lint 和 typecheck 通过；新后端既有租赁 HTTP 闭环继续通过。

### 兼容边界与回滚说明

- 本轮只切换租赁报价、基础下单和订单读取；支付、复杂费用和真机运行时不在本轮完成范围。
- 删除 `VITE_NEXT_API_BASE_URL` 即回退原订单读取和写入链路。

## 2.49.0 - 2026-10-19

- 新增小程序基础租赁新后端适配：显式配置 `VITE_NEXT_API_BASE_URL` 时切换价格试算，并在具备 `priceVersion`、服务端 `totalAmount` 和稳定 `idempotencyKey` 时切换基础订单创建。
- 新增租赁响应归一化，兼容新后端的价格字段和订单字段；缺少契约必需字段时继续使用原链路。

### 验证证据

- 新增租赁适配专项测试并纳入 `npm run test:ui`；完整小程序回归 `165/165` 通过。
- H5 构建、根级 lint、根级 typecheck 均通过；新后端既有租赁隔离 HTTP 闭环继续通过。

### 兼容边界与回滚说明

- 本轮只切换基础报价和基础下单契约，不切换真实支付、订单支付渠道、复杂优惠费用和微信真机运行时。
- 移除 `VITE_NEXT_API_BASE_URL` 或缺少价格版本/幂等键即可回退原链路。

## 2.48.0 - 2026-10-19

- 新增静态停放客户侧续费意向接口 `POST /api/v1/hosting/static-parking/applications/{id}/renewal-intent`。
- 新增 `static_parking_renewal.idempotency_key` 及申请范围唯一约束；意向创建会冻结金额快照并写入续费来源的车辆运营日历约束。
- 小程序显式新后端模式在报价核验后创建 `created/unpaid` 意向；相同幂等键重放返回同一意向，不再同时调用旧支付写入链路。

### 验证证据

- 隔离随机库 `daodao_test_run_563ea1e2f25247c2` 通过 `STATIC_PARKING_PUBLIC_READ_PASS`，包含 `intentCode=200 duplicateCode=200`。
- 同轮认证、租赁、履约、维修、托管自用、营地、旅游、众筹和车辆公开接口闭环继续通过；临时库和 3812 已清理。
- 后端全量 Maven 测试通过；小程序 UI/契约回归 162/162 通过。

### 兼容边界与回滚说明

- 新后端模式只创建待支付意向，不代表支付成功；余额、微信/支付宝、支付凭证和退款仍未切换。
- 移除 `VITE_NEXT_API_BASE_URL` 即回退旧续费流程；回滚应用版本不删除已有续费意向或日历记录。

## 2.47.0 - 2026-10-19

- 小程序静态停放续费确认流程在显式配置 `VITE_NEXT_API_BASE_URL` 时，提交旧支付链路前先调用新后端续费报价接口，重新校验申请、结束日期、金额快照和运营日历冲突。
- 新增月份续费结束日期归一化，按目标月份最后一天处理月底日期，避免前端日期溢出。

### 验证证据

- 小程序 UI/契约回归：162/162 通过。
- H5 构建通过；根级 `npm run lint` 和 `npm run typecheck` 通过。

### 兼容边界与回滚说明

- 只新增续费前报价核验；实际续费写入、余额扣款、微信/支付宝支付及支付凭证仍由旧链路负责。
- 未配置 `VITE_NEXT_API_BASE_URL` 时，保持原续费流程；移除该变量即可回退。

## 2.46.0 - 2026-10-19

- 完成新 PC 管理端稳定登录态浏览器验收补充：客户中心、车辆主档、服务产品、租赁订单正式路由均可加载，中文菜单正常；车辆主档展示资产状态/运营状态筛选、门店维度统计和运营操作入口，租赁订单展示价格试算、幂等键和创建入口。

### 验证证据

- 浏览器访问 `http://127.0.0.1:5181/business-resources/resource/customer`、`/business-resources/resource/vehicle`、`/service-business/service-products`、`/rental-fulfillment/rental-order` 均成功进入已认证页面。
- 新后端 `3811` 与 PC 管理端 `5181` 保持隔离运行；未使用验证码绕过或伪造令牌。

### 兼容边界与回滚说明

- 本次仅为稳定登录态浏览器验收，不扩大到微信开发者工具、真机、真实支付或生产外部服务。
- 客户侧静态停放续费意向落库、支付凭证和真实支付仍待独立契约完成。

## 2.45.0 - 2026-10-19

- 新增静态停放客户侧续费报价接口 `POST /api/v1/hosting/static-parking/applications/{id}/renewal-quote`，仅校验本人有效申请、结束日期、套餐价格快照和车辆运营日历冲突，不创建续费记录、不创建支付单、不扣款。
- 小程序新增 `getNextStaticParkingRenewalQuote` 请求适配；续费写入、支付和支付凭证仍保留旧链路。

### 验证证据

- 后端 `StaticParkingPublicControllerTest` 通过。
- 随机临时库 `daodao_test_run_648a5c6bb76248fc` 输出 `STATIC_PARKING_PUBLIC_READ_PASS packageId=1 plansCode=200 applicationsCode=200 quoteCode=200 rejectCode=500`。
- 同轮认证、租赁、履约、维修、托管自用、营地、旅游、众筹、静态停放和车辆公开接口闭环均通过；3811 已重启，3812 和临时数据库已清理。

### 兼容边界与回滚说明

- 开发后端 `3811` 继续使用 `daodao_rv_next_dev` / MySQL，并保留人工验证码；隔离认证仅允许随机 `daodao_test_run_*` 数据库。
- 本接口是只读报价，不代表真实续费、支付、退款或外部资金渠道已完成；回滚应用版本即可，不删除已有申请或运营日历记录。

## 2.44.0 - 2026-10-19

- 新增静态停放客户侧新后端读取契约：套餐列表、当前用户申请列表和申请详情，路径为 `/api/v1/hosting/static-parking/plans`、`/applications` 和 `/applications/{id}`。
- 新增小程序静态停放读取适配，仅在显式配置 `VITE_NEXT_API_BASE_URL` 时切换；续费和支付仍保留旧链路。
- 新增随机临时 HTTP 读取验收，验证客户权限、套餐读取和本人申请列表。

### 验证证据

- 后端专项测试 `StaticParkingPublicControllerTest` 通过。
- 小程序静态停放适配专项测试 2 项通过；小程序 UI/契约回归 161 项通过；H5 构建通过。
- 随机临时库 `daodao_test_run_66275c4b11724bd9` 输出 `STATIC_PARKING_PUBLIC_READ_PASS packageId=1 plansCode=200 applicationsCode=200`。
- 同轮既有隔离闭环均通过；新后端已重新打包并重启 3811，开发数据库身份仍为 `daodao_rv_next_dev` / `MySQL`。

### 兼容边界与回滚说明

- 只切换套餐和本人申请读取；删除 `VITE_NEXT_API_BASE_URL` 即回退旧读取接口。
- 续费创建、支付、余额扣款、微信/支付宝渠道和真实资金流水仍不切换。

## 2.43.0 - 2026-10-19

- 扩展 `backend-next/scripts/verify-http-auth-write.ps1`：新增众筹临时 fixture 和基础认购 HTTP 闭环。
- 隔离验证覆盖募集项目列表、认购创建、同 `clientRequestId` 重复提交幂等、错误风险确认拒绝，并保持随机 `daodao_test_run_*` 数据库自动清理。
- 新增 `backend-next/scripts/SeedCrowdfundingHttpData.java`，不修改开发库内容。

### 验证证据

- PowerShell 解析通过：`POWERSHELL_PARSE_PASS`。
- 实际随机库 `daodao_test_run_0b2e7a2d2cd54bd8` 输出：`CROWDFUNDING_HTTP_CLOSURE_PASS projectId=1 subscriptionId=1 listCode=200 duplicateCode=200 rejectCode=500 amount=600`。
- 同轮既有认证、租赁、履约、营地、旅游、维修、托管自用、静态停放和车辆公开接口闭环均通过；临时端口 3812 已退出。

### 兼容边界与回滚说明

- 该 fixture 仅供随机隔离 HTTP 验收使用，开发后端 3811 仍连接 `daodao_rv_next_dev`，不关闭验证码。
- 真实钱包扣款、支付、审核、收益和提现仍不属于本次外部渠道验收。

## 2.42.0 - 2026-10-19

- 新增小程序众筹基础认购的新后端适配：显式配置新后端且风险揭示完整时，使用稳定 `clientRequestId` 调用 `/api/v1/crowdfunding/participate`。
- 认购请求保留项目份数、联系人、风险版本、风险确认文本和适当性校验边界；未完成风险确认或未配置新后端时继续使用旧链路。
- 新增众筹适配单元测试，覆盖切换条件、幂等与风险确认字段。

### 验证证据

- 众筹适配专项测试 2 项通过；小程序 UI/契约回归 159 项通过；H5 构建成功；根级 typecheck 通过。
- 认购后端已有随机临时库隔离认证与风险确认闭环；本轮未将开发库用于写入型自动化测试，未调用真实支付或钱包渠道。

### 兼容边界与回滚说明

- 移除 `VITE_NEXT_API_BASE_URL` 即回退旧众筹认购链路；读取入口和其他份额交易/提现入口不被隐式切换。
- 真实支付、钱包扣款、份额交易、提现、微信真机和第三方渠道仍需单独验收。

## 2.41.0 - 2026-10-19

- 新增小程序营地基础预订的新后端适配器：基础预订补充 `amountSnapshot` 与稳定 `idempotencyKey`，并在显式配置 `VITE_NEXT_API_BASE_URL` 时调用 `/api/v1/campsites/bookings`。
- 含保险或附加服务的营地订单继续走旧链路；新后端响应的 `id`/`totalAmount` 归一化为小程序所需的 `orderId`/`totalPrice`。
- 新增营地适配单元测试，覆盖切换条件、请求字段和响应归一化。

### 验证证据

- 营地适配专项测试 3 项通过；小程序 UI/契约回归 157 项通过。
- 小程序 H5 构建、根级 lint 和 typecheck 通过。
- 随机临时库 `daodao_test_run_07d585de72344f08` 真实 HTTP 验收通过：`CAMPSITE_HTTP_CLOSURE_PASS productId=2 orderId=3 listCode=200 duplicateCode=200 rejectCode=500 cancelCode=200 released=1`；临时库已自动清理。
- 新后端开发实例仍为 3811，`/ready/identity` 确认 `daodao_rv_next_dev` / `MySQL`；3812 临时实例已退出。

### 兼容边界与回滚说明

- 仅在显式设置 `VITE_NEXT_API_BASE_URL` 且基础订单字段完整时切换营地创建请求；移除该环境变量即可回退旧链路。
- 保险、附加服务、真实支付、退款、微信真机和第三方渠道仍未宣称完成。

## 2.40.0 - 2026-10-19

- 新增临时 MySQL 集成验证器 `backend-next/scripts/verify-calendar-isolation.ps1`，每次运行创建唯一 `daodao_test_run_*` 数据库，验证运营日历事务提交、回滚和日期重叠查询后精确删除临时库。
- 验证器不连接、不写入 `daodao_rv_next_dev`，MySQL JDBC 驱动和连接参数均可通过参数覆盖。

### 验证证据

- 实际运行脚本通过：`CALENDAR_ISOLATION_PASS database=daodao_test_run_0f3481a413fc48e78c2e6efbb21e88dc`。
- 覆盖回滚无残留、租赁/维修/静态停放/托管自用四类来源同时存在、日期区间重叠查询命中，以及只释放静态停放来源而不影响其他来源。
- 临时库由验证器 `finally` 清理；当前运行态 `/ready/identity` 仍指向 `daodao_rv_next_dev`。

### 兼容边界与回滚说明

- 该脚本是数据库级隔离验证工具，不替代完整 HTTP 端到端测试；它不调用真实支付、OSS 或第三方服务。
- 删除脚本即可回滚，不触碰任何开发数据。

## 2.39.0 - 2026-10-19

- 修复静态停放申请状态联动：`active -> expired/cancelled` 时同步释放 `vehicle_operation_calendar` 中对应的 `static_parking` 约束。
- 释放操作与申请状态更新处于同一事务，并继续写入状态审计；条件更新失败时不执行释放。
- 租赁、维修和托管自用既有的运营日历写入/释放逻辑保持不变。

### 验证证据

- `StaticParkingControllerTest` 通过，覆盖 `active -> expired/cancelled` 和非法状态边界。
- Maven `ruoyi-admin` 编译、专项测试和打包通过。
- 新后端重启后 `/ready/identity` 返回 `daodao_rv_next_dev` / `MySQL`。
- 随后执行新后端完整 Maven 测试套件：141 项通过，0 失败，0 错误。
- PC `npm.cmd run build:prod` 通过，Vite 转换 2746 个模块。

### 兼容边界与回滚说明

- 只释放来源为 `static_parking` 且仍为 `active` 的运营日历记录，不修改申请历史或其他来源约束。
- 回滚控制器、Mapper 的释放动作即可；不删除已产生的申请、日历或审计记录。

## 2.38.0 - 2026-10-19

- 新增 `media_asset_reference` 媒体资产业务引用表，记录媒体资产与社区帖子的引用关系并使用唯一约束避免重复引用。
- 社区发帖现在只允许引用当前用户拥有且处于 `active` 的媒体资产；资产不存在、已下架或不属于当前用户时整体拒绝发帖写入。
- 发帖成功后在同一事务中写入 `community_post` 与媒体引用关系，继续保留私有媒体读取授权。
- 新增迁移 `V81__phase6_media_asset_references.sql`，已应用到 `daodao_rv_next_dev`，确认引用表存在。

### 验证证据

- `CommunityControllerTest` 和 `MediaAssetAdminControllerTest` 共 2 项通过。
- Maven `ruoyi-admin` 及依赖模块编译、专项测试通过。
- 后端重新打包启动，`/ready/identity` 返回 `daodao_rv_next_dev` / `MySQL`。

### 兼容边界与回滚说明

- 仅新增新平台媒体引用事实，不回写历史社区帖子引用；历史 `asset_ids` JSON 保持只读兼容。
- 回滚需同步回退社区发帖校验、引用写入和 V81 表；不删除已有媒体文件或帖子。

## 2.37.0 - 2026-10-19

- 新增媒体资产管理工作台，支持按文件名和状态查询媒体登记、查看上传人/业务域/类型/大小等元数据。
- 新增媒体资产受控下架与恢复动作，仅允许 `active -> hidden` 和 `hidden -> active`，状态更新使用条件写入防止并发覆盖，并写入 `audit_event`。
- 新增迁移 `V80__phase6_media_admin_menu.sql`，写入媒体资产菜单、查询/管理权限，并绑定默认管理员角色。
- 媒体文件仍使用既有私有读取策略；本切片不开放存储对象直链、不删除文件本体、不接入真实 OSS。

### 验证证据

- V80 已幂等应用到 `daodao_rv_next_dev`，查询确认菜单 2010、2117、2118 存在。
- Maven `MediaAssetAdminControllerTest` 通过，后端编译通过。
- PC `npm.cmd run build:prod` 通过，Vite 转换 2746 个模块。
- 新后端重启后 `/ready` 和 `/ready/identity` 均返回 200，数据库身份为 `daodao_rv_next_dev` / `MySQL`。

### 兼容边界与回滚说明

- 仅影响新平台媒体资产登记和后台管理，不修改旧系统媒体表或文件；回滚控制器、Mapper、页面及 V80 菜单即可。
- 下架只改变登记状态，不删除物理文件；恢复动作必须经过权限校验。

## 2.36.0 - 2026-10-19

- 营地预订和旅游报名服务订单工作台新增最新支付状态展示。
- 对处于 `created` 的支付意向提供“核验通过”和“驳回支付”入口；核验通过要求登记支付渠道和外部流水号，驳回要求填写原因。
- 继续使用既有 `business:finance:review` 权限和内部人工凭证台账语义，不调用微信、支付宝、银行或其他真实支付渠道，也不直接推进订单履约状态。

### 验证证据

- Maven 后端测试通过。
- PC `npm.cmd run build:prod` 通过，Vite 转换 2744 个模块。
- 新后端已重新打包并监听 3811；`/ready` 返回 `{"status":"ready","database":true,"code":200}`，`/ready/identity` 返回开发库 `daodao_rv_next_dev` 和数据库产品 `MySQL`，未返回连接凭据。

### 兼容边界与回滚说明

- 仅增加服务订单支付状态读取和人工凭证核验入口；支付核验仍是内部台账动作，不代表第三方渠道到账。
- 回滚 Mapper 和旅游/营地两个工作台页面即可，不删除既有服务订单、支付意向或审计记录。

## 2.35.0 - 2026-10-19

- 客户中心新增受控实名审核接口 `PUT /api/admin/v1/customers/{id}/identity-review`。
- 仅允许 `pending -> verified/rejected` 和 `rejected -> pending`，实名驳回必须填写原因；使用条件更新防止并发覆盖，并写入 `audit_event`。
- PC 客户资源表新增实名通过、实名驳回和退回待审操作；证件原文仍不进入管理端写入契约。
- 新增 `CustomerIdentityReviewTest` 覆盖状态转移边界。

### 验证证据

- Maven `ruoyi-admin` 及依赖模块测试通过。
- PC `npm.cmd run build:prod` 通过，Vite 转换 2744 个模块。
- 新后端重新打包启动，`http://127.0.0.1:3811/ready` 返回 `200`。

### 兼容边界与回滚说明

- 仅更新新平台客户实名状态和审计，不保存或返回证件原文，不调用外部实名服务；回滚代码即可，保留审核审计记录。

## 2.34.0 - 2026-10-19

- 通用服务订单新增只读详情接口 `GET /api/admin/v1/service-orders/{id}`。
- PC 旅游报名工作台新增“查看详情”和“取消报名”入口；取消仅允许 `created` 状态，并通过既有容量释放事务处理。
- 详情展示线路、客户、出发日期、报名人数、金额快照、履约任务和创建时间，继续保持支付状态为内部台账语义。

### 验证证据

- Maven `ruoyi-admin` 及依赖模块测试通过。
- PC `npm.cmd run build:prod` 通过，Vite 转换 2744 个模块。
- 新后端重新打包启动，`http://127.0.0.1:3811/ready` 返回 `200`。

### 兼容边界与回滚说明

- 仅新增服务订单详情读取和旅游工作台操作入口，不改变已支付订单、不执行真实退款或第三方支付；回滚控制器、请求函数和页面入口即可。

## 2.33.0 - 2026-10-19

- 租赁用户侧价格试算和下单支持可选优惠券编码，返回原价、优惠金额、应付金额和优惠券记录 ID。
- 新增迁移 `V79__phase3_rental_coupon_transaction.sql`，为统一订单头保存优惠券记录和折扣快照。
- 租赁下单在同一事务内校验当前用户优惠券、条件核销优惠券、写入原价/折扣/应付三类金额快照；优惠券并发已被使用或任一后续写入失败时整体回滚。
- 真实支付、退款和第三方渠道仍不在本切片范围内。

### 验证证据

- Maven `ruoyi-admin` 及依赖模块测试通过。
- SQL、MyBatis 和租赁公共控制器均完成编译路径检查；V79 已通过本地 JDBC 受控应用到 `daodao_rv_next_dev`，未执行数据重置或删除。

### 兼容边界与回滚说明

- 只影响新租赁订单；历史订单的折扣字段默认 0，不改写历史优惠券记录。回滚需同步回退租赁下单代码和 V79 迁移，保留已产生的订单台账。

## 2.32.0 - 2026-10-19

- 营地预订运营工作台新增只读详情接口 `GET /api/admin/v1/campsites/bookings/{id}`。
- PC 营地预订页面新增“查看详情”入口，展示订单、客户、入住日期、人数、金额快照、状态和履约任务信息。
- 详情查询继续使用 `business:campsite-booking:list` 权限，不提供金额、支付、容量或订单状态的直接字段修改。

### 验证证据

- Maven `ruoyi-admin` 及依赖模块测试通过。
- PC `npm.cmd run build:prod` 通过，Vite 转换 2744 个模块。

### 兼容边界与回滚说明

- 仅新增只读查询和详情展示，不改变营地预订状态机、容量台账或外部支付边界；回滚控制器、请求函数和详情弹窗即可。

## 2.31.0 - 2026-10-19

- 租赁订单时间线从单一后台审计扩展为履约事件聚合视图，纳入取车交接、还车交接、统一验收和还车异常记录。
- 事件仍以只读方式从既有履约记录表查询，不改变订单状态、任务状态或审计写入规则；PC 订单时间线无需新增接口即可展示完整履约过程。
- 变更文件：`backend-next/ruoyi-platform/ruoyi-admin/src/main/resources/mapper/admin/RentalOrderMapper.xml`。

### 验证证据

- Maven `ruoyi-admin` 及依赖模块测试通过。
- SQL 聚合按订单隔离，并以事件时间和记录 ID 稳定排序；四类履约表均已由 Phase 2 迁移创建。

### 兼容边界与回滚说明

- 仅增加时间线读取结果，不回写历史记录；回滚 Mapper 查询即可恢复原审计-only 展示。

## 2.30.0 - 2026-10-19

- 修复 PC 管理端顶部菜单直接渲染历史转码污染标题的问题；顶部菜单与侧栏统一经过菜单标题编码修复，`运营日历` 等菜单不再显示为乱码。
- 变更文件：`admin-console-next/ruoyi-ui/src/layout/components/TopNav/index.vue`；复用 `src/utils/menuEncoding.ts` 白名单修复逻辑。

### 验证证据

- `node --test tests/menuEncoding.test.ts`：3 项通过。
- `npm.cmd run build:prod`：Vite 生产构建通过。

### 兼容边界与回滚说明

- 仅改变管理端菜单标题显示，不修改后端接口、数据库数据或权限；回滚前端文件即可恢复。

## 2.29.0 - 2026-10-19

- 赔付创建、审核和付款登记统一写入 `audit_event`，覆盖赔付状态、操作人、目标记录和原因。
- 赔付钱包结算与审计写入处于同一事务，失败时不会留下半完成的资金动作。

### 验证证据

- 后端全量 Maven 测试、打包、PC 生产构建和 3811 运行态验证在本切片收尾执行。

### 兼容边界与回滚说明

- 仅新增审计记录，不改写历史赔付、钱包或付款凭证；不调用外部资金渠道。

## 2.28.0 - 2026-10-19

- 赔付付款登记增加客户钱包内部结算：客户受益人会在同一事务中获得钱包 credit 和不可变赔付流水。
- 供应商等非客户受益人仍只登记内部付款凭证，不自动写入客户钱包，避免把应付账款误记为客户余额。
- 新增 `FinanceCompensationSettlementTest`，覆盖客户受益人、非客户受益人和缺失受益人边界。

### 验证证据

- 专项测试先失败后通过；后端全量测试、打包和 PC 生产构建在本切片收尾执行。

### 兼容边界与回滚说明

- 钱包入账只代表新平台内部赔付台账结算，不代表外部银行或第三方付款；赔付状态仍由条件更新控制，失败会回滚钱包和流水写入。

## 2.27.0 - 2026-10-19

- 新增众筹退款后的内部冲正动作：仅允许已登记外部退款凭证的 `recorded` 台账冲正，冲正后进入终态 `reversed`。
- 冲正事务锁定退款、买方持仓和卖方钱包，扣回卖方钱包、减少买方持仓并写入不可变借方流水；任一步骤失败整体回滚。
- 新增 `POST /api/admin/v1/crowdfunding/trades/{tradeId}/refund-requests/reverse` 和 PC“内部冲正”入口。
- 新增迁移 `V78__phase5_crowdfunding_refund_reversal.sql`，已应用到 `daodao_rv_next_dev`。

### 验证证据

- `CrowdfundingRefundReversalPolicyTest` 先失败后通过，覆盖凭证登记前拒绝、已完成交易边界和终态不可重复冲正。
- 开发库确认 `crowdfunding_refund_request.reversed_at` 字段存在；后端全量测试、打包和 PC 生产构建在本切片收尾执行。

### 兼容边界与回滚说明

- 这是新平台内部账本冲正，不代表外部退款渠道执行成功；不调用银行、微信或支付宝接口。
- 不自动改写历史退款或成交记录；如需回滚必须保留账本与审计记录并人工制定逆向迁移。

## 2.25.0 - 2026-10-19

- 新增托管车辆绑定释放动作：仅允许 `approved`、`verify_pending`、`verified` 阶段释放 `bound` 绑定，运营中的托管车辆禁止直接释放。
- 新增 `DELETE /api/admin/v1/hosting-applications/{applicationId}/vehicles/{vehicleId}`，使用条件更新保证并发下不会重复释放，并写入托管审计事件。
- PC 托管申请工作台新增“释放车辆”入口；释放只结束托管绑定，不修改车辆资产归属、门店归属或收益台账。

### 验证证据

- `HostingVehicleReleasePolicyTest` 先失败后通过，覆盖可释放状态、运营中拒绝和已释放幂等边界。
- Maven 专项测试通过；PC 生产构建和新后端运行态验证在本切片收尾执行。

### 兼容边界与回滚说明

- 仅作用于新系统；历史绑定不自动改写，运营中的绑定必须先经过后续正式转移/停运流程。
- 不调用真实支付、收益、提现或第三方渠道；回滚代码即可，数据库绑定历史保留不删除。

## 2.26.0 - 2026-10-19

- 新增托管车辆转移动作：源申请和目标申请均须处于 `approved`、`verify_pending` 或 `verified`，且源车辆必须存在生效绑定。
- 新增 `POST /api/admin/v1/hosting-applications/{applicationId}/vehicles/{vehicleId}/transfer/{targetApplicationId}`，源绑定释放与目标绑定创建处于同一事务。
- PC 托管申请工作台新增“转移车辆”入口；运营中的托管申请不能直接转移，转移不修改车辆资产/门店归属。

### 验证证据

- `HostingVehicleReleasePolicyTest` 新增转移状态边界测试并通过。
- 后端 Maven 全量测试、打包和 PC 生产构建在本切片收尾执行。

### 兼容边界与回滚说明

- 不改写历史绑定和收益记录，不调用真实资金或第三方渠道；回滚代码即可，保留已产生的绑定审计历史。

## 2.09.0 - 2026-10-19

- 新增众筹收益提现台账 `crowdfunding_income_withdrawal`。
- 新增 `GET /api/v1/crowdfunding/withdrawals` 和 `POST /api/v1/crowdfunding/withdraw`。
- 提现按当前用户收益记录锁定可用额度，分配冻结到 `pendingWithdrawalAmount`，并创建 `pending` 申请。
- 支持银行卡、支付宝、微信三种脱敏账户方式；不执行外部付款，`pending` 仅代表内部申请和冻结。
- 迁移 `V73__phase4_crowdfunding_income_withdrawal.sql` 已应用到 `daodao_rv_next_dev`。

### 验证证据

- `CrowdfundingIncomeWithdrawalTest` 通过。
- `mvn -q -pl ruoyi-admin -am package -DskipTests` 通过。
- 新后端重启后 `http://127.0.0.1:3811/ready` 返回 HTTP 200。

### 兼容边界与回滚说明

- 仅冻结内部收益额度并登记申请，不代表银行、微信或支付宝已付款；后台审核和失败解冻仍需后续接入。

## 2.08.0 - 2026-10-19

- 新增众筹收益内部记录表 `crowdfunding_income_record`，并提供 `GET /api/v1/crowdfunding/income-records`。
- 返回当前用户的收益明细及 `amount`、`availableAmount`、`withdrawnAmount`、`pendingWithdrawalAmount` 汇总。
- 查询严格按客户档案隔离，可按项目过滤；`accrued`、`confirmed`、`recorded`、`cancelled` 仅表示内部记录状态，不代表外部到账。
- 迁移 `V72__phase4_crowdfunding_income_ledger.sql` 已应用到 `daodao_rv_next_dev`。

### 验证证据

- `CrowdfundingIncomeTest` 通过。
- `mvn -q -pl ruoyi-admin -am package -DskipTests` 通过。
- 新后端重启后 `http://127.0.0.1:3811/ready` 返回 HTTP 200。

### 兼容边界与回滚说明

- 本切片只提供收益记录读取和汇总，不自动生成收益、不写钱包、不代表监管结算；收益提现作为下一切片。

## 2.07.0 - 2026-10-19

- 补齐钱包购买后的众筹成交台账：购买事务现在同时创建并完成 `crowdfunding_trade` 记录，支付参考标记为内部 `wallet`。
- 新增 `GET /api/v1/crowdfunding/my-trades`，按当前客户档案返回买方或卖方相关成交记录。
- 成交记录、挂牌状态、持仓变更和钱包流水处于同一事务；任一环节失败整体回滚。

### 验证证据

- `CrowdfundingPurchaseTest`、`CrowdfundingListingCancelTest` 通过。
- `mvn -q -pl ruoyi-admin -am package -DskipTests` 通过。
- 新后端重启后 `http://127.0.0.1:3811/ready` 返回 HTTP 200。

### 兼容边界与回滚说明

- `wallet` 仅代表内部钱包台账支付，不代表外部支付渠道到账；退款和收益结算仍由财务域处理。

## 2.06.0 - 2026-10-19

- 新增钱包余额购买众筹挂牌份额：`POST /api/v1/crowdfunding/shares/{id}/buy`，仅支持 `paymentMethod=wallet`。
- 在同一事务中锁定挂牌、买卖双方钱包和卖方持仓，完成余额校验、买方 debit、卖方 credit、持仓转移和挂牌 `listed -> sold`。
- 买方不能购买自己的挂牌；余额不足、挂牌关闭、卖方持仓不足和并发状态变化均拒绝；钱包流水使用 `crowdfunding_listing` 作为引用类型。
- 不调用外部支付渠道，钱包流水仅代表内部余额台账变更。

### 验证证据

- `CrowdfundingPublicControllerTest`、`CrowdfundingParticipationTest`、`CrowdfundingListingTest`、`CrowdfundingListingCancelTest`、`CrowdfundingPurchaseTest` 通过。
- `mvn -q -pl ruoyi-admin -am package -DskipTests` 通过。
- 新后端重启后 `http://127.0.0.1:3811/ready` 返回 HTTP 200。

### 兼容边界与回滚说明

- 仅支持内部钱包余额购买；不执行真实支付、不代表外部到账，退款和收益提现仍由后续财务切片处理。

## 2.05.0 - 2026-10-19

- 新增用户侧取消众筹挂牌：`POST /api/v1/crowdfunding/shares/{id}/cancel`。
- 仅挂牌卖方可以取消，使用 `listed -> cancelled` 条件更新保证重复操作安全，并写入审计。
- 取消只释放内部挂牌占用，不修改钱包、持仓或收益记录。

### 验证证据

- `CrowdfundingListingCancelTest`、`CrowdfundingListingTest` 通过。
- `mvn -q -pl ruoyi-admin -am package -DskipTests` 通过。
- 新后端重启后 `http://127.0.0.1:3811/ready` 返回 HTTP 200。

### 兼容边界与回滚说明

- 不调用真实支付，不推进成交；购买成交事务作为后续切片。

## 2.04.0 - 2026-10-19

- 新增用户侧众筹份额挂牌：`POST /api/v1/crowdfunding/shares/sell`。
- 校验当前用户持仓归属、已挂牌冻结份额、项目公开状态、挂牌价格、幂等请求和 `crowdfunding-exit-v1` 转让规则确认。
- 新增挂牌编号和客户端请求幂等字段；挂牌状态默认为 `listed`，不执行钱包扣款、持仓转移或真实支付。
- 新增迁移 `V71__phase4_crowdfunding_listing_idempotency.sql`，已应用到 `daodao_rv_next_dev`。

### 验证证据

- `CrowdfundingPublicControllerTest`、`CrowdfundingParticipationTest`、`CrowdfundingListingTest` 通过。
- `mvn -q -pl ruoyi-admin -am package -DskipTests` 通过。
- 新后端重启后 `http://127.0.0.1:3811/ready` 返回 HTTP 200。

### 兼容边界与回滚说明

- 挂牌仅创建内部挂牌台账，不代表成交、付款或收益到账；购买、取消挂牌和成交结算作为后续切片。

## 2.02.0 - 2026-10-19

- 新增众筹用户侧只读基座：车型/开放项目列表与详情、我的项目、我的份额和持仓统计。
- 公开查询仅允许 `募集`、`funding`、`operating` 项目，不暴露草稿、审核中、驳回项目。
- 查询按登录用户客户档案隔离；无客户档案时返回空的个人持仓结果，不泄露其他用户数据。

### 验证证据

- `CrowdfundingPublicControllerTest` 通过，覆盖公开状态边界。
- `CrowdfundingPublicControllerTest`、`CrowdfundingParticipationTest` 均通过。
- `V70__phase4_crowdfunding_subscription.sql` 已应用到 `daodao_rv_next_dev`，并确认 `crowdfunding_subscription` 表存在。
- `mvn -q -pl ruoyi-admin -am package -DskipTests` 通过；新后端重启后 readiness 返回 HTTP 200。

### 兼容边界与回滚说明

- 仅新增用户侧读取接口，不改变现有众筹后台审核、挂牌、交易和财务状态机。
- 当前仍未实现认购、挂牌交易、收益提现等写操作；这些作为后续切片继续完成。

## 2.03.0 - 2026-10-19

- 新增用户侧众筹份额详情和公开挂牌读取：`GET /api/v1/crowdfunding/shares/{id}`、`GET /api/v1/crowdfunding/share-market`。
- 份额详情严格按当前客户档案隔离，并返回版本化的 `crowdfunding-exit-v1` 转让规则确认信息。
- 挂牌市场只公开 `listed` 且项目处于公开运营状态的记录，不暴露卖家收益摘要。

### 验证证据

- `CrowdfundingPublicControllerTest`、`CrowdfundingParticipationTest` 通过。
- `mvn -q -pl ruoyi-admin -am package -DskipTests` 通过；重启后 3811 readiness 返回 HTTP 200。

### 兼容边界与回滚说明

- 仅新增用户侧读取接口，不改变挂牌、交易、钱包和收益状态机；挂牌/购买/取消写操作后续实施。

## 2.01.0 - 2026-10-19

- 新增托管用户提现申请和查询：`POST /api/v1/hosting/withdrawals`、`GET /api/v1/hosting/withdrawals`、`GET /api/v1/hosting/withdrawals/{id}`。
- 创建时按当前用户客户钱包校验可用余额和提现方式，申请状态为 `pending`；不在用户侧冻结余额、不审批、不登记外部付款，由现有 PC 财务审核链路推进冻结和付款凭证。
- 账户字段仅接收已脱敏账户信息，用户侧查询严格按客户归属隔离。

### 验证证据

- `HostingWithdrawalControllerTest` 通过，覆盖提现方式和状态边界。
- `mvn -q -pl ruoyi-admin -am package -DskipTests` 通过。
- 重启新后端后 `http://127.0.0.1:3811/ready` 返回 HTTP 200；端口 3811 正在监听。

### 兼容边界与回滚说明

- 仅作用于新托管用户侧；不调用银行、微信或支付宝真实付款，不改变现有财务审批状态机。

## 2.00.0 - 2026-10-19

- 新增托管收益只读查询：`GET /api/v1/hosting/earnings/ledgers`、`GET /api/v1/hosting/earnings/settlements`。
- 查询按当前登录用户关联的客户档案隔离，返回分润应计台账和内部结算批次；`accrued`、`confirmed`、`recorded` 均表示内部财务状态，不代表外部收益到账。
- 不允许用户侧修改分润、确认结算或直接写入钱包。

### 验证证据

- `HostingEarningsControllerTest` 通过，覆盖内部收益状态边界。

### 兼容边界与回滚说明

- 仅作用于新托管用户侧只读查询，不改变现有财务审批和结算工作台。

## 1.99.0 - 2026-10-19

- 新增托管申请车辆查询 `GET /api/v1/hosting/applications/{id}/vehicles`，返回车辆绑定状态、车辆名称、车牌、资产状态和运营状态。
- 查询严格按当前登录用户所属客户档案和托管申请过滤，不提供用户侧绑定、解绑或车辆状态修改动作。

### 验证证据

- `HostingPublicControllerTest`、`HostingSelfUseControllerTest` 通过。
- Maven 后端打包成功；新后端已重启监听 `3811`，`/ready` 返回 HTTP 200。

### 兼容边界与回滚说明

- 仅作用于新托管用户侧读取契约，不修改后台车辆绑定和状态动作。

## 1.98.0 - 2026-10-19

- 新增托管车辆自用预约表 `hosting_self_use_booking` 和用户接口：`GET /api/v1/hosting/self-use`、`POST /api/v1/hosting/self-use`、`POST /api/v1/hosting/self-use/{id}/cancel`。
- 预约仅允许当前用户自己的 `operating` 托管申请和已绑定车辆；创建前检查车辆运营日历重叠，创建后同步写入 `hosting_self_use` 运营日历约束和审计。
- 取消仅允许 `created` 预约，并同步释放对应运营日历约束；预约状态明确为 `created`、`cancelled`、`completed`。

### 验证证据

- `HostingSelfUseControllerTest` 通过，覆盖预约状态边界。
- V69 已通过 JDBC 应用到 `daodao_rv_next_dev`，确认 `hosting_self_use_booking` 表存在。
- Maven 后端打包成功；新后端已重启监听 `3811`，`/ready` 返回 HTTP 200。

### 兼容边界与回滚说明

- 仅作用于新系统；本批不生成收益、不进行提现、不改变托管审核状态，取消动作可逆且保留预约记录。

## 1.97.0 - 2026-10-19

- 新增托管用户侧申请查询、详情和提交接口：`GET /api/v1/hosting/applications`、`GET /api/v1/hosting/applications/{id}`、`POST /api/v1/hosting/applications`。
- 托管申请按当前登录账号关联的客户档案隔离，创建时写入申请、用户操作审计；用户可读取完整托管状态流转，但不能直接推进审核、核验、运营或绑定车辆。

### 验证证据

- `HostingPublicControllerTest` 通过，覆盖托管状态边界。
- Maven 后端打包成功；新后端已重启监听 `3811`，`/ready` 返回 HTTP 200。

### 兼容边界与回滚说明

- 仅作用于新系统；本批不伪造收益、不生成提现、不允许用户侧越权改变托管准入状态。

## 1.96.0 - 2026-10-19

- 新增租赁用户侧报价 `POST /api/v1/rentals/quote`、下单、当前用户订单详情、未支付订单取消和支付意向登记接口。
- 租赁用户侧复用车辆资产/运营状态、运营日历冲突、租赁价格版本、金额快照、幂等键和业务审计；创建订单时锁定日期，取消时释放日期约束。
- 支付方式仅允许 `balance`、`wechat`、`alipay`；支付记录 `created` 仅表示内部支付意向，不代表真实渠道到账。

### 验证证据

- `RentalPublicControllerTest` 通过，覆盖取消状态和支付方式边界。
- Maven 后端打包成功；新后端已重启监听 `3811`，`/ready` 返回 HTTP 200。

### 兼容边界与回滚说明

- 仅作用于新系统；不修改旧租赁接口和旧数据库，不调用真实支付渠道。

## 1.95.0 - 2026-10-19

- 新增社区媒体受控读取 `GET /api/v1/community/media/{id}`；仅资产所有者可读取处于 `active` 状态的本地媒体文件，其他用户统一返回不存在/无权访问。
- 读取响应使用登记的 MIME 类型、文件大小和 `private` 缓存策略；文件不存在时返回 404，不暴露本地绝对路径。

### 验证证据

- `MediaAssetPolicyTest` 通过，覆盖所有者、非所有者和隐藏资产边界。
- Maven 后端打包成功；新后端重新启动监听 `3811`，`/ready` 返回 HTTP 200。

### 兼容边界与回滚说明

- 当前只覆盖新系统本地媒体资产，不宣称 OSS/CDN 签名访问已完成；公开社区展示仍需后续明确“公开资产”策略。

## 1.94.0 - 2026-10-19

- 新增 `media_asset` 媒体资产登记表，记录社区图片的归属用户、业务域、存储键、原始文件名、类型、大小和状态。
- 社区图片上传在本地文件写入成功后同步登记媒体资产，并返回资产 ID 与存储键；帖子仍通过 `asset_ids` 保存引用，不改变现有发帖接口结构。
- 当前实现使用本地受控存储，不宣称 OSS、CDN、私有签名 URL 或生产媒体生命周期已完成。

### 验证证据

- `MediaAssetPolicyTest` 通过，覆盖图片格式和 5MB 大小边界。
- V68 已通过 JDBC 应用到 `daodao_rv_next_dev`，查询确认 `media_asset` 表存在；后端重新打包并重启监听 `3811`，`/ready` 返回 HTTP 200。

### 兼容边界与回滚说明

- 仅作用于新系统；资产登记可通过状态标记隐藏/删除，不删除原始帖子内容。

## 1.93.0 - 2026-10-19

- 新增社区评论运营工作台 `/community/comments`，支持按可见/隐藏状态查询、隐藏和恢复评论。
- 新增 `CommunityCommentAdminController`、MyBatis 管理查询和业务审计；评论只在 `visible` 与 `hidden` 之间切换，不删除原始数据。
- 新增菜单迁移 `V67__phase6_community_comment_admin_menu.sql`，菜单编号 2030、功能权限 2138，默认管理员角色已绑定。

### 验证证据

- `CommunityCommentAdminControllerTest` 通过，覆盖评论状态机边界。
- PC Vite 生产构建通过，完成 2744 个模块转换。
- Maven 后端打包成功；V67 已通过 JDBC 幂等应用到 `daodao_rv_next_dev`，查询确认菜单记录数为 2。
- 新后端已重启监听 `3811`，`/ready` 返回 HTTP 200。

### 兼容边界与回滚说明

- 仅作用于新管理端、新后端和新开发库，不修改旧系统；评论隐藏是可逆状态变更。

## 1.92.0 - 2026-10-19

- 新增 PC 旅游报名运营工作台 `/tour/bookings`，固定查询 `productType=tour` 的服务订单，支持已创建/已取消状态筛选。
- 新增菜单迁移 `V66__phase3_tour_booking_admin_menu.sql`，菜单编号 2029，权限 `business:tour-booking:list`，默认管理员角色已绑定。
- 工作台只读展示订单号、旅游线路、客户、出发日期、报名人数、金额快照和订单状态，不提供直接改金额、支付或余位的 CRUD 动作。

### 验证证据

- PC 页面复用已验证的服务订单 API；Vite 生产构建通过，完成 2740 个模块转换。
- V66 已通过项目 MySQL JDBC 驱动幂等执行到 `daodao_rv_next_dev`，并写入菜单 2029 与默认管理员角色绑定。

### 兼容边界与回滚说明

- 仅作用于新管理端、新后端菜单迁移和新开发库，不修改旧系统；删除 V66 菜单记录及页面即可回滚入口。

## 1.91.0 - 2026-10-19

- 新增旅游报名订单创建 `POST /api/v1/tours/bookings`、当前用户订单详情、未支付订单取消和支付意向登记。
- 旅游报名复用统一服务订单、价格版本、团期容量、金额快照、履约任务和审计；创建时原子锁定余位，取消时原子释放余位。
- 支付方式仅允许 `balance`、`wechat`、`alipay`，记录状态 `created` 只代表内部支付意向，不代表真实支付完成；接口按当前用户和幂等键隔离。

### 验证证据

- `TourBookingControllerTest` 与 `TourPublicControllerTest` 专项测试通过，覆盖线路状态、人数、取消状态、支付方式和支付状态边界。
- Maven 后端打包成功；新后端重启监听 `3811`，`/ready` 返回 HTTP 200（当前认证响应由应用返回）。

### 兼容边界与回滚说明

- 仅作用于新 `backend-next` 和 `daodao_rv_next_dev`，不修改旧系统。
- 本批不调用真实支付渠道、不确认支付成功、不接入保险或第三方报名服务；取消只允许 `created` 订单。

## 1.90.0 - 2026-10-19

- 新增旅游价格试算 `POST /api/v1/tours/calculate-price`：复用生效中的服务产品价格版本，校验成人至少 1 人、总人数不超过 100 人，仅返回金额快照信息，不创建订单。
- 新增旅游团期余位校验 `POST /api/v1/tours/check-availability`：复用服务产品按日容量，返回团期状态、容量、已占用人数和剩余余位；不执行锁位、不代表报名或支付成功。
- 旅游价格模型当前只有统一 `price` 字段，成人和儿童均按统一单价计算，未凭空引入儿童折扣或独立费用字段。

### 验证证据

- `TourPublicControllerTest` 通过，覆盖人数边界和统一单价总额计算。
- 后端全量 Maven 测试通过；重新打包前曾因运行中的 3811 JAR 文件锁定失败，停止准确监听进程后重新打包成功。
- 新后端已重新启动并监听 `3811`；`/ready` 返回 401 认证保护响应，说明服务已接收请求但该探针当前受认证拦截。

### 兼容边界与回滚说明

- 仅作用于新 `backend-next` 和 `daodao_rv_next_dev`，不修改旧后端、旧管理端或旧数据库。
- 本批不创建旅游订单、不锁定团期容量、不接入真实支付或退款；回滚可移除对应控制器端点和本批代码/文档记录。

## 1.89.0 - 2026-10-19

- 新增旅游用户侧线路列表 `GET /api/v1/tours`、详情 `GET /api/v1/tours/{id}` 和团期 `GET /api/v1/tours/{id}/batches`。
- 列表支持关键词和城市筛选，仅返回已启用的旅游服务产品；详情复用 `tour_product_detail`，团期复用按日可售容量记录并返回出发日期、状态、当前人数和最大人数。
- 草稿和下线线路不会进入小程序公开读取链路；本批不实现旅游报名、价格试算、支付或退款。

### 验证证据

- `TourPublicControllerTest` 先因缺少控制器实现失败，补齐后通过，覆盖 active/draft/offline 公开状态边界。
- 新增 MyBatis 公开查询映射并通过专项测试；全量打包和运行态重启将在旅游读取切片收口后执行。

### 兼容边界与回滚说明

- 仅作用于新 `backend-next`、`admin-console-next` 和 `daodao_rv_next_dev`，不修改旧系统。
- 团期当前来源是服务产品按日容量，不代表已完成旅游报名名额锁定、保险或附加服务费用事实。

## 1.88.0 - 2026-10-19

- 新增 PC 营地预订运营工作台入口 `/campsite/bookings`，后端接口为 `GET /api/admin/v1/campsites/bookings`。
- 工作台固定只查询 `campsite` 服务订单，支持 `created`、`cancelled` 状态筛选，并展示订单号、营地、客户、入住日期、人数、金额快照和订单状态。
- 新增权限 `business:campsite-booking:list`，使用空闲菜单编号 `2028` 并绑定默认管理员角色；已避开既有托管菜单编号冲突。

### 验证证据

- PC 生产构建通过，Vite 完成 2738 个模块转换。
- 后端全量 Maven 测试和打包通过；V65 已应用到 `daodao_rv_next_dev`，确认菜单 `2028` 和默认管理员角色绑定存在。
- 新后端已重启监听 `3811`；动态菜单的登录态浏览器验收需在当前浏览器重新登录后完成。

### 兼容边界与回滚说明

- 仅作用于新 `backend-next`、`admin-console-next` 和 `daodao_rv_next_dev`，不修改旧系统。
- 工作台为只读运营查询入口，不提供直接修改支付、订单金额或容量的 CRUD 动作。

## 1.87.0 - 2026-10-19

- 新增营地支付意向接口 `POST /api/v1/campsites/bookings/{orderNo}/payments`，复用 `payment_record` 保存支付单号、金额快照、支付方式和幂等键。
- 新增支付状态查询 `GET /api/v1/campsites/payments/{paymentNo}/status`，仅允许当前订单所属账号读取。
- 支付方式限定为 `balance`、`wechat`、`alipay`；营地订单必须处于 `created`，支付意向状态保持 `created`，不模拟渠道支付成功。
- 支付意向创建与审计记录在同一事务内完成，重复幂等键返回原支付意向。

### 验证证据

- `CampsiteBookingControllerTest` 先因缺少支付边界实现失败，补齐后通过，覆盖支付方式和订单状态边界。
- 接口复用既有支付记录表，无新增重复支付结构；后端全量测试、打包和运行态重启待当前营地支付切片收口后统一完成。

### 兼容边界与回滚说明

- 仅作用于新 `backend-next`、`admin-console-next` 和 `daodao_rv_next_dev`，不修改旧系统。
- 本批不调用微信、支付宝、银行或钱包真实扣款；`created` 仅代表内部支付意向台账。

## 1.86.0 - 2026-10-19

- 新增 `POST /api/v1/campsites/bookings/{orderNo}/cancel`，仅允许 `created -> cancelled`。
- 取消事务会锁定原可售日期、条件更新当前账号订单、释放原预订容量并写入审计；任一环节失败都会回滚。
- 取消接口按当前登录账号隔离，已支付或已取消订单不能重复取消；本批不执行退款或真实支付冲正。

### 验证证据

- `CampsiteBookingControllerTest` 先因缺少取消状态边界实现失败，补齐后通过，覆盖 created、paid、cancelled 状态。
- 取消实现复用服务订单和容量表，无新增重复订单结构；后端全量测试、打包和运行态重启将在当前营地状态切片收口后统一完成。

### 兼容边界与回滚说明

- 仅作用于新 `backend-next`、`admin-console-next` 和 `daodao_rv_next_dev`，不修改旧系统。
- 取消只释放内部可售容量，不代表支付退款、第三方渠道撤销或财务冲正已经完成。

## 1.85.0 - 2026-10-19

- 新增营地用户侧预订创建接口 `POST /api/v1/campsites/bookings`，复用统一服务订单、价格版本、可售容量、金额快照和履约任务模型。
- 新增当前用户订单详情接口 `GET /api/v1/campsites/bookings/{orderNo}`，按账号隔离订单读取。
- 创建时校验营地启用状态、客户档案、价格生效区间、日期容量、人数、金额快照和幂等键；容量锁定、订单详情、金额快照、履约任务和审计在同一事务内登记。
- 订单仅进入内部 `created` 状态，不模拟支付成功、外部渠道到账或退款完成。

### 验证证据

- `CampsiteBookingControllerTest` 先因缺少控制器实现失败，补齐后通过，覆盖仅允许启用营地产品预订。
- 现有统一服务订单表和容量表复用，无新增重复订单结构；专项测试通过，运行态重新打包和接口联调待本批营地预订切片收口后执行。

### 兼容边界与回滚说明

- 仅作用于新 `backend-next`、`admin-console-next` 和 `daodao_rv_next_dev`，不修改旧系统。
- 当前只覆盖预订创建和本人详情读取；取消、支付意向、支付状态、PC 预订查询增强和真实第三方支付仍未完成。

## 1.84.0 - 2026-10-19

- 新增营地用户侧公开读取接口：`GET /api/v1/campsites` 和 `GET /api/v1/campsites/{id}`。
- 列表支持关键词和城市筛选，仅返回 `service_product.status='active'` 且 `product_type='campsite'` 的营地；详情复用营地领域详情表并隐藏后台操作字段。
- 用户侧读取与管理端服务产品接口分离，草稿和下线营地不会进入小程序公开链路。

### 验证证据

- `CampsitePublicControllerTest` 先因缺少控制器实现失败，补齐后通过，覆盖 active/draft/offline 公开状态边界。
- 新增 MyBatis 公开查询映射并通过 Maven 编译测试；当前尚未实现营地预订、余位、价格试算和支付事务。

### 兼容边界与回滚说明

- 仅作用于新 `backend-next`、`admin-console-next` 和 `daodao_rv_next_dev`，不修改旧系统。
- 本批只完成列表和详情读取；不宣称营地订单、支付、退款或第三方渠道已完成。

## 1.83.0 - 2026-10-19

- 新增 `POST /api/v1/community/upload/image` 社区图片上传接口，接受 `multipart/form-data` 的 `file` 字段，限制为 5MB 以内的图片类型并返回 `assetId` 与本地资源 URL。
- 上传文件落入新后端社区资源目录，不接受 JSON 文件路径或外部 URL 作为上传替代；社区帖子仍需后续媒体引用校验和稳定对象晋升。

### 验证证据

- `CommunityControllerTest` 先因缺少上传约束实现失败，补齐后专项测试通过，覆盖图片类型、大小边界和社区用户关系边界。
- 后端 Maven 测试与运行态重启将在本批社区接口收口后统一执行。

### 兼容边界与回滚说明

- 仅作用于新 `backend-next`、`admin-console-next` 和 `daodao_rv_next_dev`，不修改旧系统。
- 当前返回的 `assetId` 是新后端本地资源路径标识；真实 OSS、媒体资产引用表、异步晋升和私有读取尚未在本批宣称完成。

## 1.82.0 - 2026-10-19

- 新增社区用户关注关系迁移 `V64__phase6_community_profiles_and_follows.sql`，通过唯一约束和数据库自检约束禁止重复关注及关注自己。
- 新增 `GET /api/v1/community/users/{id}/profile`、`POST /api/v1/community/users/{id}/follow` 和 `POST /api/v1/community/users/{id}/unfollow`，返回用户主页统计及当前账号的关注状态。
- 关注/取消关注按当前登录账号执行，目标用户必须处于启用状态；不接入真实社交通知或第三方消息渠道。

### 验证证据

- `CommunityControllerTest` 先因缺少关注边界实现失败，补齐后通过，覆盖禁止关注自己和允许关注其他用户。
- V64 已应用到 `daodao_rv_next_dev`，并确认 `community_follow` 表存在。
- 社区控制器专项测试通过；后端打包和运行态重启将在本批全部社区接口收口后统一执行。

### 兼容边界与回滚说明

- 仅作用于新 `backend-next`、`admin-console-next` 和 `daodao_rv_next_dev`，不修改旧系统。
- 用户主页统计只基于新系统已审核帖子和关注关系；社区图片上传、媒体资产晋升及独立评论审核仍未在本批宣称完成。

## 1.81.0 - 2026-10-19

- 新增社区用户侧互动迁移 `V63__phase6_community_interactions.sql`，建立评论和点赞/收藏表，并以唯一约束防止同一账号重复反应。
- 新增社区帖子公开读取、登录用户发帖、评论、点赞、取消点赞、收藏和取消收藏接口；仅审核通过帖子可公开互动，新帖进入既有内容审核状态 `submitted`。
- 修复发帖接口在帖子尚未审核时返回空对象的问题：创建成功后返回当前账号自己的帖子回执，不提前伪装为公开帖子。
- 社区互动接口按当前登录账号隔离，所有受控动作复用内容审核边界；本批不代表评论已接入独立审核流，也不代表媒体已完成上传和私有读取。

### 验证证据

- `CommunityControllerTest` 先因缺少创建回执处理失败，再实现后 2/2 通过。
- V63 已应用到 `daodao_rv_next_dev`，并确认 `community_comment`、`community_reaction` 两张表存在。
- 新后端 Maven 测试与跳过测试打包通过；旧运行进程释放后，包含 V63 的新 JAR 已启动并监听 `3811`。

### 兼容边界与回滚说明

- 仅作用于新 `backend-next`、`admin-console-next` 和 `daodao_rv_next_dev`，不修改旧系统。
- 本批不接入真实支付、第三方通知、媒体上传网关或真机验收；回滚需同步移除社区接口、迁移表和相关文档，不删除已有内容审核数据。

## 1.80.0 - 2026-10-19

- 新增账号隔离的常用联系人和收货地址表，迁移为 `V62__phase6_contacts_and_addresses.sql`。
- 新增小程序侧联系人和地址簿真实接口：列表、详情、创建、更新、删除；默认联系人/默认地址和首条自动默认规则在事务内维护。
- 所有读写均按当前登录账号过滤，不能通过路径 ID 读取或删除其他账号资料；驾驶证图片字段只接收受控资产标识，不保存私有 URL。
- 联系人接口覆盖姓名、手机号、身份证号、驾驶证号、驾驶证正反面资产标识和默认标记；地址接口覆盖省、市、区、详细地址、标签和默认标记。

### 验证证据

- `ProfileBookControllerTest` 通过，覆盖手机号格式边界。
- V62 已应用到 `daodao_rv_next_dev`；后端全量测试和 Maven 打包通过，新后端已运行在 3811。
- 根项目 `npm run lint`、`npm run typecheck` 均通过；PC 生产构建继续通过。

### 兼容边界与回滚说明

- 仅作用于新 `backend-next`、`daodaorv_next_dev` 和已有小程序真实 API 契约，不修改旧后端数据表。
- 当前开发环境未接入生产级敏感字段加密密钥和真机私有媒体验收；进入正式运营前必须补齐密钥托管、加密存储和真机验证。

## 1.79.0 - 2026-10-19

- 补齐特惠产品与用户侧特惠订单核心表，迁移为 `V61__phase6_special_offer_order_coupon_transaction.sql`。
- 新增 `POST /api/v1/special-offers/calculate-price`、`POST /api/v1/special-offers/orders` 和 `GET /api/v1/special-offers/orders`，用户接口金额以元返回，数据库金额以分保存。
- 特惠订单保存优惠前 `totalAmount`、优惠后 `actualAmount` 和 `couponId`；优惠券仅限当前账号已领取、未使用、有效期内且适用 `special-offer` 的记录。
- 订单创建与优惠券条件核销处于同一事务；幂等键重放返回原订单快照，不重新计算或重复核销。
- 新增 PC“特惠产品”维护页面、价格事实源和启停 API，并新增 `business:special-offer:list`、`business:special-offer:manage` 权限。

### 验证证据

- `SpecialOfferControllerTest` 通过，覆盖优惠金额封顶和元/分转换。
- V61 已应用到 `daodao_rv_next_dev`；后端全量测试、Maven 打包和 PC 生产构建通过。
- 浏览器已验证 `http://127.0.0.1:5181/special-offer-products` 页面和动态菜单；新后端运行在 3811。

### 兼容边界与回滚说明

- 仅作用于新 `backend-next`、`admin-console-next` 和 `daodao_rv_next_dev`，不修改旧订单系统。
- 本批只完成特惠订单内部台账和优惠券事务，不执行真实支付；支付、履约和小程序真机验收仍需后续闭环。

## 1.78.0 - 2026-10-19

- 新增业务审计菜单迁移 `V60__phase6_business_audit_export_menu.sql`，复用统一 `audit_event` 表并提供只读查询。
- 新增业务审计按操作、目标类型和时间条件查询 API，以及带 UTF-8 BOM 和 CSV 转义的导出 API。
- 新增 PC“业务审计”页面；默认管理员获得 `business:audit:list` 和 `business:audit:export` 权限，审计记录不提供删除或修改入口。

### 验证证据

- `AuditEventControllerTest` 通过，覆盖 CSV 逗号、引号、空值转义。
- V60 已应用到 `daodao_rv_next_dev`；PC 页面已在 `5181/audit-events` 浏览器验收，列表、筛选和导出入口正常显示。

### 兼容边界与回滚说明

- 仅作用于新 `backend-next`、`admin-console-next` 和 `daodao_rv_next_dev`，不替换若依原生操作日志。
- 审计导出只读且最多查询最近 1000 条；回滚需同步移除菜单、接口和页面，不删除既有审计数据。

## 1.77.0 - 2026-10-19

- 新增通知模板和通知记录迁移 `V59__phase6_notification_templates_and_records.sql`，支持应用内、短信台账和微信台账渠道标识。
- 新增通知模板草稿、启用、下线；新增按账号登记发送、失败登记、用户侧已发送通知查询和标记已读 API。
- 通知记录状态为 `pending -> sent/read` 或 `pending -> failed`；用户侧接口只返回 `sent/read`，并校验通知归属账号后才能标记已读。
- 新增 PC“通知运营”页面及 `business:notification:list`、`business:notification:manage` 权限与默认管理员菜单。
- 明确本批仅保存通知内容、接收人和内部发送结果台账，不接入短信、微信、推送网关或其他第三方真实渠道。

### 验证证据

- `NotificationControllerTransitionTest` 先红后绿，覆盖模板状态和已读状态边界。
- V59 已应用到 `daodao_rv_next_dev`；后端全量测试、Maven 打包和 PC 生产构建通过。
- 浏览器已验证 `http://127.0.0.1:5181/notifications` 动态菜单、模板列表、通知记录列表和空数据状态；新后端运行在 3811。

### 兼容边界与回滚说明

- 仅作用于新 `backend-next`、`admin-console-next` 和 `daodao_rv_next_dev`，不修改旧系统。
- 回滚需同步移除通知菜单、接口、页面和 V59 数据结构；不执行真实渠道撤回动作。

## 1.76.0 - 2026-10-19

- 新增优惠券模板与发放台账，迁移为 `V58__phase6_coupon_lifecycle.sql`；金额统一以分存储，适用产品以 JSON 保存。
- 新增优惠券模板草稿创建、启用、下线、按账号发放和内部核销 API，以及用户侧已领取优惠券查询接口。
- 模板状态流转为 `draft -> active -> offline`；优惠券发放状态支持 `available/used/expired/revoked`，同一账号不可重复领取。
- 发放成功后在同一事务内增加模板已发放数量；核销要求优惠券可用、模板有效且仍在有效期内，并写入订单号和审计记录。
- 新增 PC“优惠券运营”页面及 `business:coupon:list`、`business:coupon:manage` 权限与默认管理员菜单。
- 明确优惠券金额、发放和核销均为内部业务台账；普通订单/特惠订单的实际扣券事务仍未接入，不代表真实支付已完成。

### 验证证据

- `CouponControllerTransitionTest` 先红后绿，覆盖模板启停和可用券核销边界。
- V58 已应用到 `daodao_rv_next_dev`，PC 生产构建通过，Vite 完成 2724 个模块转换。

### 兼容边界与回滚说明

- 仅作用于新 `backend-next`、`admin-console-next` 和 `daodao_rv_next_dev`，不修改旧系统。
- 本批不接入真实支付、订单自动扣券或第三方优惠券渠道；回滚需同步移除菜单、接口、页面和 V58 数据结构。

## 1.75.0 - 2026-10-19

- 新增会员套餐、会员订单和退款审核内部台账，迁移为 `V57__phase6_membership_order_refund_ledger.sql`。
- 新增会员套餐维护、套餐启停、会员订单查询、退款申请登记、退款审核和外部退款凭证登记 API 与 PC 页面。
- 退款状态流转为 `requested -> approved/rejected -> recorded`；退款金额不得超过订单内部金额，订单只能存在一条退款台账。
- 新增 `business:membership:list`、`business:membership:manage` 权限和默认管理员菜单绑定。
- 明确会员 `paid`、退款 `recorded` 仅表示内部台账或人工凭证登记，不代表真实渠道支付、退款或会员权益已完成发放。

### 验证证据

- `MembershipControllerTransitionTest` 先红后绿，覆盖退款审核和退款登记状态边界。
- V57 已应用到 `daodao_rv_next_dev`，确认会员套餐表、订单表、退款表、菜单和权限存在。
- PC 生产构建通过，Vite 完成 2720 个模块转换。

### 兼容边界与回滚说明

- 仅作用于新 `backend-next`、`admin-console-next` 和 `daodao_rv_next_dev`，不修改旧系统。
- 本批不接入真实支付、真实退款、会员权益核销或第三方渠道；回滚需同步移除菜单、接口、页面和 V57 数据结构。

## 1.74.0 - 2026-10-19

- 新增小程序帮助反馈客服台账 `help_feedback`、处理记录 `help_feedback_action` 与迁移 `V56__phase6_help_feedback_service_desk.sql`。
- 新增用户侧 `POST /api/v1/help/feedback`，严格校验分类、标题、内容和最多 9 张图片；创建响应返回反馈编号、状态和优先级等台账字段。
- 新增 PC 客服 API：反馈列表、分派、状态流转和处理记录；状态流转为 `pending -> assigned -> in_progress -> resolved -> closed`。
- 解决或关闭必须填写处理说明；分派、状态动作和客服回复均写入处理记录与 `audit_event`。
- 新增“帮助反馈”菜单及 `content:customer_service:list`、`content:customer_service:manage` 权限，并接入 PC 客服工作台页面。
- 明确本批仅记录内部客服台账，不代表短信、微信客服或第三方客服渠道已真实发送。

### 验证证据

- `HelpFeedbackControllerTransitionTest` 先红后绿，覆盖状态机顺序和图片数量上限。
- V56 已应用到 `daodao_rv_next_dev`，确认反馈表、处理记录表、菜单和权限存在。
- PC 生产构建通过，Vite 完成 2716 个模块转换；后端专项测试通过。

### 兼容边界与回滚说明

- 仅作用于新 `backend-next`、`admin-console-next` 和 `daodao_rv_next_dev`，不修改旧系统。
- 不接入真实客服 Webhook、短信、微信消息或外部工单平台；回滚需同步移除菜单、接口、页面和 V56 数据结构。

## 1.73.0 - 2026-10-19

- 新增页面装修版本表 `content_page_revision` 与迁移 `V55__phase6_content_page_versions.sql`，覆盖 `home`、`coupon_mall`、`membership`、`community`、`hosting`、`promotion_center` 六个小程序页面标识。
- 新增页面装修草稿保存、版本号、发布和下线动作；发布前的草稿不会影响用户侧内容，发布新版本会使同页面旧发布版本下线。
- 新增匿名用户侧读取接口 `GET /api/v1/content/pages/{pageKey}`，仅返回 `published` 版本，未发布页面返回 404。
- 新增 PC 页面装修页面、状态筛选、草稿保存、发布和下线操作，以及 `business:content:page:list`、`business:content:page:manage` 权限。
- 页面区块以 JSON 保存并在公开接口中还原为 `blocks` 数组，保持小程序页面装修契约的字段形态。

### 验证证据

- `ContentPageControllerTransitionTest` 先红后绿，覆盖页面标识、发布和下线状态边界。
- V55 已应用到 `daodao_rv_next_dev`，确认页面版本表、菜单和权限存在。
- 后端测试及打包通过；匿名请求 `/api/v1/content/pages/home` 在无发布版本时返回 HTTP 200/业务码 404，未被登录拦截，符合公开读取边界。
- 页面装修 PC 页面已构建并接入动态菜单；新后端已重新启动在 3811。

### 兼容边界与回滚说明

- 仅作用于新 `backend-next`、`admin-console-next` 和 `daodao_rv_next_dev`，不修改旧系统。
- 本批未接入真实 OSS 上传、外部内容审核或小程序真机验收；页面区块中的媒体资产仍应使用后续媒体资产契约，不保存永久公开 URL。

## 1.72.0 - 2026-10-19

- 新增社区内容审核台账 `content_post`、审核动作记录 `content_review` 与迁移 `V54__phase6_content_review_ledger.sql`。
- 新增内容状态机：`submitted/rejected -> approved`、`submitted/rejected -> rejected`、`approved -> offline`；驳回和下线均要求原因。
- 新增管理端内容审核 API 与 PC 页面，支持状态筛选、通过并发布、驳回和下线；审核动作同时写入审核记录和 `audit_event`。
- 新增 `business:content:list`、`business:content:manage` 权限及默认管理员菜单绑定。
- 内容审核台账仅作用于新平台；`approved` 是允许公开读取的唯一发布状态，不删除原始内容，也不代表内容已完成用户侧全链路接入。

### 验证证据

- `ContentReviewTransitionTest` 先红后绿，覆盖通过、驳回原因和下线状态边界。
- V54 已应用到 `daodao_rv_next_dev`，确认 `content_post` 表、内容审核菜单和两项权限存在；数据库菜单 UTF-8 字节正确。
- PC 内容审核页面已加入新动态菜单路由，后端 API 使用条件状态更新、审核记录和审计事务。

### 兼容边界与回滚说明

- 仅作用于新 `backend-next`、`admin-console-next` 和 `daodao_rv_next_dev`，不修改旧系统。
- 本批不删除社区原始内容，不接入外部内容审核服务；回滚需同步移除菜单、接口、页面与 V54 结构。

## 1.71.0 - 2026-10-19

- 新增分润确认与受控内部结算迁移 `V53__phase5_profit_confirmation_settlement.sql`，增加结算批次、受益方、金额快照和分录关联。
- 新增分润状态动作：`accrued -> confirmed`；确认后的同一受益方分录可生成 `prepared` 结算批次，再经 `approved -> recorded` 受控结算。
- 当前仅允许客户受益方登记到新平台客户钱包，并写入不可变 `credit` 流水；其他受益方必须走供应商应付流程。
- 新增分润确认、结算批次生成、审批和内部结算 API 与 PC 操作入口；幂等由状态条件更新和结算批次关联保护。
- 明确 `confirmed` 和 `recorded` 均为内部台账状态，不代表外部收益到账或真实付款完成。

### 验证证据

- `FinanceProfitSettlementTransitionTest` 先红后绿，覆盖应计确认和结算登记状态边界。
- V53 已应用到 `daodao_rv_next_dev`，确认结算表、分润结算菜单和 `business:profit:settle` 权限存在。
- 后端全量 Maven 测试通过；打包成功并重启 3811，`/ready` 返回 HTTP 200（未登录返回 401）。
- PC 生产构建通过，Vite 完成 2704 个模块转换；5181 登录态浏览器已显示分润确认、受控内部结算区域和空数据状态。

### 兼容边界与回滚说明

- 仅作用于新 `backend-next`、`admin-console-next` 和 `daodao_rv_next_dev`，不修改旧系统。
- 不接入外部支付、银行付款或第三方收益渠道；回滚需同步移除结算菜单、接口、页面入口和 V53 关联结构，不删除既有应计台账。

## 1.70.0 - 2026-10-19

- 新增财务异常台账 `finance_exception_case` 与迁移 `V52__phase5_finance_exception_case.sql`，记录异常类型、来源、严重级别、详情和处理说明。
- 新增异常状态机：`open -> investigating -> resolved/ignored`；关闭或忽略必须填写处理说明，并写入审计。
- 新增 PC 财务异常工作台和管理端 API；异常处理不会自动修改钱包、提现、供应商应付、赔付或对账状态。
- 新增 `business:exception:list`、`business:exception:manage` 权限和默认管理员菜单绑定。

### 验证证据

- `FinanceExceptionTransitionTest` 先红后绿，覆盖待处理/调查中可关闭及终态不可重复关闭。
- V52 已应用到 `daodao_rv_next_dev`，确认表和菜单权限存在。
- 验证：后端全量 Maven 测试通过；打包成功并重启 3811，`/ready` 返回 HTTP 200（未登录返回统一 401）；PC 生产构建通过，Vite 完成 2704 个模块转换；5181 登录态浏览器显示财务异常菜单、说明、列表和空数据状态。

### 兼容边界与回滚说明

- 仅作用于新 `backend-next`、`admin-console-next` 和 `daodao_rv_next_dev`，不修改旧系统。
- 异常台账是人工调查记录，不接管任何财务状态；回滚时删除菜单、接口和页面代码即可，数据库表按迁移回滚策略处理，不删除其他财务业务数据。

## 1.60.0 - 2026-10-19

- 众筹交易准备台账接入支付凭证核验查询：展示凭证状态、支付渠道、渠道流水号、凭证地址和审核时间信息。
- PC 众筹工作台新增财务“核验通过/驳回”动作；驳回要求填写原因，后端继续执行 `business:finance:review` 权限、条件状态更新和审计。
- 明确支付凭证核验不会自动完成交易、写入钱包流水或变更持仓，真实支付渠道和成交事务仍保留在后续财务阶段。

### 验证证据

- Maven：`mvn.cmd -q -pl ruoyi-admin -am test` 通过。
- Maven：`mvn.cmd -q -pl ruoyi-admin -am -DskipTests package` 通过；后端重启后监听 `3811`，`/ready` 未登录返回 `401`。
- PC：`npm.cmd run build:prod` 通过，Vite 完成 2686 个模块转换。
- 登录态浏览器：`http://127.0.0.1:5181/crowdfunding` 实际显示“支付凭证状态、支付渠道、渠道流水号、凭证地址、财务审核”列；当前无交易数据，页面显示“暂无数据”。

### 兼容边界与回滚说明

- 仅作用于新 `backend-next`、`admin-console-next` 和 `daodao_rv_next_dev`，不修改旧系统。
- 本批没有创建或伪造支付凭证、成交、钱包流水或持仓数据；回滚时移除本批查询字段、PC 展示和审核入口即可，不删除已有交易记录。

## 1.61.0 - 2026-10-19

- 新增 `POST /api/admin/v1/crowdfunding/trades/{id}/complete` 成交事务：仅允许交易处于 `pending_payment` 且支付凭证处于 `verified` 时执行。
- 成交事务在同一事务内锁定交易、凭证、挂牌和出让方持仓，完成挂牌关闭、双方持仓转移，并向出让方钱包写入不可变入账；买方不重复扣钱包，因为支付已经在外部渠道核验。
- 增加幂等/条件更新和审计；当前仅支持整笔挂牌成交，禁止部分成交留下不可再次交易的挂牌状态。
- PC 众筹工作台增加“完成成交”入口，并明确提示不会再次扣买方钱包。

### 验证证据

- TDD：`CrowdfundingTradeCompletionTest` 先验证缺失规则导致编译失败，补充规则后通过。
- Maven：`mvn.cmd -q -pl ruoyi-admin -am test` 通过。
- Maven：`mvn.cmd -q -pl ruoyi-admin -am -DskipTests package` 通过；后端重启后监听 `3811`。
- PC：`npm.cmd run build:prod` 通过，Vite 完成 `2686` 个模块转换。
- 运行态：成交接口未登录访问返回 `401`；众筹工作台显示支付凭证列和财务审核列，当前无交易数据，不写入伪造成交数据。

### 兼容边界与回滚说明

- 仅作用于新系统和 `daodao_rv_next_dev`，不修改旧系统。
- 不接入真实支付渠道、银行付款或第三方回调；钱包入账表示应用内已核验的卖方应收结算记录，不代表银行已付款。

## 1.62.0 - 2026-10-19

- 新增 `crowdfunding_refund_request` 退款内部台账及迁移 `V45__phase5_crowdfunding_refund_ledger.sql`。
- 新增退款申请、审核和外部退款凭证登记接口；退款金额必须等于成交金额快照，退款状态为 `requested -> approved/rejected -> recorded`。
- PC 众筹交易台账增加退款状态和“申请退款 / 同意退款 / 驳回退款 / 登记外部退款”动作。
- 审核或登记不会自动冲正钱包、持仓或声称第三方退款完成；外部退款流水和凭证只作为后续渠道对账依据。

### 验证证据

- TDD：`CrowdfundingRefundTransitionTest` 先因缺少退款状态规则失败，补充规则后通过。
- 完整 Maven 测试通过；Maven 打包通过。
- V45 已应用到 `daodao_rv_next_dev`，并确认退款台账表存在。
- PC 生产构建通过，Vite 完成 `2686` 个模块转换。
- 后端重启后监听 `3811`，`/ready` 未登录返回 `401`。

### 兼容边界与回滚说明

- 仅作用于新系统和 `daodao_rv_next_dev`，不修改旧系统。
- `recorded` 表示已登记外部退款流水和凭证，不表示本系统已完成钱包/持仓冲正；真实渠道退款和逆向结算事务仍需后续适配器与专项验收。

## 1.46.0 - 2026-10-18

- 新增静态停放验收表和迁移 `V36__phase4_static_parking_acceptance.sql`。
- 新增静态停放验收查询与提交 API；只允许已入场或生效中的申请验收，验收记录不可重复覆盖并写入审计。
- 已同步 PC API 封装；后端测试、Maven 打包和 PC 生产构建通过。

## 1.45.0 - 2026-10-18

- 补齐静态停放 PC 工作台的“续费”操作入口，调用后端续费接口并刷新申请列表。
- 续费仍保持独立金额快照和车辆运营日历冲突校验，不由页面自行计算业务金额。
- PC 生产构建通过，代码索引已更新。

## 1.44.0 - 2026-10-18

- 新增静态停放续费表和迁移 `V35__phase4_static_parking_renewals.sql`，续费保存独立金额快照，不覆盖原申请记录。
- 新增续费 API；服务端校验原申请处于生效状态、套餐价格和车辆运营日历冲突，并追加 `parking` 运营约束与审计。
- 开发库已应用 V35；后端测试、Maven 打包和 PC 生产构建通过。

## 1.43.0 - 2026-10-18

- 新增静态停放场地、套餐和申请表迁移 `V34__phase4_static_parking.sql`。
- 新增静态停放申请创建、金额快照校验、审核、入场、启用和取消 API，以及 PC 运营工作台。
- 静态停放申请要求已启用车辆和已启用套餐；状态动作由后端状态机控制，不直接开放字段 CRUD。
- 开发库已应用 V34；后端完整测试、Maven 打包、3811 就绪检查和 PC 生产构建通过。

## 1.42.0 - 2026-10-18

- 新增托管申请与托管车辆绑定迁移 `V33__phase4_hosting_applications.sql`。
- 新增托管申请列表、创建、资料审核、现场核验、运营状态推进和车辆绑定 API；状态转移由后端校验并写入审计。
- 新增 PC 托管申请工作台，收益、提现和钱包仍保持在后续财务阶段，不在本切片中伪造。
- 开发库已成功应用 V33；后端 Maven 测试、打包、3811 就绪检查和 PC 生产构建均通过。

## 1.41.0 - 2026-10-18

- 服务订单创建后自动生成唯一 `service_delivery` 履约任务。
- 履约工作台新增服务履约任务筛选和“完成服务履约”受控动作，完成动作要求任务已接单且处于执行中，并写入业务审计。
- 后端完成 Maven 测试、打包并重启 3811；PC 管理端生产构建通过。

## 1.40.0 - 2026-10-18

- 新增统一服务订单详情迁移 `V32__phase3_service_orders.sql`，复用订单头并保存产品类型、价格版本、服务日期、数量和不可变金额快照。
- 新增服务订单创建与列表 API；创建时校验产品启用、价格生效、可售日期、容量和金额快照，并使用幂等键、事务锁和业务审计。
- 新增 PC 服务订单工作台和创建入口；当前只登记订单与容量预订，不伪造支付成功、退款或资金流水。
- 开发库补齐缺失的 V27 服务产品价格版本表后，已成功应用 V32；未重置或删除已有数据。

## 1.38.0 - 2026-10-18

- 新增企业团建产品详情表 `corporate_event_product_detail` 及迁移 `V31__phase3_corporate_event_product_detail.sql`，独立保存活动天数、场地、人数、方案、安全要求和资质要求。
- 新增企业团建详情查询与保存接口，仅允许关联 `corporate_event` 类型服务产品，并通过唯一产品关联实现幂等维护。
- 新增权限 `business:service-product:corporate-event` 和菜单“企业团建详情”。

## 1.37.0 - 2026-10-18

- 新增旅游产品详情表 `tour_product_detail` 及迁移 `V30__phase3_tour_product_detail.sql`，独立保存天数、集合地点、最大人数、行程、费用包含和不包含项。
- 新增旅游详情查询与保存接口，仅允许关联 `tour` 类型服务产品，并通过唯一产品关联实现幂等维护。
- 新增权限 `business:service-product:tour` 和菜单“旅游详情”。

## 1.36.0 - 2026-10-18

- 新增营地产品详情表 `campsite_product_detail` 及迁移 `V29__phase3_campsite_product_detail.sql`，独立保存地址、坐标、营位数、接待人数、设施和入住规则。
- 新增营地详情查询与保存接口，仅允许关联 `campsite` 类型服务产品，并通过唯一产品关联实现新增/编辑幂等。
- 新增权限 `business:service-product:campsite` 和菜单“营地详情”。

## 1.35.0 - 2026-10-18

- 新增服务产品可售日期与容量表 `service_product_availability` 及迁移 `V28__phase3_service_product_availability.sql`。
- 新增可售日期查询、新增、容量调整和开放/关闭状态接口；同一产品同一天唯一，容量不得小于已预订数量。
- 新增权限 `business:service-product:availability` 和菜单“产品可售容量”。

## 1.34.0 - 2026-10-18

- 新增服务产品价格版本表 `service_product_price` 及迁移 `V27__phase3_service_product_price_versions.sql`。
- 新增价格版本列表、新增和状态动作 API；同一产品的有效价格区间重叠时拒绝创建，版本号由后端生成。
- 新增权限 `business:service-product:price` 和菜单“产品价格版本”。

## 1.33.0 - 2026-10-18

- 新增 Phase 3 服务产品目录 `service_product` 及迁移 `V26__phase3_service_product_catalog.sql`，覆盖营地、旅游、企业团建三类产品。
- 新增产品列表、新增、编辑和状态动作 API；启用中的产品禁止普通编辑，产品状态不通过 CRUD 随意覆盖。
- 新增服务产品菜单和权限 `business:service-product:list`、`business:service-product:manage`。

## 1.32.0 - 2026-10-18

- 新增履约售后事件表 `fulfillment_after_sales_case` 及 `V25__phase2_after_sales_case.sql`，支持损伤、投诉、遗失物品、服务质量和其他售后类型。
- 新增售后事件列表、创建和状态推进接口；状态为 `open → in_progress → resolved/closed`，全部动作写入审计。
- 赔付、退款和资金流水不在本轮伪造，继续由 Phase 5 资金域处理。

## 1.31.0 - 2026-10-18

- 新增 `fulfillment_acceptance_record` 统一验收记录表及 `V24__phase2_fulfillment_acceptance.sql`，独立保存验收结论、客户确认、车辆状况、异常摘要和备注。
- 新增 `GET/POST /api/admin/v1/fulfillment-tasks/{id}/acceptance`，仅允许执行中的还车任务由当前执行人提交，具备任务级幂等保护。
- 新增权限 `business:fulfillment:acceptance` 和菜单“履约统一验收”；验收记录不直接完成订单，仍需还车交接领域动作。

## 1.30.0 - 2026-10-18

- 新增履约证据审核动作 `POST /api/admin/v1/fulfillment-tasks/{id}/evidence/{evidenceId}/review`，仅允许审核为 `accepted` 或 `rejected`，且只处理待审核记录。
- 新增权限 `business:fulfillment:evidence:review`、菜单“履约证据审核”，审核动作写入业务审计。

## 1.29.0 - 2026-10-18

- 新增 `fulfillment_evidence` 履约现场证据元数据表及 `V22__phase2_fulfillment_evidence.sql`，支持取还车照片、客户/员工签字和纸面记录的受控对象标识、文件名、SHA-256 与审核状态。
- 新增 `GET/POST /api/admin/v1/fulfillment-tasks/{id}/evidence`，仅允许执行中的取还车任务由当前执行人登记，并写入业务审计。
- PC 履约工作台新增证据登记入口；当前不伪造文件上传、私有存储或第三方媒体服务成功。
- 新增权限 `business:fulfillment:evidence` 和菜单“履约现场证据”。

## 1.28.0 - 2026-10-18

- 新增 `fulfillment_damage_event` 还车现场异常/损伤记录表及 `V21__phase2_fulfillment_damage_event.sql`，保留严重程度、描述、位置、预估金额、操作人和审计时间。
- 新增 `GET/POST /api/admin/v1/fulfillment-tasks/{id}/damage-events`，仅允许执行中的还车任务由当前执行人登记，异常记录不直接完成订单或履约任务。
- PC 履约工作台新增“登记异常”入口和表单，支持轻微、一般、严重三档及预估金额。
- 新增权限 `business:fulfillment:damage` 和菜单“还车异常记录”。

## 1.27.0 - 2026-10-18

- 新增菜单字符集修复迁移 `V20__phase2_fulfillment_menu_utf8_repair.sql`，修复履约任务、接单、开始、取车交接和还车交接菜单名称的历史转码污染。
- 兼容边界：仅更新新系统 `sys_menu` 对应菜单名称，不修改路由、权限、角色或业务数据。

## 1.26.0 - 2026-10-18

- 新增还车交接记录表 `fulfillment_return_record`，保存客户确认、还车里程、车辆状况、油量/电量和备注。
- 新增 `POST /api/admin/v1/fulfillment-tasks/{id}/return-record`，只允许当前执行人提交执行中的还车任务。
- 还车交接提交后才完成还车任务，并将订单推进为 `completed`；重复提交返回已有交接记录。
- 新增权限 `business:fulfillment:return`，不以普通字段更新替代还车领域动作。

## 1.25.0 - 2026-10-18

- 取车交接完成后在同一事务内自动生成唯一 `return` 还车履约任务，避免由前端人工补建任务。
- 还车任务继续保持 `pending`，由后续还车现场执行节点接单、开始和提交验收记录；订单在还车完成前保持 `in_use`。
- 履约工作台新增“还车”任务类型筛选，取车任务仍需真实交接记录后才可完成。

## 1.24.0 - 2026-10-18

- 新增取车现场交接记录表 `fulfillment_pickup_record`，保存客户确认、里程、车辆状况、油量/电量和备注。
- 新增 `POST /api/admin/v1/fulfillment-tasks/{id}/pickup-record`，仅允许当前执行人提交执行中的取车任务。
- 交接记录提交后才将取车任务置为 `completed`，并将订单推进为 `in_use`；接口具备任务记录幂等保护和审计。
- PC 履约工作台新增“提交取车交接”表单；不使用假照片、假里程或假确认数据。

## 1.23.0 - 2026-10-18

- 新增履约任务工作台，提供取车任务筛选、列表和真实订单/车辆关联展示。
- 新增受控状态动作：待接单 → 已接单 → 执行中；接单动作绑定当前登录人员，开始执行仅允许任务执行人操作。
- 新增履约任务权限 `business:fulfillment:list`、`business:fulfillment:claim`、`business:fulfillment:start` 和菜单迁移 `V17__phase2_fulfillment_task_workbench.sql`。
- 所有任务动作写入 `business_audit_log`；现场取车、还车、验收和证据上传尚未完成。

## 1.21.0 - 2026-10-18

### 本次变更

- 租赁订单新增支付意向接口 `POST /api/admin/v1/rental-orders/{id}/payment-intents`。
- 支付意向复用平台 `payment_record` 表，金额直接取订单金额事实，不接收调用方金额。
- 支付意向按订单和幂等键唯一，重复提交返回原支付记录。
- 新增支付意向创建审计，并在 PC 租赁订单页增加“创建支付意向”入口。
- 当前状态只创建 `created` 支付记录，不伪造支付成功，不接入真实第三方渠道。

### 验证证据

- Apache Maven 3.9.11 + Java 17：`mvn -pl ruoyi-admin -am test`，31 项测试通过。
- `RentalPaymentIntentRequestValidationTest` 覆盖支付幂等键必填边界。

### 未完成边界

- 真实支付渠道回调、支付成功状态推进、退款、支付对账和资金账本仍属于后续 Phase 2/Phase 5 工作。

## 1.20.0 - 2026-10-18

### 本次变更

- 新增租赁订单时间线接口 `GET /api/admin/v1/rental-orders/{id}/timeline`，复用订单审计记录按时间升序返回。
- PC 租赁订单页新增“时间线”查看入口，展示订单创建、取消等受控动作记录。
- 新增菜单字符集修复迁移 `V15__phase2_menu_utf8_repair.sql`，修复运营日历、租赁订单和租赁价格相关菜单名称的历史转码污染。
- 已对 `daodao_rv_next_dev` 执行等价的幂等菜单名称修复，并核对修复后的 UTF-8 字节。

### 验证证据

- 后端 Maven 测试：29 项通过。
- 菜单数据库查询确认 2005、2006、2007、2111–2116 的名称字节与 UTF-8 正确编码一致。

### 未完成边界

- 订单时间线目前展示后台审计动作，取车、还车、验收、支付和退款事件尚未接入。

## 1.19.0 - 2026-10-18

### 本次变更

- 新增租赁价格版本管理后端接口：列表、新增、启用和停用。
- 新增租赁价格版本 PC 管理页面，支持状态筛选、价格新增、启用和停用。
- 租赁价格启用前重新检查同一租赁产品的有效期重叠，避免多个冲突版本同时生效。
- 租赁价格新增、启用和停用写入 `business_audit_log`，权限为 `business:price:list`、`business:price:add` 和 `business:price:status`。
- 将租赁价格菜单 2007、2115、2116 写入 `daodao_rv_next_dev`，并绑定默认管理员角色。
- 新增价格服务冲突保护回归测试。

### 验证证据

- Apache Maven 3.9.11 + Java 17：`mvn -pl ruoyi-admin -am test`，29 项测试通过。
- PC 管理端：`npm.cmd run build:prod`，2657 个模块转换成功。
- MySQL JDBC 查询确认菜单 2007、2115、2116 及默认管理员绑定已存在。

### 未完成边界

- 开发库尚未配置真实租赁产品和生效价格数据，价格试算仍会在无配置时拒绝，不生成虚假业务数据。
- 支付、优惠、退款、取还车、验收、门店调度和小程序订单联调仍属于后续 Phase 2 任务。

## 1.18.0 - 2026-10-18

### 本次变更

- 租赁订单新增价格试算接口 `POST /api/admin/v1/rental-orders/quote`，从当前生效的 `product_price_version` 租赁价格读取日价，按租赁天数计算总额并返回价格版本。
- 订单创建现在必须携带试算金额和价格版本，后端在事务创建前重新复核，防止 PC 或调用方篡改订单金额。
- 金额快照记录实际价格版本，不再使用固定占位版本。
- PC 租赁订单页面改为先试算、再创建，并显示价格版本。
- 新增 `RentalPriceQuoteRequestValidationTest`。

### 验证证据

- Apache Maven 3.9.11 + Java 17：`mvn -pl ruoyi-admin -am test`，26 项测试通过；首次失败因旧测试样例未填新增价格版本，修正后重新通过。
- PC 管理端：`npm.cmd run build:prod`，2654 个模块转换成功。
- 后端已重启并恢复 3811 端口监听。

### 未完成边界

- 当前开发库尚未配置生效的租赁 `product_price_version` 数据；没有价格配置时试算会明确返回“当前没有生效的租赁价格”，不会生成虚假金额。
- 真实小程序价格试算、优惠快照、支付和退款仍未接入。

## 1.17.0 - 2026-10-18

### 本次变更

- 租赁订单增加 `POST /api/admin/v1/rental-orders/{id}/cancel` 取消接口。
- 仅 `pending_payment` 订单允许取消；取消事务同时更新订单、释放订单来源的租赁日历锁定并写入 `rental.order.cancel` 审计。
- PC 租赁订单工作台增加取消订单操作。
- 新增 `business:order:cancel` 权限和菜单 2114，已绑定默认管理员。

### 验证证据

- Apache Maven 3.9.11 + Java 17：`mvn -pl ruoyi-admin -am test`，24 项测试通过。
- PC 管理端：`npm.cmd run build:prod`，2654 个模块转换成功。
- 菜单 2114 已写入 `daodao_rv_next_dev`；后端重启后 3811 端口恢复监听。

### 未完成边界

- 取消规则当前只覆盖未支付订单；支付后退款、履约中止和订单时间线属于后续切片。

## 1.16.0 - 2026-10-18

### 本次变更

- 进入 Phase 2，新增租赁订单基础创建能力和 `V14__rental_order_core.sql`。
- 租赁订单保存客户、车辆、租赁日期、金额和幂等键；创建时生成 `order_amount_snapshot` 金额快照。
- 创建订单前校验客户存在、车辆资产已启用且可运营，并拒绝车辆运营日历日期冲突。
- 创建成功后自动写入 `vehicle_operation_calendar` 的租赁锁定区间及 `business_audit_log`。
- 同一客户和幂等键重复提交返回原订单，暂不接入真实支付、退款或履约状态动作。
- 新增 PC 租赁订单工作台和若依菜单 2006、2113。

### 验证证据

- Apache Maven 3.9.11 + Java 17：`mvn -pl ruoyi-admin -am test`，24 项测试通过。
- 新增 `RentalOrderRequestValidationTest`，覆盖租赁订单请求必填和金额快照边界。
- PC 管理端：`npm.cmd run build:prod`，2654 个模块转换成功。
- V14 已通过 MySQL JDBC 驱动执行到 `daodao_rv_next_dev`，当前订单行数为 0；菜单和默认管理员权限已写入。
- 后端重启后 3811 端口恢复监听。

### 未完成边界

- 价格试算、订单取消规则、支付快照、支付渠道、取还车、验收、门店调度和小程序订单联调仍未完成。

## 1.15.0 - 2026-10-18

### 本次变更

- 车辆送修事务现在会同步创建 `vehicle_operation_calendar` 的长期维修约束，原因、操作人和状态与维修记录保持同一事务。
- 车辆维修恢复事务现在会同步取消当前车辆的维修日历约束，避免车辆恢复运营后仍被日历阻断。
- 扩展车辆状态服务回归测试，覆盖维修日历创建、恢复关闭和失败路径不写入约束。

### 验证证据

- Apache Maven 3.9.11 + Java 17：`mvn -pl ruoyi-admin -am test`，22 项测试通过。
- 后端已重新构建并重启，3811 端口恢复监听。

### 未完成边界

- 租赁订单、静态停放、托管自用的日历自动写入尚未接入；当前仅送修/维修恢复完成自动联动。

## 1.14.0 - 2026-10-18

### 本次变更

- 新增车辆运营日历迁移 `V13__vehicle_operation_calendar.sql`，记录维修、租赁锁定、静态停放和托管自用等日期区间约束。
- 新增车辆运营日历查询、添加和取消 API；新增日期范围校验和同车生效区间重叠拒绝。
- 运营日历新增和取消使用车辆状态操作权限，添加动作写入 `business_audit_log`。
- 车辆主档操作列增加“运营日历”入口，并新增“运营日历”独立菜单页面。
- 新增车辆运营日历菜单和默认管理员权限；菜单使用 2005、2111、2112，避开已有菜单 ID。

### 验证证据

- Apache Maven 3.9.11 + Java 17：`mvn -pl ruoyi-admin -am test`，22 项测试通过。
- 新增 `VehicleCalendarRequestValidationTest`，覆盖约束类型、日期和原因必填边界。
- PC 管理端：`npm.cmd run build:prod`，2652 个模块转换成功。
- V13 表已通过 MySQL JDBC 驱动幂等执行到 `daodao_rv_next_dev`，菜单 2005/2111/2112 已写入并绑定默认管理员。
- 后端重启后 3811 端口恢复监听；未登录 `/ready` 返回若依 401，登录态 HTTP/浏览器业务闭环仍待验收。

### 未完成边界

- 运营日历目前是后台受控约束登记能力，订单锁车、维修自动同步、停放/托管预约自动同步尚未接入同一日历服务。
- 小程序新 API、数据权限和真实登录态浏览器验收仍未完成。

## 1.13.0 - 2026-10-18

### 本次变更

- 客户档案增加脱敏手机号、联系人、联系人手机号脱敏值、地址、实名状态、风险备注和客户状态字段迁移 `V12__customer_profile_operational_fields.sql`。
- 客户列表增加实名状态、客户状态和联系人关键词检索；详情返回完整的脱敏运营资料。
- 新增客户资料编辑 DTO/API，仅允许写入脱敏运营资料，不接收证件原文或身份敏感字段。
- 新增 `business:customer:edit` 权限，并在客户资料修改成功后写入 `audit_event` 审计记录；资料更新和审计写入处于同一事务。
- PC 客户中心增加资料编辑入口和联系人/地址字段展示。

### 验证证据

- Apache Maven 3.9.11 + Java 17：`mvn -pl ruoyi-admin -am test`，20 项测试通过。
- PC 管理端：`npm.cmd run build:prod`，Vite 完成 2650 个模块转换并成功生成产物。
- 新增 `CustomerProfileRequestValidationTest`，覆盖必填风险边界和脱敏资料合法请求。

### 未完成边界

- V12 已通过项目 Maven 本地 MySQL JDBC 驱动幂等执行到 `daodao_rv_next_dev`，并核对六个新增字段均存在；当前机器仍没有可直接调用的 `mysql`/`mariadb` 命令行客户端。
- 客户编辑菜单使用 2107（2106 已被车辆编辑权限占用），已写入开发库并绑定默认管理员角色。
- 客户实名审核、证件资料存储、风险审批和小程序新 API 联调仍属于后续客户域任务。

## 1.12.0 - 2026-10-18

### 本次变更

- 新增 `business_status_history` 和 `business_audit_log` 基础表迁移 V11。
- 车辆启用、退役、送修、恢复运营、资产启用和资产退役动作记录原状态、新状态、原因、操作人和时间。
- 新增车辆状态历史查询接口 `GET /api/admin/v1/vehicles/{id}/status-history`。
- 车辆主档增加“状态历史”查看入口，和维修记录分开展示。
- 车辆状态动作增加事务边界，状态、维修附加记录、状态历史和审计写入失败时整体回滚。
- 新增 `VehicleStatusService`，车辆状态动作不再由 `ResourceController` 直接编排 Mapper，统一进入事务服务。
- 新增车辆资源接口稳定错误标识 `errorCode`，保持若依原有 `code/msg/data` 响应兼容。
- 车辆状态动作和状态历史查询拆分到独立 `VehicleController`，保持原有接口路径、权限和前端调用不变。
- 门店列表、详情、编辑、新增和状态动作拆分到独立 `StoreController`，保持原有接口路径、权限和前端调用不变。
- 品牌车型列表、新增、详情、编辑和选项接口拆分到独立 `VehicleModelController`，保持原有接口路径、唯一性校验和权限不变。
- 客户列表和详情接口拆分到独立 `CustomerController`，保持只读、脱敏字段、接口路径和权限不变。
- 车辆资料、统计、选项和维修记录接口并入 `VehicleController`，车辆领域接口不再由 `ResourceController` 暴露。
- 删除已经没有业务方法的过渡 `ResourceController`，避免形成无效的 `/api/admin/v1` 总控入口。
- 客户查询 SQL 拆分到独立 `CustomerMapper` 和 `CustomerMapper.xml`，客户控制器不再依赖通用资源 Mapper。
- 门店查询、维护和状态 SQL 拆分到独立 `StoreMapper` 和 `StoreMapper.xml`，门店控制器不再依赖通用资源 Mapper。
- 车型查询、维护和选项 SQL 拆分到独立 `VehicleModelMapper` 和 `VehicleModelMapper.xml`，车型控制器不再依赖通用资源 Mapper。
- 车辆资料列表、统计、新增、详情和编辑 SQL 拆分到独立 `VehicleMapper` 和 `VehicleMapper.xml`，车辆资料控制器不再依赖通用资源 Mapper。
- 车辆状态、维修、状态历史和审计 SQL 拆分到独立 `VehicleStatusMapper` 和 `VehicleStatusMapper.xml`，车辆状态服务不再依赖通用资源 Mapper。
- 删除不再被业务代码引用的通用 `ResourceMapper` 及 XML，资源领域已改由专用 Mapper 提供持久化访问。
- 车辆送修接口改用 `VehicleMaintenanceRequest` DTO，固定 `reason` 必填且最多255字符，保持原 JSON 字段和接口路径不变。
- 车辆新增和编辑接口改用 `VehicleRequest` DTO，仅允许车型、门店、车辆名称和车牌字段；资产状态与运营状态不能通过资料接口直接修改。
- 门店新增和编辑接口改用 `StoreRequest` DTO，普通资料编辑不再接收或修改门店状态，启停用仍由专门状态接口负责。
- 车型新增和编辑接口改用 `VehicleModelRequest` DTO，仅允许品牌和车型资料字段，保留品牌+车型唯一性校验。
- 全局 DTO 校验异常响应增加稳定 `errorCode=VALIDATION_ERROR`，兼容保留若依原有 `code/msg/data` 字段。
- 新增 `ruoyi-admin` 测试依赖和车辆资料/送修 DTO 校验测试，覆盖必填字段、合法请求和长度边界。
- 新增门店和车型 DTO 校验测试，覆盖资料必填和合法请求边界。
- 新增 `VehicleStatusServiceImplTest`，覆盖恢复运营、送修失败拒绝和送修审计编排路径；测试使用 Mockito，不连接开发数据库。
- 扩展车辆状态服务测试，覆盖维修恢复、资产启用和资产退役的状态历史/审计写入。
- 增加运营退役测试，并断言恢复运营的原状态、新状态、审计动作和操作人字段。
- 增加维修恢复失败和资产退役失败测试，确认非法状态不会继续写维修、状态历史或审计记录。

### 验证边界

- PC 管理端生产构建已通过（Vite 2650 modules transformed）。
- 当前环境缺少 Maven 和 MySQL 命令行客户端，V11 尚未执行到开发数据库，后端编译和登录态状态历史浏览器验收待运行环境恢复后完成。

### 兼容边界与回滚说明

- 仅作用于 `backend-next`、`admin-console-next` 和 `daodao_rv_next_dev`。
- V11 只新增审计/状态历史表，不改变现有车辆状态值和既有业务表；回滚需停止使用新查询和写入并按新库迁移规程移除新增表。

## 1.11.0 - 2026-10-18

### 本次变更

- 车辆主档关键词搜索增加运营原因匹配，可直接检索维修原因。

## 1.10.0 - 2026-10-18

### 本次变更

- 车辆资产状态、运营状态和维修记录状态统一显示中文业务标签。
- 保持后端数据库状态值和接口契约不变，仅优化管理端展示。

## 1.9.0 - 2026-10-18

### 本次变更

- 门店维度车辆统计增加“维修中车辆数”。
- 维修中数量依据车辆运营原因是否存在统计，与资产状态、运营状态保持独立。

### 验证证据

- 后端 Maven 3.9.11 + Java 17 构建成功，后端监听 `3811`。
- PC 管理端构建成功，Vite 完成 2650 个模块转换。
- 浏览器车辆主档统计卡片已显示“车辆 3 · 资产启用 2 · 可运营 1 · 维修中 0”。

## 1.8.0 - 2026-10-18

### 本次变更

- 新增 `vehicle_maintenance` 车辆维修记录表。
- 送修时记录维修原因和开始时间，恢复运营时关闭当前未完成记录。
- 车辆主档增加“维修记录”查看入口和记录弹窗。
- 新增车辆维修记录查询接口。
- 送修操作改为弹窗录入维修原因，不再固定写入“待检修”。
- 修正有维修原因车辆的“恢复运营”调用维修恢复接口，确保未完成维修记录同步关闭。

### 验证证据

- 浏览器实测创建“维修闭环测试车辆 / 维修A001”。
- 完成启用资产、恢复运营、录入“二次验证维修原因”、送修、查看记录和恢复运营。
- 维修记录状态从 `open` 变为 `closed`，并记录结束时间；页面可同时查看历史维修记录。

### 验证证据

- V10 已执行到 `daodao_rv_next_dev`。
- 后端 Maven 3.9.11 + Java 17 构建成功。
- PC 管理端构建成功，Vite 完成 2650 个模块转换。

## 1.7.0 - 2026-10-18

### 本次变更

- 车辆新增运营原因字段，维修原因不再混入资产状态。
- 新增“送修”和“恢复运营”受控动作。
- 送修仅允许已启用资产且当前可运营车辆执行，恢复运营会清空维修原因并复用门店启用约束。
- 新增 V9 数据库迁移脚本。

### 验证证据

- V9 已执行到 `daodao_rv_next_dev`，新增 `vehicle.operation_reason` 字段。
- 后端 Maven 3.9.11 + Java 17 构建成功，后端已恢复监听 `3811`。
- PC 管理端 `npm.cmd run build:prod` 成功，Vite 完成 2650 个模块转换。
- 车辆主档已显示“运营原因”列；当前存量车辆均为退役状态，送修/恢复运营按钮将在存在可运营或不可运营资产时按状态出现。

## 1.6.0 - 2026-10-18

### 本次变更

- 车辆主档支持按资产状态和运营状态独立筛选。
- 增加门店维度车辆统计，展示车辆总数、资产启用数和可运营数。
- 资产状态与运营状态分离管理：草稿资产可启用，已停止运营的启用资产可退役。
- 新增 `business:vehicle:asset` 权限和 V8 菜单迁移脚本。

### 验证证据

- 后端 Maven 3.9.11 + Java 17 构建成功，后端重新监听 `3811`。
- PC 管理端 `npm.cmd run build:prod` 成功，Vite 完成 2650 个模块转换。
- V8 已执行到 `daodao_rv_next_dev`，默认管理员获得 `business:vehicle:asset`。
- 登录态浏览器验证：车辆页显示资产状态/运营状态筛选和门店统计；草稿车辆执行“启用资产”后统计从资产启用 1 变为 2；再执行“退役资产”后恢复为 1，列表状态同步刷新。

### 兼容边界与回滚说明

- 仅作用于新系统和 `daodao_rv_next_dev`，不修改旧管理端、旧后端或旧数据库。
- 不删除车辆数据；资产退役和运营停止均通过受控状态动作完成。

## 1.5.0 - 2026-10-18

### 本次变更

- 车辆启用动作增加门店状态约束：车辆绑定门店时，只有门店状态为 `active` 才允许启用。
- 无门店车辆仍可进入 `available`，退役车辆仍不可启用。
- 启用失败时返回明确中文提示，不修改车辆或门店数据。

### 验证证据

- 后端 Maven `-DskipTests package` 通过，后端已重启监听 `3811`。
- 登录态浏览器验证：停用关联门店后，车辆启用被阻断并提示“车辆所属门店未启用，或车辆当前状态不允许启用”；恢复门店为 `active` 后，车辆再次启用成功并变为 `available`。

### 兼容边界与回滚说明

- 仅修改车辆启用条件，不改变车辆门店关联、不自动停用车辆、不删除业务数据。

## 1.4.0 - 2026-10-18

### 本次变更

- 新增门店状态动作：草稿/停用门店启用，启用门店停用。
- 新增 `business:store:status` 权限和 V7 菜单迁移脚本。
- PC 门店列表增加启用/停用操作按钮。

### 验证证据

- V7 已执行到 `daodao_rv_next_dev`，默认管理员已获得 `business:store:status`。
- 后端 Maven `-DskipTests package` 和 PC 管理端 `npm.cmd run build:prod` 均通过。
- 登录态浏览器验证：`draft` 门店确认启用后变为 `active`，再确认停用后变为 `disabled`；按钮随状态正确切换。

### 兼容边界与回滚说明

- 不删除门店，不改变车辆 `store_id` 引用关系。
- 仅作用于新系统和 `daodao_rv_next_dev`。

## 1.3.0 - 2026-10-18

### 本次变更

- 新增客户详情查询接口，客户中心增加“详情”入口。
- 详情仅展示客户编号、客户名称、脱敏手机号、风险等级和时间字段，保持只读，不提供敏感身份资料编辑。
- 新增前端详情弹窗和通用资源表详情能力。

### 验证证据

- 后端 Maven `-DskipTests package` 通过。
- PC 管理端 `npm.cmd run build:prod` 通过，Vite 完成 2649 个模块转换。
- 登录态浏览器已确认客户中心正常加载，当前新库无客户记录时显示“暂无数据”，页面结构和详情列正常。

### 兼容边界与回滚说明

- 不新增数据库字段，不修改客户数据，不改变旧系统客户接口。
- 客户详情接口复用 `business:customer:list` 权限。

## 1.2.0 - 2026-10-18

### 本次变更

- 门店主档新增 `city` 字段和 V6 数据库迁移。
- 新增门店详情、编辑接口；新增和编辑均要求门店名称、城市非空。
- 门店列表支持按门店名称或城市查询，页面新增城市列和编辑表单。
- 新增 `business:store:edit` 权限并绑定默认管理员。

### 验证证据

- V6 已执行到 `daodao_rv_next_dev`，默认管理员已获得 `business:store:edit`。
- 后端 Maven `-DskipTests package` 通过，PC 管理端 `npm.cmd run build:prod` 通过。
- 登录态浏览器验证：门店编辑表单包含城市字段；“测试门店”修改为“测试门店-北京 / 北京市”后保存成功。
- 门店列表可按城市查询；车辆主档仍显示更新后的门店名称，车辆 `store_id` 引用未受影响。

### 兼容边界与回滚说明

- `city` 迁移初始允许 NULL，以兼容现有新库中的测试门店；新接口写入要求非空。
- 不删除门店，不改变车辆 `store_id` 引用关系。

## 1.1.0 - 2026-10-18

### 本次变更

- 新增品牌与车型详情查询和编辑接口。
- 编辑时校验品牌、车型非空，并继续使用 `(brand_name, model_name)` 唯一约束。
- 重复品牌与车型组合转换为中文提示，不暴露数据库异常。
- PC 品牌与车型页面新增编辑入口，复用资源表单组件。
- 新增 `business:vehicleModel:edit` 权限和 V5 菜单迁移脚本。

### 验证证据

- V5 权限脚本已执行到 `daodao_rv_next_dev`，默认管理员获得 `business:vehicleModel:edit`。
- 后端 Maven `-DskipTests package` 通过，后端已重启监听 `3811`。
- PC 管理端 `npm.cmd run build:prod` 通过，Vite 完成 2649 个模块转换。
- 登录态浏览器验证：车型编辑入口、详情回填、改名保存均成功；重复品牌+车型提示“品牌和车型组合已存在，请更换后再试”。

### 兼容边界与回滚说明

- 车型不提供物理删除，避免破坏车辆 `model_id` 引用。
- 仅修改新系统和 `daodao_rv_next_dev`，不触碰旧系统。

## 1.0.0 - 2026-10-18

### 本次变更

- 新增车辆详情查询和基础信息编辑接口。
- 编辑接口仅允许修改未退役车辆的车型、门店、车辆名称和车牌。
- 继续使用车牌唯一索引，并将重复车牌转换为中文提示。
- PC 车辆主档新增编辑入口，编辑表单复用新增表单结构。
- 新增 `business:vehicle:edit` 权限和 V4 菜单迁移脚本。

### 验证证据

- 后端 Maven `-DskipTests package` 通过，RuoYi 3.9.2 后端已重启监听 `3811`。
- PC 管理端 `npm.cmd run build:prod` 通过，Vite 完成 2649 个模块转换。
- 登录态浏览器验证：车辆编辑入口显示，车型/门店/名称/车牌自动回填，车辆名称修改后保存成功并刷新列表。
- V4 权限脚本已执行到 `daodao_rv_next_dev`，默认管理员获得 `business:vehicle:edit`。

### 兼容边界与回滚说明

- 仅作用于 `backend-next`、`admin-console-next` 和 `daodao_rv_next_dev`。
- 不修改旧系统和旧数据库；回滚时撤销 V4 权限及新接口/页面改动。

## 0.9.0 - 2026-10-18

### 本次变更

- 完成 Phase 1 资源闭环的登录态浏览器验收：车型、门店、车辆新增，以及车辆启用/退役动作。
- 车辆重复车牌继续由数据库唯一索引拦截，并将后端异常转换为“车牌号已存在，请更换后再试”，避免向 PC 端暴露 SQL 细节。

### 验证证据

- 浏览器 `http://localhost:3810/resource/model`：新增“测试品牌 / 测试车型”成功并显示列表。
- 浏览器 `http://localhost:3810/resource/store`：新增“测试门店”成功并显示列表。
- 浏览器 `http://localhost:3810/resource/vehicle`：新增“测试车辆 / 测试A001”成功；状态由 `unavailable` 经确认启用变为 `available`，再经确认退役变为 `retired`。
- 重复提交 `测试A001` 已被唯一索引拦截；当前已补充友好错误转换，重新编译后的提示待下一轮后端重启验收。

### 兼容边界与回滚说明

- 仅修改新后端 `backend-next`，不触碰旧后端、旧管理端和旧数据库。
- 测试数据写入 `daodao_rv_next_dev`，不执行生产发布或数据删除；如需清理，须按新库数据审计后单独处理。

## 0.3.0 - 2026-10-18

### 本次变更

- 新增 `backend-next/docs/database/V2__phase1_resource_menus.sql`。
- 为客户、门店、品牌车型、车辆主档建立若依动态菜单、页面组件路径和 `business:*` 权限。
- 默认管理员角色绑定 Phase 1 菜单；普通角色不自动获得业务写权限。
- 移除前端四个临时固定业务路由，正式使用若依 `/getRouters` 动态菜单链路。

### 验证证据

- `admin-console-next/ruoyi-ui`: `npm.cmd run build:prod` 通过，Vite 完成 2649 个模块转换。
- 当前环境未发现 `mysql`、`mariadb`、`mvn` 或 Maven Wrapper，因此本批 SQL 未执行、后端未编译；数据库和后端验证仍是未完成项。

### 兼容边界

- 迁移脚本要求先执行若依官方 `sys_*` 初始化 SQL 和新平台 V1 业务表脚本。
- 本批不修改旧系统菜单、旧数据库或旧管理端。
- 动态菜单正式生效前必须在目标新数据库执行迁移，并重新登录刷新菜单缓存。

## 0.4.0 - 2026-10-18

### 本次变更

- 已在本机新数据库 `daodao_rv_next_dev` 执行 V2 菜单权限迁移。
- 已确认新增菜单 ID `2000-2004`、按钮权限 ID `2101-2105` 均存在。
- 已确认默认管理员角色绑定 10 条 Phase 1 菜单/权限关系。
- V2 脚本增加 `SET NAMES utf8mb4`，避免 Windows 命令行客户端按非 UTF-8 字符集执行中文菜单时出现字段长度错误。

### 实际验证

- MySQL `127.0.0.1:3307` 可连接。
- 目标库 `daodao_rv_next_dev` 存在，V1 业务表均存在。
- V2 重复执行可完成幂等更新，查询结果为 5 个菜单节点、5 个按钮节点、10 条管理员角色绑定。
- 管理端 `3810` 和后端 `3811` 当前均处于监听状态。

### 未完成边界

- 当前浏览器会话仍缓存旧的动态路由，必须重新登录后才能在侧边栏看到新菜单；本轮未执行账号退出或清理会话。
- 后端 Maven 编译和业务接口真实请求仍受本机缺少 Maven/Maven Wrapper 影响。

## 0.5.0 - 2026-10-18

### 本次变更

- 修复 `ResourceTable` 的 Boolean `canAdd` 默认值问题。
- 门店、品牌与车型、车辆主档页面现在会显示“新增”按钮；客户页面继续保持只读。

### 浏览器验证

- 在 `http://localhost:3810/resource/model` 实测看到“业务资源”动态菜单。
- 实测进入“品牌与车型”页面，列表、查询、重置和“新增”按钮均已渲染。
- 空数据状态正确显示“暂无数据”。

### 工程验证

- `git diff --check` 通过（仅有 Git 的换行符提示）。
- `npm.cmd run build:prod` 通过，Vite 完成 2649 个模块转换。

## 0.6.0 - 2026-10-18

### 本次变更

- 新增车辆新增表单的车型和门店 options API：
  - `GET /api/admin/v1/vehicle-models/options`
  - `GET /api/admin/v1/stores/options`
- 车辆表单由手填 `车型ID` 改为车型、门店下拉选择，减少无效外键和录入错误。
- 公共资源表单支持文本字段与下拉字段两种类型。

### 验证证据

- 浏览器实测 `http://localhost:3810/resource/vehicle` 页面可进入，车辆主档列表、空态和新增入口正常。
- `git diff --check` 通过。
- `npm.cmd run build:prod` 通过，Vite 完成 2649 个模块转换。

### 未完成边界

- 新增接口尚未完成后端 Maven 编译与真实写入联调；当前环境仍缺 Maven/Maven Wrapper。
- 页面尚未接入车辆媒体、资产状态审核和引用保护提示。

## 0.7.0 - 2026-10-18

### 本次变更

- 新增 `V3__phase1_vehicle_constraints.sql`，为已填写车牌增加唯一约束。
- 后端新增接口源码对门店名称、品牌、车型、车辆名称进行去空格和非空校验。
- 空车牌、空门店 ID 统一归一化为 `NULL`，避免空字符串参与唯一约束或外键写入。

### 验证边界

- V3 尚未在新数据库执行，等待后端运行包重新构建前一并执行。
- 当前运行中的 `ruoyi-admin.jar` 不能作为最新源码已生效的证据；后端 Java 仍需 Maven 构建。

## 0.8.0 - 2026-10-18

### 本次变更

- 在本机独立工具目录准备 Apache Maven 3.9.11，不修改旧项目工具链。
- 使用 Java 17 + Maven 3.9.11 重新构建新若依后端，`mvn -DskipTests package` 成功。
- 重启新后端并确认进程 PID `37604` 正在监听 `3811`。

### 浏览器与接口验证

- 车辆主档页面新增表单已实测显示“车型”和“门店”下拉框，不再要求手填 ID。
- 未登录直接请求 `/api/admin/v1/vehicle-models/options` 返回若依统一 `401`，后端认证边界生效。
- 新后端启动日志确认已连接 `daodao_rv_next_dev`，并成功加载系统配置、字典和 Quartz。

### 未完成边界

- 本轮尚未使用已登录浏览器提交真实车型/车辆写入；当前数据库仍保持车辆数量为 0。
- 重复车牌、真实新增和车辆状态动作还需要在登录态下继续验收。

## 0.2.0 - 2026-10-18

### 本次变更

- 新增 Phase 1 主数据管理后端入口：客户查询、门店查询/新增、品牌车型查询/新增、车辆查询/新增。
- 新增车辆领域动作接口：启用、退役；不提供任意 `operation_status` 直改。
- 新增 PC 管理端客户、门店、品牌与车型、车辆主档页面，并复用若依列表、分页、弹窗和统一请求处理。
- 权限码统一采用 `business:*` 领域命名空间，后端使用 `@PreAuthorize` 强制校验。
- 前端仍处于新菜单接入前的开发入口阶段，正式侧边栏菜单需由 `sys_menu` 迁移与角色绑定提供。

### 涉及文件

- `backend-next/ruoyi-platform/ruoyi-admin/src/main/java/com/ruoyi/web/controller/admin/ResourceController.java`
- `backend-next/ruoyi-platform/ruoyi-admin/src/main/java/com/ruoyi/web/mapper/admin/ResourceMapper.java`
- `backend-next/ruoyi-platform/ruoyi-admin/src/main/resources/mapper/admin/ResourceMapper.xml`
- `admin-console-next/ruoyi-ui/src/api/resource.ts`
- `admin-console-next/ruoyi-ui/src/components/ResourceTable/index.vue`
- `admin-console-next/ruoyi-ui/src/views/customer/index.vue`
- `admin-console-next/ruoyi-ui/src/views/resource/store/index.vue`
- `admin-console-next/ruoyi-ui/src/views/resource/model/index.vue`
- `admin-console-next/ruoyi-ui/src/views/resource/vehicle/index.vue`

### 验证证据

- `admin-console-next/ruoyi-ui`: `npm.cmd run build:prod` 通过，Vite 完成 2649 个模块转换并生成 `dist`。
- 后端 Maven 验证未执行：当前工作环境未发现 `mvn.cmd` 或 Maven Wrapper；Java 17 可用。不得据此宣称后端编译通过。
- codebase-index：结构索引 ready，自动索引 3076/3076 文件完成；当前分支 `codex/合作商相关`。

### 兼容边界与风险

- 新系统代码和数据库仍独立于旧 `backend`、旧 `admin-console` 和旧数据库。
- 当前 SQL 假设 `V1__platform_foundation.sql` 已在目标库执行；尚未执行新的数据库迁移或真实接口联调。
- 当前前端页面通过开发路由可访问，但正式动态菜单、角色绑定、门店数据范围和完整审计仍未完成。
- 客户新增、编辑、详情、证件和风险动作，以及门店/车型完整编辑和车辆可用性尚未实现。

### 回滚说明

- 本批仅新增新系统文件并修改新系统路由/权限标识；回滚时删除本批新增文件并恢复对应新系统路由即可，不触及旧系统或持久化业务数据。
## 1.22.0 - 2026-10-18

- 新增租赁订单确认接口 `POST /api/admin/v1/rental-orders/{id}/confirm`，仅允许待支付订单确认，确认后状态进入 `confirmed`。
- 订单确认在事务内创建唯一 `pickup` 取车履约任务，重复请求复用已有任务并写入订单时间线审计。
- PC 租赁订单页新增“确认订单”动作；不在 PC 端模拟现场取车完成。
- 新增菜单权限迁移 `V16__phase2_rental_order_confirm.sql`，权限为 `business:order:confirm`，并增加订单与任务类型唯一约束。
- 验证：待执行 Maven 完整测试、PC 生产构建、开发库迁移和浏览器登录后动作验收；取车/还车现场节点仍属于后续履约切片。
# 1.39（2026-10-18）

- 修复新管理端中文菜单在服务端默认编码不一致时可能出现乱码的问题。
- 后端显式强制请求和响应使用 UTF-8，并设置默认语言为 `zh_CN`；数据库中的菜单内容保持原样，不做破坏性重写。
- 验证：开发库 `sys_menu` 使用 `utf8mb4`，运营日历菜单值为正确 UTF-8 字节；5181 页面展开“业务资源”后显示“运营日历”。

## 1.48.0 - 2026-10-18

- 核对并修复新 PC 管理端菜单乱码链路：数据库菜单值保持正确中文，后端继续使用当前 MySQL Connector/J 支持的 `characterEncoding=utf8`，Spring 请求/响应强制 UTF-8。
- 未修改菜单数据，不触及旧后端、旧管理端或旧数据库。
- 验证：3811 后端重新打包并启动；5181 刷新后展开“业务资源”显示“运营日历”；5182 旧页面不作为新系统验收入口。

## 1.49.0 - 2026-10-18

- 新增众筹资产基础台账：项目、持仓和份额挂牌数据结构，并增加风险/转让规则版本字段。
- 新增 PC 众筹项目工作台：项目状态筛选、受控状态推进、持仓查询和审计记录。
- 新增权限 `business:crowdfunding:list`、`business:crowdfunding:manage`；不模拟支付成功、收益到账或提现完成。
- 验证边界：数据库迁移、后端编译/测试、PC 构建和登录后浏览器验收需在本批完成后确认。

## 1.50.0 - 2026-10-18

- 补齐众筹项目菜单与默认管理员角色的权限绑定，确保动态路由可在新 PC 管理端显示。
- 增加迁移 `V38__phase4_crowdfunding_role_binding.sql`；不改变普通角色的权限范围。

## 1.51.0 - 2026-10-18

- 修正众筹菜单编号与静态停放菜单冲突的问题，改用已核对的空闲菜单编号 `2014`、`2137`。
- 增加角色绑定并保留原有静态停放菜单不变。

## 1.52.0 - 2026-10-18

- 新增众筹挂牌工作台查询和后台取消挂牌动作。
- 挂牌仅允许 `listed -> cancelled`，动作通过状态条件更新和审计记录保护；不模拟挂牌成交、支付成功或收益到账。
- 新增挂牌状态转移回归测试。

## 1.53.0 - 2026-10-19

- 新增众筹交易准备台账和 PC 查询工作台，记录出让方、受让方、份额、金额及支付凭证引用。
- 交易默认停留在 `pending_payment`；后台不提供伪造 `completed` 的接口，真实支付与财务核验后续接入。
- 新增交易状态边界回归测试和支付边界提示。

## 1.54.0 - 2026-10-19

- 修复 PC 统一请求链路说明与实现：业务 `/api/*` 由 Axios 的 `/dev-api` `baseURL` 组合后交给 Vite 代理转发到 3811，避免重复拼接代理前缀。
- 覆盖众筹项目、挂牌、交易及既有业务 API，不改变后端路径和权限契约。

## 1.55.0 - 2026-10-19

- 新增从挂牌登记众筹交易意向的受控接口，校验挂牌状态、客户存在性、双方不能相同、份额上限和金额快照。
- 交易意向默认写入 `pending_payment` 并审计；未接入真实支付核验前不推进成交、不写钱包或收益流水。
- 新增交易意向请求校验测试。

## 1.56.0 - 2026-10-19

- 新增 Phase 5 财务资金基础模型：客户钱包、不可变钱包流水、提现申请。
- 新增 PC 财务资金查询页和只读 API；提现状态暂不提供后台付款动作，不代表真实银行或第三方支付完成。
- 新增 `business:finance:list` 权限和“财务资金”菜单。

## 1.57.0 - 2026-10-19

- 新增提现申请审核状态机和 PC 审核动作：`pending -> approved/rejected`。
- 审核动作记录审核人、原因和审计；禁止后台直接推进 `paid`，审核通过不代表银行付款。
- 新增提现审核权限 `business:finance:review`。

## 1.58.0 - 2026-10-19

- 补齐众筹交易意向取消路径：仅允许 `pending_payment -> cancelled`，使用条件更新并写入审计。
- 不触碰钱包、持仓或支付记录，避免取消准备记录被误当成退款或成交回滚。
- 新增交易意向取消状态回归测试。

## 1.59.0 - 2026-10-19

- 新增众筹支付凭证独立核验记录：提交、核验通过、驳回和审计。
- 支付凭证核验与交易状态、钱包流水、持仓变更解耦；核验通过不自动代表支付到账或成交完成。

## 1.63.1 - 2026-10-19

- 修复 PC 管理端动态菜单中“运营日历”等历史转码污染文本显示为乱码的问题。
- 在菜单路由转换入口增加白名单修复，保持数据库正确 UTF-8 内容不变，不影响业务字段。
- 验证：前端菜单编码回归测试通过；生产构建与浏览器刷新验证待本轮完成。

## 1.63.0 - 2026-10-19

- 提现审核通过时，在同一事务中锁定提现申请和客户钱包，原子冻结可用余额并增加冻结金额。
- 写入不可变 `freeze` 钱包流水；驳回不冻结；不允许后台审核直接推进到 `paid`。
- 驳回必须填写审核原因，PC 财务页面展示审核原因和审核时间。
- 明确审核通过仅代表内部审核和钱包冻结，不代表银行付款或第三方支付完成。
- 验证：`FinanceWalletFreezeTransitionTest`、后端全量测试、后端打包、PC 生产构建、3811 readiness 和 5181 财务页面验收。

## 1.64.0 - 2026-10-19

- 新增提现外部付款凭证内部登记表和受控 `approved -> paid` 状态推进。
- 登记付款凭证前锁定提现申请和钱包，结算冻结金额并写入不可变 `debit` 钱包流水的后续接口基础；当前记录仅代表人工核验后的外部付款凭证，不调用真实支付渠道。
- 增加渠道、外部流水号、凭证地址、付款时间、登记人和备注字段，并限制同一提现申请重复登记。
- PC 财务资金页面增加“登记付款凭证”入口和明确的非真实支付提示。
- 验证：TDD 先红后绿、Maven 全量测试、Maven 打包、PC 生产构建、V46 开发库表存在、3811 readiness、5181 财务页面浏览器验收。

## 1.65.0 - 2026-10-19

- 新增提现失败处理状态 `approved -> failed`，失败原因必填。
- 失败处理在同一事务中锁定提现申请和钱包，解冻冻结金额、恢复可用余额并写入不可变 `unfreeze` 流水。
- 扩展提现状态数据库约束，禁止对 `pending`、`paid` 或已失败申请重复执行失败处理。
- PC 财务资金页面新增“登记付款失败”入口，并明确失败处理会解冻金额并记录冲正流水。
- 验证：TDD 先红后绿、Maven 全量测试、Maven 打包、PC 生产构建、V47 开发库约束、3811 readiness、5181 财务页面验收。

## 1.66.0 - 2026-10-19

- 新增财务对账批次和提现对账明细台账，核验提现状态、钱包流水和付款凭证的内部一致性。
- 对账规则：`approved` 必须有 `freeze`，`paid` 必须有 `debit` 和付款凭证，`failed` 必须有 `unfreeze`，待审核/驳回不得产生资金流水。
- 新增差异明细处理说明登记，差异处理只记录人工说明，不自动修改钱包或提现状态。
- PC 财务资金页面新增对账批次、匹配数、差异数和明细处理入口。
- 验证：TDD 先红后绿、V48 开发库表存在、Maven 全量测试、Maven 打包、PC 生产构建、3811 readiness、5181 财务对账页面验收。

## 1.67.0 - 2026-10-19

- 新增分润规则与分润应计台账，保存受益方、来源类型、比例和生效版本。
- 分润台账按规则比例快照计算金额，状态默认为 `accrued`，不自动写入钱包，不代表收益到账。
- 新增分润规则维护、应计台账登记 API 和 PC 分润台账页面。
- 增加同一规则、来源和受益方的唯一约束，避免重复登记同一分润来源。
- 验证：TDD 先红后绿、V49 开发库表存在、Maven 全量测试、Maven 打包、PC 生产构建、3811 readiness、5181 分润台账页面验收。

## 1.68.0 - 2026-10-19

- 新增供应商应付台账，记录供应商、来源业务、金额、状态和付款凭证。
- 应付状态受控为 `accrued -> approved -> paid_recorded`，不调用真实付款渠道。
- `paid_recorded` 仅代表外部付款凭证登记完成，不代表系统已实际付款。
- 新增供应商应付菜单、查询页面、应付审核和付款凭证登记入口。
- 验证：TDD 先红后绿、V50 开发库表存在、Maven 全量测试、Maven 打包、PC 生产构建、3811 readiness、5181 供应商应付页面验收。

## 1.69.0 - 2026-10-19

- 新增赔付申请、审核、驳回和付款凭证登记台账。
- 赔付状态受控为 `reported -> approved/rejected -> paid_recorded`。
- `paid_recorded` 仅代表外部付款凭证已登记，不代表系统执行真实付款或资金已到账。
- 新增赔付管理菜单、查询页面、申请创建、审核和付款凭证登记入口。
- 验证：TDD 先红后绿、V51 开发库表存在、Maven 全量测试、Maven 打包、PC 生产构建、3811 readiness、5181 赔付管理页面验收。

## 1.70.0 - 2026-10-19

- 修复 PC 管理端动态菜单标题的历史编码污染显示问题，覆盖运营日历、租赁订单和租赁价格菜单及其扩展标题。
- 清理菜单标题中的 BOM、零宽字符等不可见字符，并保留精确映射和片段映射两级修复，避免旧登录态再次显示乱码。
- 变更文件：`admin-console-next/ruoyi-ui/src/utils/menuEncoding.ts`、本变更记录。
- 验证：PC 管理端 `npm.cmd run build:prod` 通过；索引刷新完成并确认 ready；5181 端口由新管理端 Vite 进程监听。
- 兼容边界：仅修复前端菜单显示，不修改旧管理端、数据库业务数据或后端接口契约；需在已登录浏览器中刷新页面确认当前会话菜单重新加载。
- 回滚：回退本版本前端文件和本变更记录即可，不涉及数据库迁移。

## 2.10.0 - 2026-10-19

- 新增众筹收益提现后台工作台：按状态查询提现申请，支持审核通过、驳回并恢复冻结收益。
- 新增提现来源分摊表 `crowdfunding_income_withdrawal_allocation`，确保驳回恢复和付款结算准确作用于原收益记录。
- 新增内部付款凭证登记，`approved -> paid` 时结算冻结收益并记录渠道、外部流水号、凭证地址、付款时间和操作人；不调用真实银行、微信或支付宝接口。
- PC 众筹页面新增“众筹收益提现”区块和审核/付款凭证动作，复用 `business:finance:list` 与 `business:finance:review` 权限。
- 变更文件：`backend-next/docs/database/V74__phase4_crowdfunding_income_withdrawal_review.sql`、众筹控制器/Mapper、`admin-console-next/ruoyi-ui/src/api/crowdfunding.ts`、`admin-console-next/ruoyi-ui/src/views/crowdfunding/index.vue`、本变更记录。
- 验证：后台提现状态测试先失败后通过、V74 已应用到 `daodao_rv_next_dev` 并确认两张表及付款字段、Maven 专项测试、PC 生产构建。
- 兼容边界：仅作用于新系统；`paid` 代表内部凭证登记和收益台账结算，不代表外部支付渠道已完成。
- 回滚：停止新后端后回退代码与前端；数据库回滚需先核对开发库数据并人工制定逆向迁移，不自动删除提现申请或收益记录。

## 2.11.0 - 2026-10-19

- 新增营地预订后台取消动作：仅允许 `created` 未支付订单取消，并在同一事务中锁定日期容量、释放预订人数、更新订单状态和写入审计。
- 新增权限 `business:campsite-booking:manage` 与“营地预订取消”按钮菜单。
- PC 营地预订工作台新增“取消预订”操作，明确取消会释放容量，不处理真实支付或退款。
- 变更文件：`backend-next/docs/database/V75__phase3_campsite_booking_admin_actions.sql`、`ServiceOrderMapper`、`CampsiteBookingAdminController`、PC 资源 API 与营地预订页面、本变更记录。
- 验证：TDD 先失败后通过、V75 已应用到 `daodao_rv_next_dev` 并确认菜单权限、Maven 专项测试、PC 生产构建待本切片收尾执行。
- 兼容边界：仅作用于新系统；已支付或已取消订单不会被后台取消，真实支付/退款仍由后续资金域处理。
- 回滚：停止新后端后回退代码与前端；不删除订单、容量或审计历史，数据库菜单回滚需人工确认开发库无依赖后执行逆向 SQL。

## 2.12.0 - 2026-10-19

- 新增服务订单后台取消动作：适用于营地、旅游和企业团建服务订单，限定 `created -> cancelled`，并锁定对应日期容量后释放数量。
- 新增权限 `business:service-order:manage` 与服务订单取消按钮；操作写入服务订单审计。
- PC 服务订单工作台新增取消订单入口，未支付订单取消不会伪造支付或退款结果。
- 变更文件：`backend-next/docs/database/V76__phase3_service_order_admin_cancel.sql`、`ServiceOrderMapper`、`ServiceOrderController`、PC 资源 API 与服务订单页面、本变更记录。
- 验证：TDD 先失败后通过、V76 已应用到 `daodao_rv_next_dev` 并确认权限、Maven 专项测试；后端打包、PC 生产构建和 3811 运行态验证在本切片收尾执行。
- 兼容边界：仅作用于新服务订单；已支付、履约中或已取消订单不允许使用此动作，真实支付/退款继续由资金域处理。
- 回滚：停止新后端后回退代码与前端；不删除订单、容量或审计记录，菜单回滚需人工确认后执行。

## 2.13.0 - 2026-10-19

- 服务订单查询补充最新支付意向信息：支付单号、支付状态和登记时间。
- 多次支付意向只展示同一订单最新记录，避免运营工作台重复显示订单。
- PC 服务订单工作台区分“未登记”“已登记支付意向”和“已登记支付”，不把支付意向显示为真实到账。
- 变更文件：`ServiceOrderMapper.xml`、`ServiceOrderController`、PC 服务订单页面、本变更记录。
- 验证：支付状态标签测试先失败后通过；Maven 专项测试、后端打包和 PC 生产构建完成后确认。
- 兼容边界：只读增强，不推进订单状态、不调用外部支付渠道、不修改已有支付记录。
- 回滚：回退 Mapper、控制器、前端页面和文档即可，无数据库结构变更。

## 2.14.0 - 2026-10-19

- 新增服务订单支付意向后台核验：`created -> verified/rejected`，核验通过必须登记支付渠道和外部流水号，驳回必须填写原因。
- 新增 `payment_record` 的支付渠道、外部流水号、凭证地址、审核人、审核原因和审核时间字段，并限制外部流水号重复。
- PC 服务订单工作台新增“核验支付”和“驳回支付”动作；`verified` 仅表示内部人工核验，不代表第三方渠道到账，也不自动推进订单或财务账本。
- 变更文件：`backend-next/docs/database/V77__phase3_service_payment_verification.sql`、服务订单控制器/Mapper、PC 资源 API 与服务订单页面、本变更记录。
- 验证：TDD 先失败后通过、V77 已应用到 `daodao_rv_next_dev` 并确认字段、Maven 专项测试、后端打包和 PC 生产构建。
- 兼容边界：仅作用于新服务订单支付意向；真实支付回调、退款和资金入账仍需后续资金域与第三方渠道验收。
- 回滚：停止新后端后回退代码与前端；数据库字段保留需结合开发库数据制定逆向迁移，不删除支付记录。

## 2.15.0 - 2026-10-19

- 履约任务状态边界补强：新增接单、开始执行、还车履约的可测试状态规则，拒绝终态重复推进及非执行人操作。
- 取车、还车和服务履约完成动作统一检查条件更新行数；并发状态已变化时回滚当前事务，不再继续写审计或返回成功。
- 还车任务使用专用 `completeReturnTask` 更新语句，明确限定任务类型为 `return`；开发库确认 `fulfillment_task(order_id, task_type)` 唯一索引已存在，避免同一订单重复生成同类任务。
- 变更文件：`FulfillmentTaskController.java`、`FulfillmentTaskMapper.java`、`FulfillmentTaskMapper.xml`、`FulfillmentTaskTransitionTest.java`、本变更记录。
- 验证：状态边界测试先失败后通过，3 项通过；Maven 编译与专项测试通过。数据库唯一索引已在 `daodao_rv_next_dev` 只读确认。
- 兼容边界：不接入真实支付、签名、对象存储或第三方回调；履约证据仍是元数据登记，其他履约状态流转仍需后续切片继续收口。
- 回滚：停止新后端后回退控制器、Mapper 和测试代码；不删除履约任务、交接记录或审计数据。

## 2.16.0 - 2026-10-19

- 履约证据元数据增加严格校验：对象键仅允许安全的相对存储键字符，拒绝外部 URL、路径穿越和超长输入。
- `sha256`（如提供）必须为 64 位十六进制摘要；文件名限制长度并拒绝路径分隔符、控制字符和危险文件名字符。
- 继续明确当前接口只登记证据元数据，不代表文件本体已上传或已接入真实私有对象存储。
- 变更文件：`EvidenceRequest.java`、`EvidenceRequestValidationTest.java`、本变更记录。
- 验证：新增校验测试先失败后通过；与履约状态边界测试合计 8 项通过。
- 兼容边界：现有合法 `private/...` 对象键不变；不调用真实 OSS，不改变历史证据记录。
- 回滚：回退请求校验注解和专项测试即可，不删除证据元数据或对象。

## 2.17.0 - 2026-10-19

- 售后事件创建增加履约任务归属校验：当请求提供 `taskId` 时，任务必须存在且必须属于提交的 `orderId`；订单级售后仍可不绑定具体任务。
- 新增售后关联规则专项测试，防止跨订单串联履约任务和售后事件。
- 变更文件：`FulfillmentTaskController.java`、`FulfillmentAfterSalesRelationTest.java`、本变更记录。
- 验证：专项履约、证据和售后关联测试共 11 项通过；Maven 编译测试通过。
- 兼容边界：不改变售后状态流转，不调用退款、赔付或真实支付渠道；历史售后记录不改写。
- 回滚：回退创建接口的归属判断和专项测试即可，不删除售后记录。

## 2.18.0 - 2026-10-19

- 售后状态改为单向受控流转：`open → in_progress → resolved → closed`，禁止跳过阶段、重新打开或从终态回退。
- 推进至 `resolved` 或 `closed` 时必须填写处理结果；Mapper 更新同时携带原状态条件，降低并发覆盖风险。
- 变更文件：`FulfillmentTaskController.java`、`FulfillmentTaskMapper.java`、`FulfillmentTaskMapper.xml`、`AfterSalesTransitionTest.java`、本变更记录。
- 验证：售后状态、履约任务、证据和归属测试共 14 项通过；Maven 编译测试通过。
- 兼容边界：不自动触发退款、赔付或资金流水，状态仅表示内部售后处理进度。
- 回滚：回退状态规则、Mapper 参数和专项测试即可，不改写历史售后记录。

## 2.19.0 - 2026-10-19

- 履约/售后切片完成本批回归验证：状态边界、证据输入、售后任务归属和售后单向状态流转均纳入专项测试。
- 验证：后端 `ruoyi-admin` 全量 Maven 测试通过；PC 管理端 `npm.cmd run build:prod` 通过，Vite 转换 2744 个模块。
- 运行态：新后端 3811 readiness 返回 HTTP 200；新 PC 管理端生产构建产物生成成功。
- 边界：本批未执行真实支付、退款、赔付、OSS 上传、电子签或第三方回调；浏览器登录态的履约写入验收仍需在有可用管理员会话时完成。
- 回滚：本条仅记录验证结果，不涉及数据库回滚；代码回滚沿用前序 2.15.0-2.18.0 的边界说明。

## 2.20.0 - 2026-10-19

- 服务产品履约完成时同步推进服务订单：仅允许 `created → completed`，履约任务和服务订单任一条件更新失败都会返回错误，避免出现“任务已完成但订单仍创建中”的分裂状态。
- 新增服务订单完成状态规则测试，并复用现有履约执行人和任务类型校验。
- 变更文件：`FulfillmentTaskController.java`、`FulfillmentTaskMapper.java`、`FulfillmentTaskMapper.xml`、`ServiceOrderController.java`、`ServiceOrderControllerTest.java`、本变更记录。
- 验证：服务订单与履约状态专项测试 7 项通过；后端全量 Maven 测试和 PC 生产构建需在本切片收尾重新执行。
- 兼容边界：不代表真实支付或外部渠道到账；仅作用于服务产品履约任务，租赁取还车订单状态不受影响。
- 回滚：停止新后端后回退控制器、Mapper 和测试代码，不改写已完成服务订单。

## 2.21.0 - 2026-10-19

- 托管车辆绑定增加资产归属校验：车辆必须是已启用资产且已归属门店，避免将无运营归属的车辆直接纳入托管。
- 增加生效中托管申请的车辆占用校验；同一车辆已绑定其他 `approved`、`verify_pending`、`verified` 或 `operating` 申请时拒绝重复绑定。
- 绑定写入增加更新结果检查，并保留原有幂等行为和审计事件。
- 变更文件：`HostingApplicationController.java`、`HostingApplicationMapper.java`、`HostingApplicationMapper.xml`、`HostingApplicationPolicyTest.java`、本变更记录。
- 验证：策略测试先失败后通过，2 项通过；后端全量 Maven 测试 131 项通过；Maven 跳过测试打包成功；PC 生产构建成功（Vite 转换 2744 个模块）；新后端重启后 `http://127.0.0.1:3811/ready` 返回 HTTP 200。本切片未重置开发库，未调用真实支付、收益或第三方渠道。
- 兼容边界：仅收紧新托管绑定入口；已存在的绑定记录不自动改写，车辆释放/转移流程仍需后续切片设计。
- 回滚：停止新后端后回退控制器、Mapper 和测试代码；不删除托管绑定或审计记录。

## 2.22.0 - 2026-10-19

- 静态停放申请创建增加车辆运营日历重叠校验，维修、租赁锁定、其他停放和托管自用等生效约束存在重叠时拒绝创建。
- 静态停放申请增加车辆资产与门店归属校验：仅允许已启用且已归属门店的车辆申请。
- 续费原有的日期冲突、金额快照和生效状态校验保持不变，创建与续费现在共用同一运营日历约束事实源。
- 变更文件：`StaticParkingController.java`、`StaticParkingMapper.xml`、`StaticParkingPolicyTest.java`、本变更记录。
- 验证：策略测试先失败后通过，2 项通过；后端全量 Maven 测试 133 项通过；Maven 跳过测试打包成功；新后端重启后 `http://127.0.0.1:3811/ready` 返回 HTTP 200。本切片未重置开发库，未调用真实支付、退款或第三方渠道。
- 兼容边界：只阻止新的冲突申请，不修改历史静态停放记录；运营日历并发写入的数据库集成验证仍需后续补充。
- 回滚：停止新后端后回退控制器、Mapper 和测试代码；不删除已有停放申请、续费或运营日历记录。

## 2.23.0 - 2026-10-19

- 众筹成交完成增加持仓写入和钱包流水写入结果检查；任一关键台账写入未影响恰好一行时立即失败并由事务回滚。
- 保持现有“支付凭证内部核验后才允许成交”规则，不把内部核验表示为外部支付到账。
- 新增众筹成交台账一致性策略测试，覆盖 0 行、1 行和异常多行写入结果。
- 变更文件：`CrowdfundingController.java`、`CrowdfundingConsistencyTest.java`、本变更记录。
- 验证：一致性专项测试先失败后通过，1 项通过；后端全量 Maven 测试 134 项通过；Maven 跳过测试打包成功；新后端重启后 `http://127.0.0.1:3811/ready` 返回 HTTP 200。本切片未重置开发库，未调用真实支付、退款或第三方渠道。
- 兼容边界：只收紧新成交写入路径；已有钱包、持仓和成交记录不改写，真实资金渠道仍需后续验收。
- 回滚：停止新后端后回退控制器和测试代码；不删除已存在的成交、持仓或钱包流水。

## 2.24.0 - 2026-10-19

- 众筹退款外部凭证登记请求现在同时强制要求外部退款流水号和凭证地址，避免形成无凭证的 `recorded` 内部退款台账。
- 继续明确 `recorded` 只表示人工登记的内部退款凭证，不代表第三方退款、银行资金或钱包/持仓冲正已经完成。
- 新增退款凭证请求校验测试，覆盖缺少凭证和合法凭证两种情况。
- 变更文件：`CrowdfundingRefundRecordRequest.java`、`CrowdfundingRefundRecordRequestValidationTest.java`、本变更记录。
- 验证：测试先失败后通过；后端全量 Maven 测试 135 项通过；Maven 跳过测试打包成功；新后端重启后 `http://127.0.0.1:3811/ready` 返回 HTTP 200。
- 兼容边界：只收紧新的外部退款登记请求，不改写历史退款台账，不调用真实退款渠道。
- 回滚：停止新后端后回退 DTO 校验和测试代码；保留已有退款记录和审计数据。

## 2.41.0 - 2026-10-19

- 修复 PC 管理端动态菜单标题的 UTF-8/GBK 转码乱码显示，覆盖“运营日历”等历史登录态菜单。
- 在动态路由写入侧栏、顶部栏和标签页状态前增加递归标题归一化，避免旧路由对象绕过显示层修复。
- 变更文件：`admin-console-next/ruoyi-ui/src/store/modules/permission.ts`、本变更记录。
- 验证：菜单编码专项测试 3 项通过；PC 生产构建成功（Vite 转换 2746 个模块）；代码索引刷新完成。浏览器强制刷新后的登录态页面仍需用户在当前会话重新登录后确认菜单显示。
- 兼容边界：仅修复前端菜单显示，不修改业务字段或历史业务数据；后端菜单迁移仍作为数据层兜底保留。
- 回滚：回退 `permission.ts` 的路由标题归一化改动即可，不影响数据库和业务记录。

## 2.42.0 - 2026-10-19

- 新增只读 HTTP 表面验证脚本，验证数据库身份、验证码图片 Base64 响应和未认证工作台权限边界。
- 该验证不登录、不写入业务数据、不触碰开发库中的业务记录；用于本地启动后的快速回归。
- 变更文件：`backend-next/scripts/verify-http-surface.ps1`、本变更记录。
- 验证：脚本通过，确认 `daodao_rv_next_dev`、MySQL、验证码图片数据和未认证业务码 `401`。
- 兼容边界：这是 HTTP 表面与安全边界验证，不等价于已完成认证后的写入型端到端验收。
- 回滚：删除验证脚本即可，不影响运行时代码和数据库。

## 2.43.0 - 2026-10-19

- 修复登录页验证码图片 MIME 类型错误：后端返回 JPEG Base64，前端原来按 GIF 拼接，现改为 `data:image/jpeg;base64`。
- HTTP 表面验证增加 JPEG 文件头检查，避免只验证 Base64 字符串而漏掉浏览器无法渲染的问题。
- 变更文件：`admin-console-next/ruoyi-ui/src/views/login.vue`、`backend-next/scripts/verify-http-surface.ps1`、本变更记录。
- 验证：验证码接口返回的图片成功解析为 JPEG；前端生产构建需重新执行后由浏览器登录页验收。
- 兼容边界：只修复验证码显示格式，不改变验证码生成、校验和登录安全策略。
- 回滚：恢复登录页的 MIME 拼接和脚本校验即可，不影响账号或数据库。

## 2.44.0 - 2026-10-19

- 新增 PC 核心业务页面覆盖验证脚本，检查客户、门店、车辆、媒体、订单履约、服务、托管、停放、众筹、财务和审计入口。
- 验证脚本只读扫描 PC 页面文件，不修改数据库或运行时状态。
- 变更文件：`backend-next/scripts/verify-pc-view-coverage.ps1`、本变更记录。
- 验证：核心页面入口 14 项全部存在，当前 PC 页面入口总数 57 项。
- 兼容边界：页面入口存在不等价于登录后浏览器逐页验收，交互和权限仍需运行态验证。
- 回滚：删除验证脚本即可，不影响业务代码。

## 2.45.0 - 2026-10-19

- 按小程序业务路线重排 PC 管理端菜单，新增运营管理、客户与资源、租赁与履约、服务产品、车主与资产、资金与财务、内容与增长七个业务分组。
- 修复历史迁移复用菜单主键 `2010` 导致“服务产品”和“媒体资产”路径/标题互相覆盖的问题，媒体资产改用独立菜单主键 `2031`，并迁移其子权限归属。
- 扩展前端菜单乱码白名单，修复“濯掍綋璧勪骇”显示为“媒体资产”。
- 新增一次性本地迁移执行器和菜单层级验证脚本；迁移已应用到 `daodao_rv_next_dev`。
- 变更文件：`backend-next/docs/database/V82__phase6_business_menu_reorganization.sql`、`backend-next/scripts/ApplySqlFile.java`、`backend-next/scripts/apply-menu-reorganization.ps1`、`backend-next/scripts/VerifyMenuHierarchy.java`、`backend-next/scripts/verify-menu-hierarchy.ps1`、`admin-console-next/ruoyi-ui/src/utils/menuEncoding.ts`、菜单编码测试、本变更记录。
- 验证：菜单迁移执行成功；新分组和 2031 媒体资产层级查询通过；菜单编码测试 3 项通过；PC 生产构建成功（2746 个模块）。
- 兼容边界：只调整新系统业务菜单和角色菜单关系，保留若依系统管理、监控和工具基础菜单；不删除系统表或业务数据。
- 回滚：恢复 `sys_menu` 的父级、顺序和 2010/2031 菜单映射，或在新的回滚迁移中反向调整；不回滚业务表数据。

## 2.45.1 - 2026-10-19

- 菜单层级验证脚本统一使用无 BOM UTF-8 输出，避免 Windows PowerShell 默认代码页把正确的中文菜单名称显示为乱码。
- 运行态确认：`2010=服务产品`、`2031=媒体资产`，七个业务分组均为顶层菜单；未删除若依系统管理、监控和工具基础能力。
- 验证：`verify-http-surface.ps1` 通过；菜单编码测试 3 项通过；PC 生产构建成功；认证后菜单刷新仍需在浏览器中输入当前验证码完成真实登录。
- 兼容边界：只调整验证输出与运行态验收，不修改业务数据，不关闭验证码，不伪造 Token，不使用开发库作为写入型自动化测试库。
- 回滚：回退验证脚本输出设置即可，不影响菜单数据或业务功能。

## 2.46.0 - 2026-10-19

- 新增独立真实 HTTP 认证验收工具：将 `daodao_rv_next_dev` 克隆为随机 `daodao_test_run_*` 临时库，在独立 3812 端口启动后端并使用 Redis DB 1。
- 验收流程要求人工输入当前验证码，不关闭验证码、不读取或绕过验证码、不伪造 Token；登录后真实调用 `/getRouters` 和门店创建接口，最后自动清理临时库。
- 新增文件：`backend-next/scripts/CloneMysqlDatabase.java`、`backend-next/scripts/DropMysqlDatabase.java`、`backend-next/scripts/verify-http-auth-write.ps1`。
- 验证：临时库克隆 98 张表并成功清理；两个 JDBC 工具编译通过；PowerShell 脚本解析通过。真实登录写入验收需在浏览器/终端输入一次验证码后执行。
- 兼容边界：只创建和删除随机临时测试库，不修改 `daodao_rv_next_dev`，不调用真实支付、退款、银行或第三方服务。
- 回滚：删除新增验证工具即可，不影响后端运行代码和业务数据库。

## 2.47.0 - 2026-10-19

- 按小程序当前租赁契约收口普通租赁用户端入口：新后端由 `/api/v1/rentals` 改为 `/api/v1/orders`，价格试算统一为 `POST /api/v1/orders/calculate-price`。
- 新增 `GET /api/v1/orders?page&pageSize&status` 用户订单列表，查询严格限定当前登录用户和 `order_type='rental'`，不暴露其他账号订单。
- 变更文件：`RentalPublicController.java`、`RentalOrderMapper.java`、`RentalOrderMapper.xml`、本变更记录。
- 验证：Maven 测试通过；跳过测试打包成功并重启 3811；`GET /api/v1/orders` 未认证边界返回业务码 401；小程序契约路径与控制器路径一致。
- 兼容边界：当前项目未正式上线，不保留旧 `/api/v1/rentals` 兼容别名；本切片未写入开发库业务数据。
- 回滚：恢复租赁控制器路径和 Mapper 新增列表查询即可，不影响历史数据库记录。

## 2.48.0 - 2026-10-19

- 按小程序普通租赁契约补齐订单请求的取还车时间、取还车门店、保险、附加服务和联系人快照字段。
- 新增迁移 `V83__phase2_rental_contract_snapshot.sql`，并已应用到 `daodao_rv_next_dev`；订单详情读取上述冻结字段，订单创建同时写入费用快照和运营日历约束。
- 修复根路径切换后详情、取消、支付仍拼接 `/orders/orders/...` 的路由错误，统一为 `/api/v1/orders/{orderNo}`。
- 验证：Maven 测试通过；Maven 打包通过；新后端重启后 `/ready` 返回 200，未认证 `/api/v1/orders` 返回业务码 401。
- 兼容边界：不保留未上线旧 `/api/v1/rentals` 别名；真实保险/附加服务价格目录和第三方支付仍需后续正式契约与外部验收。
- 回滚：停止新后端后回退控制器、Mapper 与 V83 迁移；不删除既有订单记录。

## 2.49.0 - 2026-10-19

- 新增统一增值费用目录 `value_fee`，覆盖租赁保险、租赁服务、异地还车、营地服务和旅游服务；公开端只返回当前生效目录，后台支持列表、创建草稿和启停。
- 新增 PC“增值费用目录”页面及 API，并将其挂入“租赁与履约”分组；页面明确提示客户端价格不是事实来源。
- 新增 `V84__phase2_value_fee_catalog.sql`、`V85__phase2_value_fee_admin_menu.sql` 和本地迁移脚本，已应用到 `daodao_rv_next_dev`。
- 验证：V84/V85 SQL 应用成功；PC 生产构建成功；HTTP 表面验证通过；菜单层级验证通过，但 Windows PowerShell 输出仍受当前代码页影响，浏览器前端乱码归一化已覆盖运行态标题。
- 兼容边界：暂未把费用目录价格接入租赁下单重算，订单服务端重算仍是下一切片；不触碰真实支付和第三方服务。
- 回滚：使用新的反向数据库迁移下线 2050/2150 菜单并删除费用目录表前，先确认无开发验收记录；代码回退不删除既有订单快照。

## 2.50.0 - 2026-10-19

- 将统一 `value_fee` 目录接入普通租赁试算和创建链路，服务端按当前生效目录重算保险、附加服务和总价。
- 客户端传入的保险费、服务费、附加服务价格和名称不再作为价格事实；订单冻结服务端重算后的名称、单价、数量、按天规则和总额。
- 新增费用计算器单元测试，覆盖客户端伪造价格、按天计费和未知/停用目录拒绝。
- 变更文件：`RentalFeeCalculator.java`、`RentalPublicController.java`、`RentalFeeCalculatorTest.java`、`miniprogram/docs/小程序端API.md`、本变更记录。
- 验证：TDD 先验证缺少计算器时测试失败，再实现后专项测试通过；完整 Maven 测试通过；Maven 打包正在执行；运行中 3811 `/ready` 返回 ready。
- 兼容边界：客户端仍可提交旧展示字段，但服务端忽略其中的价格事实；未调用真实支付或第三方承保服务。
- 回滚：回退控制器接入并保留费用目录表，不删除已创建订单的费用快照。

## 2.51.0 - 2026-10-19

- 修复独立真实 HTTP 认证验收脚本的 JAR 路径：从错误的 `backend-next/ruoyi-admin` 调整为实际的新后端 `backend-next/ruoyi-platform/ruoyi-admin`。
- 修复后重新执行临时库克隆并启动 3812 验收后端，流程已进入人工验证码输入阶段；验证码必须由人工输入，脚本随后自动验证登录、动态路由、受保护门店写入并清理临时库。
- 验证：小程序 UI/单元契约测试 149 项通过；PC 页面覆盖 14/14；后端 3811 `/ready/identity` 仍指向 `daodao_rv_next_dev`。
- 兼容边界：`vue-tsc --noEmit` 暴露若依原生模板既有类型错误，生产构建仍成功；本轮未扩大到无关模板类型重构。
- 回滚：回退验收脚本路径即可，不影响后端运行和业务数据。

## 2.52.0 - 2026-10-19

- 完成当前工作区质量门禁复核：根级 lint、根级 typecheck、小程序 UI/单元契约测试和 PC 页面覆盖检查均通过。
- 验证证据：`npm run lint` 通过；`npm run typecheck` 通过；`npm --prefix miniprogram run test:ui` 149 项通过；`verify-pc-view-coverage.ps1` 14/14 通过。
- 仍未将人工验证码登录写入验收标记为完成；真实临时库终端继续等待人工输入。

## 2.53.0 - 2026-10-19

- 收口 PC 管理端菜单结构：将“分润结算”归入“资金与财务”，不再作为根菜单展示。
- 删除新系统侧栏中的若依官网示例外链及其角色菜单授权；系统管理、系统监控和系统工具平台能力保留。
- 新增 `backend-next/docs/database/V86__phase6_business_menu_cleanup.sql` 与本地执行脚本。
- 验证：迁移执行后需检查菜单树和登录后浏览器侧栏；不关闭验证码、不伪造 Token、不写入开发库进行自动化业务验收。
- 回滚：恢复 `sys_menu.menu_id=4` 及其角色授权，并将 `menu_id=2145` 的 `parent_id` 恢复为 `0`；不影响业务表数据。

## 2.53.1 - 2026-10-19

- 修复运营日历隔离验证脚本在 Windows PowerShell 无 BOM UTF-8 环境下的解析问题，并统一临时目录生成方式。
- 验证：随机临时库事务回滚、提交、四类来源重叠查询和静态停放单源释放通过，临时库自动清理。
- 变更文件：`backend-next/scripts/verify-calendar-isolation.ps1`。
- 兼容边界：只修复验证工具，不改变业务日历表、接口或开发库数据。

## 2.54.0 - 2026-10-19

- 完成稳定登录态 PC 页面验收：工作台、客户中心、车辆主档、车辆运营日历、服务产品和租赁订单正式嵌套路由均可加载，中文菜单无乱码。
- 确认新的正式路径为 `/service-business/service-products` 和 `/rental-fulfillment/rental-order`；旧平铺路径 `/service-products` 不再作为新系统契约保留兼容入口。
- 验证：`verify-pc-view-coverage.ps1` 通过，`required=14 total=58`；后端 `/ready/identity` 返回 200。
- 兼容边界：本轮只做浏览器页面验收和文档更新，不执行业务写入，不替代临时库真实 HTTP 认证验收。

## 2.54.1 - 2026-10-19

- 修复独立真实 HTTP 认证验收脚本在 Windows PowerShell 无 BOM UTF-8 环境下的解析问题，统一临时库和编译目录生成方式，并支持本地 MySQL 空密码参数。
- 本轮实证：脚本已克隆随机临时库、启动独立认证后端、生成验证码图片并进入人工验证码输入阶段。
- 变更文件：`backend-next/scripts/verify-http-auth-write.ps1`、`backend-next/scripts/run-visible-http-auth.ps1`、`backend-next/scripts/ApplySqlFile.java`。
- 未完成边界：尚未取得人工验证码输入，因此尚未声称真实登录、动态路由和受保护写入通过。

## 2.54.2 - 2026-10-19

- 修复真实 HTTP 验收流程的 PowerShell 保留变量 `$args` 冲突，改用参数数组启动独立后端。
- 修复 `CloneMysqlDatabase.java` 和 `DropMysqlDatabase.java` 在本地 MySQL 空密码参数被 PowerShell 省略时的参数处理。
- 实证：交互式验收已成功克隆 99 张表并进入真实验证码输入阶段，临时数据库为 `daodao_test_run_05160bba65c148d3`。
- 未完成边界：仍需人工输入验证码后，才能确认真实登录、动态路由、受保护写入和自动清理。

## 2.54.3 - 2026-10-19

- 修复 `backend-next/scripts/verify-local-foundation.ps1` 在 Windows PowerShell 5 的无 BOM UTF-8 环境下无法解析的问题：将正则判断改为显式 `System.Text.RegularExpressions.Regex` 调用，并将验证器输出统一为 ASCII，避免中文源码字节被误解析。
- 验证：使用 Windows PowerShell `-NoProfile -ExecutionPolicy Bypass` 执行脚本成功；独立数据库、核心 schema 和旧系统隔离边界静态检查通过，并正确提示示例配置中的 `CHANGE_ME` 占位符。
- 兼容边界：仅修复本地基础验证工具和提示文本，不改变后端业务代码、数据库 schema、开发库数据或运行端口。
- 回滚：恢复本文件上一版本的验证器实现即可；不涉及数据回滚。

## 2.54.4 - 2026-10-19

- 完成新后端全量 Maven 回归验证，覆盖 143 项测试，0 失败、0 错误、0 跳过。
- 验证范围：业务状态转移、车辆运营状态、订单费用、托管、静态停放、众筹、财务、内容审核和请求校验测试。
- 兼容边界：本轮为测试和构建验证，不代表真实 HTTP 验证码登录、第三方支付、微信真机或生产数据迁移已完成。
- 回滚：无需数据回滚；若回归环境异常，仅恢复测试进程和构建产物即可。

## 2.54.5 - 2026-10-19

- 完成交付前质量门禁复核：新 PC 管理端生产构建成功，转换 2750 个模块；根级 lint 和 typecheck 均通过，四端类型字典一致，移动管理端脚手架检查通过。
- 验证：`admin-console-next/ruoyi-ui` `npm run build:prod` 成功；根级 `npm run lint` 和 `npm run typecheck` 成功。
- 兼容边界：质量门禁不替代临时数据库真实 HTTP 验证码登录、微信真机及第三方支付/退款验收。
- 回滚：无需数据回滚；构建产物为本地验证产物，不执行发布。

## 2.54.6 - 2026-10-19

- 修复 `backend-next/scripts/verify-http-surface.ps1` 在 Windows PowerShell 5 下的 UTF-8 字符串解析和 `-SkipHttpErrorCheck` 参数兼容问题。
- 验证：`HTTP_SURFACE_PASS database=daodao_rv_next_dev captchaJpegBytes=2789 unauthenticatedDashboardCode=401`；确认就绪身份、验证码 Base64/JPEG 数据和未认证工作台拒绝边界均符合预期。
- 兼容边界：该脚本只执行只读 HTTP 检查，不登录、不写入开发库、不绕过验证码；不替代真实临时库认证验收。
- 回滚：恢复上一版本验证器即可，不涉及数据库或业务代码回滚。

## 2.54.7 - 2026-10-19

- 修复并增强 `backend-next/scripts/verify-menu-hierarchy.ps1` 与 `VerifyMenuHierarchy.java` 的 Windows PowerShell 5/本地 MySQL 空密码兼容性。
- 验证器现在会实际校验七个业务根菜单均为一级菜单，并校验资源中心、媒体资产和服务产品的关键父级关系；输出 `MENU_HIERARCHY_PASS roots=7 keyParents=3`。
- 实证：菜单层级验证通过；PC 页面覆盖验证 `required=14 total=58`；后端 `/ready/identity` 返回 `daodao_rv_next_dev` / `MySQL`。
- 兼容边界：仅验证菜单结构和运行状态，不执行业务写入、不绕过验证码、不改变菜单数据。
- 回滚：恢复上一版本验证器即可，不涉及业务数据回滚。

## 2.54.8 - 2026-10-19

- 重新执行车辆运营日历隔离验证，覆盖事务回滚、正常提交、租赁/维修/静态停放/托管自用重叠冲突，以及静态停放单源释放。
- 实证：`CALENDAR_ISOLATION_PASS database=daoda_test_run_0d0c42b2e2a2499ebcbf9ae3262c7c4d`；测试使用随机临时库并完成清理，不写入 `daodao_rv_next_dev`。
- 兼容边界：本轮只验证运营约束和事务隔离，不代表真实 HTTP 登录、支付、第三方服务或真机验收完成。
- 回滚：无需数据回滚；验证失败时仅清理对应临时库。

## 2.54.9 - 2026-10-19

- 完成第一次真实 HTTP 认证写入验收：在随机临时库 `daodao_test_run_cc4228f66cdc437c` 上人工输入验证码成功登录，动态路由返回 `200`，受权限保护的门店写入返回 `200`，输出 `HTTP_AUTH_WRITE_PASS`。
- 验证范围：验证码校验、真实账号认证、权限路由加载、受保护写入、审计日志链路和独立后端进程收尾；开发库 `daodao_rv_next_dev` 未作为写入验收库。
- 兼容边界：本轮证明内部认证和门店写入闭环，不代表租赁履约全链路、第三方支付、微信真机或生产环境验收完成。
- 回滚：临时库由验收脚本负责清理；开发后端和开发数据库不需要回滚。

## 2.55.0 - 2026-10-19

- 进入 Phase 2 租赁履约扩展前完成租赁核心回归基线：价格服务、费用计算、订单请求校验和价格试算请求校验共 7 项测试全部通过。
- 验证：Maven reactor `BUILD SUCCESS`，`Tests run: 7, Failures: 0, Errors: 0, Skipped: 0`。
- 兼容边界：本轮为后端领域基线，不代表临时库真实订单写入、履约任务、第三方支付或微信真机验收完成。
- 回滚：无需数据回滚；测试不写入开发数据库。

## 2.55.1 - 2026-10-19

- 完成租赁订单真实 HTTP 临时库闭环：人工验证码登录、动态路由、报价、幂等下单、车辆运营日历锁定、同区间冲突拒绝、订单取消和日历释放均通过。
- 新增 `backend-next/scripts/SeedRentalHttpData.java` 与 `VerifyRentalHttpDatabase.java`：仅向随机 `daodao_test_run_*` 临时库准备客户/生效租赁价格，并核验订单取消状态、费用快照、日历释放和两条订单审计记录。
- 修复租赁订单 Mapper 在可选保险/服务费为空时显式写入 `NULL` 的问题，改用业务默认值 `0.00`；修复订单时间线 `UNION ALL` 的 MySQL 排序规则冲突，统一为 `utf8mb4_unicode_ci`。
- 补齐开发库缺失的 `V11__business_audit_and_status_history.sql`，新增业务审计和状态历史表；本次只执行增量建表，不重置或删除开发数据。
- 验证证据：`RENTAL_HTTP_CLOSURE_PASS orderId=1 vehicleId=5 quoteCode=200 conflictCode=500 cancelCode=200`、`RENTAL_DB_CHECK_PASS ... snapshots=1 released=1 audits=2`；Mapper 回归测试 `1/1` 通过；后端重建 `BUILD SUCCESS`；开发后端 `/ready/identity` 返回 `daodao_rv_next_dev` / `MySQL`。
- 兼容边界：真实支付、退款、第三方渠道、微信真机和生产环境仍未验收；临时库验收人工输入验证码并自动清理，开发库未作为写入验收库。
- 回滚：代码回滚 Mapper/脚本即可；新增的两张审计表为当前业务模块依赖，若需回滚数据库必须单独评估引用后再处理，本轮未执行删除。

- 2026-10-19（Phase 2 履约状态机验证补充）：更新还车任务 `in_progress → submitted → completed` 的回归证据；后端全量 Maven 测试 149 项通过，最新 JAR 打包成功并重启 3811，`/ready/identity` 确认 `daodao_rv_next_dev` / `MySQL`；新 PC 管理端生产构建成功（Vite 2750 个模块）。新增隔离测试认证策略：仅显式参数且数据库名匹配 `daodao_test_run_*` 时跳过验证码，开发端 3811 `/captchaImage` 仍返回 `captchaEnabled=true`。临时库 `daodao_test_run_9ce05bbd69704e44` 已完成 `HTTP_AUTH_WRITE_PASS`、`RENTAL_HTTP_CLOSURE_PASS`、`RENTAL_DB_CHECK_PASS`、`FULFILLMENT_DB_CHECK_PASS`、`FULFILLMENT_HTTP_CLOSURE_PASS`，3812 已退出并清理。回滚：移除隔离启动参数即可恢复人工验证码；不写入开发库。

- 2026-10-19（菜单验证输出修复）：`VerifyMenuHierarchy.java` 改为输出 ASCII 结构字段，不再把 Windows 控制台代码页乱码误判为数据库中文菜单乱码；数据库层级校验仍读取并验证原始菜单值，回归结果 `MENU_HIERARCHY_PASS roots=7 keyParents=3`。无业务数据、API 或 schema 变更。

- 2026-10-19（静态停放 HTTP 闭环）：静态停放申请创建现在与申请写入同一事务写入 `vehicle_operation_calendar`，取消/过期释放该约束；新增隔离 fixture 和 `verify-http-auth-write.ps1` 闭环验收。临时库输出 `STATIC_PARKING_HTTP_CLOSURE_PASS`，后端全量测试 149 项通过。兼容边界：仅新增正确的运营约束写入，不改变外部支付；回滚：回滚应用版本即可恢复，开发库未写入本次验收数据。

## 2.55.2 - 2026-10-19

- 补齐车辆维修运营约束的真实 HTTP 隔离闭环：送修后车辆进入 `unavailable`，维修原因和 `maintenance` 日历锁定可读；恢复后车辆回到 `available`，原因清空且维修日历约束释放。
- 扩展 `backend-next/scripts/verify-http-auth-write.ps1`，继续使用随机 `daodao_test_run_*` 临时库和隔离认证，不关闭开发端验证码、不读取 Redis、不写入 `daodao_rv_next_dev`。
- 验证：`VEHICLE_MAINTENANCE_HTTP_CLOSURE_PASS vehicleId=5 startCode=200 restoreCode=200 released=1`；同轮租赁、履约和静态停放 HTTP 闭环仍全部通过。
- 兼容边界：本轮验证车辆状态、维修记录和运营日历，不涉及真实支付、第三方服务或生产数据。
- 回滚：回退验证脚本即可，不需要数据库回滚。

## 2.55.3 - 2026-10-19

- 完成托管自用真实客户身份 HTTP 隔离闭环：临时库创建独立客户账号、客户档案、`operating` 托管申请和车辆绑定；客户账号真实登录后创建并取消自用预约，验证预约列表、运营日历锁定与释放。
- 新增 `backend-next/scripts/SeedHostingSelfUseHttpData.java`，扩展 `verify-http-auth-write.ps1`；客户请求使用独立客户 Token，未使用 PC 管理员 Token 代替。
- 修复验收 fixture 账号长度超过若依 20 字符上限的问题，避免将合法客户身份误判为登录失败。
- 验证：`HOSTING_SELF_USE_HTTP_CLOSURE_PASS applicationId=1 bookingId=1 createCode=200 cancelCode=200 released=1`；同轮认证、租赁、维修、履约和静态停放闭环全部通过。
- 兼容边界：仅使用随机 `daodao_test_run_*` 临时库，开发库和开发端人工验证码策略不变；不涉及真实支付、第三方服务或生产数据。
- 回滚：删除新增验收 fixture 并回退验证脚本即可，不需要数据库回滚。

## 2.55.4 - 2026-10-19

- 完成跨端开发质量门禁复核，确保本轮隔离验收脚本和客户身份 fixture 未破坏现有四端契约。
- 验证：根级 `npm run lint`、`npm run typecheck` 和 PowerShell 验收脚本解析全部通过；房车类型字典一致，PC、后端、移动管理端检查通过。
- 兼容边界：未把小程序默认 API 地址切换到新后端，因为微信身份认证和部分真实入口仍需逐入口联调；不以静态路径扫描替代真实微信开发者工具/真机验收。
- 回滚：无需数据回滚；仅回退验收 fixture/脚本即可。

## 2.56.0 - 2026-10-19

- 开始小程序车辆入口新 API 联调：新增 `vehicle_public_profile` 展示档案，使用独立公开编号 `vehicle-{内部ID}`，与内部数字主键分离。
- 新增用户端读取接口：`GET /api/v1/vehicles`、`GET /api/v1/vehicles/{publicCode}`，支持门店、日期区间可用性过滤、分页、图库/装备/服务/规格/保险/富内容展示字段和当前租赁日价。
- 新增文件：`backend-next/docs/database/V87__phase1_vehicle_public_profile.sql`、`VehiclePublicMapper.java`、`VehiclePublicMapper.xml`、`VehiclePublicController.java`、`apply-v87-vehicle-public-profile.ps1`；V87 已应用到 `daodao_rv_next_dev`。
- 验证：新后端 Maven 跳过测试打包成功并重启；`/ready/identity` 返回 `daodao_rv_next_dev` / `MySQL`；此前根级 lint/typecheck 通过。
- 未完成边界：收藏、库存锁定/释放、公开档案 PC 维护页面、小程序真实客户登录和临时库 HTTP 车辆 fixture 尚未标记完成；不伪造旧 `vehicle_001` 数据。
- 回滚：停止新后端后回退应用代码；数据库回滚需先确认无公开档案数据，再执行受控反向迁移。

## 2.56.1 - 2026-10-19

- 补齐车辆公开入口动作模型：新增 `vehicle_favorite` 用户收藏和 `vehicle_inventory_lock` 短时库存锁定表。
- 新增接口：`POST /api/v1/vehicles/{publicCode}/favorite`、`GET /api/v1/vehicles/favorites`、`POST /api/v1/vehicles/lock`、`POST /api/v1/vehicles/unlock`；锁定动作按客户身份、车辆运营日历和已有短时锁定做区间冲突校验，释放仅允许锁定所属用户执行。
- 新增 `V88__phase1_vehicle_favorite_inventory_lock.sql` 与本地迁移脚本，已应用到 `daodao_rv_next_dev`；新后端 Maven 打包成功并重启，`/ready/identity` 通过。
- 未完成边界：公开档案发布后台动作、临时库真实 HTTP 车辆 fixture 和小程序客户登录联调仍待完成；开发库不写入伪造公开车辆数据。
- 回滚：停止新后端后回退应用代码；数据库反向迁移前必须确认收藏/锁定无有效引用。

## 2.56.2 - 2026-10-19

- 完成车辆公开入口真实 HTTP 隔离闭环：临时库发布 `vehicle-5` 展示档案，验证车辆列表、详情、收藏/取消收藏、库存锁定和释放。
- 新增 `SeedVehiclePublicHttpData.java`，扩展 `verify-http-auth-write.ps1`；测试库使用 104 张表克隆结果，开发库未写入公开发布数据。
- 验证：`VEHICLE_PUBLIC_HTTP_CLOSURE_PASS publicCode=vehicle-5 listCode=0 detailCode=0 favoriteCode=0 lockCode=0 unlockCode=0`；同轮认证、租赁、维修、托管自用、履约和静态停放闭环继续通过。
- 兼容边界：仅验证新客户认证体系下的后端 HTTP 公开车辆动作；微信登录、真实小程序运行时、媒体内容读取和真机验收仍未完成。
- 回滚：回退验收 fixture/脚本即可；临时库由脚本自动清理。

## 2.56.3 - 2026-10-19

- 新增车辆公开档案的 PC 管理维护能力：列表按草稿/已发布/已下线筛选，支持查看车辆、门店、公开编号、座位、保险、封面媒体、图库、装备、服务和富内容配置，并支持编辑、发布、下线。
- 新增管理端接口：`GET/PUT /api/admin/v1/vehicle-public-profiles`、详情接口和发布状态接口；新增菜单迁移 `backend-next/docs/database/V89__phase1_vehicle_public_profile_admin_menu.sql`，正式纳入“客户与资源”业务菜单。
- 前端新增 `admin-console-next/ruoyi-ui/src/views/resource/vehicle-public-profile/index.vue` 及请求层定义；后端新增 `VehiclePublicProfileAdminController`、Mapper 和 XML。
- 验证：V89 已应用到 `daodao_rv_next_dev`；最新后端 JAR 已重启到 `3811`，`/ready/identity` 返回 `ready`、`MySQL`、`daodao_rv_next_dev`；管理端 `5181` 返回 HTTP 200；根级 `npm run lint` 与 `npm run typecheck` 均通过；PC 生产构建成功（Vite 转换 2752 个模块）。
- 隔离边界：开发端仍保留人工验证码；写入型 HTTP 验收继续只允许随机 `daodao_test_run_*` 数据库的显式隔离策略，不读取 Redis 验证码、不伪造 Token、不写入开发库。当前公开档案管理页面的稳定登录态浏览器验收需人工输入验证码后继续。
- 回滚：代码回退和菜单迁移回退需先确认无公开档案维护记录；本轮未删除旧业务数据，未触碰旧 `backend`、旧 `admin-console` 或 Docker 业务链路。
## 2.56.4 - 2026-10-19

- 修复 V89 车辆公开档案子菜单主键与既有会员/优惠券菜单冲突的问题。V89 改用未占用的 `2160/2161`，新增 V90 幂等修复迁移并为管理员角色补齐 `2148/2160/2161` 菜单关联。
- 保留既有 `2149/2150` 菜单及其业务权限，不执行误删；V90 已应用到 `daodao_rv_next_dev`，输出 `SQL_APPLY_PASS`。
- 验证边界：当前已验证迁移执行成功；真实登录后的动态菜单与编辑/发布权限仍需人工验证码登录后在浏览器完成。
## 2.56.5 - 2026-10-19

- 补齐小程序 API 契约文档中的车辆公开列表、详情、收藏、库存锁定和释放接口，明确公开编号、响应字段、权限边界及 15 分钟库存锁定规则。
- 文档与 `miniprogram/api/vehicle.ts`、`VehiclePublicController`、V87/V88 数据模型保持一致；注明随机临时库 HTTP 闭环已通过，但微信开发者工具、客户真实登录和真机验收仍未完成。
- 收藏列表现已真正按 `page/pageSize` 分页，保留 `data.list` 兼容字段并补充 `total/page/pageSize`；新增 `VehiclePublicControllerTest` 覆盖越界页和每页上限行为。测试目标通过，后端重新打包并重启到 3811，`/ready/identity` 通过。
## 2.56.6 - 2026-10-19

- 完成车辆公开档案 PC 管理端真实隔离 HTTP 闭环：管理员登录、动态路由、列表、详情、编辑、发布、下线、再次发布、数据库持久化和业务审计均通过。
- 新增 `VerifyVehiclePublicProfileAdminHttpDatabase.java`，扩展 `verify-http-auth-write.ps1`；随机临时库输出 `VEHICLE_PUBLIC_PROFILE_ADMIN_HTTP_CLOSURE_PASS vehicleId=5 listCode=200 detailCode=200 updateCode=200 finalStatus=published`，并与租赁、维修、托管自用、车辆公开、履约、静态停放闭环同轮通过。
- 修复公开档案封面媒体 ID 的字符串输入边界：后端将可转换数字规范化为整数，非法值明确返回中文错误；JSON 字段继续由 MySQL JSON 约束拒绝非法内容。
- 隔离库 `daoda_test_run_da3b81627cfb40f9` 已由脚本清理；开发库未用于写入型 HTTP 验收，3811 仍保持人工验证码策略。
# 2.56.7 - 2026-10-19

- 变更内容：新增客户手机号/密码认证适配层 `/api/v1/auth/login`；仅允许 `customer_profile` 关联且启用的账号登录，复用若依密码校验、登录日志和 TokenService；管理端 `/login` 与人工验证码策略保持不变。
- 变更文件：`backend-next/ruoyi-platform/ruoyi-framework/src/main/java/com/ruoyi/framework/web/service/SysLoginService.java`、`backend-next/ruoyi-platform/ruoyi-admin/src/main/java/com/ruoyi/web/controller/CustomerAuthController.java`、`backend-next/ruoyi-platform/ruoyi-admin/src/main/java/com/ruoyi/web/mapper/CustomerAuthMapper.java`、`backend-next/ruoyi-platform/ruoyi-admin/src/main/resources/mapper/CustomerAuthMapper.xml`、客户认证专项测试。
- 验证：`CustomerAuthControllerTest` 通过；Maven 编译及目标测试通过。未使用开发库执行写入型 HTTP 登录验收，微信/支付宝/抖音登录仍待真实凭据和外部环境验证。
- 兼容边界与回滚：仅新增新后端客户入口，不修改旧后端、小程序全局 API 地址或管理端验证码；回滚时移除上述新增入口和服务方法即可。

- 追加修复：客户登录响应统一为小程序契约的 `code/message/data` 结构，令牌与用户信息位于 `data` 内，错误消息使用 `message`；新增响应结构回归测试。
- 验证：`CustomerAuthControllerTest` 2 项通过；本修复尚未切换小程序全局 API 基地址，真实微信身份登录仍需单独环境验收。

- 追加变更：小程序新增可选 `VITE_NEXT_API_BASE_URL` 通道；已适配客户密码登录和车辆列表、详情、收藏、库存锁定/释放，未配置时继续使用旧 API，避免未迁移业务被全局切换。
- 验证：小程序 UI/契约测试 149 项通过，根级 lint 通过；该通道尚未宣称完成微信开发者工具或真机验收。
- 追加验证：`npm run build:h5 --prefix miniprogram` 构建成功；Vite 仅报告既有动态/静态导入提示，不影响构建产物。
- 追加验证：`backend-next/scripts/verify-http-auth-write.ps1` 在临时库 `daodao_test_run_8018838ab4384a0a` 完成车辆公开列表、详情、收藏、库存锁定/释放及其他既有租赁/履约闭环，输出 `VEHICLE_PUBLIC_HTTP_CLOSURE_PASS`、`RENTAL_HTTP_CLOSURE_PASS`、`FULFILLMENT_HTTP_CLOSURE_PASS`；临时库已由脚本清理。
- 追加修复与验证：将 `/api/v1/auth/login` 加入匿名认证白名单，并让临时客户 fixture 具备真实手机号；在临时库 `daodao_test_run_4bc61300ce2f4f9` 真实验证客户手机号/密码登录后获取 Token，再访问托管自用和车辆公开接口，输出 `CUSTOMER_PASSWORD_HTTP_AUTH_PASS` 与 `VEHICLE_PUBLIC_HTTP_CLOSURE_PASS`；临时库已清理。
- 质量门禁：新后端全量 Maven 测试 152 项通过、0 失败、0 错误；根级 lint、typecheck 通过，3811 开发实例仍返回 `daodao_rv_next_dev` / `MySQL`。
- 文档与构建：补充 `VITE_NEXT_API_BASE_URL` 的小程序启用/回滚说明；带该变量指向 3811 的 H5 构建成功，未写入任何凭据或持久环境文件。
- 运行态只读验证：使用带新后端变量的独立 H5 预览实例访问首页返回 HTTP 200，浏览器显示“叨叨房车”；临时 5174 进程已停止。车辆页面直达路由未作为通过证据记录，仍待实际页面导航/微信 IDE 验收。

## 2.57.0 - 2026-10-19

- 小程序迁移通道扩展到营地、旅游读取和众筹车型/项目读取 API；新增共享 `next-api-routing`，在显式配置 `VITE_NEXT_API_BASE_URL` 时将可对齐的 `/v1/...` 契约转换为新后端 `/api/v1/...`，未配置时保持旧链路。
- 变更文件：`miniprogram/utils/next-api-routing.ts`、`miniprogram/api/campsite.ts`、`miniprogram/api/tour.ts`、`miniprogram/api/crowdfunding.ts`、`miniprogram/tests/unit/next-api-routing.test.ts`、`miniprogram/docs/小程序端API.md`。
- 验证：路由单元测试 2 项通过；小程序 UI/契约回归 149 项通过；H5 构建成功；根级 `npm run lint` 与 `npm run typecheck` 通过。
- 兼容边界：不改变旧 API 默认地址；下单、支付、取消、参与、份额交易和提现仍走旧链路，等待幂等/费用快照/风险确认/钱包字段适配；不把路径切换结果视为微信真机、支付、提现、OSS 或第三方服务验收；开发后端继续保留人工验证码，写入型 HTTP 验收仍仅使用随机 `daodao_test_run_*` 临时库。
- 回滚：移除 `VITE_NEXT_API_BASE_URL` 即可回到旧链路；代码回滚只涉及上述请求路由和适配文件，不需要数据库回滚。

## 2.57.1 - 2026-10-19

- 旅游基础报名增加新后端写入适配：无保险、无附加服务时提交 `serviceDate`、`amountSnapshot`、稳定 `idempotencyKey`，并归一化新后端订单响应字段；包含复杂费用的报名继续走旧链路。
- 变更文件：`miniprogram/utils/tour-next-adapter.ts`、`miniprogram/api/tour.ts`、`miniprogram/pages/business/tour/booking.vue`、`miniprogram/tests/unit/tour-next-adapter.test.ts`、`miniprogram/package.json`及对应 API 文档。
- 验证：旅游适配测试 3 项通过，小程序 UI/契约测试 154 项通过，H5 构建成功；根级 lint/typecheck 需在本轮收尾复核。
- 验证补充：随机临时库 `daodao_test_run_c443d4dafd8642e6` 输出 `TOUR_HTTP_CLOSURE_PASS productId=1 orderId=2 listCode=200 duplicateCode=200 rejectCode=500 cancelCode=200 released=1`，并继续通过同轮既有隔离闭环；临时库已清理。
- 兼容边界：仅基础报名通过临时库 HTTP 写入闭环；真实支付、保险/附加服务费用、微信身份和真机验收仍未完成。
- 回滚：移除 `VITE_NEXT_API_BASE_URL` 或回退适配文件即可回到旧旅游报名链路，无数据库回滚。

# 2.58.0 - 2026-10-19

- 托管申请新增结构化字段迁移 V96：申请类型、车主信息、城市、门店、行驶证媒体、车辆照片媒体及上传会话引用；保留旧 `description` 创建入口，不删除历史数据。
- 新增客户侧结构化托管申请接口 `POST /api/v1/hosting/applications/structured`，并扩展申请详情和列表读取字段；旧车/新车小程序提交入口暂不自动切换，等待新后端媒体上传契约完成。
- 新增小程序托管结构化适配器与读取请求函数，覆盖字段归一化、媒体引用 JSON 和托管车辆运营状态；显式新后端通道可调用，默认链路不变。
- 验证：结构化请求校验专项测试与小程序托管适配测试通过；V96 已应用到 `daodao_rv_next_dev`。真实临时库创建闭环、媒体上传闭环和微信真机验收仍待完成。
- 回滚：代码回退前先确认无结构化托管申请记录；V96 仅新增字段和索引，不删除旧字段、不修改旧数据库链路。

## 2.58.1 - 2026-10-19

- PC 托管审核工作台展示结构化申请字段：申请类型、车主、联系电话、城市、门店、行驶证媒体引用和托管说明。
- 后端管理员列表查询同步返回 V96 字段，历史申请显示“历史申请”或“未关联”，不影响既有审核状态动作。
- 验证边界：已完成代码构建与类型检查；结构化申请真实 HTTP 写入、媒体内容读取和人工登录浏览器验收仍待完成。

## 2.58.2 - 2026-10-19

- 新增客户侧托管媒体上传与私有读取接口：`POST/GET /api/v1/hosting/media`；复用 `media_asset` 本地受控存储，限制为图片且单文件不超过 5MB，资产读取仅允许本人访问。
- 小程序显式 `VITE_NEXT_API_BASE_URL` 时，托管行驶证和车辆照片上传/读取改走新后端；未配置时继续使用旧媒体会话链路。
- 验证：媒体上传策略测试、后端全量测试、小程序 `166/166` 回归、根级 lint/typecheck 均通过；新 JAR 已重启到 `3811`，`/ready/identity` 返回开发 MySQL。真实临时库 multipart 上传和微信真机验收仍待完成。

- 追加隔离验证：`verify-hosting-media-http.ps1` 在随机库 `daodao_test_run_7630cb551dfb4cb0` 完成客户密码登录、multipart 上传、结构化托管申请创建、详情读取和本人媒体读取，输出 `HOSTING_STRUCTURED_MEDIA_HTTP_CLOSURE_PASS`；临时库和 `3812` 已清理。

## 2.58.3 - 2026-10-19

- 小程序旧车托管申请页在显式配置 `VITE_NEXT_API_BASE_URL` 时，提交改用结构化托管申请接口，并继续复用新后端媒体上传/读取；未配置时保持旧申请接口。
- 变更文件：`miniprogram/pages/hosting-sub/old-car/index.vue`。
- 验证：小程序完整 UI/契约回归 `166/166` 通过；开发后端 `3811` 重启后 `/ready/identity` 确认 `daodao_rv_next_dev` / `MySQL`，PC 管理端 `5181` 返回 HTTP 200。
- 隔离边界：本轮未读取 Redis 验证码、未绕过开发端人工验证码、未使用开发库进行写入型自动化测试；真实旧车页面微信端上传与提交仍需在显式新后端环境下人工验收。
- 回滚：移除 `VITE_NEXT_API_BASE_URL` 即恢复旧车托管页面旧接口链路，无数据库回滚。

## 2.58.4 - 2026-10-19

- 新增管理员托管申请详情接口 `GET /api/admin/v1/hosting-applications/{id}`，受 `business:hosting:list` 权限保护。
- PC 托管审核工作台新增“查看资料”详情弹窗，展示申请类型、车主、城市/门店、行驶证媒体 ID、车辆照片媒体 ID 列表、上传会话和托管说明。
- 验证：PC `npm run build:prod` 通过；后端 `mvn -q -DskipTests package` 通过；重启后 `3811 /ready/identity` 返回 `daodao_rv_next_dev / MySQL`，管理端 `5181` 返回 HTTP 200。
- 边界：当前详情展示媒体引用，不直接在管理员端绕过媒体权限读取用户私有内容；媒体预览仍需后续补充受权限保护的管理员读取接口和审计策略。
- 回滚：回退本次后端控制器、前端 API/页面和本版本文档，不涉及数据库迁移。

## 2.58.5 - 2026-10-20

- 新增管理员受权限保护的媒体内容读取接口 `GET /api/admin/v1/media-assets/{id}/content`，仅允许 `business:media:list` 权限读取处于 active 状态的媒体资产。
- 托管申请详情弹窗新增行驶证和车辆照片预览，前端通过带认证的 Blob 请求加载并在弹窗关闭时释放对象 URL；不使用匿名静态文件 URL。
- 验证：后端 `mvn -q test` 通过；PC `npm run build:prod` 通过（2753 个模块）；根级 lint/typecheck 通过；后端重新打包并重启后 `3811 /ready/identity` 确认开发 MySQL，管理端 `5181` 返回 HTTP 200。
- 权限与审计边界：预览接口复用媒体资产列表权限和 active 状态保护；媒体上下架仍由原管理动作记录审计。未引入客户侧权限绕过或开发库写入型自动化测试。
- 回滚：回退本版本后端控制器、PC API/页面和文档即可，不涉及数据库迁移。

## 2.58.6 - 2026-10-20

- 收口托管结构化申请与新媒体契约台账：结构化字段、客户创建/读取、媒体上传/本人读取、旧车页面显式切换、PC 详情和管理员受控媒体预览均已有实现及隔离验证证据。
- 追加隔离复验：随机数据库 `daodao_test_run_f6e64286855943af` 输出 `HOSTING_STRUCTURED_MEDIA_HTTP_CLOSURE_PASS`，上传、申请详情和本人媒体读取均返回成功。
- 外部验收边界保持不变：微信真机、真实支付/退款、OSS、生产迁移和浏览器人工验证码登录不标记为自动化完成。

## 2.58.7 - 2026-10-20

- 修订新后端和 PC 管理端 V1 验证文档中的过期状态，准确记录当前 Maven/MySQL 运行态、3811/5181 固定端口、主要业务模块、隔离 HTTP 闭环和未完成的外部验收边界。
- 变更文档：`backend-next/README.md`、`backend-next/docs/验证记录-v1.md`、`admin-console-next/docs/验证记录-v1.md`。
- 验证：文档内容与当前实施台账、运行端口、`/ready/identity`、PC 页面覆盖和菜单层级验证结果一致；未修改业务代码或数据库。

## 2.58.8 - 2026-10-20

- 新增管理员媒体预览安全回归测试，明确校验 `business:media:list` 权限注解、active 状态保护和受控文件读取实现。
- 验证：`mvn.cmd -q test` 通过；测试未访问开发库写入数据，也未改变媒体资产状态。

## 2.58.9 - 2026-10-20

- 修订完整实施方案的当前事实：删除“业务 Java 模块尚未完成”等早期描述，补充新后端、MySQL、PC 管理端、小程序迁移通道和隔离验证的当前结论。
- 明确人工验证码、微信真机、真实第三方渠道和生产迁移属于独立外部验收边界，不使用绕过验证码、Mock 或开发库写入替代。
- 变更文档：`docs/superpowers/plans/2026-10-18-daodao-rv-next-admin-complete-implementation-plan.md`。（2026-11-01 退役注：原计划已删除，结果与未验收边界承接至本文件顶部。）

## 2.58.10 - 2026-10-20

- 追加真实人工登录态下的 PC 管理端只读验收：托管申请、静态停放、众筹资产、财务资金、分润台账、供应商应付、赔付管理、财务异常、内容审核、页面装修、会员运营、帮助反馈和社区评论页面均正常加载。
- 验收确认页面均使用中文菜单和面包屑，并明确内部台账、人工凭证与真实支付/通知渠道的边界；本轮未执行写入型管理动作。
- 尚待补验：优惠券、通知两个内容增长入口，以及微信真机、真实第三方渠道和生产环境边界。
- 回滚：本版本仅更新实施台账与变更记录，回退文档即可，不涉及代码、数据库或运行配置。

## 2.58.11 - 2026-10-20

- 补验真实人工登录态下的优惠券运营和通知运营页面，确认内容与增长菜单的主要 PC 工作台均可加载，中文菜单、面包屑、筛选和台账入口正常。
- 主要 PC 只读浏览器验收范围现已覆盖客户资源、车辆运营、租赁履约、服务产品、托管/静态停放/众筹、财务和内容增长模块。
- 边界：本轮未执行管理写入动作；微信真机、真实支付/退款/银行/OSS/短信/电子签和生产环境仍需独立验收。
- 回滚：本版本仅更新验收台账与变更记录，回退文档即可，不涉及代码、数据库或运行配置。

## 2.58.12 - 2026-10-20

- 完成本地最终门禁复核：后端 Maven 测试通过；小程序 UI 回归 `166/166` 通过；根级 lint/typecheck 通过；PC 管理端生产构建通过（2753 个模块）。
- 代码索引复核为 active branch catalog `ready`；本轮未修改业务代码或数据库。
- 仍需独立环境验收：微信真机、真实支付/退款/银行/OSS/短信/电子签和生产数据库/生产环境。
- 回滚：本版本仅更新验证台账与变更记录，回退文档即可。

## 2.58.13 - 2026-10-20

- 同步完整实施方案事实：主要 PC 工作台已在真实人工验证码登录态下完成只读浏览器验收；管理写入动作仍未执行。
- 同步小程序迁移边界：车辆、普通租赁、营地/旅游基础路径、众筹基础认购和静态停放读取/续费意向已有显式迁移通道；复杂费用、支付、退款、份额交易、提现及微信真机验收仍待后续独立工作。
- 回滚：本版本仅更新实施方案和变更记录，回退文档即可。

## 2.58.14 - 2026-10-20

- 新增新后端服务订单费用领域计算器，固化营地/旅游复杂费用的基础金额、保险计价单位、附加服务计价单位和优惠券封顶规则。
- 验证：`mvn.cmd -q -pl ruoyi-admin -am -Dtest=ServiceOrderFeeCalculatorTest -Dsurefire.failIfNoSpecifiedTests=false test`，专项测试 `2/2` 通过。
- 当前边界：计算器尚未接入营地/旅游 HTTP 控制器、费用目录 ID 校验和隔离 HTTP 闭环；本版本不改变现有订单行为。
- 回滚：移除计算器和专项测试，并回退本版本文档记录，不涉及数据库迁移。

## 2.58.15 - 2026-10-20

- 营地/旅游订单创建控制器接入 active `value_fee` 目录解析，支持保险和附加服务的服务端重算，并写入基础、保险、服务和总额快照。
- 小程序显式新后端适配器允许数字费用目录 ID 的复杂费用请求；无法证明来自新费用目录的旧 ID 继续回退旧链路。
- 验证：小程序 UI 回归 `166/166`；专项 Maven 测试通过；后端重新打包并重启，`3811 /ready/identity` 确认 `daodao_rv_next_dev / MySQL`。
- 未完成边界：随机临时库复杂费用 HTTP 闭环、优惠券目录校验、真实支付/退款和微信真机验收。
- 回滚：回退营地/旅游控制器、费用解析器、费用快照 SQL 和小程序适配器改动；不涉及旧后端数据。

## 2.58.16 - 2026-10-20

- 新增隔离 HTTP 费用目录 fixture，覆盖旅游保险/附加服务和营地保险/按晚附加服务；请求仅写入随机 `daodao_test_run_*` 临时库。
- 隔离闭环验证通过：旅游复杂费用 `1290.00`、营地复杂费用 `690.00`，均验证创建、幂等、错误金额拒绝、取消和余位释放；输出 `TOUR_COMPLEX_FEE_HTTP_CLOSURE_PASS` 与 `CAMPSITE_COMPLEX_FEE_HTTP_CLOSURE_PASS`。
- 验证脚本仍保留 `3811` 开发库人工验证码边界，临时 HTTP 后端使用 `3812`，finally 清理临时进程、临时库和编译目录。
- 未完成边界：优惠券目录服务端校验、真实支付/退款、微信真机和第三方渠道验收。
- 回滚：回退隔离 fixture 与验收脚本即可，不涉及开发库和旧后端。

## 2.58.17 - 2026-10-20

- 小程序显式配置新后端时，旅游和营地订单详情、取消、内部支付意向/支付状态读取改走新后端 `/api/v1/...` 路由；未配置时继续使用原链路。
- 新增响应归一化，兼容新后端订单 `id/totalAmount` 与小程序 `orderId/totalPrice` 字段。
- 验证：`npm run test:ui --prefix miniprogram` 通过 `166/166`；根级 `npm run lint` 与 `npm run typecheck` 通过。
- 边界：本版本只迁移内部订单/支付意向契约，不调用真实微信、支付宝、银行或退款渠道。
- 回滚：移除新后端显式分支即可回退旧入口，不修改数据库和旧服务。

## 2.58.18 - 2026-10-20

- 旅游报价计算在显式新后端配置且费用目录 ID 合法时切换至 `/api/v1/tours/calculate-price`，服务端按当前生效费用目录重算基础金额、保险、附加服务和总价。
- 旅游预订页向新报价接口补充 `serviceDate`，报价金额与后续复杂费用订单创建使用同一服务端事实源。
- 验证：后端 Maven 全量测试通过；小程序 UI 回归 `166/166`；H5 构建成功。
- 当前边界：营地页面报价计算仍待接入新后端报价接口；真实支付和第三方渠道不在本版本范围。
- 回滚：移除显式新报价分支即可回退旧报价接口，不修改数据库。

## 2.58.19 - 2026-10-20

- 营地创建和报价统一采用小程序业务事实：营位基础价按入住晚数计算，另计固定清洁费 `50.00`；保险按入住人数，附加服务按目录计价单位计算。
- 新增 `/api/v1/campsites/calculate-price`，小程序显式新后端且费用目录 ID 合法时使用服务端报价；订单创建复用同一规则。
- 修正隔离费用 fixture 预期营地复杂费用为 `740.00`，避免沿用旧的“按人数计价”测试金额。
- 验证：后端 Maven 全量测试、小程序 UI `166/166`、H5 构建通过；随机临时库 HTTP 闭环待本版本 fixture 更新后执行。
- 回滚：回退营地报价/创建规则及新报价接口，不涉及旧后端。

## 2.58.20 - 2026-10-20

- 营地复杂费用随机临时库 HTTP 闭环通过，使用更新后的晚数计价和清洁费规则：复杂订单总额 `740.00`。
- 输出 `CAMPSITE_COMPLEX_FEE_HTTP_CLOSURE_PASS`，验证营地列表/详情、创建、幂等、错误金额拒绝、取消和余位释放；同轮旅游复杂费用 `1290.00` 也通过。
- 随机数据库 `daodao_test_run_e0a3b56de0af4bdc` 和临时端口 `3812` 已由脚本 finally 清理。
- 回滚：回退营地报价/创建规则和 fixture 即可，不涉及开发库和旧后端。

## 2.58.21 - 2026-10-20

- 旅游预订页在显式新后端模式下，余位检查切换到 `/api/v1/tours/check-availability`，使用服务端团期、人数和日期事实；旧配置继续调用原接口。
- 验证：小程序 UI 回归与 H5 构建通过；后端接口此前已通过随机临时库旅游创建/取消和余位释放闭环。
- 回滚：移除新后端条件分支即可回退旧余位检查，不修改数据库。

## 2.58.22 - 2026-10-20

- 新增小程序费用目录读取封装；旅游和营地在显式新后端模式下从 active `value_fee` 获取保险/附加服务选项，页面选中的 ID 与报价、下单服务端校验保持一致。
- 未配置新后端时继续使用原页面费用选项和旧接口。
- 回滚：移除费用目录读取分支即可回退旧页面目录，不修改数据库。

## 2.58.23 - 2026-10-20

- 众筹在显式新后端模式下切换本人项目、本人份额、统计、份额详情、份额市场和收益记录读取到 `/api/v1/crowdfunding/...`。
- 众筹创建项目、份额挂牌/交易、提现等写入仍保持原链路，待逐项完成幂等、钱包和风险边界核验后再切换。
- 回滚：移除新后端读取分支即可回退旧读取接口，不修改数据库。

## 2.58.24 - 2026-10-20

- 众筹份额挂牌、取消挂牌和钱包余额购买在显式新后端模式下增加受控切换：仅数字新后端 ID、挂牌具备客户端幂等键，且购买方式为 `wallet` 时切换。
- 非数字旧 ID、缺少幂等键或非钱包支付方式继续使用原链路；不宣称真实支付渠道完成。
- 回滚：移除受控新后端条件分支即可回退旧写入入口。

## 2.58.25 - 2026-10-20

- 补充众筹客户侧“我的交易”和“提现记录”读取封装，显式新后端模式下调用 `/api/v1/crowdfunding/my-trades` 与 `/withdrawals`。
- 众筹提现创建暂不切换：当前新后端接口没有客户端幂等键，继续保留旧链路，避免重复提交产生重复提现申请。
- 回滚：移除读取封装即可，不修改数据库。

## 2.58.26 - 2026-10-20

- 众筹提现新增客户端幂等键 `client_request_id`，服务端从 `idempotency-key` 请求头接收并限制为 80 字符以内；同客户、同幂等键重复提交直接返回原提现记录。
- 新增数据库迁移 `V97__phase4_crowdfunding_withdrawal_idempotency.sql` 及本地迁移脚本 `apply-v97-crowdfunding-withdrawal-idempotency.ps1`，开发库已实际应用唯一索引 `(customer_id, client_request_id)`。
- 小程序提现页在显式新后端模式下生成并发送 `clientRequestId`，旧后端配置保持原链路；本版本仅覆盖内部提现申请幂等，不代表真实银行/微信/支付宝出款完成。
- 验证：`3811/ready/identity` 返回 `ready`、`daodao_rv_next_dev`、`MySQL`；开发库只读确认字段和唯一索引存在；后端重启完成。隔离随机临时库的真实登录写入闭环仍待执行。
- 回滚：回退小程序新后端分支、控制器/Mapper 变更和 V97 迁移；正式运营数据不存在时无需保留旧兼容入口，开发库回滚需先备份并单独确认。

## 2.58.27 - 2026-10-20

- 补充众筹提现随机临时库真实 HTTP 验收 fixture：建立可提现收益，使用真实客户密码登录后提交提现。
- 新增同一 `idempotency-key` 的重复提交断言，以及数据库级断言：提现记录仅一条、收益可用金额归零、待提现金额仅冻结一次。
- 验证输出：`CROWDFUNDING_WITHDRAWAL_IDEMPOTENCY_DB_PASS`、`CROWDFUNDING_WITHDRAWAL_IDEMPOTENCY_HTTP_CLOSURE_PASS withdrawalId=1 duplicateId=1`；临时后端 `3812` 和临时库已清理。
- 兼容边界：该验证覆盖内部提现申请幂等，不覆盖真实银行、微信或支付宝出款。
- 回滚：回退隔离 fixture、数据库断言脚本和验证脚本即可，不修改开发库业务数据。
