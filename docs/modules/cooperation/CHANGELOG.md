## v2026.12.02-ui-direction-b-batch18 · 2026-12-02

- 按已确认的第十八批合作现场与工单线框落实方向 B。「合作车辆现场服务」「整备维修工单」「服务工单调度」顶栏使用旅途蓝白字。页签同页标注的主题与按钮层级按线框落地，橙色用于当前主操作，次要操作用旅途蓝描边，取消工单用危险描边。
- 现场服务仅在本页传入已有属性 `direction-b-handoff`，复用交接页的验收样式。共享验收组件默认态和交接页沿用现有实现。标题、按钮、状态和费用字段按各页源码保留。
- 工单状态机、验收签署、套餐范围、分润、验收通过后生成执行主体应付款和权限沿用现有规则。API、跨端契约和数据库结构沿用现状。
- 更新移动管理端与合作方模块 CHANGELOG。门禁命令、退出码和核验边界见本批仓外交付说明。需在 HBuilderX 中人工编译验证。
- 撤销本条页面改动提交后，这些页面可回到 `638587e1abbada04b775c917b89739cd137eae43`。

## v2026.12.01-ui-direction-b-batch6 · 2026-12-01

- 小程序合作服务预约按已确认的第六批线框落地方向 B。提交预约为实心主操作，提交报价审核为描边次操作。
- 本批按已确认建议调整移动管理端子页顶栏和同一可视操作区的实心主按钮层级。沿用「平台」及各端原有状态和类型用词，沿用现有 API、字段、业务规则和数据库结构。
- 更新本 CHANGELOG。根目录 lint、typecheck、PC 构建和定向测试的命令及结果见第六批仓外交付证据。小程序和移动管理端需在 HBuilderX 中人工编译验证。
- 撤销本条页面改动提交后，这些页面可回到 `fbe85cfde8e4024ac73b7c3d418c914cb41a4024`。方向 B 工作树回滚点为 `a8df0fee6115b02e426ec4ccbeb790651b604701`。无需回滚数据。

# 合作方与渠道模块变更记录

## v2026.12.04-order-commission-rule-baseline · 2026-12-04

- 按确认后的订单分润规则更新分润方案契约。比例由管理端方案维护，取消平台奖金池和团长身份，商城、营地、旅游分别使用独立业务线方案。
- 收费项是否参与分润只读取收费项的 `excludeFromCommission` 标记，移除按保险、服务费、停车费等名称固定排除的逻辑。
- 分润方案新增退款观察期天数，订单冻结 `commissionRefundWindowEndsAt`，分润触发条件统一为订单完成且退款观察期结束。
- 新增数据库迁移 `20261204000100_commission_refund_window`。已结算退款追回沿用现有幂等调整链路，余额不足的追回闭环仍需专项验收。
- 验证边界：本批未执行生产迁移、真实支付、真实付款或 HBuilderX 编译。

## v2026.12.03-partner-service-vehicle-cases · 2026-12-03

- 更新本记录、`docs/contract-sync.md`、`跨端共享业务定义.md` 和 `miniprogram/docs/小程序端API.md`。PC 和移动管理端新增合作商自助登录、申请和本方查询。员工继续使用原凭证确认、验收和执行。小程序保留绑定档案的只读结算摘要。
- 库内车按执行门店选车辆。执行开始后占用档期至申请租赁结束，提前完结时同事务释放，车辆登记状态沿用车辆库设置。库外车填写车牌并选择返回合作商或直接入库。实际交回后完结，直接入库由执行门店车辆管理员在现有车辆库入库页补资料，建档与完结同事务保存。车辆情况及处置存于服务快照，沿用现有服务单版本、状态及可空车辆关联，新增 MySQL 迁移 `20261203000100_cooperation_service_order_vehicle_cases`，放宽 `CooperationServiceOrder_status_check` 以落库 `pending_partner_handover` 与 `pending_intake`。
- 合作商服务费仅含取还和停车，沿用完结时冻结费率及实际离场停车计费。既有平台主单的履约、支付、退款和分润计算继续沿用原流程。三个生产开关默认关闭。
- 验证：仓库 lint、admin-console / mobile-admin / backend typecheck 通过。PC 合作专项 10 文件 70 项通过（含 partner-applications）。移动管理端 37 项通过。后端纯逻辑 32 项通过。MySQL 合同测试 `cooperation-combined-handover.contract.test.ts`、`cooperation-vehicle-intake.contract.test.ts`、`ops-vehicle-library.contract.test.ts` 共 3 文件 19 项通过；临时库已精确清理。小程序和移动管理端需在 HBuilderX 中人工编译验证。
- 兼容边界为合作商服务申请使用新的自助 API，小程序旧代交接提交路径移除。源码回滚基线为 `ab214465661dad5017a7c948998269cd62837574`。若已应用迁移，恢复旧约束前需按业务流程处置仍在待交接或待入库的服务单，避免旧约束拒绝已有记录。生产数据处置需单独授权。

## v2026.12.03-remove-onsite-h5-jump · 2026-12-03

- 更新 `docs/contract-sync.md`。删除电脑端服务单详情跳转移动管理端 H5 现场单的入口，以及移动端为该跳转增加的打开和登录回跳参数。现场办理继续从待办列表进入，普通登录回跳保持原行为。
- 更新 PC 管理端示例配置和合作服务单页面、移动管理端现场页与登录页、认证 API。未改数据库、迁移或现场办理页面本身。
- 验证范围为仓库 lint、管理端和移动管理端类型检查及相关端测试。HBuilderX 产物需人工编译验证。
- 兼容边界为不再支持电脑端传入现场单号打开移动 H5，回滚可恢复本次删除涉及的源码和文档改动。

## v2026.12.02-commission-cooperation-fix · 2026-12-02

- 更新本记录和 `docs/contract-sync.md`。修复车辆编辑来源主体保存、分润方案及分账主体选项权限、跨角色分账筛选、完单费用对照、服务单筛选和移动现场定位。
- 小程序补齐分润及交接刷新检查，并增加托管收益逐单只读详情。移动管理端交车完成后返回待回收，并保留组合单停车办理。
- 新增分润范围内的只读选项 API。无数据库结构或迁移变更。隔离分支生产开关默认保持关闭，小程序和移动管理端需在 HBuilderX 中人工编译验证。
- 验证通过仓库 lint、四端 typecheck 和 PC 构建。后端专项 23 项通过，隔离 MySQL 临时库已核验清理。PC 专项 49 项及小程序、移动管理端专项通过。移动 H5 带单登录实点与真机未验。
- 本轮源码回滚点为 `00d6df9476b29c5017a25eaabbea238dd083a3d4`，整批回滚点为 `a8df0fee6115b02e426ec4ccbeb790651b604701`。回滚需同步撤回 PC、后端及两移动端代码，无需迁移或重写业务数据。

## v2026.12.02-commission-cooperation · 2026-12-02

- 变更文档包括本记录、`docs/contract-sync.md` 和 `miniprogram/docs/小程序端API.md`。
- 实现范围。合作方档案、取还与停车收费规则、组合服务单、外部订单代交接与现场履约。服务费规则新建金额留空，平台主单和外部订单号互斥。
- 兼容边界。隔离分支上的已确认页面结构，生产开关保持关闭，原历史迁移保留。小程序、移动管理端需在 HBuilderX 中人工编译验证。
- 回滚点为 `a8df0fee6115b02e426ec4ccbeb790651b604701`。若隔离库已应用新迁移，优先删除该次测试库并复验。真实环境数据处理及回滚需另行授权。

## v2026.12.01-ui-direction-b-batch5 · 2026-12-01

