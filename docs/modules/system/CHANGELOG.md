## v2026.12.20-rental-c1 · 2026-12-20

- 更新小程序端API.md 和本记录。移除小程序地址入口和后端地址簿接口，旧路径返回 404。独立迁移只删除 `AccountAddress`。
- MySQL 8.4.9 隔离库从零应用 88 条迁移，确认地址表已删除、二次部署无待执行迁移、漂移门禁通过。地址契约测试 6 项通过，已核实临时库清理。旧客户端需更新。迁移后回滚需先从备份恢复表及数据，再恢复旧版应用。

## 2026-12-19 · 员工手机号校验 v1.0

- 《跨端契约同步》记录员工新增和现有认证端手机号绑定的有效格式与中文错误。PC 新增抽屉显示错误，移动端邀请员工前校验 11 位手机号及号段。
- 隔离 MySQL 的 `admin-system.contract.test.ts` 20 项通过，覆盖新增员工无效号码、重复手机号与认证端换绑拒绝无效号码。沿用既有员工权限、账号关联及验证码验证流程，无数据库迁移。
- 移动管理端需在 HBuilderX 中人工编译验证。回滚时同时恢复后端校验、员工表单及《跨端契约同步》，无需数据库回滚。

## v2026.12.15-retired-entry-cleanup · 2026-12-15

- 退役 2026-10-27 六域清除设计及计划。更新 README、项目现状总览、治理记录、后续开发计划、文档索引、跨端契约、跨端共享业务定义、租赁全景、培训 FAQ、测试数据清单、图片资产清单、UI 规范、协作手册、支付准备清单与 OSS 资产清单。众筹历史和入口不存在的验收证据继续留档。
- 移除无现行消费者的客户及 PC 订单物理删除、PC 旧文本协议写、PC/移动微信通用设置写和 PC 旅游旧费用入口。保留微信支付连接配置及检查、旧协议读取、旅游算价、现行合作、租赁分润、取还车及供应商应付写入。清理未注册旧路由、专属 PC 源码及测试、失效众筹冒烟调用和已不存在文件对应的 ESLint 基线。
- 来源核查覆盖后端注册及间接引用、四端调用、共享类型和测试。现行读写契约、数据库结构及迁移沿用基准版本。回滚时整体还原本次 Git 提交，旧入口和文档同步恢复，无需数据库回滚。
- 验证按 `npm run lint`、`npm run typecheck`、`npm run build --prefix admin-console`、`npm test` 顺序通过。后端 1,358 项通过、4 项跳过，PC 单测 840 项通过，PC 浏览器 40 项通过、8 项跳过。小程序隔离 HTTP 契约与移动端探针通过，本次两个 MySQL 临时库均已核实回收。真机、真实支付、生产服务和浏览器条件跳过路径留待对应环境验证。

## 2026-12-07 · 支付宝连接检测 v1.0

PC 系统配置增加已保存配置的连接检测，后端新增受权检测接口。普通公钥模式统一使用管理端保存的两把密钥，证书模式沿用服务器文件。更新《跨端契约同步》和《小程序正式支付准备清单》。本地开发环境使用真实网关查询随机单号并通过验签，收款、退款和公网通知另行验收。无数据库迁移，回滚时同时还原页面、接口及密钥读取逻辑，并核对旧运行环境的密钥路径。

## 2026-12-06 · 本地测试启动指南 v1.2

- 更新《本地测试启动指南》的开机任务、独立实例目录、故障日志、正常停库命令及两端登录凭据位置。适用于本机 13307 新开发库，旧库仍保留。此次仅更新文档，代码、数据库结构和 API 沿用当前版本。
- 已核对任务运行状态、执行路径、my.ini 数据目录及账号角色。dev:status 显示后端和 PC 均为 200、迁移同步。文档回滚可恢复本次修改前的文本；旧启动命令仅适用于原实例。

## 2026-12-04 · PC 管理端抽屉布局 v1.0

- 桌面端抽屉和共享全页面板从左侧菜单右缘铺满工作区，包括顶部和底部。窗口宽度不超过 900px 时，菜单采用原有上下布局，操作面板使用整屏。
- 已盘点 24 个组件的 50 处抽屉声明，以及车辆管理、租车须知、帮助文章的 10 处共享面板入口。修改集中在 AppShell、全局样式和 FullPagePanel；本次文档记录为本节。业务 API 和数据库结构沿用原版本。
- Chrome 验证新增增值费用在 1440、1024、574px 窗宽下的面板边界和取消操作，以及新增租车须知在 1440px 窗宽下的面板边界和 Esc 关闭操作。回滚时移除共享工作区遮罩样式及面板类，恢复菜单原有列宽声明。

## 2026-12-03 · 生产发布触发方式 v1.1

- 工作流 `deploy-production.yml` 改为仅手动触发，同步更新 `docs/github-actions-baota-deployment.md`。正式发布仍需确认词、关闭仅验证模式，并通过数据库兼容性检查。
- 已核对触发事件和远程发布步骤的条件。业务 API 和数据库结构沿用原版本。回滚本次工作流提交会恢复推送主分支时自动触发发布。

## 2026-12-01 · 本地测试启动指南补充两端测试账号

- 更新 `docs/本地测试启动指南.md`，新增「测试账号」章节：PC 管理端 `13900000000`（pc_admin，基础 seed）与 `13900010001/002/003`（财务/内容/门店角色，人工验收 seed）；移动管理端 `13700000000`（mobile_admin，基础 seed）。密码统一 `Passw0rd!`，并注明人工验收 seed 账号需先执行 seed 才能登录。
- 账号与密码事实核对自 `backend/prisma/seed.ts`、`backend/prisma/manual-verification-seed.ts`（`DEFAULT_PASSWORD`）及 `scripts/test-data-verification.mjs` 的登录用法。纯文档更新，无代码、契约、schema 变更。
- 验证方式：文档内容与 seed 源码逐项比对。无数据库迁移，无回滚需求（回退本次文档编辑即可）。

## v2026.12.01-ui-direction-b-batch17 · 2026-12-01

- 按已确认的第十七批系统账号与配置线框更新 PC 系统账号、系统配置、角色权限和审计日志。页签同页标注对应的主题与按钮层级按线框落地。「新增系统账号」改用旅途蓝描边，工具栏保留「刷新」为唯一实心主按钮。移动管理端本组三页顶栏使用旅途蓝白字。
- 标题、页签或配置类别、按钮、字段、状态和占位沿用两端各自源码。配置项、开关、联调、角色权限及测试数据规则沿用现有实现，本批未填写短信签名或模板取值。企业开票与共享保证金余额支付继续关闭。无 API、权限或数据库结构变更。
- 更新系统模块与移动管理端模块 CHANGELOG。验证命令、退出码与未测边界见本批仓外交付说明。移动管理端需在 HBuilderX 中人工编译验证。
- 撤销本条页面改动提交后，这些页面可回到 `db0a488268b01790a711e933a62d731429c5e496`。

## 2026-11-29 · 叨叨房车还车提醒预约 v1.1

- 还车短信由通知 worker 在预约到期后投递。到期前 24 小时和到期时使用独立模板，未启用或缺模板记跳过。管理端沿用发送记录及短信开关和模板配置。
- 同步《跨端共享业务定义》和 `docs/contract-sync.md`。复用现有通知表和客户通知 API，无数据库迁移。
- 验证覆盖通知契约、履约取车、续租付款和通知配置。小程序需在 HBuilderX 中人工编译验证并进行真机验收。
- 代码回滚至 `02a6c198d95c73761ba21e2b4f8756ffa11887f8`。回滚后旧投递代码仍可能读取通知表中保留的预约记录，实际环境回滚前需核对待投递记录。

## 2026-11-29 · v2026.11.29-sms-channel

- 叨叨房车 PC 与移动管理端短信配置统一显示八个模板字段。支付成功、退款进度、还车提醒、还车通知提醒、退款成功、退款失败补齐页面和保存映射。验证码和短信凭证沿用后端环境配置。
- 更新 `docs/contract-sync.md`、`跨端共享业务定义.md` 和本记录。两端系统配置接口共用 `notification` 分类的 JSON；已有记录缺少新增键时返回空字符串，无数据库迁移。
- 验证覆盖 PC 保存映射、隔离 MySQL 写入及 PC、移动端接口回读。命令和实际结果见本批验收证据。移动管理端需在 HBuilderX 中人工编译验证并需真机验收。
- 回滚代码点为 `dbf60f13e58e48ed5cc1626c2502b9cabd8769b9`。PC、移动管理端和后端应一并回退。旧版本保存时可能忽略新增键，回退前应保留现有通知配置。

## 2026-11-29 · v2026.11.29-w0-quality-gates

- 更新 `AGENTS.md`、`docs/development-environment.md` 和本记录。默认后端端口为 39217，PC 为 5183，隔离 HTTP 继续拒绝旧开发端口。微信工具入口在 Linux/macOS 查找本机可执行文件，缺少时给出配置指引。
- 测试编排将 Prisma 迁移、种子和测试绑定到本次创建的 MySQL 临时库，隔离 HTTP 监听回环地址、停用后台 worker 并核对数据库身份。新增 W0 迁移验证脚本，检查 12 条迁移的记录及结构，二次部署后对比迁移台账并精确清理。
- 隔离编排定向回归 31 项通过。MySQL 8.4 首次应用 50 条迁移，核对指定 12 条的校验和与结构。二次部署无待应用迁移，台账一致，临时库精确清理。全量门禁结果见交付证据报告。
- 现有迁移 SQL 和业务 API 延续原版。回滚至基线代码即可移除测试及工具链调整。开发库迁移须另行授权、审查和备份。

## 2026-11-22 · v2026.11.22-local-test-start-guide

- 更新《本地测试启动指南》和本版本记录，补齐 PowerShell 快速启动、MySQL 等候、Prisma Client 准备、只读迁移检查和停止命令。
- 适用于当前 Windows 用户目录中的 MySQL 8.4 启停脚本和本地 `daodao_dev`。代码、数据库结构和 API 沿用现有实现。回滚仅涉及本次文档更改。
- 实测从 MySQL 与后端未启动的状态执行指南命令，成功启动两者并复用已运行的 PC 管理端。 `npm.cmd run dev:status` 报告后端 39217、PC 5183 均为 HTTP 200，数据库迁移已同步。

## 2026-11-08 · v2026.11.08-dev-partial-start

- 变更文档：`docs/development-environment.md`、本 CHANGELOG。
- 代码/API：`dev:all` / `dev:refresh` 复用已健康运行的后端或 PC 管理端，只启动缺失服务；两端均运行时成功返回。数据库与业务 API 不变。
- 验证：启动器测试 18/18 通过；本机 `dev:status` 两端 200、迁移同步，`dev:all` 在两端已运行时退出 0。
- 兼容/回滚：只影响本地启动脚本；回退 `scripts/start-dev-all.mjs` 后，可使用 `dev:admin` 单独启动 PC。

## 2026-11-07 · v2026.11.07-holiday-next-year-availability

- 变更文档：`docs/contract-sync.md`、`docs/development-environment.md`、本 CHANGELOG；修正“仅 12 月查次年”的错误同步条件。
- 代码/schema/API：节假日 worker 启动及每日检查当年与次年，未公布年份仍保持 `unknown`；聚美已返回 2027 年数据后，年度快照和公开日期接口正常显示元旦。本批无新迁移、无租赁计价调整。
- 验证：带 `year=2027` 的聚美请求返回 7 条 2027 年数据，本地公开接口返回 2027-01-01 至 03“元旦”；后端节假日定向测试 4/4、根级 lint/typecheck、小程序 H5 构建通过。
- 兼容/回滚：开发库 `HolidayCalendarYear` 已保存 2027 年快照；若回滚同步策略，现有快照仍可读取，无需更改订单数据。

## 2026-11-07 · v2026.11.07-holiday-calendar-source

- 变更文档：`docs/contract-sync.md`、`docs/development-environment.md`、`miniprogram/docs/小程序端API.md`、本 CHANGELOG；聚美年度节假日数据由后端统一获取并保存在 `HolidayCalendarYear`。
- 代码/schema/API：后端读取私有 `JUMEI_HOLIDAY_APPCODE`，本初版在 12 月开始检查次年；同日后续版本已改为全年检查当年和次年。平台管理员可同步指定年份；失败保留已有快照，无数据年份返回 `unknown`。PC 车辆库存与不可售日历、营地与旅游日历价编辑显示日期提示；移动管理端当前没有对应业务月历。
- 验证：后端节假日纯单测 3/3、PC 定向测试 14/14，根级 lint/typecheck、PC 与小程序 H5 构建通过；`daodao_dev` 已应用 `20261107000200_holiday_calendar_year`，`dev:status` 显示服务均 200、迁移同步；PC 库存日历实测显示国庆节与补班。供应商后续年度公告和微信真机仍需复核。
- 兼容/回滚：开发环境新增单表，未改租赁计价；回滚须撤销 worker、路由、前端消费和该表，凭据保留在忽略的本机环境文件中。

## 2026-11-06 · v2026.11.06-tencent-map-key-pool

- 文档：更新 `docs/腾讯地图与PC门店选址.md`、`docs/contract-sync.md`、`miniprogram/docs/小程序端API.md`、`docs/development-environment.md` 和本记录，明确单一腾讯 Key 池、域名白名单留空、随机调度与真实服务验收边界。
- 代码/schema/API：新增 `MapKey` 表及迁移 `20261106000200_map_key_pool`；系统配置改为 Key 池录入与状态展示，删除旧高德、独立浏览器 Key 和签名配置；后端地址解析、逆地理编码、驾车路线统一使用 Key 池，PC 门店地图逐 Key 加载并回报结果，小程序首页城市识别改为后端代理，移除固定 Key 和坐标范围伪城市。`backend/.env.example` 与第三方环境凭证 readiness 脚本移除旧地图环境变量检查。
- 验证：根级 `npm run lint` 通过（0 阻断、1 条存量警告），`npm run typecheck` 通过；PC 定向 31 项、小程序 source-hygiene 22 项、后端隔离 MapKey 合同 4 项及 location/route 合同 4 项通过；小程序 H5 构建通过。隔离测试由 `daodao_test_run_*` 执行并在退出时精确清理。`daodao_dev` 已执行本次及此前待执行的门店费两项迁移，`dev:status` 显示后端与 PC 均 200、迁移同步。
- 边界/回滚：当前无真实 Key 录入验证；腾讯控制台产品权限、免费额度及真实浏览器 SDK 换 Key、微信真机仍待验收。迁移新增表并未清理开发订单数据；源码可按本批差异恢复，数据库回滚需先停用新 Key 池调用并审查 `MapKey` 表内容，不自动执行破坏性回滚。未提交、推送或部署。

## 2026-11-01 · v2026.11.01-local-resource-inventory

- 文档：更新 `docs/项目治理基线与清理计划.md` 12.2 和 `docs/development-environment.md`，清除把历史 Docker、双数据库与备份快照当作当前存量的表述。
- 核验：`git rev-parse --show-toplevel` 确认项目根；本机 MySQL 元数据只读查询仅有业务库 `daodao_dev`（184 表）及系统库，无 `daodao_test`、Next 历史库或临时测试库。`Get-Command docker`、常见安装/数据路径及服务检查未发现 Docker，无法枚举引擎资源；历史备份目录不存在。未发现可精确删除的无效运行资源，未执行资源删除。
- 协作：DevOps Automator 负责只读复核 Docker 依赖和恢复边界；Codex 独立查询 MySQL 元数据并整合文档。采纳历史状态不可替代当前存量、备份不可用时不能承诺恢复的结论，无未采纳建议。
- 代码/schema/API：均无变更；不运行业务测试或数据库写入。验证使用 `git diff --check` 与定向文档核对，不以旧测试记录代表本次通过。
- 兼容/回滚：仅文档更新，可按 Git 恢复本批文档差异；当前业务库、私有文件、现行与历史迁移均未删除。未验证其他主机或非标准位置的 Docker 数据，无提交、推送或生产操作。

## 2026-11-01 · v2026.11.01-independent-unused-files-cleanup

- 范围/文档：继续原全面清理中的独立冗余候选批次；更新 `docs/项目治理基线与清理计划.md` 的已删除状态和本记录，不新增计划，不改变前一 Next 退役批次语义。
- 代码：删除 21 个无现行消费者的文件：后端 `src/server.ts`、`src/lib/password.ts`、`src/lib/rich-content-search.ts` 共 3 个；PC `src/layouts/AppLayout.vue`、`src/stores/session.ts` 及 `src/views/{Dashboard,Login,Orders,Users,Vehicles}View.vue` 共 7 个；小程序 `pages/order/list.vue.backup`、`pages/order/composables/usePriceCalculation.ts`、`pages/auth/composables/{usePlatformLogin,useSmsCode}.ts`、`types/trusteeship.ts`、`api/notification.ts`、`components/base/{ConfirmDialog,ErrorBoundary}.vue` 共 8 个；小程序旧 `test-api.js`、`test-user-api.js`、`test-vehicle-api.js` 共 3 个。`eslint.config.mjs` 移除 `usePlatformLogin` 专用例外一行。
- 不变边界：现有 `index.ts` 启动、`lib/auth.ts` 密码实现、实际富文本能力、当前 AppShell/modules 路由、服务端报价和平台通知继续保留；无 schema/API 或业务行为修改，无数据库迁移/删库/写入。未清六域活调用、认证或财务流程。
- 验证：Codex 最终根 `npm.cmd run lint` 通过（844 文件、0 阻断、1 条存量警告）、`npm.cmd run typecheck` 退出 0、PC build 退出 0（仍有大于 500kB chunk 提示）。Frontend Developer 本批小程序 `npm test`：UI/unit 158 项和报价 2 项通过，真实 HTTP 按隔离门禁跳过；PC `login-view-auth` 与 router 专项 5/5。未变更移动端；未重跑此前失败的根后端/PC 全量，未运行 HBuilderX、真实 HTTP、数据库写入、支付或生产验收。
- 协作：后端主责 Agent（`/root/backend_audit`）负责 3 个后端文件的入口/消费者复核和删除；Frontend Developer 负责 PC 7 个及小程序 11 个文件的引用复核、删除和端侧专项；Codex 负责 ESLint 例外清理、整合和最终根门禁；Technical Writer 负责治理结果与本记录。采纳无消费者且无行为变化的精准删除结论，无未采纳建议。独立 Code Reviewer（`/root/cleanup_review`）终审未发现新增 P1/P2 必须修项，核对 9 个 API、5 页、动态入口、21 个删除候选和 113 个文档相对链接；独立运行请求路由 9/9 与 `git diff --check` 均通过。此审查不解除此前全量业务测试失败或外部验收边界。
- 保留与回滚：保留 migration、法律/合同材料、唯一验收记录、规格生成源/受控副本、第三方组件及未确认唯一价值的派生资产；其余候选和六域/开发库清理仍需单独核对范围。按 Git 恢复本批 21 个文件及 ESLint 一行即可回滚，无数据库回滚；不覆盖用户 AGENTS 修改或未跟踪技能。本批未提交、推送或部署。
- 计数：本批 21 个文件独立于 Next 目录 164 个条目（161 普通文件和 3 gitlink）、Next 专属 adapter/测试 14 个及退役计划 2 个；全次删除共 201 个版本控制条目，不能统称 201 个业务代码文件。

## 2026-11-01 · v2026.11.01-next-retirement

- 授权与范围：用户明确选择删除独立 `backend-next`、`admin-console-next` 体系，保留现有后端、PC、移动管理端和小程序；同步移除小程序专属配置、后端选择、响应适配和测试，不新增业务或替换现有四端。
- 文档：更新 README、索引、现状、环境、治理、跨端契约、小程序 API 及增值费用设计；Next 模块 CHANGELOG 承接两份 10-18 专属计划的唯一决议与验收边界后删除原计划，保留原版本验收与演进记录。现行文档不再提供 Next 启动、配置切换或源码补建任务。
- 代码/schema/API：两套 Next 目录已移入 Windows 回收站（161 个普通文件、3 个 gitlink），路径检查均已不存在；端侧清理见本批实际差异。本批不修改数据库 schema，不执行迁移、删库或开发数据清理。六域业务残留、认证修复、其他冗余候选和生产发布另批处理。
- 验证：根 `npm.cmd run lint`（864 文件、0 阻断、1 条存量警告）、`npm.cmd run typecheck`（backend/admin/mobile）及 PC build 均通过。小程序 `npm.cmd --prefix miniprogram test`：UI/unit 158 项、报价 2 项通过，真实 HTTP 按隔离门禁跳过；包含强制遗留 Next 环境变量仍使用现行 API 的 9 项回归，Codex 独立复跑该专项 9/9。静态续费/媒体与上述路由专项合跑 21/21，store/value-fees 专项 5/5；移动端 `test:unit` 200/200；5 个受影响 Vue SFC 脚本/模板编译及目标 ESLint 通过。修改后 Markdown 相对文件链接与 `git diff --check` 通过。未重跑此前失败的根后端/PC 全量；上一条审计的后端 131 项和 PC 148 项失败属于退役前基线，仍未解决。未运行 HBuilderX、真实 HTTP、数据库写入、支付或生产验收。
- 协作：Codex 负责目录删除、独立路由专项复跑与最终验收；Frontend Developer 负责端代码及专属测试清理；Technical Writer 负责当前文档依赖收口与历史证据承接；Software Architect 只读核对后端/数据库保留边界及 API 语义，独立终审无必须修项。采纳现行 API 请求语义和遗留环境变量回归建议，未恢复退役体系以满足历史测试。
- 兼容/回滚：可从回收站恢复目录，或按 Git 恢复同批目录、gitlink、客户端与配置差异；空 gitlink 的主体源码仍须其原来源可获取，不能承诺仅恢复目录即恢复运行。数据库未变更，不以恢复旧配置作为继续调用退役服务的操作指令。无提交、推送、部署或第三方操作。

## 2026-11-01 · v2026.11.01-project-audit-doc-corrections

- 文档：更新 `README.md`、`docs/文档索引.md`、`docs/项目现状总览.md`、`docs/development-environment.md`、`docs/github-actions-baota-deployment.md`、`docs/项目治理基线与清理计划.md` 及本记录；现行端口统一为后端 39217、PC 5183、MySQL 13307，服务名核实为 MySQL；区分 MySQL 验证工作流与 PostgreSQL 发布工作流，历史记录不再作为当前操作指令。
- 分析：记录六域退役的活调用/schema/客户端残留、Next 空 gitlink 与 `.gitmodules` 缺口、认证状态检查差异、测试入口遗漏和独立冗余候选。本批未删除业务代码、模型或数据，未修复认证/发布行为，未把历史 Next 验证当成本次通过。
- 验证：根 `npm.cmd run lint`、`npm.cmd run typecheck`、`npm.cmd run test:runtime`（78/78）、`npm.cmd run dev:status` 和 PC build 通过；PC 全量 690 通过/148 失败；移动端 200 项单元通过，工具链因 powershell.exe ENOENT 失败；小程序 168 项通过，真实 HTTP 明确跳过。根 `npm.cmd test` 在后端 832 通过/131 失败后退出 1，未继续后续客户端/隔离 HTTP 阶段；该次临时库已回收，退出后精确元数据查询剩余 0。开发库只读查询 184 张表，其中34张名称匹配退役领域，未作删除。
- 协作：Software Architect 审后端/数据库/架构，Frontend Developer 审三端调用与候选，Technical Writer 审文档；Codex 独立核对源码、运行、元数据与 GitHub。采纳退役残留成组清理和动态引用反证，不采纳恢复退役路由满足旧测试或机械删模型/整目录。无下级 Agent 代替最终验收。
- 文档验收：`git diff --check` 通过，七份文档 104 个相对文件链接无缺失目标；Technical Writer 终审通过。未验证全部锚点或外部 URL。
- 兼容/回滚：仅文档变动，业务代码/schema/API 不变；恢复本批七份文件的文档改动即可。保留用户原 `AGENTS.md` 修改与未跟踪 `.codex/skills/`。未推送、合并、部署、触发 Actions 或执行真实第三方操作；代码退役和开发库迁移执行仍待范围确认。

## 2026-10-31 · v2026.10.31-local-test-startup-and-credential-readiness

- 配置：补齐本机 MySQL 8.4、OSS、腾讯地图、阿里云短信、君子签沙箱及支付宝本地私有密钥路径；真实值只写入被 Git 忽略的 `.env` 与 `backend/storage/payment-keys`，未提交任何凭据。微信支付因附件缺少可用商户私钥、平台公钥文件和明确 API v3 密钥，保持未启用。
- 文档：新增 `docs/本地测试启动指南.md`，统一记录 MySQL/后端/PC/小程序/移动管理端启动、迁移、验证、第三方配置和故障处理命令；当前流程以本地 MySQL + Node.js 为准，不使用旧 PostgreSQL Compose。
- 代码/验证：执行 `npm.cmd run sync:vehicle-types` 修复四端房车类型字典漂移；`npm.cmd run lint`、`npm.cmd run typecheck`、`npm.cmd --prefix admin-console run build` 通过；后端 `/ready`、PC `5183` 和迁移只读检查通过。
- 兼容边界：本批不执行生产支付、短信发送、合同签署、OSS 批量删除、微信开发者工具上传或真机验收；文档中的真实第三方配置只用于本机受控测试。
- 回滚：删除本地私有 `.env` 中新增配置和 `backend/storage/payment-keys` 密钥文件即可回退环境配置；源码和数据库无需回滚。

## 2026-10-14 · v2026.10.14-pc-smoke-isolated-target-guard

- 代码/API：PC 真实 API smoke 在首次登录或写入前要求本次 `daodao_test_run_*` 数据库、匹配的 `DATABASE_URL`、隔离令牌和显式独立本机后端 URL；通过 `/ready/identity` 核对实际数据库身份，拒绝开发端口和身份不符目标。业务接口不变。
- 测试：动态端口假后端覆盖缺少令牌/临时库、错误目标、身份不匹配和通过门禁后才尝试登录；`node --test admin-console/scripts/real-api-smoke.test.mjs` 4/4。文档同步 `docs/development-environment.md`。
- 兼容/回滚：直接运行 `test:smoke` 不再默认读取开发 `.env` 并写入开发库；需由隔离编排器提供本次运行环境。不得回退到仅检查 `/ready` 的写入路径。

## 2026-10-14 · v2026.10.14-compose-runtime-image-switch

