# Codex 项目工作流版本记录

## 1.1.1 · 2027-01-02

- 更新 `docs/development-environment.md`，补充冷启动、分端入口和端口归属诊断，将历史恢复脚本目录改为本机变量定位。更新工作流 `health.md` 和 `health.ps1`，单列每次 Actions 运行、尝试与检查结果，返工汇总注明有效样本占比。补齐 `.agents/skills/security-senior-secops/SKILL.md` 示例所用的发行者和受众环境变量读取。
- 验证包括验证器六项单测及语法检查、巡检脚本 AST 和本地运行、缺失返工值及同名独立运行合成回归和仓库基础门禁。均为协作工具与文档更新，无业务代码、数据结构、API 或发布流程变更。回滚时同时回退本次文档、巡检实现及示例修订。

## 1.1.0 · 2026-12-26

- 更新 `AGENTS.md`、`docs/Codex项目协作手册.md`、`docs/development-environment.md` 和 `.agents/skills/daodaorv-workflow/SKILL.md`。统一五类事实来源、MySQL 本地入口、隔离写入和人工验证边界。历史操作说明保留 Git 定位。
- 新增 `.agents/skills/daodaorv-verify/` 门禁预览、执行器和测试。将业务流程验收迁至 `.agents/skills/daodaorv-acceptance/`，补充 `references/scenarios.md` 与证据格式，原 `.codex/skills/daodaorv-acceptance/SKILL.md` 保留跳转。工作流目录新增 `health.md` 与 `health.ps1`，支持命令、链接、工具、任务样本与 GitHub 状态只读检查。定时运行由本机管理，仓库不创建远程任务。
- 验证包括 `node --test .agents/skills/daodaorv-verify/scripts/verify.test.mjs` 六项通过，`pwsh -NoProfile -File .agents/skills/daodaorv-workflow/health.ps1 -Remote` 实际读取成功，缺脚本、断链、缺技能的隔离样例返回 1。`node .agents/skills/daodaorv-verify/scripts/verify.mjs --run --full` 四步均返回 0。后端 1548 通过、4 项预先跳过，PC 单测 984 通过，Chromium 49 通过。隔离 HTTP 身份检查通过，两次临时库清理均有确认。移动端实机、人工编译与真实渠道不在本批验收范围。
- 仅涉及协作规则、技能及本地验证工具。业务代码、API、数据结构、迁移和发布流程未改。旧工作树按其已存在的入口执行。回滚时同时恢复本批文档和技能入口、移除本批新增技能与巡检脚本，并停用引用这些文件的本机计划。保留其余改动。

## 1.0.2 · 2026-12-18

- 更新 `docs/development-environment.md`，记录 PR 的 MySQL 迁移及漂移门禁。Prisma 的三个文本字段、已有成本与费用索引、会员全列索引及停车唯一索引名称依现有迁移校正。API 和实际数据库定义沿用原有迁移。
- 合作方契约测试在结束时清理本套件的项目、服务单及租车数据。独立测试进程顺序复跑由五个文件 43 项失败变为 94/94 通过，发车项目和待取车测试单的残留均归零。测试库按本次名称删除并查询确认。
- 门禁在 MySQL 8.4 一次性库完成全量与二次部署。Prisma 比较从迁移库指向当前模型，对列明的索引及外键反射差异核验 MySQL 原生 DDL。六张已退役众筹表及列明外键由独立迁移处理。回滚可撤销本次工作流、模型与测试修改，原迁移台账可继续使用。

## 1.0.1 · 2026-12-05

- 根目录 `AGENTS.md` 移除重复的 lint 和 typecheck 命令段，合并重复的测试库说明，保留人工验收和迁移授权边界。`.github/workflows/quality-gate.yml` 调用已有的 `test:runtime`，覆盖工具定位和数据库写入保护等回归测试。本地 90 项通过。
- 审计清单与预登记规则位于 `outputs/agent-text-audit/`。应用接口及数据库结构沿用当前版本。回滚可恢复原说明并撤销工作流新增步骤。

## 1.0.0 · 2026-12-05

- 新增项目入口 `.agents/skills/daodaorv-workflow/SKILL.md`，按任务调用现有开发路由、四端验收、微信工具和官方文档查询。
- 官方技能 `gh-fix-ci` 安装在 `.agents/skills/gh-fix-ci`，来源为 openai/skills 的提交 `49f948faa9258a0c61caceaf225e179651397431`。更新时重新检查上游版本和依赖。
- 在本机确认 GitHub 连接器已启用，并用 gh 读取本仓库和 Actions 运行摘要。连接器授权与 gh 凭据分别管理。
- 本次仅涉及项目技能和版本记录。应用代码、数据库结构和 API 均无变更。回滚时移除本版本新增的两个技能目录和本记录即可。