- 小程序合作车辆交接按已确认的第五批线框采用暖白背景和白卡片，首个可查看任务使用实心按钮，其他查看按钮及刷新、加载更多使用描边。保留既有交接类型、状态和跳转。分页测试仅补充展示所需的 Vue 计算属性模拟。
- 更新本 CHANGELOG。验证记录见第五批仓外交付证据，包含根目录 lint、受影响三端检查、PC 构建及相关定向测试。小程序和移动管理端需在 HBuilderX 中人工编译验证。
- 沿用现有 API、跨端契约和数据库结构。可撤销本批提交恢复父提交 `bbf06ba4a79dc01eec9ffee40354ea8c4af95169` 的页面。方向 B 工作树回滚点为 `a8df0fee6115b02e426ec4ccbeb790651b604701`。无需回滚数据。

## v2026.11.27-service-work-order-office · 2026-11-27

更新《重建需求与开发计划》和《跨端契约现状》。微信工作台新增服务工单调度。PC 与微信共用工单发布、指派、验收、退回和取消事务。微信实时检查 `fulfillment.dispatch` 及门店范围，重新指派释放原接单人，执行人员可查看整改说明。沿用现有数据库结构。隔离后端专项 11 项通过，已核对微信开发产物包含调度页面。真机预览凭证和跨角色操作仍待验。回滚可撤下调度页面及微信管理路由，保留已写入的任务和审计。

## 2026-10-17 · cooperation-service-v1

- 业务规则：合作服务预约按订单来源自动决定结算方向。外部订单关联外部订单号和合作商/代理商车辆，形成平台应收；平台订单关联平台订单、真实车辆和服务门店，形成合作门店应付。页面不再手填付款责任方、车辆来源方或报价。
- 采购流程：维修、维保、营地和旅游采购统一为询价→供应商报价→确认报价→采购订单→履约任务→平台验收→供应商应付；验收不通过退回原采购单并复用原履约任务整改，不重复生成工单或应付。整备继续使用固定价门店任务，不进入询价。
- 代码/schema/API：新增预约订单来源、平台订单、车辆和结算方向字段；采购订单关联统一履约工单；服务预约校验平台服务目录、订单/车辆/门店一致性并自动创建履约工单；报价确认自动创建采购订单和唯一履约任务。
- PC：预约页从平台服务目录读取可预约项目；平台订单自动带出车辆和门店，外部订单选择服务门店和车辆；采购履约详情可定位询价和履约工单；表格使用内部横向滚动。
- 验证：后端合作预约/采购询价专项使用 `daodao_test_run_*` 临时库通过；PC 服务中心运行测试覆盖平台订单、外部订单真实选择与提交、采购履约关联和证据权限；后续需在 Docker 重建后复核 `/ready`、`/ready/identity`、开发库迁移状态，并完成浏览器验收。
- 兼容、回滚：保留历史预约和旧字段读取边界，不重置 `daodao_dev`；回滚需同步撤回本次 schema/migration、API、PC 表单和测试，不删除已有预约、询价、采购、履约或结算记录。

## 2026-10-16 · docker-runtime-rebuild-and-ownership-v1

- 版本/日期：`2026.10.16-docker-runtime-rebuild-and-ownership-v1`，2026-10-16。
- 根因：Docker CLI 和 Docker Desktop 实际已安装；部分失败来自 Linux 引擎暂未就绪，另有旧工作区与当前工作区共用 Compose 项目名/固定容器名，导致 PostgreSQL 容器工作目录标签指向旧 checkout；后端容器也可能停留在旧镜像。
- 代码：新增 `scripts/docker-dev-up.mjs` 并将 `npm.cmd run docker:up` 固化为唯一容器刷新入口。流程检查 `desktop-linux`、启动并等待 PostgreSQL healthy、核对 Compose 工作目录、只读检查迁移、显式 `--build` 重建后端并等待 `/ready`。不删除数据卷、不自动 reset/seed、不在 pending migration 时自动部署。
- 文档：补充 `docs/development-environment.md` 的 Docker Desktop 启动、上下文、端口、镜像重建、旧容器归属、错误分类和安全边界；更新项目现状中的当前运行事实。
- 实测：当前 Docker Desktop 4.94.0 / Engine 29.8.2，`desktop-linux`；当前 PostgreSQL 容器工作目录为 `D:\codex-xm\daodaorv` 且 healthy，后端镜像在本次源码状态下重新生成，`3201 -> 3001`，`/ready` 返回 200，198 条迁移 up to date。
- 处理边界：为纠正旧 checkout 容器归属，仅删除了旧 `daodao-postgres` 容器实例并保留原数据卷，随后由当前 Compose 重建容器；没有执行 `down -v`、卷删除、数据库 reset、seed、发布或生产操作。

## 2026-10-16 · information-architecture-implementation-v1（验收中）

- 版本/日期：`2026.10.16-information-architecture-implementation-v1`，2026-10-16。
- 文档：设计规格、实施计划、`docs/contract-sync.md`、本记录；完成后回填现状、共享定义、开发环境及唯一需求入口。
- 代码/API：档案权威来源与经营分页、本人双关系、履约面板、目录标准、统一开关及三菜单正在实现；无新增 schema/migration，尚不声明整个流程完成。
- 协作：Boole（车辆关系）、Parfit（PC 档案）、Noether（服务履约）、Socrates（服务目录）、Chandrasekhar（运行脚本）；Codex 整合导航、权限与验收，Euclid 独立审查导航并发现开关覆盖遗漏，Hypatia 负责修复。
- 验证：导航首轮 57/57、后续入口专项 9/9；根 lint 通过（855 文件、0 阻断、0 存量警告）。中途 typecheck 发现面板接口仍待集成，未用专项结果宣称整体通过。
- 运行/风险：当前 3201 ready200、未登录询价401，不能将旧截图404归因为当前旧容器；开发库198迁移已同步。本地仅开启合作管理，未开启支付或真实付款；容器更新前仍复核迁移。自动写测试只允许临时库。
- 回滚：仅撤回本批作用域文件及本地合作开关，不覆盖 `http.ts` 和 `.env.example` 原有改动；不删业务数据、历史快照、证据或审计。

## 2026-10-16 · information-architecture-plan-v1

- 版本/日期：`2026.10.16-information-architecture-plan-v1`，2026-10-16。
- 文档：新增 `docs/superpowers/plans/2026-10-16-cooperation-information-architecture.md`；补充本目录设计规格的后端审查结论及书面规格确认状态，更新本记录。
- 范围：形成六项实施任务，明确 API/组件接口、文件分工、失败测试及隔离验证；纳入共享目录边界、布尔查询、编码/版本及启动迁移风险。
- 专业协作：产品流程 James、后端/API/运行 Carson 已完成只读审查；采纳共享标准与交易执行分离、经营唯一入口、跨页权限隔离及迁移前置检查。不把不可连接时的旧镜像假设当确定根因。
- 代码/schema/API：本批仅规格补充与计划，接口形态为实施目标，尚无产品代码、数据库或运行配置修改。
- 验证/兼容/回滚：已检查实际 API 实现与测试入口，未执行写测试；计划待审阅和执行方式选择。撤回本批文档即可回滚，不触碰开发库和用户已有修改。

## 2026-10-16 · information-architecture-spec-v1

- 版本/日期：`2026.10.16-information-architecture-spec-v1`，2026-10-16。
- 变更文档：新增本目录 `信息架构与履约调整规格.md`，更新本 CHANGELOG。
- 内容：将已确认聊天方案整理为三菜单职责、档案内车辆与经营、服务定义与具体履约边界、固定价整备、供应商采购、本地开关及运行一致性、四端验收标准。
- 代码/schema/API：本批仅设计规格，无业务代码、数据库、接口或运行配置变更；规格待用户书面审阅，未进入实现。
- 验证：定向核对 PC 导航、档案开关、服务中心及服务目录源码和后端 profile 读取逻辑；未运行本批功能测试，不以旧专项记录宣称新页面或运行故障已修复。
- 兼容/回滚：保留已有预约业务及财务事实，旧入口清理须先核对四端引用；撤回本规格及本条记录即可回滚文档，不涉及开发库及其他未提交改动。