- Docker：按当前源码重建并接管唯一运行标签 `daodaorvremote-latest-backend:latest`，后端容器重新创建并继续连接唯一开发库 `daodao_dev`；未删除 PostgreSQL 数据卷或其他职责明确的基础镜像。
- 运行验证：容器内部 `PORT=3001`，本机因 Windows 禁止绑定宿主机 3001，使用显式 `BACKEND_PORT=3201` 映射；`/ready`、`/health` 返回 200，业务库业务 VIN 列计数为 0，迁移成功记录 190 条，数据库列表无 `daodao_test` 或临时库残留。
- 兼容/回滚：宿主机访问地址随端口配置变化；若系统解除 3001 保留，可用 `BACKEND_PORT=3001` 重建，不得改动容器端口或把 Compose 指回旧镜像。

## 2026-10-14 · v2026.10.14-oss-archive-prefix-verification

- 外部归档核验：通过当前后端配置的 OSS 只读枚举接口核对主要私有前缀；`private/contracts` 及静态停放、履约、验收、车辆资料、财务、售后、商城私有前缀均为 0 个对象。
- 保留边界：当前 OSS 仍有 6 个托管驾驶证/车辆照片对象和 6 个转账凭证对象；这些是现行业务附件，不是合同归档，不能凭文件名推断含 VIN 后删除。未下载、改写或删除任何外部对象；第三方签署平台仍无本地对象清单。
- 证据与风险：本次只验证对象 key、数量和前缀，不验证图片视觉内容，也不等价于第三方平台归档清理完成。

## 2026-10-14 · v2026.10.14-third-party-readiness-boundary

- readiness：`npm.cmd run third-party:readiness` 明确阻断 `contract_credentials`；当前 `ElectronicContract`、`ElectronicContractEvent` 和合同私有对象引用均为 0。
- 结论：本地没有可继续下发到第三方签署平台的合同归档清理对象；第三方平台历史对象仍需平台管理端清单或授权连接核验，不能用本地空表替代。

## 2026-10-14 · v2026.10.14-miniprogram-contract-direct-entry-identity

- 代码/测试：小程序真实 HTTP 合同脚本的直接入口在首次 seed 前通过隔离令牌调用目标后端 `/ready/identity`，并核对实际数据库名与本次 `daodao_test_run_*` 一致；身份不符或缺令牌时拒绝写入。新增匹配/不匹配回归测试。
- 文档：同步 `docs/development-environment.md` 中直接入口的安全边界。
- 验证：`node --test miniprogram/scripts/run-contract-tests.test.mjs` 6/6 通过；完整根级门禁、Docker 和外部端验收另行记录。
- 兼容/回滚：仅收紧可写测试入口，不改变业务 API；不恢复跳过数据库身份核对的直接运行方式。

## 2026-10-14 · v2026.10.14-public-notification-write-route-removal

- 安全/API：删除无四端页面或服务端调用、且允许普通登录用户伪造订单/门店通知的公开 `POST /api/v1/notifications/send` 和 `POST /api/v1/notifications/notify-store`；同步删除小程序端两个孤儿写入封装。保留通知列表、已读、未读数和后端服务端通知生成能力。
- 测试：先将顾客伪造写入的契约断言改为 404，旧实现下 2 项按预期失败；删除路由后通知契约 2/2、后台通知契约 5/5 通过，测试只在 `daodao_test_run_*` 临时库运行。
- 兼容/回滚：项目尚未正式运营且仓内无真实调用方；如未来需要外部通知事件，必须基于服务端已验证订单事实、门店关系和幂等事件重新设计，不恢复任意用户直写入口。

## 2026-10-14 · v2026.10.14-fixed-test-database-config-cleanup

- 配置/文档：删除根目录和 `backend/.env.example` 中固定 `daodao_test` 的 `TEST_DATABASE_URL` 示例，改为说明由隔离编排器按次创建 `daodao_test_run_*` 临时库；同步修正根 `AGENTS.md`、治理台账、分域盘点、开发计划和隔离测试计划中的现行数据库口径。
- 合同模板：君子签准备包不再使用 `vehicleVin`、`vin` 或 `vinRule`，车辆标识统一使用车辆 ID、车辆名称和车牌；历史 migration/changelog 仍按不可改写演进记录保留。
- 验证：`node --test scripts/run-backend-tests.test.mjs` 19/19、根级 `npm test`、`npm run lint`、`npm run typecheck` 与 `git diff --check` 全部通过；后端 168 个文件/858 项、隔离 PC 浏览器 22/22 通过。测试使用 `daodao_test_run_*` 并在结束后清理，当前 PostgreSQL 仅有 `daodao_dev` 和系统库；结构索引增量刷新后 `main/ready`。
- 兼容/回滚：本条不改变运行数据库或业务接口；今后写入型测试必须通过隔离编排器创建并清理临时库，不恢复固定测试库。

## 2026-10-14 · v2026.10.14-mobile-api-orphan-audit

- 盘点：核对移动管理端 `mobile-admin/utils/api.js` 及 `api-logic.mjs` 的登录、工作台、现场任务、托管车辆、商城看车和交付流程；所有运行时导出均有页面或流程逻辑调用，未发现满足“无调用、无数据依赖、无外部边界”的安全删除候选。
- 小程序补充核对：`orderApi` 被续租页面使用，车辆 API 被车辆 Store/车辆页面使用；通知对象和 `getTourBatches` 按既有契约保留。未扩大删除到后端路由、权限或数据库。
- 验证：移动管理端使用范围精确检索；小程序 UI/单元测试 146/146、H5 构建通过；本轮未修改移动管理端代码。`codebase-index` 刷新再次在 parsing 阶段失败，`index_status` 仍显示旧结构索引 30,567 chunks / `main` / `ready`，不能视作本轮刷新结果。
- 兼容/回滚：本条为审计结果，无运行时改动；后续若要删除移动端接口，必须先同步页面流程、离线草稿、权限和现场任务合同。

## 2026-10-14 · v2026.10.14-miniprogram-orphan-query-exports

- 代码/API：删除小程序端确认无页面、Store、测试、动态导入和现行 API 文档依赖的五个客户端查询封装：`getAvailableCoupons`、`getHotTours`、`getRecommendedTours`、`getMembershipBenefits`、`getRatingDetail`。
- 保留范围：通知闭环的 `getNotifications`、`markNotificationRead`、`getUnreadCount` 继续保留；旅游 `getTourBatches` 因 API 文档和契约测试仍记录而保留。对应后端优惠券、旅游、会员、评价和通知路由及合同测试全部保留，不因客户端孤儿判断下线后端能力。
- 验证：新增小程序 API 导出边界测试，删除前在旧实现上失败，删除后通过；小程序 UI/单元测试 146/146 通过，包含地址、旅游、优惠券、会员和来源卫生测试。未修改数据库、后端路由或保留库。
- 兼容/回滚：删除的是仓内当前未使用的客户端表面；如未来重新接入热门/推荐旅游、独立会员权益、可用优惠券或评价详情页面，应按现行后端契约重新引入并补页面调用和测试，不恢复无调用导出。

## 2026-10-14 · v2026.10.14-supplier-settlement-orphan-wrappers

- 代码/API：删除 `admin-console/src/api/supplier-settlements.ts` 中无 PC 页面调用的 `createSupplierSettlement`、`approveSupplierSettlement` 客户端封装；保留已有供应商结算列表、批次复核/付款、凭证、退费调整和追回核销流程。
- 保留范围：后端 `/api/admin/v1/supplier-settlements` 相关路由、权限、数据库模型和合同测试不变；当前 PC 合作方结算页面只消费真实使用的现有结算与批次接口。
- 验证：新增负向导出测试，删除前在旧实现上失败、删除后通过；供应商结算 API 边界测试 1/1、合作财务 API 测试 9/9、PC typecheck 通过；运行代码中无上述两个导出，测试中的符号仅用于确认“不暴露”边界。
- 兼容/回滚：这是仓内客户端孤儿封装清理，不代表后端创建/审批能力下线；如未来页面需要直接创建或审批，应按当前后端权限和状态机契约重新补齐调用方及测试。

## 2026-10-14 · v2026.10.14-admin-aftersale-production-wrapper

- 代码/API：删除 `admin-console/src/api/aftersale.ts` 中无 PC 页面调用的 `submitAdminIncidentProductionResolutionClaimCallback` 与 `submitAdminIncidentProductionVendorSettlementPaymentCallback` 客户端封装，并删除仅供其使用的 production 参数类型和 `AdminProductionChannelSignatureFields`。
- 保留范围：后端 production claim/payment callback 路由、权限校验、签名验证、幂等重放和合同测试均保留；PC 页面实际使用的人工 callback、retry callback、理赔附件上传流程不变。
- 验证：新增客户端负向导出回归断言；PC 售后 API 定向测试 14/14、后端售后合同测试 14/14、PC typecheck 通过；精确检索确认运行代码不再残留上述导出或专用类型。临时后端测试库为本次 `daodao_test_run_*`，未触碰 `daodao_dev` 或既有 `daodao_test`。
- 兼容/回滚：这是仓内无调用客户端封装清理，不是后端 production 渠道下线；如未来出现 PC 管理页面需求，应按现行后端签名契约重新实现并补页面调用、权限和隔离测试。

## 2026-10-14 · v2026.10.14-miniprogram-address-orphan-export

- 代码/API：删除 `miniprogram/api/address.ts` 中无页面、Store、测试或动态导入调用的 `getAddressDetail` 客户端导出及默认导出成员；保留后端 `GET /api/v1/addresses/:id`、地址详情文档和现有列表/新增/更新/删除流程。
- 验证：新增地址客户端导出边界测试，先在旧实现上确认失败，再在删除后通过；运行代码和调用方检索不再发现该导出，结果记录仅保留本条 CHANGELOG 与回归断言。未修改数据库、后端路由或保留库。
- 兼容/回滚：这是客户端孤儿封装清理；如未来页面需要详情读取，应按现行后端契约重新引入并补调用方测试，不恢复无调用的默认导出。

## 2026-10-14 · v2026.10.14-current-plan-scan-boundary

- 文档：同步《后续开发目标与执行计划》《项目现状总览》《contract-sync.md》的移动管理端现场执行口径，删除当前段落中已失效的扫码填入和 VIN 字段描述。
- 影响：当前移动端现场能力保留照片、定位、签名、离线草稿和异常上报；扫码/VIN 不再作为履约完成结果业务字段。历史日期记录不改写。
- 验证与回滚：完成现行规划文本精确检索和 `git diff --check`；回滚仅恢复对应文档段落，不涉及代码、数据库或运行资源。

## 2026-10-13 · v2026.10.13-preserved-database-recovery-proof

- 变更文档：`docs/项目治理基线与清理计划.md`、本 CHANGELOG；代码、schema、API、两处保留库、当前 Compose 容器和命名卷未改。
- 数据保护：在当前第 189 个迁移尚未应用前，对 `daodao_dev`、既有 `daodao_test` 及 PostgreSQL 全局角色分别建立仓库和 Docker 卷之外的备份；目录位于当前工作副本的同级安全目录，文件名含 `20261013-234147`，已限制为当前管理员、Administrators 与 SYSTEM 访问。两份数据库 dump 在无网络、无宿主机端口的独立 PostgreSQL 16 临时容器中实际恢复；各恢复库与源库均为 177 张 public 表、188 条已完成迁移，静态停放套餐、地址和转账凭证关键表行数一致。临时恢复容器已移除，备份文件保留。
- 验证与边界：数据库 dump 的 SHA-256 和恢复结果已核对；全局角色备份只验证生成与文件完整性，未在隔离容器恢复角色/权限；关键表抽样不等于逐行数据比对。当前开发库尚未应用整价迁移，保留测试库不进入切换。回滚若涉及第 189 个迁移删除列，须结合本次迁移前 dump 与旧镜像，而非只切换镜像；真实切换仍待明确放行。

## 2026-10-13 · v2026.10.13-workspace-relative-operation-guidance

- 变更文档：`docs/Codex项目协作手册.md`、本 CHANGELOG；代码、schema、API 和运行数据未改。
- 操作说明：旧设备迁移提示改为从当前 Git 工作副本确定项目根目录，项目文件使用相对路径；HBuilderX、微信开发者工具的安装位置仍由本机环境变量提供，不写入仓库固定盘符。
- 验证、兼容与回滚：定向检索协作手册和环境命令中的硬编码项目路径并检查文档差异；仅影响操作指引。回滚文字时不得恢复指向旧设备或固定工作副本的命令。

## 2026-10-13 · isolated-mobile-smoke-and-document-status

- 版本/日期：`2026.10.13-isolated-mobile-smoke-and-document-status-v1`，2026-10-13。
- 变更文档：`docs/development-environment.md`、`docs/项目治理基线与清理计划.md`、`docs/文档索引.md`、`docs/项目现状总览.md`、`docs/项目分域盘点-2026-10-11.md`、`docs/contract-sync.md`、`docs/小程序正式支付准备清单.md`、`docs/modules/unified-reception/V0.3-WECHAT-PROBE.md`、`docs/superpowers/plans/2026-10-03-wechat-payment-products-implementation-plan.md`、`miniprogram/docs/小程序端API.md`、财务、统一接待、托管与静态停放模块 CHANGELOG 及本记录。
- 代码/schema/API：隔离 HTTP 编排器新增移动管理端就绪/数据库身份 smoke，并将其纳入根 `npm test`；普通移动端 `npm test` 只跑单元、工具链和本地脚手架，不再读取 3001 开发后端。smoke 显式校验独立回环 API 地址、临时库名称和 `/ready/identity` 结果。无 schema、业务 API 或保留库变更。
- 事实校正：当前 migration 目录 189 个，两个保留库各有 188 条已完成记录；新增静态停放整价 migration 尚未应用。文档将历史实施方案与现行事实分开，限定“已闭环／已上线”的验收层级，并把四个已删除的 PC 合作方/分润客户端导出从“待删除候选”改为“已清理”，修复盘点表格错位；后端路由仍保留。Docker 只读复核显示一个项目后端运行镜像及其独立构建基础镜像，本批未删除镜像、卷或数据库。
- 验证：smoke 与编排器测试 12/12；移动端独立隔离 HTTP 实跑通过；根 `npm test` 退出 0，包含 PC 浏览器 22/22、小程序真实 API 合同 14/14 与移动端身份探针。测试后只读查询确认 `daodao_dev`、`daodao_test` 仍存在且无 `daodao_test_run_*` 残留；本批文档相对链接检查无缺失，根 lint、三端 typecheck、PC build 和 `git diff --check` 通过。索引最终状态以交付前实时复核为准。
- 兼容边界与回滚：独立运行移动端 smoke 在非隔离模式只返回跳过；它不是 `hosting_verify` 业务流测试。若回滚测试脚本，须保留临时库和后端身份门禁，不能恢复对 3001 或保留库的写入测试。保留库整价迁移、HBuilderX/微信/支付宝产物、真机及真实支付仍未验收。

## 2026-10-13 · pc-orphan-resolution-upload-client-cleanup

- 版本/日期：`2026.10.13-pc-orphan-resolution-upload-client-cleanup-v1`，2026-10-13。
- 变更文件：`admin-console/src/api/aftersale.ts`、`docs/项目分域盘点-2026-10-11.md`、本模块 CHANGELOG；后端路由、权限、数据库和当前页面上传流程未改。
- 清理事实：删除仓内无调用的 `uploadAdminIncidentResolutionAsset` 客户端导出；保留 `uploadAdminIncidentAsset` 页面流程及后端理赔附件路由，因为两者的资源关联时点和上传对象不同。
- 验证：全仓精确检索只剩历史盘点/变更记录中的名称；PC 售后 API 定向测试 13/13、PC 管理端 typecheck 通过；未执行写库验收。
- 兼容与回滚：仓库内没有客户端消费者；如存在仓库外导入，需恢复该导出或由调用方迁移到实际页面流程。后端接口不因本次客户端清理而删除。

## 2026-10-13 · bare-v1-route-candidate-verification

- 版本/日期：`2026.10.13-bare-v1-route-candidate-verification-v1`，2026-10-13。
- 变更文档：`docs/项目分域盘点-2026-10-11.md`、本模块 CHANGELOG；代码、路由注册、数据库和运行资源未改。
- 事实：后端同一 V1 路由组同时存在裸 `/v1/*` 注册和 `/api/v1/*` 前缀注册；四端客户端基地址均包含 `/api`，仓内未发现裸入口调用。裸入口是否有仓库外代理或脚本消费者仍未确认。
- 验证：核对 `backend/src/app.ts`、三端 API 基地址及精确 `/v1/` 引用；本条只形成待确认候选，不把“仓内无调用”当作外部接口已废弃。
- 兼容边界与回滚：未删除裸入口；需取得部署代理、第三方回调和外部调用方证据后，才能决定是否移除并补充 404/路由注册回归测试。

## 2026-10-13 · docker-and-preserved-database-readonly-recheck

- 版本/日期：`2026.10.13-docker-and-preserved-database-readonly-recheck-v1`，2026-10-13。
- 变更文档：`docs/项目分域盘点-2026-10-11.md`、本模块 CHANGELOG；代码、schema、API 和运行资源未改。
- 事实：唯一运行中的项目后端镜像仍为 `daodaorvremote-latest-backend:latest`；本地基础镜像是构建依赖，PG17 属于其他项目。`daodao_dev` 与既有 `daodao_test` 均为保留库，各有 177 张 public 表、188 条已完成迁移；本次没有临时测试库残留。两库中的静态停放套餐、申请和续费记录均为零。
- 验证与边界：DevOps/数据库专业 Agent 做容器、卷、数据库和健康接口只读审计；Codex 独立复核运行容器、镜像清单、临时库残留及静态停放三表行数。未验证备份恢复或外部消费者；五个未挂载匿名卷归属不明，不据此删除。
- 回滚：本条仅校正文档现状，无镜像、数据库或卷变更；后续数据库结构迁移仍需独立方案和数据保护。

## 2026-10-13 · manual-verifier-database-identity-guard

- 版本/日期：`2026.10.13-manual-verifier-database-identity-guard-v1`，2026-10-13。
- 变更文件：`scripts/test-data-verification.mjs`、`scripts/test-data-verification-guard.mjs` 及测试、`docs/测试数据初始化与验收清单.md`、`docs/项目分域盘点-2026-10-11.md`、本模块 CHANGELOG；无业务 schema/API 变更。
- 安全边界：人工验收脚本必须显式指定本次 `daodao_test_run_*` 临时库、隔离令牌和 3119 测试后端，并在首次登录前通过后端身份探针核对实际连接库；默认直连开发后端会拒绝。`test-data:verify:orders` 是同一脚本别名。
- 验证：本次临时库写入保护及验收前置门禁测试共 19/19 通过。脚本尚未接入临时库编排和人工验收 seed；其现行检查只有五项响应，历史 16 域验收不可据此宣称完成。
- 兼容与回滚：不能恢复对 3001 或保留库的隐式登录/写入；需由隔离编排器创建、核验并清理本次临时库后，才能恢复可执行的完整人工验收流程。

## 2026-10-13 · route-inventory-snapshot-correction

- 版本/日期：`2026.10.13-route-inventory-snapshot-correction-v1`，2026-10-13。
- 变更文档：`docs/项目分域盘点-2026-10-11.md`、本模块 CHANGELOG；代码、schema 和 API 行为未改。
- 事实校正：将首轮路由/模型/端侧文件数标为 2026-10-11 静态快照，不再把已删除的旧健康路由计入现行重复 API；2026-10-13 定向计数 PC API `.ts` 文件为 64、后端路由 `.ts` 文件为 104。
- 验证与边界：按当前工作副本精确文件列表计数，并与旧实现删除记录交叉核对；静态文件数不是实际 HTTP endpoint 数，也不授权删除其他路由。
- 回滚：仅恢复文档表述，不涉及运行数据或 Docker 资源。

## 2026-10-13 · anonymous-postgres-volume-ownership-audit

- 版本/日期：`2026.10.13-anonymous-postgres-volume-ownership-audit-v1`，2026-10-13。
- 变更文档：`docs/项目分域盘点-2026-10-11.md`、本模块 CHANGELOG；未删除卷、镜像、容器或数据库。
- 事实：只读核对三个匿名 PG16 数据卷的 system identifier 与当前 Compose 运行卷不同；至少一个历史集群仍显示 `in production`，另外两个为 `shut down`；两个匿名卷为空且均未挂载，但没有历史用途标签。
- 清理边界：三个数据卷不能按重复副本删除；两个空卷只能作为待最终确认候选。当前运行卷、`daodao_dev`、`daodao_test` 和 Paperclip PG17 资源不纳入本批删除。
- 验证：Docker 容器/卷/镜像 inspect、只读 PG16 控制文件检查、空卷只读目录检查和 `/ready` 均已执行；未启动 PostgreSQL、未读取业务表、未备份恢复、未执行删除。
- 回滚与后续：本条为审计记录；若最终确认空卷可回收，需精确核对旧 Compose/脚本引用并由负责人确认后逐卷删除，不能使用全局 prune。

## 2026-10-13 · exact-markdown-duplicate-audit

- 版本/日期：`2026.10.13-exact-markdown-duplicate-audit-v1`，2026-10-13。
- 变更文档：`docs/项目治理基线与清理计划.md`、本模块 CHANGELOG；没有删除文档。
- 事实：当前排除依赖和临时输出后共核对 124 个 Markdown 文件，SHA-256 精确重复组为 0；相似主题文档仍按入口、契约、计划和验收证据职责分别保留。
- 验证与边界：使用当前工作副本递归文件清单和 SHA-256 分组，未把内容相似误判成重复；本检查不证明每份文档内容都已与源码一致。
- 回滚：本条仅为治理审计记录，无文件或运行数据回滚。

## 2026-10-13 · pc-client-orphan-api-audit

- 版本/日期：`2026.10.13-pc-client-orphan-api-audit-v1`，2026-10-13。
- 变更文档：`docs/项目分域盘点-2026-10-11.md`、本模块 CHANGELOG；本批未删除客户端封装、后端路由或数据库对象。
- 事实：索引调用图和全仓精确检索确认 `uploadAdminIncidentResolutionAsset`、`commissionSettlementPaymentProofUrl`、`createPartnerSupplierProduct`、`updatePartnerSupplierProduct`、`listPartnerServiceQuotes` 当前均只有 PC API 定义、没有仓内调用；对应后端接口仍注册或仍有合作方侧链路。
- 清理边界：候选仅限 PC 客户端孤儿封装；后端路由、权限、共享类型和契约测试继续保留。仓内无调用不等于不存在仓库外消费者。
- 验证：`index_status` 为 `main/ready`；`implementation_lookup`/`call_graph` 与精确 `rg` 检索均未找到调用方；未执行删除或写库测试。
- 回滚：确认删除后仅恢复对应客户端导出和必要测试，不恢复无调用的后端重复别名。

## 2026-10-13 · governance-index-history-alignment

- 版本/日期：`2026.10.13-governance-index-history-alignment-v1`，2026-10-13。
- 变更文档：`docs/项目治理基线与清理计划.md`、本模块 CHANGELOG；代码、schema、API 和运行配置未改。
- 事实校正：将 2026-10-12 的索引故障明确标为历史快照，记录 2026-10-13 命令行结构索引 `main/ready`、Agent 会话健康检查成功与主会话 MCP 超时并存的边界；更新专业 Agent 可用性和 migration 数量的过时表述。
- 验证：命令行增量索引处理 2371 个文件、写入 5 个结构块、移除 5 个陈旧块，复核活动目录为 `.codebase-index/index/structural` 且分支为 `main/ready`；本条不证明业务代码或数据库内容正确。
- 兼容边界与回滚：仅校正分时点文档，不改索引配置或数据库；若工具状态再变化，应增加新的实测记录，不把历史故障重新写成固定现状。

## 2026-10-13 · obsolete-compose-network-cleanup

- 版本/日期：`2026.10.13-obsolete-compose-network-cleanup-v1`，2026-10-13。
- 变更文档：`docs/项目分域盘点-2026-10-11.md`、本模块 CHANGELOG；代码、schema 和 API 未改。
- Docker：只读 inspect 确认旧 `daodaorv_default` 网络没有容器连接后，按精确 ID 删除；当前 `daodaorvremote-latest_default` 仍连接两台运行容器。未删除任何镜像、数据库或卷。
- 验证与边界：删除后按项目标签列出旧网络为空，当前运行网络仍有两个容器；匿名卷归属和备份可恢复性未证实，继续保留。
- 回滚：旧 Compose 项目可重新创建网络，但新网络 ID 与旧 ID 不同；无业务数据恢复操作。
- 后续只读补证：五个未挂载匿名卷中三个含 PostgreSQL 16 数据目录、两个顶层为空；归属及可恢复性未确认，全部保留。相关精确 ID 见项目分域盘点。

## 2026-10-13 · overview-health-ledger-fold

- 版本/日期：`2026.10.13-overview-health-ledger-fold-v1`，2026-10-13。
- 变更文档：`docs/项目现状总览.md`、本模块 CHANGELOG；代码、schema、API 和运行配置未改。
- 清理范围：将现状页重复的仓库台账、每周检查命令及一次性 GitHub 数量快照折叠为协作手册、环境说明和统一计划入口；Git 元数据修复的历史证据仍在环境手册。
- 验证与兼容边界：已核对被折叠标题没有站内精确锚点引用，保留现状页第 9 节路径和后续分润章节；新入口均为仓库相对链接。实时 GitHub、磁盘、分支和设备状态仍须现场检查，不再由旧文档数字推断。
- 回滚：从 Git 历史恢复该段仅用于追溯旧快照，不应把一次性数量恢复为当前事实。

## 2026-10-13 · codebase-index-current-health-correction

- 版本/日期：`2026.10.13-codebase-index-current-health-correction-v1`，2026-10-13。
- 变更文档：`docs/文档索引.md`、本模块 CHANGELOG；代码、schema、API 和 Docker 运行配置未改。
- 事实校正：MCP 增量索引完成后，`index_status` 显示当前 `main/ready`，`index_health_check` 返回无陈旧条目；入口文档不再把 2026-10-12 的内部错误写成当前状态。
- 验证与边界：本条仅说明本次实时健康检查结果；后续修改仍须重新刷新并复核，索引健康不替代源码或运行时验收。
- 回滚：若后续工具状态变化，应重新记录当次结果，不恢复历史失败表述为固定现状。

## 2026-10-13 · isolated-wechat-build-evidence

