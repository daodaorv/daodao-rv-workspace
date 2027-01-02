---
name: daodaorv-verify
description: 叨叨房车交付前技术验证。根据本地差异规划或执行 lint、类型检查、PC 构建与隔离测试。不会执行发布、开发库迁移、移动端出包或真实业务验收。
---

# 交付前技术验证

先核对仓库根 `AGENTS.md`、`git status --short`、任务范围和直接调用方。只读评审默认仅预览。运行受信任的本地项目脚本前先检查未提交的脚本、构建钩子及依赖变动。

```powershell
node .agents/skills/daodaorv-verify/scripts/verify.mjs
node .agents/skills/daodaorv-verify/scripts/verify.mjs --run
```

- 默认对比 `HEAD`，合并已暂存、未暂存和未忽略的新文件。评审已提交变更时，两次命令均加 `--base <已核对的本地基线提交>`，例如 PR 的 merge-base。脚本不会拉取远程分支。检查输出中的 `head`、`base` 和 `files`，多余修改应披露，禁止代为清理。
- 预览只输出 JSON。`--run` 依次执行根级硬门禁，任一步失败即停。仅明确的展示样式和说明文档允许省略隔离测试。后端、共享契约、数据库、未知范围及其他代码默认追加 `npm test`。路径无法识别隐藏的业务语义，文档或样式若涉及上述边界，显式加 `--full`。例如 `node .agents/skills/daodaorv-verify/scripts/verify.mjs --run --full`。同一版本不重复运行等效门禁。
- 完整测试前复用仓库的本机 MySQL 来源检查。测试仍由仓库编排器创建本次 `daodao_test_run_*`，核对 HTTP 身份并精确清理。脚本移除仅运行部分 HTTP 套件或筛选 PC 用例的环境变量。禁止给开发库写入测试数据。隔离条件失败时记录首错，先处理环境问题，不换库重试。
- 最后的 JSON 汇总命令、耗时、退出码、跳过项与待验范围。保留前面的脱敏首错和运行日志。预检失败只有错误和非零退出码。文件或提交发生实质变化时复核证据范围。
- 按 [业务验收与报告格式](../daodaorv-acceptance/SKILL.md) 区分命令结果、真实操作及未覆盖边界。移动端保留“需在 HBuilderX 中人工编译验证”。

脚本自身回归用 `node --test .agents/skills/daodaorv-verify/scripts/verify.test.mjs`，不启动业务服务。