## 2026-10-16 · procurement-fulfillment-and-source-boundary-v1

- 版本/日期：`2026.10.16-procurement-fulfillment-and-source-boundary-v1`，2026-10-16。
- 变更文档：`docs/contract-sync.md`、本 CHANGELOG；车辆来源口径同步保持在 `跨端共享业务定义.md`。
- 业务与 API：车辆来源不新增“产权方”，代理商与合作商、托管车主一样可以作为车辆来源；代理商自供车使用 `agency + vehicle_source`，平台分配经营使用独立 `agency + operator`，来源、经营、分销不合并。选定维修/维保/营地/旅游报价后自动生成采购履约单，整备继续走固定套餐任务。
- 履约与财务：合作方可查看本人采购履约单、上传私有完工照片/视频并提交完工；平台验收后才生成 `supplier_procurement` 应付。完工证据必须由当前合作方上传、匹配采购履约单私有媒体目录，并通过私有读取授权。
- PC：平台询价页增加采购履约列表、状态筛选、完工说明/证据数量和验收入口；合作方工作台增加本人采购履约和完工提交入口。
- 风险修正：平台余额 guard 纳入 `operator` 经营分润，避免实际已入账而余额仍被高估。
- 回滚与验证：本批不发布、不推送、不写入 `daodao_dev`；回滚需同步撤除采购履约页面、接口、媒体域契约和应付来源，不删除已形成的询价/审计记录。需完成后端采购履约专项、来源/经营分润专项、PC API/构建及根 lint/typecheck 验证。
- 交付状态：本轮合作业务代码、PC/移动相关契约、采购履约退费调整和整备固定价边界已完成专项验证；剩余仅为 HBuilderX、微信开发者工具、真机、真实 OSS、生产支付、真实付款及正式生产迁移等外部环境验收，不将其误记为代码未交付。

## 2026-10-15 · vehicle-operating-assignment-workbench-v1

- 版本/日期：`2026.10.15-vehicle-operating-assignment-workbench-v1`，2026-10-15。
- 变更文档：`docs/contract-sync.md`、`跨端共享业务定义.md`、`docs/后续开发目标与执行计划.md`、本 CHANGELOG。
- 业务与 schema：不新增“产权方”；车辆来源仍只有平台自营、合作商、代理商、托管车主。代理商既可作为 `agency + vehicle_source` 供车，也可作为 `agency + operator` 承接平台分配车辆。新增 `VehicleOperatingAssignment`，同车单时刻最多一个有效经营分配，显式转配/收回保留历史且不修改车辆来源字段。
- API/权限：新增平台管理的首次分配、转配、收回接口；新增合作方 `GET /api/v1/cooperation/my-vehicles` 只读接口及 `cooperation.vehicles.self` 权限。合作方页面只展示来源车辆和经营车辆，不提供录车、改车或分配操作。
- 分润：经营分配归因使用 `relationRole=operator`，订单结算可与来源方、分销渠道同单生成独立分录；既有订单快照不回写。分配资格要求主体 active 且同时具备 `agency`、`operator`。
- 整备边界：整备仍走固定套餐任务；门店发布、合格人员接单、照片/视频完工和验收/整改，不进入维修、营地、旅游的询价报价链路。
- 验证：经营分配隔离合同 4/4；订单来源/经营分润专项 4/4；PC 合作方工作台/导航/API 专项 11/11；平台经营分配 API/导航专项 2/2；平台页隔离真实浏览器验收 26/26；PC 全量 116 个文件、783 项通过；根 lint/typecheck 通过；验收日志为 `output/cooperation-operating-assignments-browser-final-rerun2.log`。
- 专业协作：本批原计划主责专业 Agent 因模型容量错误未产生改动；Codex 主责实现、测试和整合，未假称已有 Agent 交付。
- 兼容/回滚：未向 `daodao_dev` 写入自动化测试数据，未发布、推送或付款。回滚需同时撤除经营分配表/接口、本人车辆页面/菜单/权限、分润 `operator` 分支和对应文档；既有车辆来源和历史订单快照不通过删库回滚。

## 2026-10-15 · agency-source-authority-v1

- 版本/日期：`2026.10.15-agency-source-authority-v1`，2026-10-15。
- 变更文档：`docs/contract-sync.md`、`跨端共享业务定义.md`、`docs/后续开发目标与执行计划.md`、本 CHANGELOG。
- 业务与代码：新增独立 `agency` 主体身份，代理商可提供车辆；来源候选和保存均要求有效 `agency` 与 `vehicle_source`，保留 `distributor` 渠道语义，不增加产权方。通用资源禁止新增、停用车辆来源，归因解析匹配 `Vehicle.sourceType/sourceOwnerId` 且重验全部资格，错误遗留关系不进入新来源分润。
- API：新增来源分成条款 `PATCH .../partners/:id/resources/:bindingId/source-terms`，只维护当前有效来源关系的比例/有效期，车辆行锁后重读来源、关系及资格，同事务记录原因和前后审计，不提供创建/换绑能力。主体或来源变化返回 409，不改写既有订单快照。无新增 schema/migration，不自动把历史分销身份改为代理商。
- 专业协作：Hooke 负责后端身份/来源审查，采纳 AND 资格、权威来源过滤和补齐合法条款维护入口；Fermat 负责 PC 身份、来源表单、只读绑定约束和条款操作；Codex 实现后端、隔离合同回归和最终整合。经营分配表/接口、经营收益叠加规则及门店代理身份切换不在本批混改。
- 红绿与验证：已复现分销身份被当作代理商、独立 agency 不受支持、通用来源旁路及条款路由缺失，再实现修复。后端来源/管理/询价/分润专项 29/29；PC 专项 48/48，全量 781/781，根 lint/typecheck 及 PC build 通过。浏览器顺序复测 24/25：新增代理商自供车、PC 来源条款修改为 1200 基点、修改后来源不变通过，截图已检查；旧门店表单用例找不到“开始营业”仍失败。初次高并行验证曾有本人用例加载等待和营地事务超时，顺序复测均通过，不因此宣称性能验收完成。
- 测试隔离修复：来源档案测试夹具移除已失效 `type/description` 字段及吞掉 Unknown argument 的回退，确保每例真实重置来源；新增历史快照断言自建订单，不依赖可能被其他测试删除的种子订单。已有订单快照保留测试使用自建持久化快照 fixture，不替代新订单全流程与并发撤权验收。所有可写测试由编排器创建并清理临时 `daodao_test_run_*` 库，未向开发库写入测试数据。
- 证据与最终门禁：`output/cooperation-agency-final-focused.log`、`output/cooperation-agency-pc-focused.log`、`output/cooperation-agency-pc-all-final.log`、`output/cooperation-agency-browser-final.log`、`output/cooperation-agency-typecheck-final.log`、`output/cooperation-agency-pc-build-final.log`。根 `npm test` 最终复测后端 882/884，仅 `admin-stores.contract.test.ts` 的 creates cities and stores / returns store detail and updates profile fields 两项仍因当前门店归属契约返回 400 而未过；未改其他任务门店实现或放宽断言，后续端因根串行门禁未执行到，PC 与浏览器另行运行。根日志 `output/cooperation-agency-final-gate-rerun.log`；不能把专项通过视为整个持续目标完成。
- 风险/回滚：不迁移开发库、不写生产数据、不发布或付款。暂停主体或任一来源资格后顺序执行的新归因会排除来源，但撤权与订单提交的严格并发屏障尚未建立。历史订单快照不回填；若回滚，来源资格及 PC 编辑入口须一起撤回，保留新建 agency 身份和审计记录，不通过删库/批量改分销身份回滚。本人车辆、经营分配、整备和采购全链路仍在原持续目标中。