- 版本/日期：`2026.10.13-isolated-wechat-build-evidence-v1`，2026-10-13。
- 变更文档：`docs/superpowers/plans/2026-10-12-address-backend-plan.md`、本模块 CHANGELOG；代码、schema、API 未改。
- 验证：地址后端契约测试在 `daodao_test` 上 3/3 通过、188 条迁移无待执行；小程序 H5 构建、隔离 HBuilderX CLI 微信产物构建和移动管理端隔离微信产物构建均通过；根 lint 与 typecheck 通过。
- 兼容边界：构建成功不代表微信开发者工具交互、真机地址 CRUD、正式支付或生产环境验收；地址小程序专项自动化断言仍需补证。
- 回滚：本条仅补充验证记录，无运行时或数据回滚。

## 2026-10-12 · miniprogram-orphan-identity-upload-helper-cleanup

- 版本/日期：`2026.10.12-miniprogram-orphan-identity-upload-helper-cleanup-v1`，2026-10-12。
- 代码/API：删除 `miniprogram/api/upload.ts` 中没有任何小程序调用方的 `uploadIdentityDocument` 及其客户端 endpoint 常量；保留后端 `/v1/upload/identity-document`、媒体服务和安全测试，因为它们仍有后端契约依赖。
- 验证：codebase-index 预编辑上下文确认无直接调用；小程序上传单元测试 4/4 通过；端侧精确检索无残留客户端引用。
- 兼容边界：如果未来重新接入身份证件上传，必须从页面需求、用户资料模型、权限和私有媒体读取契约重新建立端侧封装，不恢复无调用方的旧导出。
- 回滚：恢复客户端 endpoint 常量、helper 和对应测试断言即可；不涉及后端、数据库或媒体资产。

## 2026-10-12 · hbuilderx-obsolete-patch-guidance-cleanup

- 版本/日期：`2026.10.12-hbuilderx-obsolete-patch-guidance-cleanup-v1`，2026-10-12。
- 变更文档：`docs/development-environment.md`、本模块 CHANGELOG；代码、schema、API、数据库和 Docker 均未修改。
- 事实校正：环境手册删除“旧生成产物补丁仍在运行”和“图标异常先检查监听器”的失效指引；当前处理以源码、依赖、HBuilderX 编译日志和实际生成产物为准。
- 验证与边界：已核对两端旧补丁脚本在工作区被删除，端侧 `package.json` 无旧补丁命令；本次未执行 HBuilderX GUI 或真机验收。
- 回滚：恢复手册旧段落即可，不影响业务数据或构建产物。

## 2026-10-12 · project-relative-media-script-paths

- 版本/日期：`2026.10.12-project-relative-media-script-paths-v1`，2026-10-12。
- 代码：`scripts/21rv/batch_media.py` 不再写死旧机器的 manifest、素材源目录和输出目录；默认路径基于当前 Git 仓库根目录，外部素材通过命令行参数或 `RV_MEDIA_*` 环境变量注入。
- 验证：Python 源码编译检查通过，精确检索确认该脚本不再包含旧机器盘符或用户目录；未执行真实图片批处理，因为当前仓库未提供对应外部素材 manifest 和源目录。
- 兼容边界：模型默认使用仓库根目录的 `yolo11n-seg.pt`；调用方需要显式提供外部素材路径，避免把用户机器目录写入项目配置。
- 回滚：恢复脚本参数解析即可，不涉及数据库、Docker、业务接口或已有图片资产。

## 2026-10-12 · document-evidence-link-repair

- 版本/日期：`2026.10.12-document-evidence-link-repair-v1`，2026-10-12。
- 变更文档：`docs/后续开发目标与执行计划.md`、本模块 CHANGELOG；代码、schema、API、数据库和镜像均未修改。
- 事实校正：将统一验收规划中的 PC 现场证据链接从已删除的 `FulfillmentTasksPage.vue` 修正为当前由订单详情承载现场履约的 `OrderDetailPage.vue`；同时保留现场数据组装、托管核验和后端履约证据路径。
- 验证与边界：已核对 `admin-console/src/router/routes.ts` 中 `orders/:orderIdOrOrderNo` 的真实组件映射，并完成 Markdown 相对链接复核；本条不代表统一验收单、A4 打印或签字归档能力已经交付。
- 回滚：恢复计划文档中的原链接即可，不涉及运行时或数据库回滚。

## 2026-10-12 · index-status-live-guidance

- 版本/日期：`2026.10.12-index-status-live-guidance-v1`，2026-10-12。
- 变更文档：`docs/文档索引.md`、`docs/项目治理基线与清理计划.md`、本模块 CHANGELOG；代码、schema、API、数据库和镜像均未修改。
- 事实校正：索引服务正在随工作区持续刷新，入口文档不再把某次结构块/文件计数写成恒久“当前值”；保留 `main/ready` 与健康检查的已验证结论，并要求实际操作时从当前 Git 工作副本实时读取 `index_status` 和 `index_health_check`。
- 验证与边界：文档更新后再次刷新并复核结构索引；本条只改变索引操作指引，不代表业务清理已完成。
- 回滚：恢复上述文档描述即可，不涉及运行时或数据回滚。

## 2026-10-12 · empty-docker-volume-reclamation

- 版本/日期：`2026.10.12-empty-docker-volume-reclamation-v1`，2026-10-12。
- Docker：只读核对 Compose、容器挂载和卷内容后，删除已确认为空且未挂载的历史卷 `daodaorv_daodao-postgres-data`；保留运行卷 `daodaorvremote-latest_daodao-postgres-data`、运行镜像 `daodaorvremote-latest-backend:latest`、数据库镜像 `postgres:16-alpine` 和构建基础镜像 `daodao-backend-base:24-alpine`。
- 数据库边界（迁移前快照）：未删除 `daodao_dev`、`daodao_test`，未修改 `_prisma_migrations`，未删除或重建数据库；当时开发库为 187 条迁移、测试库为 188 条迁移。地址 migration 随后已安全部署到开发库，当前两个库均为 188 条；历史记录未被改写。
- 验证：回收前临时容器只读检查历史卷为空约 4 KB；回收后卷查询确认不存在，两个 Compose 容器仍运行；未执行 `docker system prune` 或宽范围镜像清理。
- 回滚：空历史卷不含数据，无法恢复其卷内容；如未来需要同名 Compose 卷，Compose 可重新创建空卷，但不得将其误认作原数据库备份。

## 2026-10-12 · pc-orphan-api-helper-cleanup

- 版本/日期：`2026.10.12-pc-orphan-api-helper-cleanup-v1`，2026-10-12。
- 代码/API：删除 PC 管理端三个无仓库调用方的客户端封装：订单 `fetchOrderStatuses`、本人分润结算批次 `getMyCommissionSettlementBatch`、接待会话上下文 `fetchAdminConversationContext`；保留仍被使用的订单状态类型、分润批次列表和会话详情/写操作。
- 验证：删除前以 `codebase-index` 调用关系、精确引用和后端路由核对；PC 类型检查通过，PC 全量测试 105 个文件、714 项通过；本批不删除后端接口、权限、数据库或文档契约。
- 兼容边界：仓库外 PC 客户端调用不在当前源码证据范围；若未来需要详情，应从现行 API 契约重新接入。
- 回滚：从 Git 历史恢复对应客户端 helper 与上下文类型即可。

## 2026-10-12 · cleanup-baseline-and-volume-candidate-reconciliation

- 版本/日期：`2026.10.12-cleanup-baseline-and-volume-candidate-reconciliation-v1`，2026-10-12。
- 变更文档：`README.md`、`docs/文档索引.md`、`docs/项目治理基线与清理计划.md`、`docs/项目分域盘点-2026-10-11.md`、历史媒体计划/验收记录、外部材料引用和历史评估报告；代码、schema、API、数据库、镜像和卷均未因本条文档修正而删除。
- 事实校正：将旧全绿结论、旧 `daodao_test` 回收状态和固定外部盘符改为历史/不可复核表述；记录地址簿真实后端闭环、HBuilderX 补丁链清除、最新 structural index 数字，以及未挂载 Docker 历史空卷的只读候选边界。
- 验证：当前 `index_status` 为 `ready`，解析 2,368/2,368，当前分支 25,982、全分支 28,626；`index_health_check` 无陈旧条目；Compose/容器/卷引用为只读检查。未执行 `docker volume rm`、`docker rmi`、数据库删除或历史 migration 修改。
- 兼容边界：`daodo_dev` 仍是开发库，`daodao_test` 仍是隔离测试库；未挂载卷只有在恢复/回滚依赖、备份和用户确认闭合后才可回收。外部业务材料未随当前工作副本提供，当前不可复核。
- 回滚：仅恢复上述文档修改即可；不涉及运行时或数据库回滚。

## 2026-10-12 · admin-write-permission-boundary

- 版本/日期：`2026.10.12-admin-write-permission-boundary-v1`，2026-10-12。
- 代码/API：中央后台动作解析不再把售后异常/决议/费用/供应商结算素材写入路由落入 `orders.aftersale.view`；供应商应付及结算批次的 POST/PATCH/PUT/DELETE 写入改用 `finance.supplier_settlements.manage`，GET 继续使用 `finance.view`。新增该动作码并纳入 `finance_admin` 默认权限；保留处理器内的后台身份和平台范围校验。
- 验证：新增 `backend/tests/admin-action-permission-routing.test.ts`；按 TDD 先在隔离 `daodao_test` 上验证 3 项失败，再完成最小修复后 3 项通过。索引 CLI 刷新完成，当前 `main` 结构索引为 ready；完整后端回归和门店数据范围验收仍待本批后续执行。
- 兼容边界：已有数据库存储角色权限不会自动合并新动作码，后续需核对存储角色记录及管理端权限展示；本批未修改数据库权限记录、生产账号、文件资产或业务数据。
- 回滚：恢复 `admin-action-permissions.ts`、`system-role-service.ts` 和对应测试即可；不回滚或重放历史 migration，不删除数据库或镜像。

## 2026-10-12 · pc-legacy-type-aggregate-removal

- 版本/日期：`2026.10.12-pc-legacy-type-aggregate-removal-v1`，2026-10-12。
- 代码/API：删除 PC 管理端未被源码、测试和脚本导入的旧聚合类型文件 `admin-console/src/api/types.ts`（约 5,340 行）；当前调用全部使用 `admin-console/src/api/types/<domain>.ts` 的分域类型。不更改运行时 API、页面或后端路由。
- 验证：全仓目标路径引用检索无代码导入；PC 类型检查通过，PC 全量测试 105 个文件、714 项通过；根 lint 检查 823 文件，阻断项与警告均为 0。索引刷新后当前分支 `main` 为 `ready`，健康检查无陈旧条目。
- 兼容边界：仓库外若有直接导入旧文件的消费者不在当前源码证据范围；需以真实调用方和当前分域契约重新接入，不恢复重复聚合类型。
- 回滚：可从 Git 历史恢复旧文件；无数据库或镜像操作。

## 2026-10-12 · mobile-client-orphan-order-store-helpers

- 版本/日期：`2026.10.12-mobile-client-orphan-order-store-helpers-v1`，2026-10-12。
- 代码/API：从移动管理端 `utils/api.js` 删除无当前页面调用的城市、门店、用户订单列表/状态/详情/取消 6 个包装函数；同步删除仅为这些包装函数服务的 5 个参数构造器及其单测断言。仍在用的登录、现场工作台/任务、商城现场接口与状态标签保留。
- 后端/数据库边界：对应 `/v1/stores/*`、`/v1/orders/*` 路由仍由小程序及后端契约使用，未删除后端路由、权限或订单数据。
- 验证：清理前后移动端精确符号引用核对无残留；完整移动端测试 197 项通过（含工具链与 real-api smoke），根 lint 检查 823 文件，阻断项与警告均为 0；移动端 scaffold typecheck 通过。索引刷新后当前分支 `main` 为 `ready`，健康检查无陈旧条目。
- 风险/回滚：仓库外移动端调用未能由仓库源码证明；如有实际新页面需求，应按当前接口契约重新接入，或从 Git 历史恢复包装函数与测试，不影响后端数据。

## 2026-10-12 · migration-checksum-audit

- 版本/日期：`2026.10.12-migration-checksum-audit-v1`，2026-10-12。
- 变更文档：`docs/项目治理基线与清理计划.md`、本模块 CHANGELOG；代码/schema/API、数据库记录和镜像均未修改。
- 事实与验证（迁移前快照）：只读读取 `daodao_dev._prisma_migrations` 的 187 条已完成记录，并与当时仓库 migration 文件的 SHA-256 逐项比较，发现 12 条校验值不一致；其余 175 条一致。地址 migration 后当前两个本地库均为 188 条，历史 12 条差异仍按治理基线第 10 节保留；第 11 节记录的跨端风险按后续 CHANGELOG 更新。
- 风险与兼容：不能以迁移状态显示“已是最新”替代历史一致性核对；当前不重放迁移、不修改迁移表、不删已应用文件。测试库和生产环境不由本条复核结论替代。
- 回滚：仅需恢复本次文档记录；没有数据库或运行时变更。

## 2026-10-12 · current-guidance-reconciliation

- 版本/日期：`2026.10.12-current-guidance-reconciliation-v1`，2026-10-12。
- 变更文档：`docs/文档索引.md`、`docs/Codex项目协作手册.md`、`CLAUDE.md`、本模块 CHANGELOG；代码、schema 和 API 无变更。
- 调整：把商城旧验收报告与待评审方案移入明确的历史/待评审层级，避免列在当前“口径规则”下；协作手册以 `codebase-index` 作为修改前定位和修改后刷新的必经索引，GitNexus 为可选补充；同步将 `CLAUDE.md` 的全量测试命令改为隔离数据库闸门，避免与 `AGENTS.md` 冲突。
- 验证与边界：核对当前索引服务状态、AGENTS.md 规则及目标文档章节；文档调整不代表旧方案已经通过评审，也不执行数据库或发布操作。
- 回滚：可恢复目标文档原段落；恢复前须避免把旧计划当作当前实现事实源。

## 2026-10-12 · test-database-policy-reconciliation

- 版本/日期：`2026.10.12-test-database-policy-reconciliation-v1`，2026-10-12。
- 变更文档：`docs/后续开发目标与执行计划.md`、本模块 CHANGELOG；代码、schema、API、数据库和镜像均未修改。
- 事实校正：唯一开发计划原写“本地只保留开发库并删除测试库”，与当前 `daodao_test` 仍用于隔离测试的运行事实和环境说明冲突。现明确开发库禁止 seed/reset/可写测试，业务迁移需要备份与兼容检查；测试库先确认 HTTP 后端同库连接，不因名称或空闲直接删除。
- 验证与边界：核对当前入口文档、环境说明和测试脚本；本条只修正文档政策，未运行可写测试或修改数据库。临时测试库的回收仍需单独核对连接、依赖和备份。
- 回滚：可从 Git 历史恢复原段落，但原“只保留开发库”政策与当前拓扑不符，不建议恢复。

## 2026-10-12 · guidance-paths-relative-to-repository

- 版本/日期：`2026.10.12-guidance-paths-relative-to-repository-v1`，2026-10-12。
- 变更文档：`AGENTS.md`、`CLAUDE.md`、`docs/Codex项目协作手册.md`、`docs/development-environment.md`、本模块 CHANGELOG；代码、schema、API 无变更。
- 文档/治理：将项目级 `CLAUDE.md` 的必读文档路径和总闸门命令改为基于当前 Git 仓库根目录定位，避免绑定本机固定盘符；与 `AGENTS.md`、`docs/Codex项目协作手册.md`、`docs/development-environment.md` 的相对路径口径保持一致。
- 操作边界：明确 `git rev-parse --show-toplevel` 只能从当前工作副本内执行；仓库外须先定位当前工作副本并在其中启动终端，不把历史盘符当作操作目标。
- 验证：对上述入口文档及仓库 Markdown 操作引导执行固定盘符/固定 `cd` 检索；当前活动引导文件无命中。在当前仓库根目录和 `docs/` 子目录分别验证 Git 根目录定位，并确认 8 份必读文档均存在；目标文档 `git diff --check` 通过。历史评估输出和版本化 `.zread` 快照不作为操作目标，未改写其历史记录。
- 兼容边界：仅修改 AI/开发环境引导文档，不改变业务代码、API、数据库、Docker 镜像或本机工具配置。
- 回滚：恢复本条涉及的文档表述即可；不涉及数据库数据或运行时回滚。

## 2026-10-11 · orphan-api-helper-cleanup

- 主责 Agent：Codex 负责移动管理端与小程序端孤儿 API 清除；后端/数据库/Docker 结论沿用 Linnaeus 的前序只读审查。移动端跨端 Agent Maxwell 已启动同范围复核，但在索引服务占用期间未形成最终报告，未采纳其未收敛结论。
- 代码/API：删除 `mobile-admin/utils/api.js` 中没有页面调用方、且后端未注册对应 `/ops/v1/static-parking` 的 4 个旧静态停车 helper；删除 `miniprogram/api/campsite.ts` 中没有调用方、后端未注册对应路由的营地价格试算/营位可用性、评价列表、附近营地和热门营地 helper；同步删除只服务于评价列表的 normalizer、测试断言及专用类型。
- 保留范围：当前有效的 `/ops/v1/hosting/static-parking` 页面与私有媒体链路、管理端静态停车申请/续期/退款接口、营地列表/详情/预约/支付/取消/评价接口均未删除。
- 验证：删除前以 `codebase-index` 调用关系和精确检索核对调用方/注册路由；移动管理端完整测试 197 项、PC 管理端 105 个文件/714 项测试、小程序 UI/单元测试 133 项、根 lint 和 typecheck 均通过；索引刷新后状态为 `ready`，健康检查无陈旧条目。
- 兼容边界：本批只清除仓库内无调用方的内部 helper 和类型，不删除后端数据、数据库 migration、真实运行路由或外部兼容入口。
- 回滚：恢复本批文件中的 helper 与类型定义即可；若发现外部未纳入仓库的调用方，应先补充真实调用证据和新契约，不恢复失效路径。

## 2026-10-11 · repository-relative-path-guidance

- 主责 Agent：本批为文档路径规范调整，无需新增业务专业 Agent；跨端契约审查 Agent Hypatia 曾并行执行只读 API 核对，但未形成可采纳的最终报告，Codex 未将其未收敛候选结论写入本批范围。
- 变更文档：`docs/contract-sync.md`、`docs/四端用户培训FAQ.md`、`docs/测试数据初始化与验收清单.md`、`docs/项目现状总览.md`、`docs/development-environment.md`、`docs/GitNexus代码图谱使用指南.md`、`docs/21rv品牌车型数据对接方案.md`。
- 操作引导：仓库命令统一使用 `git rev-parse --show-toplevel` 定位根目录；GitNexus、HBuilderX、微信开发者工具和 Docker 的机器路径改为环境变量或本机配置，不再把固定盘符写入项目操作基线。
- 内容校正：测试数据清单改为准确反映 `daodao_dev` 与 `daodao_test` 的隔离职责；现状总览不再把某个工作副本路径当作仓库事实。
- 验证：目标文档通过 `git diff --check`；针对项目固定盘符、旧仓库路径和固定 `cd` 命令的检索无命中，仓库操作均通过当前 Git 根目录或环境变量定位。
- 兼容边界：仅调整文档引导和事实表述，不修改代码、接口、数据库、镜像、环境变量值或外部工具安装位置；未执行数据库清理或发布。
- 回滚：恢复本条涉及的文档即可；不影响运行时文件和已应用数据库迁移。

## 2026-10-11 · mobile-contract-orphan-cleanup

- 主责 Agent：后端/数据库/Docker 审查 Agent Linnaeus；跨端契约审查 Agent Hypatia 已并行核对中；Codex 负责整合和验收。
- 代码/API：删除移动管理端未被页面调用的 `deleteOrder`/`buildOrderDeletePath` helper；保留后端两个有安全契约覆盖的订单删除 410 拒绝接口。小程序 `TransferProofRecord` 从旧 `imageUrls` 改为后端实际返回的 `assetIds`，并补订单详情契约断言。
- 数据库/Docker：审查确认两条近期清除 migration 在 `daodao_dev`、`daodao_test` 均已完成，必须保留历史 migration；运行镜像、基础镜像职责不变。
- 验证：移动管理端完整测试 197 项通过；根 lint、根 typecheck 通过；小程序写入型契约未对连接 `daodao_dev` 的 3001 服务运行，待隔离后端验证。
- 兼容边界：仅移除未使用客户端 helper 和过时端侧类型；不删除订单拒删接口、数据库迁移或其他领域的 `imageUrls` 字段。
- 回滚：恢复移动端 helper 与旧类型即可；若发现外部移动端调用方，先补调用证据和新契约，不恢复无页面调用的内部 helper。

## 2026-10-11 · miniprogram-api-history-cleanup

- 版本：`2026.10.11-miniprogram-api-history-cleanup-v1`。
- 变更文档：`miniprogram/docs/小程序端API.md`、`README.md`、`AGENTS.md`、`docs/Codex项目协作手册.md`、`docs/development-environment.md`、`docs/项目现状总览.md`、`docs/项目治理基线与清理计划.md`、`docs/项目分域盘点-2026-10-11.md`。
- 代码/schema/API：无业务代码、数据库结构或运行接口变更。删除端侧 API 文档中明确标注为早期 Mock/待开发的乱码历史快照约 5,046 行，保留其前部现行说明和后续业务补充；修正旧 Banner/公告路由仍保留兼容的矛盾句。盘点文档将未注册旧路由和标准租赁联系人/日期参数标为已完成清除。当前操作文档改为从仓库根目录定位，不再固定盘符和父目录。
- 验证：历史块起止标记唯一，删除前后文档由约 5,842 行降至约 798 行；当前旅游补充章节仍在。文档引用仍指向同一路径。Docker Compose 显示当前 backend 与 PostgreSQL 正在运行；PostgreSQL 只读查询列出 `daodao_dev`、`daodao_test`、`postgres`，据此修正入口文档“测试库已删除”的错误说法。根级 `.env` 未配置 `TEST_DATABASE_URL`，3001 后端实际连接 `daodao_dev`；小程序契约套件包含 HTTP 写入，本批未对该服务运行可写测试。PowerShell 根目录和子目录定位命令已在当前仓库执行验证，操作文档中无固定盘符路径。
- 兼容边界：此批仅改文档，不改客户端或服务端运行行为；当前小程序契约入口仍需隔离后端与 `_test` 库一致后才能安全运行。微信开发者工具和真机不在本批验证范围。
- 回滚：可从 Git 历史恢复删除的原始快照；恢复前应明确标记其非当前契约，避免旧 Mock 信息重新进入开发依据。

## 2026-10-11 · governance-scope-confirmed

- 文档/治理：确认本轮清除以当前工作区的 `.codebase-index/index/structural` 为依据；入口、契约、完整规划、法律/合同材料和模块结果记录保留，重复历史段落与已失效接口说明分段收口。
- 索引验证：`index_status=ready`，当前分支 `main`，当前分支结构化块 26,260，全分支结构化块 28,551；`index_health_check` 报告无陈旧条目。
- 删除边界：不删除已应用 migration、开发库、测试库、其他项目资源或仍有业务/审计价值的计划与报告；运行镜像和基础镜像按职责区分。
- 验证边界：本条仅确认治理范围并更新结果文档，未执行生产发布、真机/HBuilderX 验收或其他项目资源删除。

## 2026-10-11 · retired-route-removal

- 代码/API：删除众筹 self-use 的 `GET /api/v1/crowdfunding/self-use/available-dates`、`POST /api/v1/crowdfunding/self-use/book`，以及用户端和 PC 管理端旧订单状态直改入口 `PUT /api/v1/orders/:orderNo/status`；这些入口此前只返回 410，当前不再注册。
- 文档/测试：删除对应 410 契约测试、端侧 API 文档和旧兼容说明，保留通过订单决策、支付和履约节点推进状态的当前契约。
- 验证：众筹与订单后端契约测试 27 项通过；后端类型检查通过；全仓精确检索无运行时代码、端侧封装或测试残留；codebase-index 刷新后状态为 `ready`。
- 兼容边界：项目尚未正式运营且未发现外部调用方；已有旧客户端调用将不再获得 410 兼容响应，需使用当前订单和履约流程。
- 回滚：如发现未识别调用方，应恢复本批路由与对应契约文档，或按真实调用方重新设计新接口；不回滚已应用数据库 migration。

## 2026-10-07 开发库真实凭据配置落位

- 版本：`2026.10.07-third-party-credentials-dev-v1`。
- 主责 Agent：Payments & Billing Engineer，审查支付字段与密钥边界；Database Reliability Engineer，核对 `daodao_dev` 持久化、测试覆盖保护和复核方式；Codex 负责 PC 管理端 API 写入、文件落位与最终验收。
- 配置/API：使用受保护的 PC 管理端系统配置接口写入 `daodao_dev` 的地图、微信、支付宝、OSS 和短信基础配置；微信/支付宝/OSS 敏感值按页面脱敏规则保存。支付宝回调地址已按支付与退款端点分别校正。
- 密钥边界：`pub_key.pem` 已复制到被 Git 忽略的 `backend/storage/payment-keys/wechat-public.pem`，并在本地后端环境配置公钥路径与候选公钥 ID；没有把 PEM 内容写入源码或 `SystemConfig`。微信 API V3 Key、微信商户私钥、支付宝平台验签公钥和商家 PID 仍缺失或待核对，支付开关保持关闭。
- 验证：页面保存成功并刷新读取；Prisma 核对 `current_database()=daodao_dev`，SystemConfig 已有 map/wechat/alipay/oss/notification 五类记录，更新时间与字段存在性复核通过；Docker PostgreSQL 健康且迁移无待执行。未执行真实支付、短信发送、OSS 上传或外部发布。
- 兼容边界：数据库结构和四端 API 契约未改动；正常迁移、后端重启和受保护的开发库持久卷不会覆盖 SystemConfig，人工 reset/drop 或删除 volume 不在保证范围内。支付 readiness 仍应保持 blocked。
- 回滚：在 PC 系统配置页恢复或清空本批字段，删除本地受保护公钥文件并移除对应本地环境变量；上线前轮换本次真实凭据。
## 2026-10-06 专业 Agent 调用规则正式落位

- 版本：`2026.10.06-professional-agent-routing-v1`。
- 文档：更新根 `AGENTS.md`、`docs/Codex项目协作手册.md`，明确每个需求的专业 Agent 选择、主责与协作 Agent、并行条件、文件归属、冲突处理、调用证据和能力缺口报告规则。
- 代码/schema/API：无变更；本批只调整项目协作规范。
- 验证：完成文档 diff、规则关键词和目标文件一致性检查；未运行与业务代码无关的全量 lint、typecheck 或测试。
- 兼容边界：实际 Agent 名称和能力仍以当前 Agency Agents 安装清单为准；本批不宣称已自动调用任何未核验的 Agent，也不改变 Codex 的最终整合和独立验收责任。
- 回滚：回退本批三个文档中的对应条款即可，不涉及业务数据、API、数据库或部署配置。

## 2026-10-06 本地真实第三方凭据落位

- 版本：`2026.10.06-third-party-credentials-local-v1`。
- 配置页面：通过受保护的 PC 管理端系统配置保存腾讯地图 WebService/JavaScript Key、微信小程序 AppID/AppSecret、微信商户号/证书序列号与支付/退款回调、支付宝 RSA2 AppID/私钥/公钥与支付/退款回调。
- 安全边界：微信 API V3 Key 未写入，因为凭据文件提供的 `PUB_KEY_ID_...` 是公钥/证书标识而非 32 字节 API V3 密钥；微信、支付宝开关保持关闭。支付私钥运行时仍需服务器受保护密钥文件与环境变量，不能以数据库字段代替。
- 通知/O​​SS：短信回调地址缺失，未虚填；OSS 配置待后端服务恢复后在同一页面保存并执行连接测试。未执行真实支付、短信发送、OSS 上传或外部发布。
- 验证：浏览器页面两次显示“系统配置已保存”；数据库核对确认地图、微信和支付宝记录更新时间及敏感字段已落库并脱敏展示。后续本地服务因 Docker 数据库连接权限/容器不可用而停止，OSS 尚未完成落库验证。
- 兼容边界：不改变 schema、API 或支付开关；回调 URL 必须在公网 HTTPS 且路径与后端契约完全一致。
- 回滚：在 PC 系统配置页恢复原值或清空本批字段；上线前轮换本次真实凭据并清理本地数据库记录。
## 2026-10-06 本地真实第三方凭据落位

- 版本：`2026.10.06-third-party-credentials-local-v1`。
- 配置页面：通过受保护的 PC 管理端系统配置保存腾讯地图 WebService/JavaScript Key、微信小程序 AppID/AppSecret、微信商户号/证书序列号与支付/退款回调、支付宝 RSA2 AppID/私钥/公钥与支付/退款回调。
- 安全边界：微信 API V3 Key 未写入，因为凭据文件提供的 `PUB_KEY_ID_...` 是公钥/证书标识而非 32 字节 API V3 密钥；微信、支付宝开关保持关闭。支付私钥运行时仍需服务器受保护密钥文件与环境变量，不能以数据库字段代替。
- 通知/O​​SS：短信回调地址缺失，未虚填；OSS 配置待后端服务恢复后在同一页面保存并执行连接测试。未执行真实支付、短信发送、OSS 上传或外部发布。
- 验证：浏览器页面两次显示“系统配置已保存”；数据库核对确认地图、微信和支付宝记录更新时间及敏感字段已落库并脱敏展示。后续本地服务因 Docker 数据库连接权限/容器不可用而停止，OSS 尚未完成落库验证。
- 兼容边界：不改变 schema、API 或支付开关；回调 URL 必须在公网 HTTPS 且路径与后端契约完全一致。
- 回滚：在 PC 系统配置页恢复原值或清空本批字段；上线前轮换本次真实凭据并清理本地数据库记录。
# 系统管理模块变更记录

## 2026-10-07 腾讯地图 WebService 签名配置

- 版本：`2026.10.07-tencent-map-signature-v1`。
- 主责 Agent：Backend Architect，确认签名字段、算法和后端边界；Codex 负责后端、PC 配置页、测试和验收整合。
- 代码/API：地图系统配置新增 `tencentSignatureEnabled` 与敏感字段 `tencentWebServiceSk`；腾讯 WebService 地址解析和逆地理编码在开启后端签名时附加按字典序原始参数计算的小写 MD5 `sig`。浏览器 JavaScript API GL 使用独立的 `javascriptApiKey`，按腾讯控制台域名白名单校验，当前官方 GL 加载器不支持 `sig`/SK。
- 安全边界：SK 只在后端运行时使用，系统配置接口按敏感字段脱敏；不开启签名时保持原有请求行为；开启但缺失 SK 返回明确 503 配置错误。
- 验证：签名 helper 与 location contract 定向测试覆盖参数排序、逆地理编码和地址解析签名；需完成实现后的定向测试及 PC 页面保存/刷新验收。
- 兼容边界：不新增数据库迁移，现有 `SystemConfig` JSON 记录可直接增量保存；JavaScript API Key 与 WebService Key 保持独立，不能互换；历史高德安全密钥保持原语义。
- 回滚：关闭签名开关并清空 SK 即可恢复无签名请求；代码回退不涉及业务数据删除。

## 2026-10-06 微信基础库统一与运行时补丁停用

- 版本：`2026.10.06-wechat-runtime-isolation-v1`。
- 配置：小程序 `mp-weixin` 基础库统一为 `3.17.2`，隔离构建检查同步更新。
- 工具链：停用并清除小程序和移动管理端生成产物补丁、watcher 及对应单元测试；`mp-weixin` 目录仍是可再生产物，不参与业务源码事实判断。
- 验证：HBuilderX 5.26 隔离构建通过，生成产物 `project.config.json` 的 `libVersion` 为 `3.17.2`；静态检查确认 package scripts 和开发者工具启动脚本不再调用补丁。
- 兼容边界：本批不修改业务 API、数据库或认证逻辑；未宣称已完成真实鼠标触摸和真机验收。
- 回滚：恢复 package scripts、开发者工具启动入口和补丁调用即可；基础库版本需单独恢复为上一版本并重新编译。

## 2026-10-05 微信小程序登录配置契约修正

- 版本：`2026.10.05-wechat-login-settings-v1`。
- 代码/API：微信小程序 AppSecret 纳入 PC 系统配置微信分类并按敏感字段处理；后端微信基础登录读取 `wx.login` 的 code 并调用 `code2Session`，手机号动态令牌改由鉴权后的独立 `/api/v1/auth/wechat-phone` 接口消费。
- 小程序：微信一键登录不再绑定 `getPhoneNumber`，手机号授权不再与基础登录 code 混用。
- 验证：后端 typecheck、PC typecheck、平台登录契约测试通过；官方文档核对链接为 wx.login、小程序登录流程、手机号快速验证组件。
- 兼容边界：旧客户端携带 `phoneCode` 的微信登录请求不再作为一键登录契约；手机号需走独立绑定流程。微信官方接口访问仍依赖本机网络和有效开发者工具 code。
- 回滚：回退本批前端、后端和配置契约改动；不执行数据库迁移或删除业务数据。

## 2026-10-05 第三方配置参数落位

- 版本：`2026.10.05-third-party-settings-placement-v1`。
- 配置页面：已在受保护的 PC 管理端系统配置中保存腾讯地图 WebService Key、PC JavaScript API Key；复核并保存微信支付基础参数、支付/退款回调地址；复核并保存支付宝 RSA2 应用参数、支付/退款回调地址；复核并保存 OSS 地域、Endpoint、Bucket、媒体访问基址及密钥配置。
- 凭据边界：微信 AppSecret、微信 APIv3 密钥、微信商户私钥、支付宝应用私钥/公钥、阿里云短信 AccessKey、君子签 appSecret 等服务器密钥不写入仓库源码、示例文件或前端构建产物；其中微信/支付私钥仍按 `backend/.env` 与服务器密钥文件约定维护，君子签继续由服务器环境配置管理。
- 验证：浏览器页面返回“系统配置已保存”，并核对各页更新时间；未执行真实支付、短信、OSS 上传、君子签签署或生产发布。
- 兼容边界：未改变 API、数据库 schema、权限或渠道开关；当前支付宝/微信运行状态和外部联调资格仍以后台开关、服务器密钥文件、平台绑定、公网 HTTPS 回调及 readiness 检查为准。
- 回滚：在系统配置页恢复原值或清空本批字段即可；不删除业务数据、不回滚数据库迁移。

## 2026-10-04 直接开发流程与本地刷新入口

- 版本：`2026.10.04-direct-codex-development-v1`。
- 文档：移除已停用的外部协作流程文档和引用；更新 `AGENTS.md`、开发环境说明和文档索引。
- 工具：新增 `npm.cmd run dev:refresh`、`npm.cmd run dev:status`，范围为 PC 管理端、后端和本地 PostgreSQL。
- 端边界：小程序端和移动管理端的 H5、微信、支付宝产物继续由 HBuilderX 根据当前源码生成。
- 验证：执行脚本语法检查、状态检查和静态引用检查。
- 回滚：回退本批文档、脚本和根 `package.json` 修改即可，不涉及业务数据迁移。
## 2026-10-03 微信支付产品对接实施方案

- 版本：`2026.10.03-wechat-payment-products-plan-v1`。
- 文档：新增 `docs/superpowers/plans/2026-10-03-wechat-payment-products-implementation-plan.md`，并在文档索引登记。
- 范围：明确 API v3、小程序支付、统一退款、钱包商家转账、通知/对账和延期产品边界；只规划钱包、会员、静态停放，不宣称代码已完成。
- 验证：对照当前支付网关、回调路由、通知 worker、测试文件和微信官方资料整理；代码实现和真实商户联调尚未开始。
- 兼容边界：不改数据库、API 或生产开关；商家转账真实出款需场景、运营账户、限额和实名前置条件确认。
- 回滚：删除本计划索引和本条记录即可，不涉及业务数据。

## 2026-10-03 支付退款回调配置页面补齐

- 版本：`2026.10.03-payment-refund-callback-settings-v1`。
- 代码/API：PC 系统设置的微信、支付宝配置新增退款回调地址字段，前端类型、配置归一化和保存 payload 同步 `refundNotifyUrl`；页面展示对应后端回调路径。
- 验证：新增系统设置归一化测试，覆盖两渠道支付回调与退款回调地址。
- 兼容边界：未填写退款地址时保持为空；后端已有字段和回调路由不变，真实第三方通知仍需发布后配置凭证验证。
- 回滚：回退本批前端页面、类型、测试和文档提交即可，不涉及数据迁移。

## 2026-10-02 质疑登记与决策闭环

- 版本：`2026.10.02-question-decision-chain-v1`。
- 规则：/专家的质疑必须编号并写入对应 GitHub Issue/PR；Codex 原评论逐条答复，需求或范围变化先由用户确认， 回写理解和执行方案后继续。
- 阻断：评论写入失败、质疑未答复或影响性质疑未关闭时，不得继续受影响实现、发布任务或给出 `APPROVED`。
- 文档：更新根 `AGENTS.md`、协作协议和协作手册。
- 兼容边界：只新增协作记录和验收门禁，不修改业务代码、API、数据库、权限或部署配置。
- 回滚：撤回本条协作规则即可，不涉及业务数据或代码回滚。

## 2026-10-02  专家选择规则

- 版本：`2026.10.02--expert-selection-v1`。
- 文档：更新根 `AGENTS.md`、协作协议和协作手册。
- 规则：按实际可用能力选择专家或专家团，明确文件归属、协调责任及调用证据；能力缺口须报告，用户确认范围和Codex独立验收保持有效。
- 代码/schema/API：无变更。
- 验证：文档diff和关键规则检查；索引刷新并复核。
- 边界：未核验当前专家列表及调用接口，未宣称自动调用已配置。
- 回滚：仅撤回本批专家选择条款，保留需求确认与PR验收规则。

## 2026-10-02 安全与可靠性体检整改基线

- 版本：`2026.10.02-security-reliability-audit-baseline`。
- 文档：新增 `docs/superpowers/plans/2026-10-02-security-and-reliability-remediation.md`；更新项目现状与宝塔发布门禁。
- 已确认风险：验证码登录/密码重置认证绕过（生产微信登录已关闭，旧modules/auth未注册）、静态停放续费/退款越权及财务状态伪造、公开上传主动内容风险、运行时依赖高危公告、跨端发布非原子和迁移后回滚兼容风险。
- 验证证据：索引就绪；根 lint、typecheck 通过；后端/移动端/小程序 `npm audit --omit=dev` 已记录漏洞基线；具体代码证据和修复步骤见实施方案。
- 兼容边界：本条只建立整改基线，未声称上述代码问题已修复；认证、静态停放、上传、依赖升级和发布协调仍需独立实现与回归。
- 回滚：文档可单独回退；不得通过回退文档掩盖未修复的安全缺陷。

## 2026-10-02 认证、上传与运行时依赖整改首批

- 版本：`2026.10.02-security-reliability-remediation-v1`。
- 代码/API：验证码注册、验证码登录和密码重置改为服务端哈希、5分钟过期、5次尝试和一次性消费；公开上传拒绝主动内容并校验内容签名；后端升级 `@fastify/static`、`fastify`、`nanoid` 到修复公告范围之外的版本。
- 验证：认证专项7项、静态停放专项1项、上传/凭证隐私专项4项、订单专项20项、特惠套餐专项6项通过；根 lint、typecheck 通过。
- 兼容边界：验证码当前为单实例内存存储，多实例生产需迁移共享存储；Prisma及构建期依赖仍有待升级公告，不能宣称依赖审计清零；真实短信/微信凭证和真机验收未完成。
- 回滚：代码和依赖按提交回滚；数据库新增幂等字段只允许向前兼容，不删除已有支付/退款事实。

## 2026-10-02 后端测试库并发保护

- 版本：2026.10.02-test-database-lock-v1。
- 代码：`scripts/run-backend-tests.mjs` 按测试数据库名创建临时锁目录，执行结束或失败时清理；阻止同一测试库的并发 seed/清理/回归。
- 验证：Node语法检查通过；限流账号专项1项通过。
- 兼容边界：锁仅覆盖同一主机文件级并发；CI仍应为每个job使用独立测试数据库，不处理异常断电留下的锁目录自动恢复。
- 回滚：删除锁逻辑即可，测试数据不回滚。

## 2026-10-02 429退避响应统一

- 版本：2026.10.02-error-response-v2。
- 代码/API：统一错误处理器对主动429返回 `Retry-After: 60`，保留 `{code,message,data}` 和 `X-Request-Id`。
- 验证：error-response专项4项通过；backend typecheck通过。
- 兼容边界：固定60秒是当前协议默认值，动态剩余窗口和多实例精确额度仍由限流存储/运维策略决定。
- 回滚：回退错误插件头部设置即可，无数据回滚。

## 2026-10-02 认证后账号限流全量回归

- 版本：2026.10.02-rate-limit-v3-verified。
- 代码/API：rate-limit使用`preHandler`，移除测试环境绕过；认证后账号优先计数，匿名请求使用IP，回调独立IP桶。
- 验证：JWT隔离专项1项通过；后端隔离全量134文件、647项通过，139.11秒。
- 兼容边界：单进程内存限流、多实例共享存储、代理可信边界和生产告警仍待外部验收。
- 回滚：回退钩子与键策略配置，不涉及数据库。

## 2026-10-02 认证后限流与测试绕过移除

- 版本：2026.10.02-rate-limit-v3。
- 代码：app限流钩子改为preHandler，在路由authenticate之后计数；移除按测试环境与Authorization头绕过限流的逻辑。
- 验证：真实JWT请求专项验证同IP不同账号隔离、换IP不重置账号额度、429携带Retry-After及无效JWT401，一项通过；backend typecheck通过。
- 边界：专项使用独立Fastify装配验证插件行为，完整buildApp业务回归需重跑；未证明多实例及真实代理配置。
- 回滚：回退钩子配置；不恢复测试绕过作为生产或验证方案。

## 2026-10-02 移动端与小程序回归证据补充

- 版本：2026.10.02-client-regression-v1。
- 验证：mobile-admin 197项测试、工具链检查和真实API smoke通过；miniprogram测试及四项契约子进程通过；PC 93/651、后端隔离库132/639。
- 边界：仍未完成微信开发者工具、真机、第三方支付/君子签真实验收；根 `npm test` 的默认后端库污染问题仍需单独治理。
- 回滚：无代码/数据回滚。

## 2026-10-02 四端回归证据补充

- 版本：2026.10.02-regression-evidence-v1。
- 验证：PC管理端93文件、651项通过，17.13秒；后端专用隔离库132文件、639项通过，136.32秒。
- 边界：根 `npm test` 未显式指定专用库时，默认派生测试库出现seed/清理环境失败；不得将该失败归因于本批业务代码，也不得宣称根四端命令已全绿。需在最终验收前以独立库串行执行后端，再执行其余三端。
- 回滚：无代码/数据回滚；保留失败日志用于测试环境治理。

## 2026-10-02 限流额度误伤修复与全量回归

- 版本：2026.10.02-rate-limit-v2。
- 代码/API：订单、支付、营地和旅游预约创建限额由10次/分钟调整为60次/分钟；认证、敏感上传、媒体上传和支付回调保持独立额度，未启用全局桶。
- 验证：调整前全量回归出现10项429误伤；调整后后端隔离全量132文件、639项通过，耗时136.32秒；限流矩阵2项通过。
- 兼容边界：当前限流仍是单进程内存策略；代理可信IP、多实例共享存储、真实渠道重试和告警仍待外部验收。
- 回滚：恢复各路由限额即可，无数据库回滚。

## 2026-10-02 订单详情摘要组件拆分第一批

- 版本：2026.10.02-order-summary-component-v1。
- 代码/API：新增 `admin-console/src/modules/orders/components/OrderSummaryPanel.vue`，承载只读订单摘要；父页继续持有权限、数据加载、格式化函数和后续业务操作。
- 验证：admin-console typecheck通过；`order-detail-page-flow.spec.ts` 29项通过；管理端生产构建1927 modules transformed成功。
- 兼容边界：未改变订单详情 API、订单快照、金额单位、归档字段或履约状态；浏览器真实挂载仍待验收。
- 回滚：恢复原摘要模板并删除组件，无数据/API回滚。

## 2026-10-02 车辆新增组件构建修复

- 版本：2026.10.02-vehicle-create-build-fix-v1。
- 代码：修正 `VehicleCreateDrawer.vue` 的 template 包裹、受控抽屉模型和事件类型，确保Vite可编译。
- 验证：admin-console生产构建通过（1925 modules transformed）；主包仍约1048.16kB并保留性能优化待办。
- 兼容边界：未改变表单字段及API；索引服务结构发布异常仍待外部恢复和复核。
- 回滚：回退组件模板修复即可，无数据回滚。

## 2026-10-02 车辆新增表单组件拆分第二批

- 版本：2026.10.02-vehicle-create-component-v1。
- 代码/API：新增 `admin-console/src/modules/vehicles/components/VehicleCreateDrawer.vue`；父页面保留表单状态、查询、上传、门店选择和提交行为，未改变车辆创建 API 或字段契约。
- 验证：admin-console typecheck通过；`admin-vehicles-page-flow.spec.ts` 7项通过；根lint通过（781文件、0阻断项、89存量警告）。真实挂载和后端保存流程尚未由本批证明。
- 兼容边界：表单仍使用原有金额、业务形态、来源、车联网和历史字段；组件不创建第二份状态。
- 回滚：恢复新增车辆抽屉模板并删除组件，无数据库/API回滚。

## 2026-10-02 车辆列表组件拆分第一批

- 版本：2026.10.02-vehicle-list-component-v1。
- 代码/API：新增 `admin-console/src/modules/vehicles/components/VehicleLibraryTable.vue`，从车辆管理页抽出列表呈现与三个操作事件；未改变车辆接口、字段、金额单位、权限或路由。
- 验证：admin-console typecheck通过；`admin-vehicles-page-flow.spec.ts` 7项通过。浏览器挂载和新增/编辑交互尚未由本批覆盖。
- 兼容边界：父页面仍拥有数据加载和操作函数，子组件不创建第二份业务状态；样式中的`.muted`在子组件内显式定义。
- 回滚：恢复页面原车辆表格并删除新组件，无数据库/API回滚。

## 2026-10-02 高风险接口限流第一批

- 版本：2026.10.02-rate-limit-v1。
- 代码/API：`@fastify/rate-limit` 增加账号优先、IP回退的键策略；订单/支付/预约/敏感上传/媒体上传声明独立额度；微信/支付宝回调使用独立IP限额300次/分钟。
- 验证：`rate-limit-route-matrix.test.ts` 2项通过；backend typecheck及CORS/错误响应专项8项通过。
- 兼容边界：当前为单进程内存限流；代理可信IP、多实例共享存储、真实支付渠道重试和运维告警尚未验收。回调额度不是验签或幂等替代品。
- 回滚：回退各路由config及app键策略，不涉及数据库。

## 2026-10-02 业务错误构造清理第三批

- 版本：2026.10.02-error-boundary-v3。
- 代码/API：清理后端 `src` 中剩余直接状态码异常构造，统一使用 `BusinessHttpError`；认证、上传、车辆类型、在线支付、托管、订单、企业预订路径纳入统一响应边界。
- 验证：`rg` 未发现剩余直接 `Object.assign(new Error` 或 `const error = new Error` 状态码构造；错误响应专项4项、backend typecheck、根lint通过。
- 兼容边界：保留既有状态码和业务中文提示；全量后端回归、真实第三方支付和生产日志采集仍未完成。
- 回滚：按文件回退本批统一异常类型接入，无数据库迁移。

## 2026-10-01 业务错误信任边界第二批

- 版本：2026.10.01-error-boundary-v2。
- 代码/API：新增 `backend/src/lib/http-error.ts`，主要路由与服务的业务错误统一使用 `BusinessHttpError`；普通异常的4xx/503消息不再直接返回；错误状态映射保持 `{code,message,data}` 契约。
- 验证：错误响应专项4项通过；backend typecheck通过。剩余直接构造路径及全量后端回归仍未完成。
- 兼容边界：仅显式业务异常可保留原中文提示；配置、第三方和内部异常使用受控提示，不能据此宣称所有业务文案已完成审查。
- 回滚：回退统一错误类型及已迁移构造器；无需数据回滚。

## 2026-10-01 错误追踪与自动日志安全第一批

- 版本：2026.10.01-error-tracing-v1。
- 文档：本CHANGELOG、评估整改执行验证记录。
- 代码/API：既有错误插件增加Zod/Fastify校验400映射、非法状态码保护、429中文消息及所有响应X-Request-Id；CORS暴露该头。自动请求日志仅记录方法和路由模板，错误插件记录受控诊断字段；增加固定敏感键脱敏配置。无schema变动。
- 验证：error-response.test.ts三项通过，覆盖校验、响应追踪、URL/头/body/异常敏感值不泄漏；实际测试脚本使用独立daodao_test库，未使用业务库。
- 边界：任意4xx消息信任边界尚未关闭；其他业务主动日志、深层第三方数据和直接发送错误响应仍需逐域审查。不能称全项目日志已安全。
- 回滚：回退safe-logger、app日志/CORS选项及错误插件批次；响应JSON字段保持既有code/message/data。

## 2026-10-01 评估复核方案 V2.2

- 版本：2026.10.01-assessment-plan-v2.2。
- 变更文档：`outputs/codebase-assessment-20261001/叨叨房车评估复核与整改实施方案.md`，增加当前任务台账、角色分工、剩余排期口径及证据关闭条件。
- 代码/schema/API：本次方案整理无新增修改；记录既有财务/售后路由拆分，未改变其接口契约。
- 验证：核对当前索引、buildApp、错误插件、安全配置、根脚本、CI配置及既有路由审计/测试日志；日志记录后端131文件632项通过、lint777文件0阻断项。未在本次文档整理重新执行整套测试。
- 兼容边界：第二、三节为首轮快照，最新台账与第十一节补充为当前进展；远端门禁、真实部署、浏览器/真机/第三方仍单独验收，完整整改未关闭。
- 回滚：回退本次文档增补；无需数据库或生产操作。

## 2026-09-29 车辆资源菜单拆分

- 版本：2026.09.29-vehicle-resource-navigation
- 代码/API：车辆使用占用日历新增独立 `/vehicle-calendar` 路由和车辆资源菜单；车辆库保留车辆台账与新增车辆入口；城市门店列表增加门店车辆抽屉，复用车辆库查询接口并跳转统一编辑入口。
- 验证：待本批次执行 admin-console typecheck、车辆/门店导航与页面流程测试。
- 兼容边界：未改变车辆、库存日历和门店 API；仅调整管理端菜单、路由和展示归属。
- 回滚：回退导航、路由和两个页面改动即可恢复原入口，不涉及数据库或业务数据回滚。

## 2026-09-28 房车租赁合同批注修订 v1.3.1

- 版本：2026.09.28-rental-contract-template-v1.3.1
- 变更文档：`docs/contracts/叨叨房车租赁合同模板.md`；同步更新 `scripts/contracts/generate-rental-contract.py` 与 `outputs/叨叨房车租赁合同.pdf`。
- 内容变更：删除《借车单》、VIN 及“更高等级”表述；替代车辆限定为同等级；修正违章保证金解冻语句；各主题条款保持整段排版，避免分页截断。
- 代码/schema/API：无代码、schema 或 API 契约变化；订单自动带入字段仍为订单号、姓名、身份证件号码、车牌号、租期，签名由君子签生成。
- 验证：PDF 为 A4 2 页；已渲染两页检查，无截断、重叠或乱码；提交前复核文本不含《借车单》、VIN 和“更高等级”。
- 兼容边界：新发起合同应使用本次重新生成的 PDF；尚未上传君子签或进行真实签署，后台字段映射和企业认证仍需外部验收。
- 回滚：按脚本和模板回退并重新生成 PDF；不涉及数据或线上签署记录。

## 2026-09-28 房车租赁合同模板 v1.2（君子签签署版 PDF 产出）