## 2026-10-15 · partner-inquiry-workbench-v1

- 版本/日期：`2026.10.15-partner-inquiry-workbench-v1`，2026-10-15。
- 变更文档：`docs/contract-sync.md`、`docs/后续开发目标与执行计划.md`、本 CHANGELOG。
- 代码/API：新增合作方 PC 本人询价 API 封装、`/partner/service-inquiries` 页面、菜单及 `cooperation.inquiries.self` 目录权限；有效绑定合作方自动获得本人入口，不增加平台管理权限，实际请求仍实时检查主体状态与邀请。支持分页、状态筛选、本人报价、金额元/分校验、截止与选定禁改、防重复提交、失败保留草稿并刷新。无新增 schema/migration。
- 资格修复：服务能力指定门店且未配置独立 `storeIds` 时按 PC 明示语义沿用主体范围；显式子范围继续收紧，非法或空配置拒绝，不能扩大主体门店权限。候选、发布、回复、选定共用规则。
- 整备边界：合作方档案报价下拉排除整备，保存动作防御拒绝残留 `cleaning` 值；保留整备服务能力登记及既有归属门店显示，说明固定套餐任务入口。
- 红绿与验证：先复现默认能力被排除、非法子范围被放行、本人权限缺失、导航入口缺失及整备报价残留，再实现修复。后端询价/服务能力/本人收益专项 20/20，Codex 独立 PC 专项 29/29、PC 全量 762/762，根 lint/typecheck 和 PC build 通过。隔离浏览器 23/24，新增供应商真实登录、报价 `123.45元→12345分`、平台选定后刷新保持金额且禁改通过，截图已检查；失败仍为旧门店表单用例找不到“开始营业”。移动端常规测试 200/200 与 smoke 守卫 3/3、小程序常规测试及隔离真实 HTTP 契约、移动端隔离就绪/数据库身份探针均通过；后者不等同整备现场全流程或真机验收。各次写测试由编排器创建并清理临时库，未写开发库。
- 总闸门边界：根 `npm test` 后端 879/881，剩余 `admin-stores.contract.test.ts` 新增/编辑两项因门店归属新契约返回 400 未通过；本批不覆盖其他工作区门店改动或放宽业务校验。根链路因此未执行后续端，PC 全量与移动/小程序常规测试另行运行，不能标记完整门禁通过。日志：`output/cooperation-workbench-full-gate.log`、`output/cooperation-inquiry-workbench-contracts.log`、`output/cooperation-workbench-pc-focused.log`、`output/cooperation-workbench-pc-all.log`、`output/cooperation-workbench-browser.log`。
- 专业协作：Hooke 负责资格/权限只读审查及 PC 整备报价清理；Fermat 负责本人询价页面、封装和 runtime 测试；Codex 实现资格、权限、导航，独立运行测试、增加真实浏览器闭环并整合文档。采纳主体范围优先、显式子范围不回退及选定后只读；跨主体车辆转配和收益叠加不在本批擅自开放。
- 未完成/回滚：本人车辆与获配车、独立代理身份和经营分配、整备套餐管理/移动发布/通知/视频、采购履约应付及全量财务验收仍是原目标未完成项。本批未迁移开发库、未发布或付款；回滚需撤除新增本人页面/菜单/权限及对应封装，保留询价、报价和审计记录，不通过删库回滚。索引查询出现超时，最终刷新/复核结果须单独补记，不能以旧 ready 认定新文件已收录。

## 2026-10-15 · procurement-inquiry-and-cleaning-scope-v1

- 版本/日期：`2026.10.15-procurement-inquiry-and-cleaning-scope-v1`，2026-10-15。
- 变更文档：`docs/contract-sync.md`、`docs/后续开发目标与执行计划.md`、本 CHANGELOG。
- schema/migration：完成 `CooperationServiceInquiry/Response` 关联、邀请状态及可空待报价金额、选定快照；新增 `20261015150000_cooperation_service_inquiries`。仅在隔离临时测试库迁移，不迁移开发库。
- API/页面：新增平台定向采购询价、有效供应商候选、本人报价回复、报价选定与取消；按账号、有效能力、合作门店、截止及状态隔离，供应商不返回其他报价或选定快照；回复与选定/取消通过父行锁串行化。PC 增加供应商采购询价页面和菜单，选定不生成付款或应付。
- 整备安全：必须选门店和数据库启用套餐，阻断客户端自填快照；按目录的服务/门店组合过滤可抢整备单；接单条件精确比较读取时执行目录，变更后冲突而非覆盖新指派；旧平台及合作方报价接口禁止整备。补套餐权限钩子，PC 整备提交不携带残留执行主体。
- 验证证据：本批六个后端专项文件 28/28（含营地/旅游、并发选定、来源绑定及整备范围）；PC 全部单测 733/733（询价接口 2 项）；根 lint/typecheck、PC build 和 Prisma validate 通过。隔离 PC 浏览器复测 22/23，通过新增询价页真实列表及供应商候选请求；门店表单旧用例找不到“开始营业”失败，未修改其他工作区门店页面以掩盖失败。
- 总闸门边界：根 `npm test` 在后端停下，初次 874/879，失败涉及来源关系旧断言、门店两项、租金和钱包两项；来源断言已按新需求修正并专项复测。租金/钱包两组单独运行 33/33，表明仍需排查全量执行中的跨用例状态影响，不能视为全量通过。移动端与小程序及完整隔离 HTTP 未在根命令中执行到。日志：`output/cooperation-goal-verification.log`、`output/cooperation-focused-tests.log`、`output/cooperation-pricing-isolation.log`、`output/cooperation-pc-tests.log`、`output/cooperation-pc-isolated-rerun.log`。
- 专业协作：后端/权限 Agent Hooke 只读审查整备门店泄露、套餐伪造和接单/指派竞态；采纳前两项修复及第三项精确比较更新方案。Codex 实现并独立运行隔离合同测试；未以 Agent 静态结论代替动态验证。
- 未完成：供应商 PC 工作台、采购履约与应付、整备套餐管理/移动发布/通知/视频、来源与经营分配全链路及财务完整验收。HBuilderX、真机、外部通知和正式资金渠道未验收。
- 兼容/回滚：不增加产权方，不回写历史分润。回滚需同时撤下新增页面、路由和接口，保留已形成的询价及审计数据；不得通过删除开发库或业务记录完成回滚。既有开发库尚未应用新增询价迁移，旧运行后端未自动更新。

## 2026-10-15 · store-ownership-profile-view-v1

- 版本/日期：`2026.10.15-store-ownership-profile-view-v1`，2026-10-15。
- 代码/API：合作方档案新增只读“归属门店”数据，读取 `Store.ownerPartnerId` 关系并返回城市、门店类型、状态和异地还车资格；不复用合作方的服务覆盖门店列表。
- 验证与边界：后端与 PC typecheck、PC 构建通过；合作方归属门店的隔离 HTTP 合同及完整浏览器验收尚待补充。

## 2026-10-15 · fixed-service-package-work-order-v1

- 版本/日期：`2026.10.15-fixed-service-package-work-order-v1`，2026-10-15。
- 业务规则：整备清洁使用平台维护的固定套餐和固定执行价；平台或门店发布任务时选择启用套餐，执行人员接单、上传照片/视频、提交完工，门店/平台验收或退回整改。整备不进入询价、报价和比价流程。维修、营地、旅游路线仍保留各自的报价或采购边界。
- 代码/schema/API：新增 `ServicePackage` 固定整备套餐模型和迁移；新增 `/api/admin/v1/service-packages` 查询/创建接口；整备工单发布支持 `packageId`，服务项目、版本和固定金额写入工单需求快照；车辆来源规则允许代理商作为车辆来源方，车辆来源绑定统一使用 `vehicle_source` 关系。
- 执行规则：整备发布不绑定具体执行主体；所有符合门店和服务目录范围的整备人员均可看到待接单工单，首位接单者在事务中自动绑定执行主体。维修等服务仍按原规则要求指定执行主体；车辆来源变更不影响已有独立代理经营关系。
- 前端：PC 统一服务工单发布页增加整备套餐选择，选择套餐后自动带出固定执行价且不再要求选择执行主体；移动管理端展示套餐名称、固定价格和服务项目，并继续复用接单、证据上传、完工提交和退回整改链路。
- 验证：后端 typecheck、PC/mobile typecheck、根 lint、固定套餐价格与车辆来源规则单测、服务工单合同测试 9/9、PC 隔离浏览器测试 22/22 通过；写入型测试均通过仓库临时 `daodao_test_run_*` 测试库编排器运行。
- 兼容/回滚：新增表和接口为增量变更；旧维修工单不要求套餐；若回滚应用代码，迁移表和既有工单数据保留，不删除历史服务工单或结算记录。

## 2026-10-14 · v2026.10.14-service-vehicle-copy-no-vin

- 版本/日期：`2026.10.14-service-vehicle-copy-no-vin-v1`，2026-10-14。
- 变更文档：本 CHANGELOG、`docs/项目治理台账-2026-10-14.md`。
- 代码/schema/API：PC 合作服务预约提示改为选择所属门店车辆并核对车牌；后端参数错误提示不再要求或提及车架号。请求校验规则和业务 API 不变。
- 验证：根 lint/typecheck 通过；尚未做合作服务预约页浏览器手工复核。
- 兼容/回滚：仅中文提示文案变化，不恢复旧 VIN 口径或数据库字段。

## 2026-10-13 · isolated-pc-cooperation-contract-check

- 版本/日期：`2026.10.13-isolated-pc-cooperation-contract-check-v1`，2026-10-13。
- 变更文档：本模块 CHANGELOG；页面：`admin-console/src/modules/cooperation/CommissionSettlementPage.vue`；测试：`admin-console/tests/e2e/cooperation-commission-settlement.spec.ts`。schema、API 和默认功能开关未改。
- 现行契约：隔离浏览器开启合作/分润测试开关后，合作方入口可见；结算中心内的当前页标题为“分润管理”，分润基础资料仅含合作方档案与分销渠道码。商城交易当前开放全部、新车、二手车、寄售成交四类；配件库存、物流和维修服务尚未开放。
- 测试收口：删除对旧标题、已迁走的供应商底价链接及未开放商城商品/配件交易页签的断言，保留合作方、分润接口请求、销售交易分类和错误响应核查。最近一次隔离 PC Chromium 为 13/22 通过，收口后的该用例尚待复测。
- 页面字段校正：平台分成输入值仍为 0–10000 基点，原标签误写“%”；现明确标记“基点”并同步展示当前百分比，避免把 7000 基点误读为 7000%。不改变提交值或后端分润算法。
- 验证与边界：以当前页面、浏览器失败快照和项目后续开发计划对照；未将测试开关视为正式上线许可。真实结算、订单分润和第三方资金链仍需独立验收。
- 回滚：仅恢复测试断言；不恢复旧业务入口或修改资金数据。

## 2026-10-13 · historical-identity-channel-record-folding

- 版本/日期：`2026.10.13-historical-identity-channel-record-folding-v1`，2026-10-13。
- 变更文档：`docs/后续开发目标与执行计划.md`、本模块 CHANGELOG；代码、schema、API 和运行配置未改。
- 文档处理：将计划中重复的 2026-09-21 身份停用/渠道防绕过执行小节折叠；现行身份与渠道归因行为继续由 `docs/contract-sync.md` 说明，历史验收曾覆盖身份停用与恢复、无分销身份拒绝建码、停用分销身份后不归因、有效合作门店渠道可用。历史订单快照不回填或重算，真实历史订单抽查及资料到结算浏览器完整流程仍须独立验收。
- 验证与边界：核对原小节无站内标题锚点引用、现行契约与项目现状的承接段落；上述用例是历史覆盖记录，本批未重新运行契约或浏览器测试。
- 回滚：可恢复原计划小节；不涉及订单、归因关系、数据库或部署回滚。

## 2026-10-13-cooperation-client-orphan-audit

- 版本/日期：`2026-10-13-cooperation-client-orphan-audit`，2026-10-13。
- 变更文档：`docs/项目分域盘点-2026-10-11.md`、本模块 CHANGELOG；本批未删除客户端封装、后端路由或数据库对象。
- 事实：`createPartnerSupplierProduct`、`updatePartnerSupplierProduct`、`listPartnerServiceQuotes` 在 PC 客户端只有定义，没有仓内页面、组件、测试或脚本引用；对应后端合作方管理路由仍注册，合作方侧服务报价读取链路仍存在。
- 清理：删除上述三个无调用的 PC 客户端 API 封装；保留后端合作方管理路由、共享业务类型及合作方侧服务报价链路。删除范围不包含数据库模型或后端接口。
- 验证：删除前通过 `codebase_edit_context` 和全仓精确检索确认无仓内调用；删除后需通过 PC 管理端类型检查和再次精确检索确认无残留。
- 清理边界：候选仅限 PC 客户端孤儿封装；不能据此删除后端接口、共享类型、权限或合作方侧链路。删除前须复核动态调用和外部调用方。
- 验证：精确搜索导出符号、端侧引用、后端路由和合作方侧调用；未执行删除或写库测试。
- 回滚：若后续确认仍有页面需求，仅恢复客户端导出封装和对应测试，不恢复无调用的重复后端别名。

## 2026-09-30 分润方案菜单归属收敛

- 版本：2026.09.30-commission-navigation-consolidation
- 变更文档：`docs/modules/cooperation/CHANGELOG.md`；管理端导航以 `docs/contract-sync.md` 当前统一结算入口契约为准。
- 代码/API/schema：移除“合作与服务”下指向 `/finance/commission` 的重复菜单；分润配置、订单分润和分润结算单统一从“财务资金 → 对账与结算中心 → 分润管理”进入；不同资金台账和权限继续独立，不改变 API、数据结构及路由重定向。
- 验证：`admin-console` 导航专项测试 48 项通过；`npm.cmd run typecheck` 通过。
- 兼容边界：旧 `/finance/commission` 路由保留重定向，供已有书签与内部跳转使用；只有一个侧边栏入口。
- 回滚：恢复合作菜单项并同步更新导航测试；不涉及数据库回滚。

## 2026-09-30 执行主体与统一工单事务收口

- 版本：2026.09.30-unified-service-work-order-finalize
- 代码/schema/API：执行主体服务关系最终以 `ServiceCatalogItem` 目录项为唯一事实，删除运行时旧服务类型列；合作服务预约、售后异常和人工任务统一回链 `ServiceWorkOrder`。移动端整改重接、PC 退回整改与取消均在行锁事务中完成状态更新和审计写入；四端统一服务编码、来源快照和工单进度契约。
- 数据库：新增 `20260930140000_executor_catalog_finalize`，去重执行主体关系、强制目录外键非空、设置复合主键并以 `RESTRICT` 防止目录误删；迁移报告增加未知服务类型和重复关系核对边界。
- 验证：结构索引刷新完成并确认分支 `codex/支付` 就绪；Prisma generate、backend typecheck、合作服务/能力/工单合同测试、PC/mobile typecheck 与 lint、小程序 UI/契约测试、开发库 `prisma migrate deploy` 通过。
- 兼容/迁移边界：历史工单、预约、售后异常及费用/分润台账保留；旧服务类型只允许作为历史快照读取，正式/生产库迁移前必须先运行迁移报告并人工处理未知类型与重复关系；未验证微信开发者工具、真机、Docker 运行态和生产迁移。
- 回滚：回滚应用代码并停止执行最终迁移；不得删除历史工单或结算记录，数据库结构回退须由 DBA 依据备份和迁移窗口执行。