- 版本：2026.09.28-rental-contract-template-v1.2
- 变更文档：`docs/contracts/叨叨房车租赁合同模板.md` 由 v1.1 升至 v1.2，新增「v1.2 相对 v1.1 的变更」对比表，同步修订文末 D2/D5 决策记录与「遗留事项」表；`docs/文档索引.md` 合同材料条目版本号随之更新。
- 内容变更（合同正文 31 处，无代码/schema/API 改动）：① 费率调整——加油手续费与车辆清洁服务费统一为 150 元、超时费改为 A 型 300 / C 型 150 / B 型 150 元·小时·车、取消政策「提前 24 小时以内」由 90% 改为 100%；② 保证金收缴方式由信用卡预授权整体改为押金/线上支付，全文「预授权」与「两证一卡」字样归零；③ 第 10 条准驾资格由 C2 硬绑定改为陈述小型客车法定边界，修复「上述车长、核载或总质量参数」空指；④ 第 20 条还车状态表与第 9、16、21 条数值对齐；⑤ 第 1 条保留 `{{vehicleVin}}`，以满足后端 `rental-pdf-v1.requiredFields` 六字段要求。
- 代码/schema/API：本批未改动任何端代码。经核查 `backend/src/services/contract-templates.ts` 的 `rental-pdf-v1.requiredFields` 仍恰为 6 个（`orderNo`、`tenantName`、`tenantIdentity`、`vehicleName`、`vehiclePlateNumber`、`vehicleVin`），模板未超范围。
- 产出物：`outputs/叨叨房车租赁合同.pdf`（A4 共 14 页，宋体/黑体嵌入子集，文字可选中可提取）。
- 验证：以同一锚点集分别驱动「md 回写」与「PDF 渲染」，31 处锚点全部命中且零失败中止；PDF 文本层复核确认条款 45/45、部分 11/11、四张表齐全、六字段占位符齐全、「预授权」与「两证一卡」出现次数为 0、第 20 条无 100 元残留、页眉无内部模板编号与 draft 字样；并由回写后的 md 直接重渲，与交付版 PDF 文本比对一致。
- 兼容边界：模板仍未上传君子签、未发起签署、不作为已审模板使用；合同正文变更不等于线上文案变更，《叨叨预订及取还车须知》《房车借车费用清单》与超时费人工核算仍按旧口径，冲突项已记入模板文末「遗留事项」表，需运营侧另行纠正。超时费费率仍无 `SystemConfig` 落点，本批未实施系统化。
- 回滚：合同模板为 git 跟踪文件，回退本文件与 `docs/文档索引.md` 的版本标记即可恢复到 v1.1；PDF 为脚本生成物，按 v1.1 源重新渲染即可，不涉及数据与代码回滚。

## 2026-09-27 OSS 连接配置页

- 版本：2026.09.27-console-governance
- 代码/schema/API：新增系统级 `oss` 配置类别，支持 Endpoint、地域、Bucket、访问密钥、媒体访问基址和对象前缀；敏感密钥读取时脱敏并保留原值；媒体中心可跳转配置页。
- 验证：后端与管理端 typecheck 通过；系统 API、媒体 API 契约测试通过。
- 兼容边界：未配置系统级 OSS 时继续读取现有环境变量并保留本地媒体能力；未执行真实 OSS 凭证连接和生产对象迁移。
- 回滚：回退系统配置类别、媒体连接测试入口和上传配置读取代码；不执行生产数据回滚。

## 2026-09-27 合同中心入口收敛

- 版本：2026.09.27-console-governance
- 代码/schema/API：删除系统设置中的电子合同重复标签及 `/system/contracts`、`/system/contract-templates` 旧跳转路由，合同与协议中心保留唯一管理入口。
- 验证：管理端合同中心路由契约测试覆盖唯一菜单和旧地址不存在；全仓类型检查待本批次最终验证。
- 兼容边界：项目未正式运营，不保留无真实调用依赖的旧前端地址；合同模板、签署记录和服务端合同 API 不变。
- 回滚：恢复本次前端路由、设置页和契约测试改动即可，不执行生产数据回滚。

## 2026-09-27 账号邀请制与审批流删除

- 版本：2026.09.27-console-governance
- 代码/schema/API：删除移动管理端自助注册、账号申请审核和审批流模型；PC 管理端统一通过邀请创建账号；新增迁移 `20260927070000_remove_account_application_approval_flow`。
- 验证：数据库迁移成功；backend/admin-console typecheck 通过；旧注册入口源代码已清理。
- 兼容边界：项目未正式运营，运行时不保留旧申请和审批接口；历史表由一次性迁移删除。
- 回滚：恢复邀请前代码并重新建立旧表仅适用于开发环境，生产数据不执行回滚。

## 2026-09-27 企业用车与系统入口收敛

- 版本：2026.09.27-console-governance
- 代码/API：企业用车后台开始时间和结束时间改为日期时间选择器；测试数据接口继续受开发/测试环境和测试数据库门禁约束。
- 验证：全仓 typecheck 通过。
- 兼容边界：后端仍以 ISO 日期时间校验并拒绝结束时间早于开始时间；地图服务和真实设备验收未覆盖。
- 回滚：恢复企业用车表单控件即可，不涉及数据库回滚。

## V2026.09.27-未运营阶段直接调整规则

- 日期：2026-09-27
- 变更文档：`AGENTS.md`、`docs/Codex项目协作手册.md`。
- 代码/数据库/API：无。本条明确项目尚未正式运营时的修改策略：最新需求替换旧设计且不存在真实线上依赖时，直接删除旧接口、旧代码、旧字段、旧迁移逻辑和旧入口；同步清理四端调用方、契约、测试、seed/fixture、权限和数据库变更，不保留无依据的兼容补丁。只有真实线上数据、外部消费者、第三方回调、正式运营记录或用户明确要求时才保留有期限的兼容层。
- 验证证据：已核对根目录 `AGENTS.md`、`README.md`、`docs/文档索引.md`、`docs/contract-sync.md` 与 `docs/Codex项目协作手册.md` 的现行协作和文档规则；本批次仅修改规范文档，未运行业务代码测试。
- 兼容边界：本规则适用于未正式运营且无已证实外部依赖的改动，不授权发布、删除生产数据或执行其他不可逆外部操作；历史数据如确需保留，使用一次性迁移或明确转换处理。
- 回滚：恢复本条文档及两处规则文件的上一版本即可；不涉及代码、API、数据库或运行数据。

## V2026.09.26-媒体资源中心

- 日期：2026-09-26
- 代码/API：新增 `/admin/v1/media-library/assets` 列表和上传接口，PC 增加“媒体资源中心”菜单和页面；复用 `FileAsset` 与本地/OSS 上传适配。
- 验证：后端、PC 类型检查通过。
- 兼容边界：当前提供资产浏览和上传，业务引用删除保护、OSS 目录同步和全量媒体迁移仍需后续批次完成。
- 回滚：移除媒体路由、页面和菜单即可，已上传资产保留。

## V2026.09.26-媒体引用与 OSS 镜像

- 日期：2026-09-26
- 代码/数据库/API：`FileAsset` 增加 OSS 镜像状态、对象键和引用关系；旅游图片新增、排序、删除会同步引用；被业务引用的媒体禁止删除；已同步 OSS 资产重复同步为幂等返回。
- 验证：后端和 PC typecheck 通过；媒体元数据迁移已应用开发库和测试库；旅游图片接口通过类型检查。
- 兼容边界：未匹配到媒体库的历史 URL 不会强制创建虚假资产；本地待同步文件保留；OSS 凭证、目录浏览和真实上传仍需环境验收。
- 回滚：回滚 `20260926120000_media_asset_metadata` 及引用同步代码，保留本地文件和历史 URL。

## V0.1.2 · 2026-09-26

- 变更文档：`docs/modules/system/CHANGELOG.md`，补充统一费用摘要的展示与数据边界。
- 代码/结构/API：门店新增与编辑页的系统统一费用摘要将 `per_order` 等计费单位、`fixed`/`distance` 方式显示为中文；按计费方式展示对应金额，仅汇总启用的费用项。系统配置页遇到未知历史单位或计费方式时显示中文待核对标签并保留原值。`SystemConfig.value` 中的 `store_fee` JSON 键和内部枚举、旧门店级 JSON 字段、现有 API 均未改动，无数据库迁移。
- 验证证据：`admin-console/tests/store-list-page-flow.spec.ts` 覆盖固定金额、距离计费、停用费用、总开关和未知历史值；本地 Docker 数据库可连接，但当前无门店及 `store_fee` 记录，不能代表截图所在环境的数据；全仓检查及发布结果以本次执行记录为准。
- 兼容边界：历史未知英文单位显示为“其他单位”，未知计费方式提示到系统门店费用核对，原始存储值仍保留；本次仅修复后台摘要，不改变订单实际计费。
- 回滚说明：回滚前端与本条文档提交即可恢复旧展示，无数据回滚。

## V0.1.1 · 2026-09-26

- 变更文档：无新增业务文档；记录管理端会话失效修复。
- 代码/API：管理端公共请求层在 401 且无法刷新时清理旧会话、提示中文登录失效信息并跳转登录页；不改变后端鉴权和地图接口契约。
- 验证证据：新增 401 无 refresh token 回归测试；发布前执行仓库 lint、typecheck、全量测试及生产工作流验证。
- 兼容边界：有效 refresh token 仍按原有轮换流程自动刷新；用户端小程序、地图服务和后端权限逻辑未修改。
- 回滚说明：回滚本版本前端提交即可恢复旧请求层；不涉及数据库迁移。
## 2026-09-28 房车租赁合同模板 v1.3 短版电子签

- 变更文档：`docs/contracts/叨叨房车租赁合同模板.md`、`docs/文档索引.md`。
- 内容变更：租赁合同由 14 页长版压缩为 2 页短版，合并重复条款；保留押金、事故车损、违章、费用、取消、违约、信息处理和争议解决等核心权益。
- 代码/schema/API：`rental-pdf-v1` 字段改为 `orderNo`、`tenantName`、`tenantIdentity`、`vehiclePlateNumber`、`rentalPeriod`；后端从租赁订单的取车/还车时间自动生成并冻结 `rentalPeriod`，签名由君子签签署方生成。
- 验证：合同模板专项测试、TypeScript 类型检查及 PDF 文本/页数/渲染检查。
- 兼容边界：未改变合同记录、签署状态或归档模型；已存在的旧版本合同继续按原模板归档，新发起须使用新发布版本。
- 回滚：回退模板 PDF、源文档和 `contract-templates.ts`/合同创建路由即可恢复 v1.2 字段契约，不涉及数据库迁移。

## V1.1 · 2026-09-28 · 隐私政策更新

- 变更文档：`docs/叨叨房车隐私政策.md`、`outputs/叨叨房车隐私政策.pdf`、`scripts/contracts/generate-privacy-policy.py`。
- 内容变更：按当前已实现的账号、订单履约、支付、车辆交接、社区、位置权限、第三方共享、保存期限和账号注销范围重编隐私政策，移除未确认主体与待确认占位内容。
- 代码/schema/API：无数据库、接口或业务代码变更；新增脚本用于从政策 Markdown 重新生成 PDF。
- 验证证据：已检查 Markdown 内容并重新生成对应 PDF；本批次未替换生产环境已发布的协议模板，正式对外生效仍需法务审阅和后台发布确认。
- 兼容边界：仅更新法律文本及其可交付 PDF，不改变现有个人信息处理接口、数据库字段或账号注销行为。
- 回滚：恢复上述三项文件的上一版本即可；不涉及数据库或运行数据回滚。

## V2026.09.29 · 本地四端固定端口

- 变更文档：`docs/development-environment.md`。
- 代码/API：PC 管理端 Vite 固定 `5175`；用户 H5 静态服务固定 `5174`；移动管理端 H5 静态服务固定 `5173`；后端继续固定 `3001`。新增 `scripts/serve-h5.mjs` 为已构建 H5 产物提供 SPA 回退静态服务，并补充两个端的 `dev:h5` 命令。
- 验证证据：PC 构建通过；移动管理端和用户 H5 构建通过；四个端口的 HTTP 检查及后端 `/ready` 检查通过；HBuilderX 已重新打开两个 uni-app 工程。
- 兼容边界：端口只影响本地开发入口，不改变公网域名、API 契约或生产部署；H5 开发服务使用最近一次 `build:h5` 产物，源代码热更新仍由 HBuilderX 负责。
- 回滚：恢复三个 Vite 配置、两个 `package.json`、`scripts/start-dev-all.mjs` 和本条文档记录即可。

## V2026.09.29 · 车辆资源页面归属与标题修正

- 变更文档：`docs/modules/system/CHANGELOG.md`。
- 代码/API：车辆库存日历仅在 `/vehicle-calendar` 独立路由渲染；`/vehicles` 仅保留车辆台账、筛选、新增和编辑；移除页面内部重复主标题，并为日历路由配置独立 AppShell 标题；门店车辆继续通过门店模块车辆抽屉查看。
- 验证证据：待执行管理端类型检查、专项测试及浏览器路由核验。
- 兼容边界：不改变车辆查询、保存或库存日历 API，仅调整页面归属和展示条件。
- 回滚：恢复本页面与 AppShell 的前端改动即可，无数据迁移。

## V2026.09.29 · 车辆新增入口统一

- 代码/API：车辆库保留并显式提供“新增车辆”；门店车辆抽屉新增“新增车辆”入口，携带门店 ID 打开同一车辆入库表单；两处均调用统一车辆创建接口，创建记录自动进入车辆库并归属所选门店。
- 验证证据：管理端类型检查及车辆/门店专项测试执行结果见本次交付。
- 兼容边界：门店车辆列表仍是车辆库按门店过滤的投影，不复制车辆主数据；未改变车辆 API 和数据库结构。
- 回滚：回退门店入口、路由查询参数和车辆页自动打开逻辑即可恢复原入口。

## V2026.09.29 · 门店车辆当前页编辑

- 代码/API：门店车辆清单的“编辑”改为当前门店页面内抽屉编辑车辆名称、车牌、VIN和状态；保存复用车辆库统一资料与状态接口，成功后刷新当前门店投影清单。
- 验证证据：admin-console 类型检查通过；门店车辆专项测试 18 项通过。
- 兼容边界：车辆主数据仍以车辆库记录为唯一来源，门店清单不新增独立车辆表或保存逻辑。
- 回滚：恢复门店车辆编辑按钮与抽屉即可，不涉及数据迁移。

## V2026.09.29 · 车辆资料完整编辑与保险/里程字段

- 代码/API：门店车辆编辑抽屉扩展车辆品牌、型号、初始里程、保险在保开关、保险到期日和车联网设备绑定状态；保险到期日仅在“在保”时可填；新增车辆表单同步支持初始里程和同样的保险开关。
- 业务说明：初始里程作为后续订单还车里程对比与保养提醒的基准；车联网绑定状态指 GPS/车联网设备与平台车辆档案的绑定，不代表保险或门店归属。
- 验证证据：admin-console 类型检查通过；车辆与门店专项测试继续执行。
- 兼容边界：继续使用车辆主数据统一更新接口；新增字段通过现有车辆资料 API 传递。
- 回滚：回退本次表单、类型和 API 字段改动即可。


## V2026.09.30-self-use-entry-retirement · 2026-09-30

- 菜单与路由：PC 管理端移除“托管自用”审核入口。
- API：托管自用申请和众筹车辆自用预约接口返回 410，统一引导普通租赁订单与日租抵用券；旧实现暂以迁移审查注释保留，待四端引用、schema、seed 和测试完成核对后删除。
- 边界：本次先关闭新调用入口，未宣称数据库关系和全部历史代码已清除。


## V2026.09.30-miniprogram-self-use-entry-removal · 2026-09-30

- 小程序：移除托管车辆“申请自用”按钮、车主自用申请页、众筹自用预约页及对应页面注册；删除客户端自用申请 API 导出。
- 验证：pages.json 可解析，小程序 H5 构建通过，UI/源代码卫生测试 138 项通过。
- 边界：后端旧服务和数据库关系仍处于迁移审查阶段，待四端调用清单确认后再删除 schema 与历史迁移。

## V2026.09.30-mobile-hosting-copy · 2026-09-30

- 移动管理端：托管页面说明改为只处理自有车托管现场核验，普通租赁取还车明确归入租赁履约任务。
- 边界：本次只修正现场端用户可见口径，旧自用任务识别和测试数据仍待后续实体清理。


## V2026.09.30-crowdfunding-self-use-service-removal · 2026-09-30

- 删除众筹自用预约、额度查询、预约载荷转换和编号生成服务，以及旧自用路由；不再保留 410 兼容入口或注释中的旧处理器。
- 验证：后端类型检查及众筹契约回归见本次执行结果；数据库实体与客户端旧类型、测试仍需继续清理，本条不代表整体迁移完成。
- 回滚：通过 Git 恢复本次删除的路由与服务；未执行数据库或生产变更。


## V2026.09.30-crowdfunding-self-use-schema-removal · 2026-09-30

- schema：删除 `CrowdfundingSelfUseBooking` 模型及 Account、Store、众筹项目和份额关系；新增迁移 `20260930230000_remove_crowdfunding_self_use` 删除当前数据库表。
- seed/统计：移除众筹自用预约测试数据写入，保留统计字段为 0 占位以维持管理数据摘要结构。
- 验证：Prisma Client 重新生成；backend typecheck 通过；众筹契约测试 9 项全部通过，迁移在 `daodao_test` 成功应用。
- 边界：`HostingSelfUseRequest` 仍被历史租赁订单详情引用，尚未删除。


## V2026.09.30-self-use-admin-surface-removal · 2026-09-30

- PC/后端：移除托管自用审核路由注册、管理端页面、页面逻辑、API 方法、权限规则和角色权限项。
- 保留边界：`HostingSelfUseRequest` 数据模型及订单历史读取仍保留，避免未完成快照迁移前破坏历史订单接口。
- 验证：backend、admin-console typecheck 通过。


## V2026.09.30-hosting-self-use-api-removal · 2026-09-30

- 后端：删除普通用户托管自用申请路由及其客户端可调用入口；托管 API 仅保留托管申请、车辆、收益和静态停放等正式业务。
- 保留边界：托管自用服务文件中的历史订单读取/迁移辅助代码尚未删除，待订单历史快照迁移后清理。
- 验证：backend typecheck 通过。

## V2026.09.30-store-self-use-summary-removal · 2026-09-30

- 门店统计：移除已取消的托管自用申请数量查询、接口摘要字段和 PC 门店列表展示，避免已废弃业务继续出现在门店运营指标中。
- 兼容边界：门店车辆清单仍通过车辆主数据维护；本次未删除 `HostingSelfUseRequest` 模型及订单历史关系，待历史订单快照迁移完成后继续清理。
- 验证：待执行 backend/admin-console 类型检查及门店相关测试。
- 回滚：恢复本条变更涉及的统计选择、摘要字段和展示即可，不涉及数据库迁移。

## V2026.09.30-hosting-self-use-cleanup-plan · 2026-09-30

- 新增结果文档《托管自用与众筹自用清理实施方案》，固定“日租券为平台通用权益、发放记录统一归优惠券中心”的业务口径及订单脱钩、车辆关系、四端清理、数据库收口和验收顺序。
- 文档明确当前已完成项、剩余 `HostingSelfUseRequest` 依赖、阶段验收条件、迁移风险和回滚边界，后续开发不得恢复旧申请/预约入口。

## V2026.09.30-order-history-self-use-decoupling · 2026-09-30

- 订单接口：管理端订单和用户订单详情/列表不再读取或返回 `hostingSelfUseRequest` 关联；费用统一使用订单自身费用字段和价格快照计算。
- 管理端：删除订单列表/详情中的托管自用标签、托管中心跳转和特殊履约分支；删除已废弃的自用订单类型与测试夹具。
- 验证：backend typecheck 通过；admin-console typecheck 通过；订单列表与订单详情专项测试 59 项通过。
- 边界：数据库模型和移动端旧冒烟脚本仍待下一阶段处理，当前不代表 schema 已完成删除。

## V2026.09.30-hosting-self-use-schema-removal · 2026-09-30

- schema：删除 `HostingSelfUseRequest` 模型及 Account、Store、Vehicle、HostingVehicleBinding、Order 的旧关系。
- seed/统计：删除托管自用申请测试数据写入和测试摘要计数；保留一个普通托管车主订单样例，不再使用自用申请标记。
- 迁移：新增 `20260930233000_remove_hosting_self_use`，删除旧申请表。
- 验证边界：backend typecheck 待本次迁移后执行；移动端旧冒烟脚本和剩余旧任务标记仍需清理。

## V2026.10.01-hosting-self-use-final-code-cleanup · 2026-10-01

- 后端：删除托管自用服务中的申请创建、审核、载荷转换和旧任务标记过滤；托管收益按正式订单字段统计。
- 四端测试：删除已失效的自用申请契约夹具；移动管理端和小程序真实 API 冒烟脚本改为只做服务就绪检查，不再调用已删除的申请/审核接口。
- 移动管理端：托管任务识别只接受 `hosting-owner-car:` 和 `hosting_verify`，不再识别自用申请标记。
- 服务文件：将保留的正式托管收益/车辆能力服务重命名为 `hosting-income-service.ts`，避免旧自用命名继续成为实现入口。
- 验证：hosting、admin-hosting-operations、order-immutability 专项 16 项通过；移动管理端单元测试 197 项通过；测试数据库迁移成功应用。

## V2026.10.01-crowdfunding-hosting-navigation · 2026-10-01

- 管理端导航：删除独立的“众筹中心”顶层菜单，将“众筹运营”作为“托管中心”的子菜单，明确众筹车辆项目、认购与份额运营属于托管资产运营范围。
- 路由：将页面入口从 `/crowdfunding/projects` 迁移为 `/hosting/crowdfunding`，页面组件、众筹 API 和 `crowdfunding.operations.manage` 权限保持不变，避免误删众筹业务能力或改变权限语义。
- 页面标题：众筹运营台账的页面分区统一显示为“托管中心”。
- 测试：更新导航单元测试和众筹项目 E2E 入口，覆盖菜单归属与新路由。
- 回滚：恢复导航项和路由路径即可；不涉及后端接口、数据库表或众筹业务数据迁移。

## V2026.10.01-mall-foundation · 2026-10-01

- 数据：新增销售展示、报价版本、寄售委托、销售线索、看车预约和卖车申请模型；销售交易单增加可空商城资源关联字段。
- 后端：新增 `/api/v1/mall/listings`、本人线索、预约和卖车申请接口，公开响应使用字段白名单。
- 小程序：新增房车商城 tab、公开车源首页/详情和卖车资料提交页；原托管路由保留。
- 验证：backend Prisma Client 生成与 typecheck 通过；小程序与全仓库完整验证待阶段性联调完成。
- 回滚：恢复 tabBar 页面路径即可；新表和新增字段不影响历史托管、销售交易和财务事件。

## V2026.10.01-mall-sales-and-consignment · 2026-10-01

- PC：商城交易页增加车源草稿、审核、报价发布、上下架工作区。
- 后端：增加寄售委托列表、创建和状态流转；销售建单支持新车车型预售，并在车源订单创建时事务锁定车源。
- 小程序：车源详情增加预约看车；新增本人商城线索、预约、卖车申请进度页。
- 验证：backend/admin-console typecheck 通过；小程序源代码/UI 契约测试 138 项通过。
- 边界：真实支付、过户、银行付款、微信开发者工具和生产发布仍需外部验收。

## V2026.10.01-mall-operations-workspace · 2026-10-01

- PC `/mall`：寄售委托支持评估、授权、建档、上架、成交和结算状态操作；线索工作区同时展示看车预约。
- API：新增寄售状态更新客户端封装，沿用后台审计和状态机约束。
- 验证：admin-console typecheck 通过。
# 2026-10-01 评估整改首批

- 版本：assessment-remediation-2026-10-01
- 文档：新增项目评估复核与整改实施方案；记录安全基线和 CI 质量门禁实施边界。
- 代码：后端增加生产 CORS 白名单、生产 JWT_SECRET/CORS 配置校验、错误响应脱敏、限流插件及认证/上传接口分级限流；当前 global=false，不宣称所有路由启用限流；新增 PR quality gate workflow。
- 验证：后端 typecheck；auth、cors、upload 契约测试通过。
- 兼容性：开发/测试环境保留现有本地 CORS 行为；生产环境必须提供 `CORS_ALLOWED_ORIGINS`。
- 回滚：恢复本批次提交即可；生产切换前先在预发验证来源白名单。

## 2026-10-01 评估整改安全基线补充

- 版本：assessment-remediation-2026-10-01-security-hardening
- 代码/API：生产环境拒绝开发 JWT_SECRET 和无效 CORS 来源；CORS 白名单去重并校验完整 HTTP/HTTPS origin；登录、验证码、刷新 token、上传接口启用分级限流；限流统一返回 429；新增安全配置测试。
- 验证：`npm run lint`、`npm run typecheck` 通过；安全配置、CORS、认证和上传专项 19 项通过。
- 兼容边界：开发/测试环境仍允许空 CORS 白名单并保留本地跨端来源；生产必须显式配置 `JWT_SECRET` 和 `CORS_ALLOWED_ORIGINS`。
- 回滚：恢复本批次代码和依赖变更；生产切换前在预发确认来源白名单和 429 行为。

## 2026-10-01 生产 CORS 请求契约

- 版本：assessment-remediation-cors-contract-1
- 代码/API：无新增业务 API；增加 production 模式授权来源与非授权来源的实际预检契约测试。
- 文档：outputs/codebase-assessment-20261001/整改执行验证记录.md。
- 验证：cors.contract.test.ts 3 项通过；非白名单来源不返回 access-control-allow-origin。
- 兼容边界：仅证明代码侧浏览器来源控制；真实生产域名配置尚需部署验收。
- 回滚：移除本次新增契约测试，无数据库变化。

## 2026-10-01 手工验收清理外键修复（进行中）

- 版本：assessment-test-data-cleanup-1
- 代码：CommissionPlanScope 增加按父方案测试标记清理，解决无自身标记的子记录阻断测试方案删除。
- 文档：整改执行验证记录。
- 验证：admin-system 专项已越过 CommissionPlanScope 外键失败，继续暴露 CooperationPartnerRole 外键清理失败；整个清理链尚未通过。
- 兼容边界：仅命中带已有测试标记的父方案；正式无标记方案不在此删除条件内。
- 回滚：回退新增父方案关联删除条件，不涉及 schema 或迁移。

## 2026-10-01 合作方测试清理关联

- 版本：assessment-test-data-cleanup-2
- 代码：CooperationPartnerRole 在父合作方前清理；精确关联带测试标记的合作方，避免无自身标记角色导致外键失败。
- 验证：admin-system 专项 13 项通过、1 项失败；已越过两个清理外键错误，剩余失败为 seed domainsReady=14/15，尚未交付清理链。
- 文档：整改执行验证记录。
- 兼容边界：未标记正式合作方不命中新增关联删除条件；仍受测试数据修改保护。
- 回滚：回退本批次删除顺序与关联条件，无 schema 变化。

## 2026-10-01 众筹验收统计清理

- 版本：assessment-manual-summary-1
- 代码：移除已删除众筹自用实体的零值统计占位；保留当前众筹五类业务验收要求。失败断言增加缺项域诊断。
- 文档：整改执行验证记录。
- 验证：admin-system 已越过 14/15 缺项断言，继续在后置清理失败；尚未完整通过。
- 兼容边界：不恢复下线业务、不放宽现有众筹五类计数要求。
- 回滚：回退本批次统计字段移除，无数据库修改。

## 2026-10-01 错误响应安全契约

- 版本：assessment-error-response-test-1
- 代码：新增 error-response.test.ts，验证内部异常不泄露细节且业务 403 保持状态与消息。
- 文档：整改执行验证记录。
- 验证：专项 1 项通过，不重置正在运行的全量测试库。
- 兼容边界：仅验证错误处理插件，不代表所有路由主动返回的错误均已脱敏。
- 回滚：删除新增测试，无 API/schema 修改。

## 2026-10-01 项目评估复核方案 V2.0

- 版本：assessment-review-v2.0。
- 变更文档：outputs/codebase-assessment-20261001/叨叨房车评估复核与整改实施方案.md；整改执行验证记录.md；本模块CHANGELOG。
- 内容：纠正PC零测试、无全局错误处理、无数据库CHECK、CI无验证等误判；逐项对应原24条建议，补充工作包、文件边界、依赖、责任角色、验收、排期与回滚。
- 代码/schema/API：本次方案整理不新增业务代码或迁移；此前首批已有局部改动，完整整改尚未完成。修正旧记录“全局限流”描述。
- 验证：当前源文件定向核对；本次结束的隔离库后端全量129文件通过/1失败、629项通过/1失败，community精选列表为空尚未定位。系统隔离专项14通过、合作停车15通过、CORS3通过；此前未通过记录为历史执行状态，不能当作当前专项结果。
- 兼容边界：源码事实与生产/第三方/真机验收分开；既有测试与约束保持，不按建议批量提交、删资产或改生产权限；索引自动刷新曾忙，单独记录复核结果。
- 回滚：仅恢复本次方案和文档记录，不回退其他作者代码、不执行数据删除或生产回滚。

## 2026-10-01 工程门禁与API类型拆分

- 版本：assessment-engineering-types-2026.10.01。
- 文档：development-environment.md、contract-sync.md、项目现状总览.md、评估整改执行验证记录及本CHANGELOG。
- 代码：新增根ESLint/Prettier、警告基线递减门禁及覆盖统计；PR workflow/模板、根依赖安装与覆盖/H5配置；PC612类型按27域拆分及120导入迁移；请求格式整理和财务工单API测试；buildApp生产校验与示例配置修正。
- schema/API：本批无新数据库迁移，不改变API/状态/金额/权限。旧types聚合入口移除，四端共享车辆字典不变。
- 验证：真实lint761文件0阻断、存量89警告；根及PC类型检查、PC全量覆盖门禁、构建通过；声明612项逐一一致。安全14项、请求15项、合作API9项、覆盖计算3项通过。后端先前隔离全量631项通过，后续变化仅专项，最终整套尚待执行。
- 边界：远端CI/保护、H5最新构建、浏览器/真机/第三方/生产未验收；Vue页面覆盖及财务/售后/车辆拆分未完成。完整整改仍进行中。
- 回滚：按本批文件清单还原配置、域类型及调用方；不可仅还原类型入口而保留新导入。保留其他作者改动，不执行数据库或生产回滚。
## 2026-10-02 Schema 与旧自用申请实现漂移修复

- 删除迁移已明确下线、且未被应用注册的 `hosting-self-use-requests` 路由与 `hosting-self-use-service` 孤立实现。
- 保留 `20260930233000_remove_hosting_self_use` 作为 schema 事实源，避免业务代码继续引用不存在的 Prisma 模型。
- 验证：待 backend typecheck、隔离测试库回归及四端门禁复核。
- V2.3（2026-10-02）补充：清理管理端旧自用审核孤立页面、逻辑与专属测试；托管 API 保留有效业务测试。backend/admin-console/mobile-admin 类型检查通过，托管 API 专项 12 项通过。关联文档：整改执行验证记录；API/schema 无新增，沿用已下线迁移。回滚须整体恢复旧 schema、路由和调用方，禁止仅恢复孤立页面；尚未执行生产迁移或发布。
- V2.4（2026-10-02）补充：删除小程序端已被众筹自用/日租抵用券替代的旧托管自用申请页面、类型、表单构造器及单测，避免继续调用已删除后端契约。小程序 UI 与 P0/P1/P2 合同测试通过；未执行微信开发者工具与真机验收。
- V2.5（2026-10-02）补充：清理旧自用表单后遗留的三个未使用日期/布尔/字符串辅助函数；根 lint 重新通过，788 文件、0 阻断、89 条存量警告。
- V2.6（2026-10-02）补充：专用 `daodao_test` 隔离库后端全量回归通过，134 个测试文件、647 项测试，耗时约 115 秒；包含错误协议、限流、支付、订单、合作、车辆和权限合同。未替代真实浏览器、真机、第三方和生产验收。
- V2.7（2026-10-02）补充：PC 管理端全量测试通过，95 个测试文件、665 项测试，耗时 17.20 秒；覆盖 API、页面逻辑、挂载接待、车辆、订单、财务和权限流程。
- V2.8（2026-10-02）补充：移动管理端全量测试 197 项通过并完成 H5 构建；小程序 UI/合同测试已通过并完成 H5 构建。构建仅有 Sass 弃用与 auth 动态/静态导入提示，未阻断产物；微信开发者工具/真机仍待验收。
- V2.9（2026-10-02）补充：微信客服回调异常响应统一为 `{code,message,data}`，未知异常不再透传原始错误文本；微信客服通知专项 11 项与 backend typecheck 通过。
- V2.10（2026-10-02）补充：清理 6 条无风险未使用导入（PC 特惠/系统 API、后端上传/执行器/会员服务）；根 lint 存量警告由 89 降至 83，阻断项保持 0。
- V2.11（2026-10-02）补充：依据 backend `/v1/crowdfunding/self-use/*` 已取消的事实，删除小程序未注册的众筹自用页面、API 残留、类型、normalizer、payload helper 和旧单测；本轮进一步删除后端不再注册的众筹 self-use 410 兼容入口及旧订单状态直改入口，相关契约测试和 API 文档已同步清除。
- V2.12（2026-10-02）补充：完成四端只读 `npm audit --omit=dev` 分类记录，新增 `依赖审计记录-20261002.md`；未自动升级依赖，保留生产依赖风险与工具链兼容性边界。
- V2.13（2026-10-02）补充：品牌/车型 CSV/XLSX 导入增加 10MB 文件上限与 10000 行上限，降低 `xlsx` 解析资源耗尽风险；backend typecheck、根 lint 通过。
- V2.14（2026-10-02）补充：复核 quality-gate workflow 的 lockfile、脚本和构建命令与当前工作区一致，并执行 PC coverage 门禁；远端 Actions 与分支保护未宣称已验证。
- V2.15（2026-10-02）补充：修复小程序自维护 u-icon 覆盖组件的唯一 `eqeqeq` 告警；根 lint 存量警告由 79 降至 78，阻断项 0。
- V2.16（2026-10-02）补充：删除后端帮助与通知路由中已确认无调用的协议校验/日期转换/模板版本辅助函数及服务工单孤立审计导入；根 lint 存量警告由 78 降至 73，阻断项 0。backend/admin-console/mobile-admin 类型检查通过。未改变 API、schema、权限或运行时业务行为。
- V2.17（2026-10-02）：清理系统、车辆、合作服务、托管路由的五项未使用导入和分享路由的未使用类型。文档同步整改执行验证记录；根 lint 787 文件、0 阻断、67 条警告，后端 typecheck 通过。无 schema/API/权限变更；回滚仅恢复本批导入和类型，保留其他改动。完整整改及外部验收仍未完成。
- V2.18（2026-10-02）：在本批代码清理后执行根 `npm test` 串行回归；backend 134 文件/647 项、admin-console 95 文件、mobile-admin 197 项及 miniprogram UI/契约测试均通过。结果只证明当前本地隔离环境，不覆盖浏览器、真机、第三方和生产验收。
- V2.19（2026-10-02）：完成 D1 状态字段与 CHECK 约束只读盘点，新增 `状态字段与CHECK约束盘点-20261002.md`；识别 115 个 status 字段和 20 个含 CHECK 的迁移目录，明确已有约束覆盖范围及后续高风险域矩阵，不执行生产查询或数据迁移。
- V2.20（2026-10-02）：补充订单、支付、履约、售后和商城高风险状态矩阵，记录源码合法值、应用层转移和数据库约束证据；未执行猜测性 schema 迁移。
- V2.21（2026-10-02）：在本地 `daodao_test` 隔离库执行首批高风险状态只读分布查询，结果写入 D1 盘点；不连接生产、不改写数据、不据此新增猜测性 CHECK。
- V2.22（2026-10-02）：删除后端托管日期、众筹日期、履约 JSON、托管收入和特惠套餐中 7 项已确认无调用的辅助定义；根 lint 存量警告由 67 降至 59，阻断项 0，根 typecheck 通过。未改变 API/schema/权限/金额行为。
- V2.23（2026-10-02）：清理门店配置、电子合同、旅游路由中 5 项无调用 schema/变量，并移除随之失去调用方的旅游费用 schema；根 lint 存量警告由 59 降至 55，阻断项 0，根 typecheck 通过。无 API/schema/权限变更。
- V2.24（2026-10-02）：核对车辆页面拆分后的模板绑定，删除 8 项无引用展示/运营辅助定义（含旧操作入口包装和未使用组件导入）；根 lint 存量警告由 50 降至 40，阻断项 0，PC typecheck 通过。未改变车辆操作 API、权限或页面事件契约。
- V2.25（2026-10-02）：清理小程序基础空态、公告栏、优化列表和文本展开组件中的 6 项无引用 Vue 导入/局部变量；根 lint 存量警告由 40 降至 34，阻断项 0，索引刷新 ready。组件模板公开属性和事件契约保持不变。
- V2.26（2026-10-02）：修复小程序用户名密码登录 composable 的同名遮蔽：API 函数改为 `loginWithUsernameApi`，避免局部函数递归调用自身；同步清理 3 项无引用 Vue 导入。小程序 UI/契约测试 135 项及根 lint 通过，警告由 34 降至 31。
- V2.27（2026-10-02）：登录修复后执行根 `npm test` 串行回归；backend 134 文件/647 项、admin-console 95 文件、mobile-admin 197 项和 miniprogram UI/契约测试均通过。未覆盖真实微信客户端、真机、第三方渠道和生产环境。
- V2.28（2026-10-02）：清理分享统计中无效局部变量及日志无效禁用注释；小程序 UI 相关测试 135 项通过，根 lint 存量警告由 31 降至 29，阻断项 0。未改变分享 API 和日志行为。

## 2026-10-02 B2 PC 无引用导入清理（V2.24）

- 先补核验根 typecheck，最终退出码 0，三端检查完成。
- 删除系统配置、订单详情、合作伙伴和服务工单中的 5 项无引用导入；未改变接口、权限、页面事件或 schema。
- 根 lint 通过：787 文件、0 阻断，存量警告 55 → 50；PC typecheck 退出码 0。
- 回滚：仅恢复本批导入，保留其他工作区改动。完整整改及外部验收仍未完成。

## V2.29 登录行为回归测试（2026-10-02）

- 新增执行真实 useLogin 编译代码的依赖隔离测试，覆盖 API 单次调用、成功后加载资料、空凭证阻断和请求失败后 loading 复位；三项通过。
- 接入小程序 test:ui 默认门禁；此前 135 项测试未直接证明该 composable 分支，此测试补足该证据。
- 无业务 API/schema 变更；回滚仅移除本测试与命令入口，保留登录修复。

## 2026-10-02 D1 证据纠偏

- 修正盘点迁移数量占位符为 20，并补充 Order `pending_payment` 历史别名归一到公开 `pending` 的源码证据；不执行生产查询或迁移。

## 2026-10-02 B2 会员/登录页面告警清理

- 删除会员首页未使用的套餐 API 导入和登录页未使用的平台图标计算，保留实际会员数据加载与登录文案计算。
- `npm run lint`：通过；788 文件、0 阻断、存量警告由 29 降至 27。
- `npm --prefix miniprogram run test:ui`：通过，138 项；包含用户名登录回归测试。
- 索引刷新后为 ready。
## V2.30 HTML 内容安全清理器白名单接入（2026-10-02）

- 变更文档：`outputs/codebase-assessment-20261001/整改执行验证记录.md`。
- 代码变更：小程序 `sanitizeHtml` 接入标签/属性白名单及危险属性模式，新增单元测试；不改后端 API、数据库 schema 或权限契约。
- 验证证据：根 lint 通过（789 文件、0 阻断、15 条存量警告）；小程序 UI 测试 138 项通过；清理器专项测试 2 项通过。
- 兼容边界：仅收紧展示层 HTML 清理，不改变原始车辆详情数据；真实微信运行时与生产内容仍需外部验收。
- 回滚：恢复 `miniprogram/utils/sanitize.ts` 与对应测试文件即可。
## V2.31 全量本地门禁复核（2026-10-02）

- 变更文档：`outputs/codebase-assessment-20261001/整改执行验证记录.md`。
- 验证：lint 789 文件零阻断；三端 typecheck 通过；根测试串行完成 backend、admin-console、mobile-admin、miniprogram 流程，小程序 UI/契约测试通过。
- 边界：本批没有外部环境或生产发布动作，远端 CI required checks、真实浏览器/微信/真机、第三方服务仍待授权验收。
- 回滚：无代码变更，仅追加验证记录。
## V2.32 清理器回归纳入默认门禁（2026-10-02）

- 文档：整改执行验证记录新增本批证据。
- 代码：小程序 `test:ui` 接入 `sanitize.test.ts`；无 API/schema 变更。
- 验证：默认测试命令退出码 0，140 项通过。
- 边界：不证明真实浏览器、微信运行时或全部 XSS 防护；整体整改保持未完成。
- 回滚：仅移除本次新增测试命令参数，保留其他工作区变更。
## V2.33 B2 存量无用定义清理（2026-10-02）

- 变更文档：整改执行验证记录。
- 代码：清理确认无调用的前端辅助定义与测试脚本变量，保留必要参数契约；无 API/schema/权限变更。
- 验证：lint 0 阻断、存量警告降至 2；三端 typecheck 通过；小程序 140 项测试通过。
- 边界：剩余 2 条警告和真实浏览器、微信、真机、第三方及生产验收仍未关闭。
- 回滚：按文件恢复本批删除或参数命名即可。
## V2.34 ESLint 存量基线清零（2026-10-02）

- 代码：清理 mobile-admin 任务页两个由逻辑模块内部使用、页面层重复导入的辅助函数。
- 验证：根 lint 通过，789 文件、0 阻断、0 存量警告；车辆类型同步和移动端 scaffold 检查通过。
- 兼容边界：不改变任务查询参数、任务展开状态或 API 契约。
- 回滚：恢复任务页两项导入即可。
## V2.35 品牌车型导入安全边界强化（2026-10-02）

- 代码：品牌/车型导入接口新增扩展名白名单和 10 次/分钟限流；沿用 10MB/10000 行限制。
- 测试：高风险接口限流矩阵增加导入路由检查，2 项通过；根 lint 0 阻断、0 警告；backend typecheck 通过。
- 兼容边界：CSV、XLSX、XLS 仍可用，其他扩展名明确拒绝；无 API/schema/权限语义变更。
- 风险：`xlsx` 依赖上游漏洞仍待替换或隔离，不能以本批边界限制宣称漏洞已消除。
- 回滚：恢复路由配置和测试矩阵新增项即可。
## V2.36 四端依赖审计复核（2026-10-02）

- 只读复核四端生产依赖漏洞数量并更新依赖审计记录；未执行强制升级、未修改 lockfile。
- backend `xlsx` 仍无自动修复路径；品牌车型导入的输入边界和限流缓解已记录，但不能视为漏洞消除。
- 验证边界：依赖替换、升级后的构建与四端/真机回归仍未完成。
## V2.37 admin-console 生产依赖修复（2026-10-02）

- 更新：`admin-console/package-lock.json`，使用非强制 `npm audit fix --package-lock-only` 修复生产依赖漏洞。
- 验证：生产依赖审计 0 high/0 moderate/0 low；typecheck 通过；95 个测试文件、665 项通过；生产构建通过。
- 边界：Vitest 开发链仍有 3 个 moderate，强制升级到 Vitest 5 未执行；主 chunk 约 1,048kB，包体拆分另列 D2。
- 回滚：恢复 admin-console package-lock.json 即可。

## V2.38 两端 uni-app 依赖非强制复核（2026-10-02）

- 更新：mobile-admin、miniprogram 锁文件执行非强制 audit 修复；未使用 `--force`。
- 验证：两端生产 high 各由 10 降至 9；mobile-admin typecheck 通过；两端 H5 构建通过。
- 边界：剩余工具链漏洞需统一升级和真机验证，不能以本批锁文件更新视为完全消除。
- 回滚：恢复两端 package-lock.json 即可。
## V2.39 admin-console vendor 分包（2026-10-02）

- 代码：Vite Rollup 按 Element Plus、Vue 运行时、HTTP 依赖和其他 vendor 分包，降低入口主 chunk 体积并改善缓存复用。
- 验证：admin-console 生产构建通过，入口 chunk 约 30.6kB；Element Plus 独立 chunk 约 763kB，仍保留体积提示供后续按组件拆分。
- 兼容边界：仅改变构建产物分包，不改变运行时路由、API、权限和业务行为。
- 回滚：移除 `vite.config.ts` 的 `build.rollupOptions` 配置即可。
## V2.40 - 2026-10-02

- 整改复核：重新执行根 lint 与三端 typecheck，当前 dirty 工作区通过；ESLint 789 文件、0 阻断、0 警告。
- 验证边界：远端 required checks、真实浏览器/微信开发者工具/真机、第三方服务和生产发布仍需独立验收。
## V2.41 - 2026-10-02

- 测试隔离复核：根测试暴露小程序众筹契约与登录 IP 限流窗口共享的问题；等待窗口后单测通过，但全量门禁仍需改为独立限流状态后重跑。
- 未改变生产限流策略；该条记录为测试基础设施整改项。

## V2.42 - 2026-10-02

- 修复非生产小程序契约测试共享登录限流窗口的问题：按契约文件使用独立测试命名空间，生产仍按原账号/IP限流。
- 本地 backend 镜像重建后，小程序 14 项真实 API 契约测试全部通过。

## V2.43 - 2026-10-02

- 测试隔离修复后重新通过根 `npm test`、`npm run lint` 和 `npm run typecheck`。
- 本地 backend 镜像使用当前源码重建；真实设备、第三方服务、远端 CI 和生产验收仍保持独立门槛。

## V2.44 - 2026-10-02

- 复核 backend 启动链路均经 `getConfig` 安全校验；补录当前四端生产依赖审计快照及 `xlsx` 替换待办。

## V2.45 - 2026-10-02

- 品牌车型导入从直接 `xlsx@0.18.5` 切换到 `@e965/xlsx@0.20.3`，保留 CSV/XLSX/XLS 入口与资源边界。
- backend 生产依赖 high 审计数量由 10 降至 9；完整依赖治理和老式 XLS 样例验收仍未结束。

## V2.46 - 2026-10-02

- `@e965/xlsx@0.20.3` 替换后完成根全量测试回归，四端测试通过；保留老式 XLS 兼容性待验收边界。

## V2.47 - 2026-10-02

- 新增品牌车型导入工作簿解析回归，实际覆盖 XLSX 与 BIFF8 XLS 中文表头和数据行。

## V2.48 - 2026-10-02

- 复核三端 `npm audit fix --package-lock-only --dry-run` 均无安全非强制自动修复项，保留逐项替换策略。

## V2.49 - 2026-10-02

- quality-gate workflow 增加四端测试/构建日志归档及 `pipefail`，改善失败可复盘性并保持失败阻断语义。

## V2.50 - 2026-10-02

- 补充 Account 列表查询的本地 EXPLAIN 基线；当前规模下不新增未经生产数据验证的索引。

## V2.51 - 2026-10-02

- 完成 Docker Compose 展开配置核对，确认 backend 基础镜像默认仍为本地 alias，生产安全配置与本地开发默认值边界已记录。

## V2.52 - 2026-10-02

- 完成 admin-console、mobile-admin H5、miniprogram H5 构建复验；记录现存体积、Sass 和动态导入提示。

## V2.54 - 2026-10-02

- 完成 admin-console 本地 production preview 与 backend `/ready` HTTP 运行时验收，入口和服务就绪响应均为 200。

## V2.55 - 2026-10-02

- 复核第三方与支付 readiness，均按预期因本地缺少真实凭证返回 blocked；未把本地阻断误记为代码失败或真实联调通过。

## V2.56 - 2026-10-02

- 只读核对 GitHub Actions 历史失败原因和分支保护 API 边界；记录旧 SHA 的 schema 漂移失败，未执行远端写操作。

## V2.57 - 2026-10-02

- 补充本地 HEAD 与远端 main 的 SHA/dirty 边界，明确未提交改动不能由远端 CI 验证。

## V2.53 - 2026-10-02

- 在整改方案中增加当前交付快照，覆盖旧分支、警告和状态字段历史数字，明确本地门禁通过与外部验收未完成边界。

## V2.58 - 2026-10-02
- 修复质量门禁测试数据库未初始化种子数据导致电子合同测试找不到车辆的问题；后端测试前显式执行 prisma:seed，并归档 seed 日志。n- 兼容边界：仅作用于 GitHub 隔离测试数据库，不触碰生产数据库。n- 回滚：移除 quality-gate.yml 中 seed 步骤即可恢复旧流程。

## V2.59 - 2026-10-02
- 质量门禁在种子数据前显式执行 Prisma 迁移，解决隔离数据库表缺失导致 seed 失败的问题。
- 兼容边界：只影响 CI 测试数据库初始化。

## V2.60 - 2026-10-02
- 修复电子合同测试依赖门店返回顺序的问题，先确定车辆再绑定其门店。
- 验证目标：全新迁移并 seed 的 CI 数据库可稳定执行后端测试。

## V2.61 - 2026-10-02
- 修复小程序 logger 在 CI test 环境错误关闭日志上报的问题，保持 production 默认策略不变。

## V2.62 - 2026-10-02
- 记录整改分支远端质量门禁运行 36969585146 成功及验证范围。
- 交付边界：草稿 PR 保持待人工评审与合并；未执行生产部署。

## V2.63 - 2026-10-02
- 修复生产发布失败时日志采集顺序，保留失败容器启动日志并单独归档回滚后容器日志。
- 回滚边界：仅改发布诊断与证据留存，不改变回滚动作和数据库恢复策略。

## V2.64 - 2026-10-02
- 记录生产 CORS 配置修复、固定发布入口脚本受控更新及最终成功发布。
- 生产版本：`1b20565b12ae70f13de5a4c5b109790650f62f8f`；PC、移动管理 H5、客户 H5 和后端健康检查均已核验。

## 2026-10-02 合作服务幂等响应契约修复

- 版本：`2026.10.02-cooperation-idempotency-response-v1`。
- 代码/API：后台合作服务创建的幂等重放分支补齐workOrderNo、workOrderStatus、workOrderServiceCode、acceptanceSnapshot，与首次创建响应一致。
- 文档：更新安全与可靠性整改实施方案的首批状态，纠正“所有任务待执行”的过期描述；协作手册补充幂等契约回归规则。
- 验证：合作服务专项4项通过；增加同时断言两个并发响应和一次顺序重放，消除响应先后顺序造成的偶然通过；完整门禁执行中。
- 兼容边界：不改数据库、状态和金额，仅补齐既定响应字段；生产以Actions成功及三个版本标记核验为准。
- 回滚：可回退此代码提交，但会恢复幂等响应不一致，禁止通过降低断言绕过。

## 2026-10-02 分润导出超量保护

- 版本：`2026.10.02-commission-export-boundary-v1`。
- 代码/API：收益导出先统计匹配记录，超过 10000 条明确返回 413 并要求缩小筛选范围，禁止固定上限造成静默数据丢失。
- 验证：现有收益导出契约通过；生产质量门禁覆盖后端测试与构建。
- 兼容边界：小于等于 10000 条的 CSV 格式不变；超量调用方需按账期或业务线拆分。
- 回滚：可回退接口保护，但不得恢复无提示截断行为。

## 2026-10-03 微信支付产品一期转账链路实施

- 版本：`2026.10.03-wechat-payment-products-transfer-v1`。
- 代码/API：新增钱包微信商家转账模型、API v3 网关、加密回调、查单、管理端提交入口和小程序用户确认收款调用；转账身份必须来自已绑定微信 CustomerIdentity。
- 数据库：新增 `WalletTransfer` 及迁移 `20261003130000_wallet_wechat_transfers`。
- 验证：后端全量 138 个测试文件、664 个测试通过；后端/管理端/移动管理端类型检查通过；项目 lint 通过；管理端钱包相关 20 项测试和小程序钱包测试通过。
- 兼容边界：真实出款仍由 `WECHAT_TRANSFER_ENABLED`、场景 ID、公网 HTTPS 回调和微信身份绑定共同控制；未配置时不会出款。真实商户、真机和宝塔公网验收不由本地自动化替代。
- 回滚：回退本批代码和迁移前，先关闭微信转账开关并确认没有处理中转账；不得通过删除已产生的资金流水回滚。
- 2026-10-04 复核修正：真实转账收款身份从绑定当前支付 AppID 的 CustomerIdentity 获取；禁止将用户填写账号作为 openid。尚未建立该 AppID 身份绑定的数据会明确拒绝转账，后续须补齐授权绑定及契约测试；当前仅通过后端类型检查，不能据此批准 PR 或发布。

## 2026-10-04 PC 管理端工作台壳层视觉与导航层级优化

- 版本：`2026.10.04-admin-shell-navigation-ui-v1`。
- 代码：保留现有菜单 key、路由和权限 actionCode；优化侧栏品牌区、分组编号、活动态、内容区面包屑和页面辅助说明；嵌套路由按最长匹配保持正确菜单高亮。
- 验证：完成源码静态检查与 `git diff --check`；依赖缺失导致本地 Vite/TypeScript 命令暂不能执行，待安装仓库依赖后补跑管理端类型检查与测试。
- 兼容边界：不改后端 API、数据库、权限码和业务页面字段；仅调整管理端应用壳层展示与路由高亮判定。
- 回滚：回退 `admin-console/src/layouts/AppShell.vue` 与本条记录即可，不涉及业务数据。

## 2026-10-04 PC 管理端信息架构与空白页兜底整改

- 版本：`2026.10.04-admin-information-architecture-v2`。
- 代码：导航视觉分组新增“工作台、交易运营、资源中心、财务与合作、客户与内容、系统管理”层级标签；保留原菜单 key、路由和权限码；应用壳层捕获子页面运行时错误并展示可操作的失败状态。
- 验证：管理端导航与工作台页面测试 58/58 通过；浏览器复核 `/special-offers`，页面可渲染，空数据时显示“暂无特惠套餐数据”，不再呈现无提示空白区域；`git diff --check` 通过。
- 兼容边界：不改后端 API、数据库和权限契约；完整类型检查仍受仓库既有 `@prisma/client` 生成依赖缺失影响。
- 回滚：回退 `admin-console/src/layouts/AppShell.vue` 与本条记录即可。