## 2026-09-29 合作服务与履约售后统一工单

- 版本：2026.09.29-unified-service-work-order
- 代码/schema/API：新增统一服务目录与合作方服务能力；合作预约自动创建服务工单；售后异常现场任务回链服务工单；新增来源唯一约束、目录版本和四端进度字段。
- 验证：Prisma schema/client、backend typecheck、admin-console typecheck 通过。
- 兼容边界：不合并合作收费、执行应付、售后费用和分润台账；历史快照不回算；完整四端构建、真机和生产迁移未完成。
- 回滚：回滚应用代码和新增迁移；不删除历史预约、异常、工单或结算记录。

## 2026-09-27 移动管理端登录错误提示与本地联调账号

- 版本：2026.09.27-mobile-admin-auth-fix
- 代码/API：移动管理端将登录接口的 401/403 映射为明确中文提示；本地联调 `.env` 使用现有开发 seed 的移动管理员账号，生产配置不变。
- 验证：移动管理端登录逻辑单测、真实 API 冒烟登录通过。
- 兼容边界：不放宽后端认证，不改变登录接口和账号权限；本地 `.env` 被 `.gitignore` 忽略，不进入仓库。
- 回滚：恢复登录提示逻辑并清空本地 `.env` 联调账号即可。

## 2026-09-27 小程序分包路由归属修正

- 版本：2026.09.27-miniprogram-route-fix
- 代码/API：`pages/order/acceptance` 与 `pages/order/cooperation` 仅登记在订单分包，避免同时登记主包和分包导致微信 `app.json` 校验失败。
- 验证：`miniprogram/pages.json` JSON 解析通过，重复路由检查通过。
- 兼容边界：页面路径和业务接口不变，仅调整构建分包归属。
- 回滚：恢复 `miniprogram/pages.json` 的路由归属即可，不涉及数据库或生产数据。

## 2026-09-27 服务执行主体契约收敛

- 版本：2026.09.27-console-governance
- 代码/schema/API：服务执行目录删除执行编号、生效时间和失效时间；工单选择只按名称、主体、服务类型和门店范围校验；新增迁移 `20260927040000_remove_service_executor_legacy_fields`。
- 验证：服务工单契约测试 5/5；backend/admin-console typecheck 通过。
- 兼容边界：项目尚未正式运营，旧字段不保留运行时兼容；既有服务工单主体快照不改写。
- 回滚：回滚代码并恢复迁移前 schema；不执行生产数据库回滚。

## V2026.09.26-结算账户与目录迁移

- 日期：2026-09-26
- 代码/数据库/API：合作方支持全部门店或指定门店范围；旧导游/路线目录停止新增并提供迁移报告；分润和供应商结算批次记录合作方默认结算账户，付款前校验账户仍有效；供应商批次按合作方主体隔离。
- 验证：后端 typecheck；`admin-commission.contract.test.ts`、`supplier-credits.contract.test.ts`、合作方管理契约测试通过；结算账户迁移已应用到开发库和测试库。
- 兼容边界：直接用户分润和没有合作方主体的历史测试/记录仍可走原钱包兼容路径；历史目录只读保留，不自动删除；真实银行、微信、支付宝付款未执行。
- 回滚：回滚 `20260926140000_legacy_tour_directory_migration`、`20260926150000_settlement_account_snapshot` 及对应路由/UI；已生成的历史结算单不删除。

## V2026.09.26-渠道归档

- 日期：2026-09-26
- 代码/API：合作方创建时生成 `P-合作方编号` 归因码；PC 导航移除独立“分销渠道码”入口，渠道归因回到合作方档案流程。
- 验证：后端和 PC 类型检查通过。
- 兼容边界：历史渠道码和订单归因快照保留；旧 `/cooperation/channel-codes` 路由暂不删除。
- 回滚：恢复导航项和自动码生成逻辑即可，不修改历史订单。

## V2026.09.26-供应产品目录

- 日期：2026-09-26
- 代码/数据库/API：新增合作方供应产品目录及旅游产品供应关系接口；合作方供应产品支持业务线、计价单位、成本、生效期和状态。
- 验证：合作方/旅游后端契约测试和 PC 旅游页面/API 测试通过；全量测试尚未完成。
- 兼容边界：旧导游/路线目录仍保留，尚未迁移和删除；供应成本尚未完成订单快照和供应商应付全链路接入。
- 回滚：回滚供应产品迁移和接口/UI提交，保留原合作方及旧目录数据。

## V2026.09.26

- 日期：2026-09-26
- 变更文档：`docs/项目现状总览.md`、`docs/contract-sync.md`、`docs/modules/cooperation/CHANGELOG.md`
- 代码/契约：将“导游与路线目录”在运营端明确为“导游与线路合作目录”，仅承载合作资料和资源绑定；将“旅游资源”明确为面向游客的可售旅游产品与团期；分润结算页不再把合作目录作为财务配置快捷入口。
- 渠道码口径：渠道码用于推广来源归因。订单创建时由服务端解析有效分销商/合作门店和渠道分成比例，并冻结到订单归因快照；它不代表供应商、底价或支付渠道。统一推广链接、二维码和投放分析仍未交付。
- 验证：仓库级 lint、typecheck、test 均通过；管理端89个测试文件665项通过，后端111个测试文件547项通过，小程序合同和单测均通过。
- 兼容边界：保留 `/cooperation/directories` 路由、数据库目录和订单 `channelCode` 字段，不改写历史快照；本次只调整名称、说明和财务快捷入口。
- 回滚：恢复上述菜单、页面文案和测试改动即可，不涉及数据库迁移。
## 2026-09-27 / 供应目录与结算查询补强

- 代码/接口：供应产品结算方式收敛为结构化枚举；旅游供应快照在已配置供应关系全部停用或过期时阻止新订单；结算查询支持期间、来源和结算账户摘要；旧目录页面接入迁移报告、执行和失败重试；媒体中心增加 OSS 对象目录。
- 验证：`npm.cmd run lint`、`npm.cmd run typecheck`、`npm.cmd test`，并新增旅游供应快照、媒体 API 契约测试。
- 兼容/回滚：保留旧目录只读接口、旧订单成本快照和历史账户字段；回滚应用代码后仍可读取新增迁移表和媒体元数据，不删除历史数据。
## 2026-10-13 · commission-current-summary-correction

- 版本/日期：`2026.10.13-commission-current-summary-correction-v1`，2026-10-13。
- 变更文档：`docs/项目现状总览.md`、本模块 CHANGELOG；代码、schema 和 API 未改。
- 事实校正：现状总览的 2026-09-20 审计表不再将当时“来源方在经营方之外另行支付”写成当前规则；明确该开关已于 2026-09-27 删除，当前来源/渠道分润从平台可让渡余额扣减。
- 验证与边界：对照 `docs/contract-sync.md` 的后续规则和本模块 2026-09-27 版本记录；仅修正文档当前口径，不把历史阶段的专项测试冒充现行生产验收。
- 回滚：如结算契约未来变化，应按新版本更新现状，不恢复已删除的旧开关表述。

# 2026-09-27 合作与供应目录治理

- 版本：2026.09.27-console-governance
- 文档：`docs/contract-sync.md`、控制台导航与合作模块。
- 代码/schema/API：删除导游与线路目录、独立供应商底价入口及 API；旅游和营地供应成本改由供应产品目录关系读取，新增 `CampsiteSupplierLine` 与对应迁移。
- 验证：后端 lint；供应目录快照与供应商结算契约测试；控制台 lint；入口源代码契约测试。
- 兼容边界：项目尚未正式运营，删除未被真实外部调用的旧接口；历史迁移文件保留，仅新增删除迁移。
- 回滚：恢复本次代码与新增迁移文件，不执行生产回滚操作。
## 2026-09-27