## 2026-10-04 PC 管理端履约菜单重复项清理

- 版本：`2026.10.04-admin-fulfillment-menu-dedup-v1`。
- 根因：导航入口使用“履约记录汇总”，页面标题使用“订单履约记录汇总”，与项目已确认的“现场执行记录”语义不一致，造成用户将同一入口识别为两个菜单。
- 代码：`/fulfillment/tasks` 统一命名为“现场执行记录”；页面说明明确其为跨订单汇总、人员补录和异常兜底；未新增或保留第二个履约菜单入口。
- 验证：导航、路由和履约页面专项 65/65 通过；浏览器实测 `/fulfillment/tasks` 只显示一个“现场执行记录”入口，页面正常渲染并显示空数据提示。
- 兼容边界：路由、权限 `fulfillment.dispatch`、后端 API 和履约状态流不变；仅修正管理端菜单与页面展示语义。
- 回滚：回退导航定义、AppShell 标题、履约页面标题和专项测试即可。

## 2026-10-04 PC 管理端重复页面标题清理

- 版本：`2026.10.04-admin-shell-single-page-title-v1`。
- 根因：应用壳层为每个路由渲染一张重复的页面标题卡，业务页面内部又渲染同名标题，导致“增值费用中心”等页面出现两层相同标题。
- 代码：移除内容区外层标题卡；登录人、手机号和退出操作移动到左侧“运营控制台”品牌卡下方的登录状态栏；业务页面保留唯一页面标题。
- 验证：浏览器实测 `/value-fees`，页面只保留一个“增值费用中心”标题，左侧显示平台管理员登录状态；导航与增值费用专项测试通过，`git diff --check` 通过。
- 兼容边界：不改路由、权限、API、业务页面和登录逻辑；保留现有页面标题映射供路由与测试契约使用。
- 回滚：回退 `admin-console/src/layouts/AppShell.vue` 与本条记录即可。


## 2026-10-04 现场执行入口归位

- 版本：`2026.10.04-admin-order-execution-entry-v1`。

- 结论：独立“现场执行记录”页面属于跨订单补录入口，与租赁订单详情和订单售后已有处理能力重复，已从 PC 管理端菜单、路由和工作台快捷入口移除。
- 业务归属：普通租赁订单的取还车、执行人、现场资料和异常补录统一在“租赁订单 → 订单详情”处理；续租、维修、清洁和其他售后事项统一在“订单售后”处理；托管核验继续保留在托管运营流程。
- 代码边界：删除 `FulfillmentTasksPage.vue` 及其页面路由；保留 `api/fulfillment.ts`、履约数据模型和订单详情/托管页面调用的底层 API。
- 工作台：履约统计和风险项统一回到 `/orders`，文案明确进入订单详情处理，避免再次引导到不存在的独立补录页。
- 验证：管理端全量 96 个测试文件、682 项测试通过（开启合作与分润功能开关）；`git diff --check` 通过。构建/类型检查被缺失的 `@prisma/client` 阻断；代码 lint 被根目录缺失 ESLint 依赖阻断。本批尚未完成浏览器回归。
- 文档：更新本模块 CHANGELOG；前序同日记录为迭代历史，独立现场执行入口以本条删除决定为准。
- 回滚：整体回退本批管理端菜单、路由、工作台和页面删除变更，无数据库迁移或数据删除。
- 2026-10-11 文档结果收口：将众筹 self-use 旧入口标记为已完成清除，明确与仍在使用的托管 self-use 业务分开；不恢复 410 兼容入口，历史 migration 和审计记录保留。

- 2026-10-11 订单字段收口：标准租赁价格试算删除历史 `pickupDate`/`returnDate` 参数，统一要求 `pickupTime`/`returnTime`；小程序页面日期状态仍保留，提交前转换为统一时间参数。

- 2026-10-11 订单联系人参数收口：标准租赁订单创建删除扁平联系人输入，统一要求 `contactInfo`；数据库订单联系人快照和详情响应保留，避免破坏履约/售后读取。

- 2026-10-11 订单响应字段收口：删除未被业务读取的 `pickupContactName/pickupContactPhone` 别名，统一使用 `contactName/contactPhone`；数据库订单快照不变。

- 2026-10-11 Docker/数据库运行时台账复核：Compose 仅使用 `daodaorvremote-latest-backend` 与 `postgres:16-alpine`；`daodao-backend-base:24-alpine` 是必要构建基础镜像，`daodao_dev`/`daodao_test` 均有明确职责；不删除其他项目的 PostgreSQL 资源。

## 2026-10-12 · project-root-guidance-and-index-verification

- 版本/日期：`2026.10.12-project-root-guidance-and-index-verification-v1`，2026-10-12。
- 文档：`AGENTS.md`、协作手册和本地环境手册统一使用 `git rev-parse --show-toplevel` 定位当前工作副本，端目录和操作命令均相对于项目根目录；分域盘点文档同步标记该路径问题已修正。
- 索引历史快照：旧补丁链清除前扫描 2,374 个文件，随后一次 MCP watcher 刷新解析 2,368/2,368 个文件；该条记录的全分支结构块为 28,606。当前索引数字以治理基线和文档索引顶部的最新复核为准。
- 兼容边界：不修改源码接口、数据库、Docker 镜像、容器或卷；不删除历史文档、第三方依赖或索引失败批次文件。
- 验证：`ocbi status --project . --host codex` 与 MCP `index_status` 均返回 structural `ready`；`index_health_check` 无陈旧条目；定向检查确认主引导文档不再包含项目固定盘符命令；`git diff --check` 已通过。
- 回滚：仅回退本条文档与索引状态记录，不影响运行时和业务数据。

## 2026-10-12 · hbuilderx-generated-output-guidance-cleanup

- 版本/日期：`2026.10.12-hbuilderx-generated-output-guidance-cleanup-v1`，2026-10-12。
- 文档：环境手册与协作手册移除已停用的 HBuilderX 生成产物补丁命令、空命令块和“持续监听重跑补丁”的现行指引；明确 `unpackage/dist/dev/mp-weixin` 是可再生构建产物，源码、编译日志和微信开发者工具/真机结果才是验证依据。
- 兼容边界：不删除脚本文件、不修改 HBuilderX 配置、不修改小程序或移动管理端源码；仅清理会误导后续开发的过时操作说明。
- 验证：定向检查确认两份手册不再把已停用 patch 流程写成可执行步骤；`git diff --check` 与索引刷新在本批文档变更完成后执行。
- 回滚：仅回退本条文档变更，不影响业务代码、数据库或生成产物。

## 2026-10-12 · hbuilderx-runtime-patch-chain-removal

- 版本/日期：`2026.10.12-hbuilderx-runtime-patch-chain-removal-v1`，2026-10-12。
- 清除：删除小程序和移动管理端共 4 个旧补丁/监听脚本及 2 个只验证旧 package script 的失效单元测试；同步清理契约、现状、计划和环境文档中的现行补丁指引。
- 依据：两端 `package.json` 无这些命令，源码/API/页面/构建入口无调用；删除前独立旧测试为 18/19 通过、1 项因 package script 不存在失败，证明测试与当前入口已脱节。
- 验证：移动管理端单元测试 197/197、小程序 UI/单元测试 133/133、工具链 readiness 四项 ready；删除后未修改业务 API、数据库或 Docker 链路。
- 兼容边界：`mp-weixin` 生成目录仍由 HBuilderX 生成，真机/微信开发者工具行为需要外部验收；若未来重新引入产物处理，必须先建立明确的工具链命令、测试和回滚方案。
- 回滚：恢复上述 6 个文件及对应文档条目即可，不涉及数据恢复或迁移回滚。
## 2026-10-12 · mini-program-shipping-address-backend

- 版本/日期：`2026.10.12-mini-program-shipping-address-backend-v1`，2026-10-12。
- 主责 Agent：Backend/Database Agent 负责模型、默认地址事务和迁移边界；Mini-program/HBuilderX Agent 负责页面调用链、字段缺口和失败状态审查；Codex 负责实现、整合和验收。
- 代码/API：新增 `AccountAddress` 模型及 `/v1/addresses`、`/api/v1/addresses` 的认证 CRUD；所有读写使用当前账号 `accountId`，越权按 404 处理；第一条地址自动默认，默认切换在事务内完成，删除默认地址自动提升剩余地址。并发复核后，更新和删除均在锁定账号行后重读地址当前状态，避免旧请求覆盖新默认地址。
- 小程序：补齐 `tag`/时间字段类型，修正地区校验状态字段，地址列表区分接口失败与真实空列表。
- 数据库：新增 `backend/prisma/migrations/20261012100000_add_account_addresses`；迁移前完成 `daodao_dev` 可恢复归档备份，随后仅对开发库执行 `prisma migrate deploy`，未修改历史 migration 或 `_prisma_migrations` checksum；`daodao_dev` 与 `daodao_test` 均为 188 条迁移并存在地址表。
- 验证：地址后端契约测试 3/3 通过（含默认地址并发回归），相关后端契约批次 18 个测试文件、85 个测试通过，backend typecheck 通过；当前 Compose 运行后端镜像与刚构建的 `daodaorvremote-latest-backend:latest` digest 一致，`/ready` 返回 200，未登录地址请求返回 401。未执行 HBuilderX/微信开发者工具真机验收，生产 HTTPS、外部订单地址快照仍未覆盖。
- 兼容边界：本批地址簿仅用于小程序个人中心；不复用驾驶人 `Contact`、门店/营地/现场地址，不向订单增加 `addressId`；数据库部分唯一索引防止同账号出现多个默认地址。
- 回滚：代码可回退至本批前状态；开发库如需恢复，使用迁移前归档备份并先确认目标，不能通过 `migrate reset` 或删除地址数据回滚；不得重放或改写历史 migration，也不得删除已有用户业务数据。
## 2026-10-12 · miniprogram-orphan-helper-cleanup

- 版本/日期：`2026.10.12-miniprogram-orphan-helper-cleanup-v1`，2026-10-12。
- 代码/API：清除小程序端三个无调用方封装：社区举报 `reportCommunityTarget`、联系人详情 `getContactDetail`、优惠券可用性 `checkCouponAvailability`；仅删除客户端 helper/专用类型，未删除后端接口、权限、数据库或其他端调用方。
- 验证：删除前完成索引关系核对和仓库精确检索；删除后小程序 UI/单元测试 133/133 通过；`codebase-index` 刷新后 `main` 为 `ready`，健康检查无陈旧条目。
- 兼容边界：源码无法证明仓库外消费者；后端仍保留供后台、契约测试或未来按新入口接入。
- 回滚：从 Git 历史恢复对应客户端文件片段即可。
## 2026-10-12 · empty-runtime-log-cleanup

- 版本/日期：`2026.10.12-empty-runtime-log-cleanup-v1`，2026-10-12。
- 变更文档：`docs/文档索引.md`、`docs/项目治理基线与清理计划.md`；清除 `outputs/oss-backend-3001.err.log` 和 `outputs/oss-backend-3012.err.log` 两个 0 字节旧启动错误日志；代码、schema、API、数据库和 Docker 资源未修改。
- 清除依据：文件未纳入 Git、无文档/脚本引用、无唯一验收价值，且不属于数据库备份、合同、法律材料或业务媒体。
- 验证：删除后路径检查为空；`codebase-index` 刷新后 `index_status=ready`，`index_health_check` 返回无陈旧条目；`git diff --check` 仅有既有换行提示、无差异错误。
- 兼容与回滚：本地服务重新启动时可再生同类日志；恢复两个空文件即可，不涉及运行时或数据回滚。

- 同批清除空目录 `outputs/local-runtime/`；目录内四个本地启动日志此前已清除，精确检索确认无现行引用。目录可由本地服务重新生成，不影响业务代码、数据库或 Docker 资源。
- 同批清除未跟踪且无引用的 `outputs/oss-backend-3001.out.log`、`outputs/oss-backend-3012.out.log`。前者的旧 OSS/503 现象已由媒体结果文档承接，后者仅为旧端口占用；原始日志含机器路径/测试标识，不保留为当前证据。代码、数据库、媒体对象和备份未修改。
## 2026-10-12 · crowdfunding-self-use-document-contract-correction

- 版本/日期：`2026.10.12-crowdfunding-self-use-document-contract-correction-v1`，2026-10-12。
- 文档：修正 `docs/modules/system/托管自用与众筹自用清理实施方案.md` 中“旧众筹自用接口仍返回 410”的过时口径；当前旧路由已移除，不保留 410 兼容入口。代码、schema、API 和数据库未改动。
- 验证：按当前后端源码、测试及小程序/移动端 API 范围精确检索，未发现旧 `self-use/available-dates`、`self-use/book` 注册或调用；与 `docs/contract-sync.md` 和分域盘点结论一致。
- 兼容与回滚：本条只校正文档，不恢复已删除业务；若恢复旧措辞会误导客户端继续调用不存在的接口，不能作为运行回滚方案。

## 2026-10-12 · index-health-evidence-correction

- 版本/日期：`2026.10.12-index-health-evidence-correction-v1`，2026-10-12。
- 变更文档：`docs/文档索引.md`、`docs/项目治理基线与清理计划.md`、本记录；代码、schema、API 和数据库未变。
- 事实校正：保留此前健康检查通过的历史快照，但当前命令行结构索引 `main/ready` 与 MCP 自动刷新失败、`index_health_check=INTERNAL_ERROR` 同时存在，不能再写成当前“健康检查无陈旧条目”。
- 验证：实时读取命令行索引状态、MCP `index_status` 与 `index_health_check`；可检索新测试文件，但健康检查未恢复。
- 兼容与回滚：索引插件故障不改变业务契约；恢复旧文案会混淆历史结果和当前状态，不作为事实回滚方案。

## 2026-10-12 · current-status-document-navigation-deduplication

- 版本/日期：`2026.10.12-current-status-document-navigation-deduplication-v1`，2026-10-12。
- 变更文档：`docs/项目现状总览.md`；将重复的结果文档清单收敛为指向唯一文档索引，未删除任何结果文档、规划文档或验收证据。
- 验证：文档索引仍列出统一计划、跨端契约、共享业务定义、环境说明、小程序 API 和模块 CHANGELOG；现状总览保留当前状态、完成度、未完成边界及历史证据段落。
- 兼容与回滚：只影响文档导航，不影响代码、schema、API、数据库或 Docker；恢复原清单表即可。

## 2026-10-12 · docker-anonymous-volume-evidence-correction

- 版本/日期：`2026.10.12-docker-anonymous-volume-evidence-correction-v1`，2026-10-12。
- 变更文档：`docs/项目治理基线与清理计划.md`；代码、镜像、容器、数据库和卷未修改。
- 事实校正：只读挂载检查发现此前标为候选的匿名卷中有三个实际包含 PostgreSQL 数据目录，另两个为空目录；因此不能把它们按“未挂载”直接清除。当前本项目运行后端镜像、构建基础镜像、Postgres 容器和数据库卷继续保留。
- 验证：Docker volume inspect、只读 volume mount、目录大小和 Compose 归属核对；未执行 stop、rm、prune 或数据库写入。
- 兼容与回滚：仅更新治理证据；后续若清理，必须先确认卷来源、数据库内容、备份和其他项目依赖，并由资源所有者确认精确对象。

# V2.9（2026-10-12）项目根目录驱动的工具链路径治理

- 主责 Agent：DevOps/SRE Agent 负责工具链与本机路径边界；Codex 负责跨脚本整合、文档和验证。
- 事实判断：当前可执行引导中的 HBuilderX、微信开发者工具和 Docker 探测曾包含固定盘符/固定系统安装目录；这类路径不应成为项目协作手册或环境命令的前置假设。`AGENTS.md` 已采用 `git rev-parse --show-toplevel` 定位项目根目录。
- 修改范围：工具链脚本改为项目根目录解析项目、优先读取 `.env`/环境变量，并使用 `ProgramFiles`、`ProgramW6432` 或 PATH 探测本机工具；Markdown 一次性工具改为以自身脚本目录定位 `miniprogram/docs`。`.env.example` 不再预填具体机器盘符。
- 保留范围：`outputs/`、`artifacts/`、`.zread/wiki/` 中的历史证据和生成内容未批量改写；测试中的虚拟 Windows 路径仅用于探测逻辑测试；系统字体路径不属于项目路径引导。
- 验证：`node --test mobile-admin/scripts/toolchain-smoke.lib.test.mjs` 4/4 通过；`node scripts/toolchain-readiness.mjs` 已实际识别 Docker、HBuilderX 和微信开发者工具；定向检索确认当前操作脚本不再写死项目盘符或旧共享目录。
- 兼容边界与回滚：只改变本机工具发现方式，不改变业务 API、数据库、Docker 镜像或 HBuilderX 生成产物；无法自动发现时需在项目根 `.env` 或本机环境中设置工具路径。

## 2026.10.12-remove-orphan-markdown-formatter-v1 - 2026-10-12

- 代码与文档：删除 `miniprogram/fix-markdown-format.py`。该脚本列出的八份旧文档仅一份仍存在，项目 `package.json`、小程序构建/测试入口及仓库内其他文件均无调用；脚本手动运行会直接覆写现行 API 文档。
- 主责与验证：开发工具链审查 Agent 给出删除候选及外部手动调用风险；Codex 核对精确引用与 npm 入口，并在删除前后对 `miniprogram/docs/小程序端API.md` 计算 SHA-256，确认 API 文档未因删除再次改变。
- 兼容边界与回滚：不改变小程序运行、接口、数据库或现行构建链；仓库外若有人手动调用此脚本需改用通用 Markdown 格式化工具。可从 Git 历史恢复脚本，但不应恢复旧共享目录硬编码或无提示批量覆写工作流。

## 2026.10.12-miniprogram-contract-isolation-guard-v1 - 2026-10-12

- 测试入口：小程序真实 HTTP 契约在 `MINIPROGRAM_REQUIRE_REAL_API=1` 时必须同时提供显式 `MINIPROGRAM_TEST_BASE_URL` 和以 `_test` 结尾的 `TEST_DATABASE_URL`；缺失时在 seed 或 HTTP 写入前直接失败。
- 根因：原入口只检查 `/ready`，而本机 3001 后端连接 `daodao_dev`；健康检查成功不能证明 HTTP 写入目标与 seed 使用同一隔离库。
- 验证：隔离守卫测试 3/3 通过；缺少 `TEST_DATABASE_URL` 的真实契约启动实测按预期拒绝；小程序 UI/单元测试 133/133 通过。完整七组 HTTP 契约仍需启动同一 `daodao_test` 的 3119 后端和本地 OSS 协议服务后再验收。
- 兼容边界与回滚：只收紧测试入口，不改变业务 API、数据库 schema、Docker 镜像或运行后端；回滚需同时恢复守卫、测试和测试入口脚本，不得恢复对 3001 开发后端的隐式写入路径。
## 2026-10-13 · governance-entry-duplicate-folding

- 版本/日期：`2026.10.13-governance-entry-duplicate-folding-v1`，2026-10-13。
- 变更文档：`README.md`、`docs/文档索引.md`、本模块 CHANGELOG；代码、schema、API 和运行配置未改。
- 文档处理：入口页只保留测试库安全警示与治理导航；当时的数据库、索引、地址簿和 Docker 清理细节继续由环境说明、治理基线和各模块记录承接，不复制为新的现场快照。
- 验证与边界：对照环境文档的 `_test` 隔离规则、治理基线的索引与清理记录，并核对相对链接；本次不以文档折叠证明实时数据库、真机或生产验收。
- 回滚：只恢复入口文字即可；不得把有日期的历史状态恢复为现行事实。

## 2026-10-13 · security-overview-history-status-correction

- 版本/日期：`2026.10.13-security-overview-history-status-correction-v1`，2026-10-13。
- 变更文档：`docs/项目现状总览.md`、本模块 CHANGELOG；认证、静态停放和上传代码、schema、API 均未修改。
- 事实校正：2026-10-02 体检发现改按历史风险描述；对照当前认证验证码消费与微信 `code2session`、静态停放续费/退款校验和通用上传主动内容策略，分别写明已存在的代码约束及未完成的短信、真实渠道、直传路径和生产验收。
- 验证与边界：逐项读取当前路由、策略及关联测试源码，并核对文档差异；本批未运行写入型契约测试、真实短信/微信支付或上传直传回归，因此不把静态代码核对等同于生产安全验收。
- 回滚：仅恢复历史文档表述；不得把旧体检问题再次写成当前仍未修复的事实。

## 2026-10-13 · isolated-http-test-database-lifecycle

- 版本/日期：`2026.10.13-isolated-http-test-database-lifecycle-v1`，2026-10-13。
- 代码与测试：新增临时数据库命名/创建/精确清理库 `scripts/isolated-http-test.lib.mjs`；后端测试默认使用 `daodao_test_run_<标识>`，不再改写既有 `daodao_test`。新增隔离 HTTP 编排器 `scripts/run-isolated-http-tests.mjs`，统一使用 3119、临时数据库和数据库身份探针；小程序非隔离契约入口改为安全跳过。
- 后端边界：测试环境新增仅 test 模式、token 保护的 `/ready/identity`，只返回 `current_database()`，普通健康检查和生产环境不暴露数据库名。
- 验证：临时库真实创建/删除演练通过；后端临时库迁移、seed 与 164 个测试文件 832 项用例通过，结束后只剩 `daodao_dev` 与 `daodao_test`；隔离 HTTP 编排已实际启动 3119 并通过身份校验，随后小程序 P0 在 OSS 不可用的上传步骤失败，失败后临时库仍已清理。
- 兼容边界与回滚：不修改业务 schema、开发库、既有测试库、Docker 镜像或卷；回滚需同时恢复临时库运行器、数据库命名守卫、身份探针、HTTP 编排器及入口文档，禁止恢复对 3001 开发后端的隐式写入路径。

## 2026-10-13 · isolated-http-child-lifecycle-verification

- 代码与测试：隔离 HTTP 编排器新增可验证的 `stopChild`，停止后端后等待 `exit` 事件再执行临时数据库删除；新增子进程回收单元测试。
- 验证：隔离脚本、临时数据库库、后端测试运行器相关测试共 26 项全部通过。
- 兼容边界与回滚：只影响测试编排和清理顺序，不改变业务 API、schema、开发库、既有测试库、Docker 镜像或卷；回滚需保留数据库清理前的进程退出确认，不能恢复未等待退出的删除顺序。

## 2026-10-13 · admin-e2e-api-target-unification

- 测试入口：PC 管理端静态停放套餐 E2E 不再直接拼写完整 `3001` URL；系统账号 E2E 与其他真实 HTTP 用例统一优先读取 `ADMIN_CONSOLE_E2E_API_BASE_URL`，其次读取 `VITE_API_BASE_URL`。
- 清理边界：本批只收口 API 目标配置，不宣称已经完成 PC E2E 的数据库隔离；写入型 E2E 仍须由隔离编排器启动并注入临时 API 地址，不能仅替换端口后连接开发库。
- 验证：精确检索确认上述两个文件不再直接调用 `127.0.0.1:3001/api`；后续需在 PC 隔离编排器接入后执行真实浏览器验收。

## 2026-10-13 · remove-unused-admin-api-wrappers

- 清理：删除确认无仓内调用的 PC 管理端合作方 API 封装 `createPartnerSupplierProduct`、`updatePartnerSupplierProduct`、`listPartnerServiceQuotes`，以及分润付款凭证 URL 纯拼接封装 `commissionSettlementPaymentProofUrl`。
- 保留范围：对应后端合作方接口、分润凭证上传/读取接口、共享类型、数据库模型和合作方侧业务链路均未删除。
- 验证：清理前完成索引预编辑上下文和全仓精确引用核对；清理后执行 PC 管理端类型检查、引用检索和索引刷新。
- 兼容边界：仓库外直接导入这些前端导出的方法需要改用现行 API 或自行构造受控请求；本项目内没有发现此类调用。

## 2026-10-13 · admin-e2e-temporary-database-boundary

- 版本/日期：`2026.10.13-admin-e2e-temporary-database-boundary-v1`，2026-10-13。
- 代码与测试：新增 PC E2E 目标守卫，未通过隔离编排器、指向 3001、缺少本次临时库或身份 token 时拒绝；Playwright 不再启动/复用后端，也不复用已有前端；隔离 HTTP 编排器在数据库身份确认后运行 PC E2E，再运行小程序真实契约。新增守卫和环境传递测试。
- 验证：直接执行 `npm --prefix admin-console run test:e2e -- --list` 已在配置加载时拒绝；隔离相关测试 32/32、PC 类型检查、lint 通过。真实临时库演练已应用 188 条 migration、完成 seed 与数据库身份校验，并运行 PC Playwright 22 项；首次因缺少 Chromium 22/22 未执行成功，安装 Playwright Chromium 后第二次为 6 通过、16 失败，涉及 OSS 不可用、登录限流 429、注册参数 400、页面预期与当前状态不符等，尚未进入小程序真实契约。两次失败后复核均无 `daodao_test_run_*` 数据库残留；这不是完整浏览器验收通过。
- 兼容与回滚：只收紧测试入口，不改变业务 API、数据库 schema、镜像或卷；不能回滚到自动复用 3001 开发后端的 Playwright 配置。

## 2026-10-13 · isolated-pc-e2e-second-run

- 版本/日期：`2026.10.13-isolated-pc-e2e-second-run-v1`，2026-10-13。
- 变更文档：本模块 CHANGELOG；测试夹具：`admin-console/tests/e2e/campsite-bookings.spec.ts`、`admin-console/tests/e2e/payment-review-handoff.spec.ts`、`admin-console/tests/e2e/payment-review-rejection.spec.ts`、`admin-console/tests/e2e/wallet-withdrawal-review.spec.ts`。未改生产代码、数据库 schema 或 API。
- 演练证据：隔离 HTTP 测试使用每次运行专用的 `daodao_test_run_*` 数据库；PC Chromium 22 项中 10 项通过、12 项失败。旅游预订两项和已通过的托管购车、众筹、钱包驳回等用例已越过前轮阻断。演练后只读查询未发现临时库残留；`daodao_dev` 和 `daodao_test` 未作为测试目标。
- 本批修正：两项转账凭证用例曾把纯文本伪装为 PNG，后端返回“文件内容与图片或视频类型不符”；现改用真实 PNG 测试图片和 `.png` 文件名，保留后端文件内容校验。营地已支付用例在临时测试库内为测试客户预置足额钱包余额，保留真实钱包扣款与 API 流程。
- 复测：上述三份夹具修正后的隔离 PC Chromium 再跑 22 项，11 项通过、11 项失败；营地已支付项通过，转账凭证两项由文件校验 400 前进到 OSS 不可用 503。失败后再次只读核对，无 `daodao_test_run_*` 临时库残留。
- 提现断言校正：后端审核通过后，微信账户提现仍需运营人员提交微信转账；页面与失败快照均显示“已通过”和“提交微信转账”。测试改为确认该待执行动作在刷新前后存在，不再错误地断言“已处理”；真实微信转账仍未执行。
- 未完成与兼容边界：其余失败包括售后请求参数、合作/系统账号/停放页面断言、钱包提现状态和 OSS 503；真实 OSS 上传、手机端与第三方支付验收仍未通过。本条不表示整套 E2E 或全面清除已完成。
- 回滚：可恢复两份测试夹具；本条不涉及运行数据、镜像或卷删除。

## 2026-10-13 · account-invitation-contract-alignment

- 版本/日期：`2026.10.13-account-invitation-contract-alignment-v1`，2026-10-13。
- 变更文档：`跨端共享业务定义.md`、本模块 CHANGELOG；测试：`admin-console/tests/e2e/system-accounts-operations.spec.ts`。生产代码、schema 和 API 未改。
- 事实与收口：2026-09-27 已删除移动端自助注册、账号申请审批和相关模型，PC 邀请建号为当前唯一入口；共享定义中的旧候选员工注册描述已校正。PC E2E 不再断言已删除的批量审核按钮，改为核验新增系统账号入口、邀请表单和既有密码重置操作。
- 验证与边界：现行 PC 页面、后端系统路由及既有迁移/模块记录交叉核对；隔离 PC Chromium 首次复跑为 12/22 通过，本项进入邀请抽屉后发现“手机号”与筛选框占位符模糊匹配。定位器收紧为精确名称后再次复跑，本项通过，整套 13/22 通过；失败后无临时库残留。真实账号权限与外部运营流程仍须单独验收。
- 回滚：仅恢复文档和测试断言；不得无依据恢复已删除的申请审批接口或数据表。

## 2026-10-13 · isolated-cooperation-feature-verification

- 版本/日期：`2026.10.13-isolated-cooperation-feature-verification-v1`，2026-10-13。
- 变更文档：本模块 CHANGELOG；测试编排与单测：`scripts/run-isolated-http-tests.mjs`、`scripts/run-isolated-http-tests.test.mjs`。生产默认开关、数据库 schema 与业务 API 未改。
- 原因与范围：合作方/分润 PC E2E 在默认关闭的前后端功能开关下只看到验收提示，无法触达业务接口；隔离编排器仅为本次临时库及其 PC 前端进程打开 `COOPERATION_MANAGEMENT_ENABLED`、`COMMISSION_MANAGEMENT_ENABLED` 及对应 `VITE_` 开关，不改变开发或生产服务配置。
- 验证：单测先在新增断言处失败，再于编排器补齐开关后 4/4 通过；隔离 PC Chromium 复跑为 13/22，通过开关后合作方入口已可见，后续失败来自页面标题、已迁移链接和未开放商城分类的旧断言。开关开启仅表示允许测试，不表示合作分润已可上线。
- 回滚：移除隔离编排器中四个测试专用开关及对应断言；不涉及运行数据。

## 2026-10-13 · media-e2e-login-boundary

- 版本/日期：`2026.10.13-media-e2e-login-boundary-v1`，2026-10-13。
- 变更文档：本模块 CHANGELOG；测试：`admin-console/tests/e2e/media-library-oss.spec.ts`。生产登录限流、OSS 配置和 API 未改。
- 事实：隔离演练中的媒体库用例在断言媒体标题时仍停留登录页；原测试点击登录后立即跳转、没有等待登录完成。当前 22 项测试共用未认证 IP 限流桶，其他 E2E 已使用各自非生产测试命名空间。
- 测试修正：媒体库用例改用隔离后端的真实登录 API 取得会话，并为该次请求使用独立 `x-contract-test` 命名空间；不再依赖页面登录点击后的竞态跳转。OSS 上传仍走真实接口，不伪造成功结果。
- 验证与边界：原浏览器失败快照、前后端登录/限流实现已核对；修正后尚待隔离浏览器复测。隔离环境未配置 OSS endpoint、Bucket 或访问密钥，媒体上传 503 仍可能阻断后续流程。回滚仅恢复测试登录前置步骤。
## 2026-10-13 · docker-runtime-ownership-recheck

- 版本/日期：`2026.10.13-docker-runtime-ownership-recheck-v1`，2026-10-13。
- 变更文档：`docs/项目分域盘点-2026-10-11.md`、本模块 CHANGELOG；代码、schema、API 和 Docker 资源未改。
- 本轮事实：当前没有 dangling 镜像；叨叨房车仍只有一个运行后端镜像，基础镜像供构建、PG16 镜像供数据库运行。新增核对的匿名卷 `e3f09354ddb84ee11506e30c26a06ee4de95021c29a1bb90d45d96027f63ac6f` 被 Paperclip PG17 容器挂载，绝不纳入本项目删除。五个既有未挂载匿名卷归属或可恢复性仍未充分证明，继续保留。
- 验证与边界：Docker 容器、镜像、卷列表与精确卷挂载过滤；只读挂载查看第六个匿名卷目录结构。没有执行 prune、删除或数据库写入。回滚仅恢复文档表述。

## 2026-10-13 · preserved-test-database-cooperation-guard

- 版本/日期：`2026.10.13-preserved-test-database-cooperation-guard-v1`，2026-10-13。
- 变更文档：`AGENTS.md`、`README.md`、`docs/development-environment.md`、`docs/项目现状总览.md`、`docs/contract-sync.md`、`docs/项目治理基线与清理计划.md`、`docs/测试数据初始化与验收清单.md`、本模块 CHANGELOG；代码：三个合作浏览器验收脚本、共享隔离门禁及其测试；schema/API 未改。
- 安全收口：旧脚本不再接受保留库 `daodao_test`，仅允许本地 `daodao_test_run_*` 临时库及隔离令牌；写入前核对 3119 后端身份与临时库一致。历史直接运行说明已撤销。
- 验证与边界：共享门禁 6/6 测试通过，三个旧脚本在指定保留库 `daodao_test` 时均于写入前退出；根 lint、typecheck、test 通过，根测试中的小程序真实 HTTP 契约按隔离规则跳过。三个历史脚本尚未接入自动创建/迁移/播种/清理的统一编排器，本批不宣称浏览器验收可运行，也未触碰 `daodao_dev`、`daodao_test` 或生产数据。
- 回滚：仅能回退到同等安全的临时库门禁；不得恢复允许写入保留库的旧脚本。若需复测，先完成临时库编排并核验结束后清理。

## 2026-10-13 · retire-legacy-test-reset

- 版本/日期：`2026.10.13-retire-legacy-test-reset-v1`，2026-10-13。
- 变更文档：`docs/测试数据初始化与验收清单.md`、`docs/development-environment.md`、本模块 CHANGELOG；代码：`scripts/reset-test-database.mjs` 及其保护测试。schema、API 和数据库内容未改。
- 原因与范围：旧 `db:reset:test-data` 仍可对固定 `_test` 库执行 `migrate reset --force`。现将实际重置脚本改为立即拒绝，保留 npm 入口给出明确停用提示，不再启动 Docker、Prisma、迁移或 seed。测试先证实旧脚本会进入外部命令，再验证停用后临时库、保留库和开发库输入均在外部命令前被拒绝。
- 验证：保护测试 15/15 通过；`npm run db:reset:test-data` 实际返回停用错误、退出码 1；未执行数据库重置。其他写入入口仍须逐项核对，不以本条证明所有旧入口已安全。
- 兼容与回滚：旧命令不再提供一键重建能力；重新实现人工验收数据准备时必须由本次 `daodao_test_run_*` 临时库编排器负责创建、身份核验和清理。不得回滚为可重置保留库的旧脚本。
## 2026-10-14 · v2026.10.14-governance-ledger

- 文档/运行时：新增《项目治理台账（2026-10-14）》，固定当前文档保留层级、Compose 镜像/容器/卷、数据库身份与迁移状态，以及 VIN 清除后的未覆盖边界。
- 验证：通过项目根目录动态解析、`codebase-index` `main/ready` 状态和 Docker/PostgreSQL 只读核验；未执行 `daodao_dev`/既有 `daodao_test` 迁移、Docker 镜像删除或合同/OSS/备份删除。
- 数据库清理：确认无活动连接后，仅回收遗留的 `daodao_test_run_510f0dd3dfcb47ada94111ba` 临时库；`daodao_dev`、`daodao_test` 和系统库未修改。
- 镜像复核：只读检查两个后端镜像的内置迁移目录，旧运行镜像到地址迁移，旧候选镜像到静态停放整价迁移；两者均缺少 VIN 清除迁移，均不能直接作为最终镜像。
- 接口复核：后端与跨端专业 Agent 并行核对注册点、DTO、页面调用、测试和回调边界；治理台账新增双 `/v1` 路径、固定 410 媒体引用写入、售后人工/生产回调、小程序静态停放孤儿封装等候选，不将候选误报为已删除。
- 候选镜像：从当前源码构建 `daodaorv-backend:candidate-20261014`，在一次性临时库完整应用 190 条 migration，验证 `/ready`、公开门店接口与 VIN 列缺失；临时库/容器已删除。旧 `candidate-20261013` 确认无容器引用且只有单一标签后已删除；旧 Compose 运行镜像、基础镜像、数据卷和两个保留库均未切换或删除。旧候选镜像的精确二进制不可由标签恢复，必要时需由对应历史源码重新构建。
- 数据边界：只读复核 `daodao_dev` 三张 VIN 业务表均为 0 行，既有保留测试库的 `Vehicle` 有 2 行 VIN 非空。后者按用户保留要求未迁移或改写，因此“历史 VIN 全部清除”目前尚未成立。
- 回滚/兼容：结果文档为新增治理记录，不改变运行时、数据库或外部资源；历史 migration 和历史证据继续保留。
## 2026-10-14 · v2026.10.14-runtime-and-database-final-fact

- 版本/日期：`2026.10.14-runtime-and-database-final-fact-v1`，2026-10-14。
- 当前事实：`daodao_dev`、既有 `daodao_test` 均为 190 条已完成迁移，未完成/未回滚迁移为 0；业务 VIN 列已清除。迁移前备份及恢复验证记录见 `artifacts/db-backups/vin-clearance-20261014/`。
- Docker：Compose 已显式固定 `daodaorvremote-latest-backend:latest`；该标签已由修正后的 v2 镜像接管。旧运行/候选镜像已删除，构建基础镜像和 PostgreSQL 镜像保留。镜像隔离容器 190/190 迁移、`/ready` 和核心门店接口通过；本机 Compose 3001 端口绑定仍未完成运行启动。
- 验证：根级 `npm test`、`npm run lint`、`npm run typecheck` 均通过；HBuilderX/真机和生产外部渠道仍未验收。

## 2026-10-14 · v2026.10.14-isolated-wechat-build-evidence

- 主责与范围：工具链/DevOps Agent 负责 HBuilderX、微信开发者工具和动态项目路径边界；Codex 负责读取隔离产物、更新治理台账并区分授权、模拟器、真机和生产验收层级。未修改业务 API、数据库、Docker 镜像或保留库。
- 验证：`node scripts/build-wechat-isolated.mjs all` 成功；小程序端和移动管理端均由 HBuilderX/uni-app 编译完成，入口检查通过。主小程序产物包含 11 个主页面、7 个分包，首页为 `pages/index/index`；移动管理端包含 10 个主页面、1 个分包，首页为 `pages/mall/appointments`。H5 构建结果仍分别存在于 `miniprogram/dist/h5/index.html` 与 `mobile-admin/dist/h5/index.html`。
- 微信开发者工具边界：CLI 状态检查显示登录有效、版本关系一致；对隔离主小程序发起导入、打开和首页模拟器编译时，CLI 返回待用户授权任务。未把待授权任务计为模拟器通过，未执行预览推送、上传、真机、真实支付或生产外部渠道验收。
- 文档：更新 `docs/项目治理台账-2026-10-14.md` 与 `docs/项目现状总览.md`，补充隔离微信构建证据、页面入口和用户授权边界；同步修正两份版本化 `.zread/wiki` 操作快照中的固定项目盘符，使其按 `git rev-parse --show-toplevel` 定位项目根。
- 回滚：仅需回退本条结果文档；临时构建目录由脚本生成，不属于仓库业务产物。后续授权操作应继续使用动态项目根定位的临时产物路径，不得写入固定项目盘符。
## 2026-10-14 · v2026.10.14-governance-candidate-audit

- 版本/日期：`2026.10.14-governance-candidate-audit-v1`，2026-10-14。
- 文档：更新 `docs/项目治理台账-2026-10-14.md` 的候选接口与字段裁决。
- 结果：确认根 `/v1` 与 `/api/v1` 双路径仍有兼容/契约证据；PC 帮助、服务工单、售后 API 有真实页面调用；车辆类型 `aliases/legacyLabels` 被四端归一化、筛选、套餐匹配和历史数据使用。本批不删除上述候选。
- 验证：逐项检索后端注册点、四端调用方、测试、seed 与文档；未修改运行代码、schema 或数据库。
- 兼容/回滚：无运行时改动；若未来收口，必须先完成外部消费者确认、存量值迁移和四端回归。

## 2026-10-14 · v2026.10.14-test-database-isolation-guard

- 版本/日期：`2026.10.14-test-database-isolation-guard-v1`，2026-10-14。
- 代码/API：测试数据 mutation guard、后端测试环境构造器和小程序真实 API 合同门禁统一拒绝既有 `daodao_test`，只允许唯一命名的 `*_test_run_*` 临时库；系统测试数据 seed/clear 接口保留，但只能在该临时库环境启用。
- 验证：相关 guard、后端测试编排和小程序合同门禁共 34 项通过；未连接或修改 `daodao_dev`、既有 `daodao_test`。
- 兼容/回滚：这是测试基础设施安全收口，不改变生产业务接口；旧的直接使用 `daodao_test` 的写入脚本必须迁移到临时库，不提供保留库兼容。
# 2026-10-14 数据库与备份收口（用户确认）

- 版本：system-2026.10.14-db-single-dev
- 文档：同步项目现状、开发环境和治理台账；记录 `daodao_test` 删除、唯一保留 `daodao_dev`、迁移后恢复点和已知本地备份清理结果。
- 代码/schema/API：未新增业务接口；Compose 的数据库变量保持 `daodao_dev`，写入型测试继续使用一次性 `daodao_test_run_*` 临时库。
- 验证：PostgreSQL 业务库清单仅剩 `daodao_dev` 与系统库 `postgres`；`daodao_dev` 190/190 migration、`vin` 列 0；迁移后 custom-format dump 和 schema dump 已生成并记录 SHA-256；运行后端 `/ready` 在 3201 返回 ready。
- 兼容边界：不恢复旧固定测试库；历史 migration、changelog 和模板文档保留；外部 OSS/第三方归档未由本机工具操作。
- 回滚：数据库结构回滚使用保留的迁移后恢复点或重新执行前向 migration；旧含 VIN 备份已按确认范围清理，不能从旧文件恢复。
## 2026-10-14 · v2026.10.14-admin-help-agreement-wrapper-cleanup

- 代码/API：删除 PC 管理端 `admin-console/src/api/help.ts` 中已由 PDF 合同与协议中心替代、且后端创建/更新已固定返回 410 的三个客户端封装：`fetchAdminAgreementVersions`、`createAdminAgreementVersion`、`updateAdminAgreementVersion`；同步删除不再被任何客户端引用的 `admin-console/src/api/types/agreements.ts`。
- 保留范围：后端旧协议 GET/410 路由、`AgreementVersion` 数据模型、公开 PDF 协议读取、反馈工单、帮助文章、服务工单和售后回调均保留；本次只清理失效的 PC 客户端表面。
- 验证：先增加导出不存在的负向断言，旧实现下 1 项失败；删除后 `admin-console/tests/help.api.spec.ts` 5/5 通过，精确检索确认仅测试中的负向符号保留；后续需执行 PC typecheck 与全量测试。
- 兼容/回滚：如未来需要旧文本协议管理，必须先明确产品和数据迁移方案，不恢复必然返回 410 的客户端封装；历史文档和后端模型不因本次客户端清理删除。
# 2026-10-14 君子签沙箱凭据只读核验

- 版本：system-governance-2026.10.14.3
- 文档：补充君子签沙箱 API 凭据核验、企业认证状态和第三方归档访问边界。
- 代码/schema/API：无业务代码或 schema 变更；仅调用官方只读连通性、模板列表接口。
- 验证证据：沙箱鉴权与连通性通过；文件模板 0 个、PDF API 模板 1 个；未执行签约、上传、撤销、作废、下载或删除。
- 兼容边界：公开 API 不提供全量合同/归档台账枚举，第三方历史归档仍需管理台或供应商台账逐对象核对；凭据不进入仓库、日志或前端。
- 回滚：文档记录可回退，不涉及运行数据或外部对象。

## 2026-10-14 君子签管理台归档只读盘点

- 版本：system-governance-2026.10.14.4
- 验证：已登录君子签沙箱管理台并只读查看文件管理、成员经办、API 签署管理、签署回调、企业认证回调、文件保全和草稿箱；各业务台账均为 0 条。
- 模板边界：管理台可见 1 个“叨叨车辆租赁合同”API 模板资产；它不是签署实例或归档合同，本批未删除、下载、导出或修改。
- 清理结论：君子签沙箱可核实的第三方合同、签署回调、保全和归档对象为 0 个，因此第三方归档清除范围为 0 个对象；本地合同数据与 OSS 合同前缀的清理结论保持不变。
- 风险与回滚：仅做只读盘点，无外部状态改变；模板仍保留以避免破坏后续模板契约。生产君子签账号/环境不在本次沙箱盘点范围。
## 2026-10-14 · v2026.10.14-database-calling-rules

- 文档：更新 `AGENTS.md`、`README.md`、`docs/development-environment.md`、`docs/Codex项目协作手册.md` 与 `miniprogram/docs/小程序端API.md`，明确唯一持久开发库、无需数据库的检查、按次隔离写入测试、HTTP 身份核对、连接失败关闭及精确清理规则。
- 代码/schema/API：测试编排器在同名临时库存在时拒绝启动；仅在本次建库成功后进入精确清理路径，移除后端测试脚本中的旧复用式建库函数。业务 schema/API、开发库和 Compose 连接不变。
- 验证：新增同名拒绝、非本次创建不删库、测试体异常时清理的失败先行单测；本条最终全量门禁以本批交付时实时结果为准。
- 兼容/回滚：历史验收记录保留为历史；若隔离环境不可用，应报告未运行门禁，不以开发库代替。文档回滚不得放宽写入保护。
## 2026-10-14 · v2026.10.14-ci-isolated-database-workflows

- 变更文档：`docs/github-actions-baota-deployment.md` 与本记录；工作流：`.github/workflows/quality-gate.yml`、`.github/workflows/unified-reception-test.yml`、`.github/workflows/deploy-production.yml`。业务 schema/API 不变。
- CI：三个工作流以 runner 内 `daodao_dev` 作为本机连接源，由仓库编排器按次创建、迁移、seed、核对身份并回收 `daodao_test_run_*`；发布前验证改用根级 `npm test` 并执行 PC 覆盖率门禁。完整测试入口安装锁文件对应的 Playwright Chromium。
- 验证：本地 YAML 解析、`git diff --check` 与 `npm run check:reception`；GitHub Actions 实跑结果以对应 PR 检查为准。
- 兼容/回滚：不更改业务接口或生产数据库；若 CI 回退，须保持写入型测试仅使用按次临时库，不恢复固定测试库或绕过 `/ready/identity`。

## 2026-10-21 · v2026.10.21-local-mysql-node

- 代码/数据库：Prisma 切换 MySQL，独立基线及业务约束迁移，保留原 PostgreSQL 200 条迁移归档；事务锁、JSON/原生 SQL、seed 和临时测试库编排改为 MySQL。新增启动时连接协议、实际数据库身份及 MySQL 8.4+ 版本门禁；后端默认端口改为 3201。会员权益来源保留普通索引，允许一次购买发放多项权益；显式大小写无关搜索用参数化 LOWER 恢复，唯一键继续 binary。
- 本地入口：`dev:all` / `dev:refresh` / `dev:status` 不调用 Docker，只读核对本地 MySQL 迁移状态后启动本机后端及管理端；管理端默认访问 `127.0.0.1:3201/api`，保留环境变量覆盖。原 PostgreSQL Compose 不支持当前 MySQL 后端，不能直接用于启动本工作区。
- 数据证据：转换工具备份经 `pg_restore --list` 检查；182 表、314 行逐行 SHA-256 比对通过，278 个外键关系无孤儿；校正时间字段时显式按 UTC 处理，并兼容 Windows MySQL 元数据表名小写。备份及验证报告在忽略目录 `backend/storage/db-backups/mysql-conversion-2026-10-21T14-11-00-680Z`。未重置开发库，其他项目数据库保持不变。
- 验证：根 lint/typecheck、PC build、Prisma generate 和完整 `npm test` 均退出 0；后端 181 文件/963 项，PC 单元 124 文件/850 项，Chromium 26 项，运行脚本门禁 78 项全部通过，其余端与隔离 HTTP 完成。独立临时库额外通过 MySQL schema/约束/回滚检查并精确清理。索引异常恢复后增量刷新成功、MCP 状态 ready。具体日志和验收边界见 `docs/development-environment.md` 同批记录。
- 文档：更新根 `AGENTS.md`、`README.md`、`docs/development-environment.md`、`docs/项目现状总览.md`、`docs/文档索引.md`、`docs/项目治理台账-2026-10-14.md`；实施计划留档，不作为当前运行事实源。
- 专业协作：前阶段数据库/运行时/测试工具 Agent 分工实施；最终 `local_mysql_final_review`（Code Reviewer）只读审查锁、隔离、启动和搜索，采纳搜索回归发现；`mysql_membership_fix`、`mysql_search_fix`（Backend Architect）分别修复会员和非会员搜索，Codex 独立整合、数据校验及全量验收。未采纳建议：无；生产发布不在本批范围。
- 兼容与回滚：API 和权限契约不变；原库、Docker 卷/镜像及文件副本保留。恢复旧链路需使用改造前代码和 PostgreSQL schema，不能把当前 MySQL 后端直接连旧库。宽泛搜索暂以匹配 ID 中间集组合原筛选，大数据量性能待另行验收。生产数据库迁移、真实支付/电子签/微信及真机不在本批授权范围。
## 2026-10-27 · v2026.10.27-business-domain-hard-reset-design (设计中，未实施)

- 设计：确认采用六大业务域（房车租赁、营地预订、旅行、新车销售、二手车销售、配件）与平台中心分离的架构；用户选择一次性清除供应商/合作方、当前通用分润、众筹及跨域门店/车辆关联。
- 文档：新增 `docs/superpowers/specs/2026-10-27-business-domain-hard-reset-design.md`，记录数据库删除范围、业务域边界、迁移顺序、验收标准和未确认的数据归档边界。
- 状态：仅完成分析和设计，未修改代码、schema、数据库或运行接口；设计文档获确认后才进入实施计划。

## 2026-10-27 · v2026.10.27-business-domain-hard-reset-task1-progress (实施中)

- 代码/API：移除后端众筹、合作方、合作服务、供应商结算和通用分润的路由注册与权限目录；PC 管理端导航、营地/旅行资源和租赁车辆页面不再暴露供应商资料或通用分润配置。
- 契约：营地与旅行管理端类型、表单、更新请求和相关测试删除供应商字段；营地与旅行不再提供供应商产品关联客户端封装。
- 验证：PC 定向测试 3 个文件、15 项通过；PC typecheck 通过；后端 typecheck 通过。后端写入型定向测试因本机 MySQL 用户无权创建 `daodao_test_run_*` 临时库（1044）而未执行。
- 边界：Prisma schema、数据库清理迁移、后端旅行/支付服务中的旧供应商与分润调用、其他客户端孤儿模块仍在后续 Task 1 清理范围内；本条不宣称业务域重构完成。
# v2026.10.27-business-domain-hard-reset-next

- 变更文档：`docs/superpowers/specs/2026-10-27-business-domain-hard-reset-design.md`、`docs/superpowers/plans/2026-10-27-business-domain-hard-reset.md`、本进度账本。
- 代码/schema：删除众筹 Prisma 模型、账户关系、正式/手工验证 seed、后端众筹运行入口、PC 众筹 API/类型/页面和对应测试；同步收口旅行/营地供应商、合作方和通用分润字段及调用。
- 影响范围：仅静态代码、schema 和测试契约；登录态修复、PC `5183`、后端 `39217`、MySQL `13307` 配置未改；未执行数据库迁移。
- 验证：backend/admin-console typecheck、Prisma schema validate、`git diff --check` 已通过；写入型后端测试仍受 MySQL 临时库创建权限（1044）阻断。
- 兼容/回滚：当前项目未正式运营，按一次性清除设计不保留旧众筹/供应商兼容入口；数据库删除迁移必须在剩余 schema 引用清理并核对目标库后执行。
## 2026-11-10 · v2026.11.10-pc-admin-wallet-permission

- 代码/schema：新增迁移 `20261110000100_restore_pc_admin_wallet_permission`，针对已存在但权限快照过期的 `pc_admin` 角色补齐 `finance.wallet.adjust`，并写入管理员审计快照。
- 业务影响：平台管理员可执行用户钱包后台充值与冲正；其他角色权限不变，仍需显式财务权限。
- 验证：迁移应用、平台管理员钱包充值接口和管理端权限显示需在本地开发库及隔离测试库分别核验。
- 回滚：先撤销平台管理员钱包操作权限并保留审计记录，再按审查后的迁移回滚；不删除钱包流水或审计数据。

# 2026-11-11 · system-local-mysql-recovery

- 文档：`docs/development-environment.md` 增加本机恢复结果和进程启动/停止入口。
- 环境/数据：官方 MySQL 8.4.13 独立新目录，恢复 11月10日备份；7条已审查迁移应用成功，原配置、备份及旧目录保留。
- 验证：项目 Prisma 连接成功，开发库迁移 deploy 退出0；临时测试库完整迁移成功并开始真实集成回归。Windows 服务注册/开机自启未完成；没有修改生产环境。
- 回滚：停止本次独立进程，使用保留的原始备份和目录恢复；不得以删除数据目录代替回滚。