- 结算契约：删除分润方案来源方额外支付开关，来源/渠道分润统一从平台可让渡余额扣减。

## 2026-10-12 · source-commission-history-label-correction

- 版本/日期：`2026.10.12-source-commission-history-label-correction-v1`，2026-10-12。
- 变更文档：`docs/项目现状总览.md`、本记录；代码、schema、API 和数据库未改。
- 事实校正：将 2026-09-20 来源方方案 B 额外支付描述标明为历史阶段；2026-09-27 后续规则已删除该开关，当前来源/渠道分润统一从平台可让渡余额扣减。
- 验证：对照当前跨端契约、统一开发计划及合作模块后续版本记录，精确检索未发现四端源码保留该旧开关文案；未将历史专项测试当作当前规则的唯一证明。
- 兼容与回滚：仅修正文档时间口径，不修改订单结算；恢复旧“当前可额外支付”表述会与现行契约冲突，不作为事实回滚方案。
- 静态托管：套餐价格改由服务端按基础月价、车型倍率、周期折扣计算并保存价格快照；管理端只提交规则参数。
- 销售交易：业务类型收敛为新车、二手车、寄售，删除商城和配件占位类型。
- 验证：Prisma 测试数据库已应用相关迁移；分润专项测试覆盖结算、余额和管理端方案契约。
## 2026-09-30 服务中心整合实施续增

- 代码/schema/API：合作预约统一规范化 `pickup`/`return` 为 `handover`，保留历史明细快照；合作方小程序目录按当前能力和有效期过滤；预约列表返回统一工单号、状态和验收摘要；PC与移动端工单动作补齐审计和验收快照；移动端新增整改重接接口。
- 验证：backend typecheck、admin-console typecheck、mobile-admin scaffold typecheck；backend 服务目录/合作能力/合作预约/统一工单专项 13 项通过；miniprogram UI 137 项通过。
- 兼容边界：旧 `pickup`/`return` 只在迁移窗口和历史快照中保留，不作为新服务目录事实；小程序没有独立 typecheck 脚本，需使用现有 UI/contract 测试及 HBuilderX 构建验证。
- 回滚：回滚应用代码可恢复旧输入映射；不删除已生成服务预约、统一工单、审计或验收快照。数据库迁移报告和生产迁移仍未执行。

## 2026-09-30 服务中心整合继续实施

- 统一服务工单增加售后来源关系、执行主体快照、验收快照和来源唯一约束。
- 新增统一工单指派、取消、时间线接口；售后异常响应增加关联工单摘要。
- PC、移动端和小程序统一使用服务目录编码和服务工单来源字段。
- 执行主体迁移保留历史 `serviceType` 读取兼容，目录编码作为新写入规范。
- 新增 `scripts/service-migration-report.mjs` 输出迁移计数和未映射关系。

## 2026-09-30 合作方报价审核与服务中心入口

- 代码/schema/API：新增 `CooperationPartnerServiceQuote` 报价版本、适用门店、价格单位和平台审核状态；合作方可在小程序提交报价，平台在合作方档案审核；新合作服务预约必须引用有效的 `approved` 报价并冻结报价快照。`CooperationServiceOrder.ruleId` 改为可空，仅用于历史规则兼容，新订单不再依赖历史合作收费规则。
- 管理端：合作方档案内维护服务能力和服务报价；新增“服务中心”统一查看服务预约与履约工单；导航移除“历史合作收费规则”和重复的服务订单/统一工单入口，分润方案转到财务资金配置。
- 小程序：报价提交、审核状态和已审核报价选择进入合作服务预约；报价未通过平台审核时无法创建新订单。
- 验证：backend Prisma generate/typecheck、admin-console typecheck、miniprogram UI 137 项通过；真实数据库迁移和合同测试需在 Docker/PostgreSQL 恢复后串行执行。
- 兼容边界：旧规则记录、旧订单 `ruleSnapshot` 和历史收费快照保留，不删除、不重算；正式/生产迁移、微信开发者工具和真机验收尚未执行。
## 2026-10-16 · cleaning-settlement-source-type-v1

- 业务与代码：整备工单验收生成的执行人员应付使用 `sourceType=cleaning`，维修使用 `repair`，维保/维护使用 `maintenance`；三类应付分别按工单编号幂等，避免整备成本进入维修维保账目。整备仍为固定套餐任务，不进入供应商询价报价。
- 变更文件：`backend/src/routes/admin-service-work-orders.ts`、`backend/tests/service-work-orders.contract.test.ts`、`docs/contract-sync.md`。
- 验证：`npm --prefix backend test -- service-work-orders.contract.test.ts`（7/7）；固定套餐纯函数测试（2/2）。
- 兼容与回滚：不改变历史已生成应付记录；回滚代码需同步撤回该来源类型回归断言，不能删除开发或测试业务数据。

## 2026-10-16 · cleaning-package-management-console-v1

- PC管理端：统一服务工单页新增固定整备套餐维护入口，可维护套餐名称、固定执行价和服务内容；保存通过 `/admin/v1/service-packages` 生成新版本，发布工单仍只选择服务端套餐快照。
- 代码/API：新增 PC API `createServicePackage`，金额按整数分提交；整备套餐与维修/维保供应商询价保持独立。
- 验证：`admin-console/tests/cooperation-finance.api.spec.ts` 套餐 API 契约 1 项；`npm --prefix admin-console run typecheck`。
- 兼容与回滚：保留既有套餐版本和工单快照；回滚页面/API调用不删除已保存套餐或历史工单。
## 2026-10-16 · information-architecture-implementation-v1（当前验收结果）

- 版本/日期：`2026.10.16-information-architecture-implementation-v1`，2026-10-16。
- 业务与页面：合作方档案承接来源车辆、经营车辆和分配历史；取消独立“车辆经营分配”菜单；服务中心承接询价、采购履约、预约和整备/维修工单；服务目录统一为“平台服务项目目录”，固定整备套餐在目录配置，整备执行不进入询价。
- API/权限：车辆来源以 `Vehicle.sourceType/sourceOwnerId` 为权威；代理商可作为供车来源，也可接受经营分配；来源、经营、分销独立。合作业务开关严格使用 `VITE_COOPERATION_MANAGEMENT_ENABLED === 'true'`，共享目录和独立履约调度不被误关；渠道码和合作规则直达页同样受开关保护。
- 代码变更：完成车辆来源/经营分页与本人双关系、合作方详情内车辆面板、服务目录能力映射、采购履约证据入口、整备固定套餐工单、旧顶级页面/路由移除及运行脚本保护。无本批 schema/migration 变更。
- 验证：PC 合作专项 9 个文件/62 项通过；PC 构建通过；backend/admin-console typecheck 通过；根 lint 通过（854 文件、0 阻断、0 存量警告）；运行脚本测试 19/19 通过。后端写入契约测试因本机 Docker Desktop Linux 引擎未运行、`127.0.0.1:5432` 不可达而未执行，不能把后端代码状态称为数据库验收通过；isolated HTTP 与真实浏览器验收同样待 Docker 恢复后执行。
- 协作：Boole 车辆 API、Parfit 合作方档案、Noether 履约、Socrates 目录、Chandrasekhar 运行脚本和 Hypatia 导航修复均曾按文件分工派发；本轮多个 Agent 因模型容量中断，Codex 保留检查点并完成导航缺口、PC 集成和测试整合，未将中断 Agent 误记为完成。
- 兼容/回滚：未提交、推送、发布或触碰 `daodao_dev`；保留用户已有 `.env.example` 与 `http.ts` 修改。若回滚，需同步撤回档案内车辆面板、服务中心页签、目录能力映射、开关/路由和对应测试，不删除既有订单、询价、证据或审计记录。

## 2026-10-17 · partner-scope-save-fix-v1

- 代码/API：合作方档案的 `storeIds` 统一默认为空数组；`all_stores` 允许省略或提交空数组，`selected_stores` 仍必须至少选择一个门店。PC API 提交端同步显式补齐空数组，避免运行时因字段缺失进入泛化的“请完整填写合作方主体、联系人与适用门店”错误。
- 变更文件：`backend/src/services/cooperation-rules.ts`、`backend/tests/cooperation-management.contract.test.ts`、`admin-console/src/api/cooperation.ts`、`docs/contract-sync.md`。
- 验证：覆盖全门店创建（省略 `storeIds`）、全门店更新（空数组）以及既有指定门店校验；后端写入测试需使用临时 `daodao_test_run_*` 数据库并在 Docker 重建后执行。
- 兼容与回滚：不改变已有合作方数据和门店关联；回滚需同步撤回 schema 默认值、PC payload 归一化、专项测试和契约文档，不删除任何业务数据。

## 2026-10-17 · partner-delete-and-lifecycle-actions-v1

- 业务与 API：合作方档案新增 `DELETE /api/admin/v1/cooperation/partners/:id`。仅草稿、驳回状态允许物理删除；角色、账户、资源、车辆来源/经营、门店、询价、采购、服务单、分润或结算等业务关联会阻断删除并返回 409，不级联历史业务。默认自动渠道码可随无关联草稿清理，非默认渠道码视为业务关联。
- PC：草稿/驳回档案操作区新增“删除”，二次确认后调用删除接口；有效档案显示“停用”“终止合作”，暂停档案显示“恢复合作”“终止合作”，终止只保留历史并不提供删除。
- 变更文件：`backend/src/routes/cooperation-management.ts`、`backend/tests/cooperation-management.contract.test.ts`、`admin-console/src/api/cooperation.ts`、`admin-console/src/modules/cooperation/CooperationPartnersPage.vue`、相关 PC API/runtime 测试、`docs/contract-sync.md`。
- 验证与边界：后端删除契约覆盖无关联草稿删除和有效档案拒删；PC API 覆盖 DELETE 编码，runtime 覆盖有效状态按钮文案。后端改动必须通过临时 `daodao_test_run_*` 数据库测试并重建 Docker 镜像后再做本地浏览器验收；本批不删除开发库数据、不发布。
- 兼容与回滚：终止/暂停及已有订单、询价、采购、分润、结算历史不删除；如回滚需同步撤回 DELETE 路由、页面按钮、API 封装、测试和契约文档，不通过数据库清理回滚。

## 2026-10-17 · cooperation-data-linkage-and-layout-v1

- 数据修复：开发库合作方 `CP217E9A2D37314B9F` 的结算主体错误写入了用户确认语句，已按精确编号和旧值条件修正为合作方名称；未删除合作方或历史业务记录。
- 服务目录：平台服务项目操作区新增删除；后端检查合作方服务能力、执行主体和报价引用，存在关联返回 409，要求停用保留历史，不级联删除。
- 询价关联：维修/维保页面改为选择平台服务项目；营地/旅游改为选择合作方供应产品并自动关联对应供应商。后端校验关联对象和有效状态，并冻结规范化项目/产品名称；保留旧请求按业务类型解析现有标准的过渡边界，避免历史契约测试和既有调用立即中断。
- 页面布局：合作方档案、平台服务项目目录、服务履约中心及履约工单增加横向滚动边界、筛选栏换行和弹窗纵向滚动，减少依赖页面级滚动条。
- 变更文件：`backend/src/routes/admin-service-catalog.ts`、`backend/src/routes/cooperation-service-inquiries.ts`、相关 API、`ServiceCatalogPage.vue`、`ServiceInquiriesPanel.vue`、`ServiceCenterPage.vue`、`ServiceWorkOrdersPanel.vue`、`CooperationPartnersPage.vue`、专项测试及本记录。
- 验证：服务目录契约 15/15；询价契约 12/12；PC 服务目录与合作方运行时 26/26；backend/admin-console typecheck 通过。后端修改后需重建 Docker 并验收 `/ready`；完整浏览器多分辨率验收仍需人工滚动检查。
- 兼容与回滚：不删除已有询价、采购、服务目录历史或合作方资料；回滚需同步撤回删除接口、关联字段校验、页面下拉选择和布局样式，不通过数据库重置回滚。

## 2026-10-17 · partner-members-capabilities-bank-settlement-v1

- 需求确认：服务能力多选批量保存，停用与删除分离；登录成员支持多账号、启停和解绑；用户明确登录账号仅承担 PC 授权，合作方分润通过银行转账，不与用户钱包关联。
- 实施范围：PC 合作方档案真正按标签页分区，能力批量接口与门店范围统一；新增成员绑定表并迁移旧单账号关系，统一合作方身份解析和即时撤权；合作方银行结算不产生用户余额或钱包流水，个人用户既有钱包分润不受影响。
- 文档：更新 `docs/contract-sync.md`、`跨端共享业务定义.md`、`docs/modules/cooperation/信息架构与履约调整规格.md`、`miniprogram/docs/小程序端API.md`、本记录；同步成员、能力批量和银行结算契约。
- 验证状态：后端合作/身份/能力/询价/订单/收益/银行结算定向回归 56/56，PC 合作与财务专项 47/47，PC typecheck/build、根 lint/typecheck 通过；浏览器只读确认详情六 Tab 与多账号回显。全 PC 历史套件仍有 128 项失败，主要为固定 3001 地址、既有环境断言和非本批 smoke，不宣称全量通过。写入测试仅使用临时 `daodao_test_run_*` 库。
- 数据与回滚：开发库迁移前备份为仓库外 `D:/codex-xm/daodaorv-local-backups/daodao_dev_pre_members_20261017.dump`，已读取归档目录，尚未进行恢复演练；旧绑定迁移为成员，不删除用户和历史金融记录。本批不执行真实付款、远程发布或数据重置。新增多成员后不能仅回滚旧程序；如必须恢复旧 schema，先冻结写入、备份并逐主体确认单账号映射，禁止直接丢弃多成员记录。

## 2026-12-05 · vehicle-settlement-and-service-profit-sharing-v1

- 业务与页面：移除“费用是否进池”重复入口；B 端方案改为车辆结算规则读取车辆详情、服务方按直营/加盟/渠道商分别配置，异地还车比例由管理端填写。
- 车辆与后端：车辆结算支持固定金额或按可分配金额比例，并以车辆规则优先；订单完成流程接入服务方和车辆结算计算，车辆结算款避免重复计算车辆所属方分润。
- API/Schema：`CommissionPlan` 增加服务方规则快照；`VehicleCostRecord` 增加 `pricingMode`、`rateBps`、`priority`；新增迁移 `20261205000100_vehicle_cost_modes`。
- 营销与结算：订单关联的首单推广活动支持按订单金额比例奖励；无订单活动仍只进入营销奖励记录和用户钱包流水。合作方结算单新增 `settlementDueAt`，按结算期间次月 15 日计算并在 PC 结算单展示；新增迁移 `20261205000200_invite_reward_modes`、`20261205000300_commission_settlement_due_at`。
- 直营服务门店按订单执行门店归因，合作方结算页仅允许银行转账，不提供 B 端钱包结算入口。
- 验证：数据库迁移已应用；根 lint、PC typecheck、PC build 通过；新增异地还车服务分配单测，隔离后端测试因基线迁移耗时未取得完成结果。
- 兼容与回滚：仅本地开发库应用迁移，未提交、推送或生产发布；回滚需同步撤回页面入口、服务方规则契约、车辆成本字段和迁移，不删除历史订单分润记录。

