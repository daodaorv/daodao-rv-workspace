# GitNexus 代码图谱使用指南

更新时间：2026-05-21

## 1. 当前部署结论

本机 GitNexus 源码部署目录：

```powershell
E:\github-xm\gitnexus
```

本机 CLI 入口：

```powershell
node E:\github-xm\gitnexus\gitnexus\dist\cli\index.js
```

当前 `E:\daodaorv` 已完成索引，注册名为 `daodaorv`：

- 文件：1241
- 节点：24325
- 关系：44415
- 集群：1263
- 执行流：300
- Embeddings：0
- 索引提交：`fae7b7204336d259278b3eeeb108beccaa3c1218`
- 索引时间：2026-05-21 23:15:35（Asia/Shanghai）

本次没有让 GitNexus 改写 `AGENTS.md` / `CLAUDE.md`，以保留当前仓库已有协作规则。GitNexus 标准技能与项目技能已写入：

```powershell
E:\daodaorv\.claude\skills\gitnexus
E:\daodaorv\.claude\skills\generated
```

`.gitnexus/` 是本地索引数据库目录，已由 `.gitnexus/.gitignore` 设为不跟踪。

## 2. 常用命令

检查索引是否新鲜：

```powershell
cd E:\daodaorv
node E:\github-xm\gitnexus\gitnexus\dist\cli\index.js status
```

列出已索引仓库：

```powershell
node E:\github-xm\gitnexus\gitnexus\dist\cli\index.js list
```

搜索业务或代码概念：

```powershell
node E:\github-xm\gitnexus\gitnexus\dist\cli\index.js query "订单确认 现场执行记录 fulfillment order decision" --repo daodaorv
```

查看某个符号的上下游：

```powershell
node E:\github-xm\gitnexus\gitnexus\dist\cli\index.js context "Function:admin-console/src/api/order.ts:reviewAdminOrderDecision" --repo daodaorv
```

修改前做影响面分析：

```powershell
node E:\github-xm\gitnexus\gitnexus\dist\cli\index.js impact "Function:admin-console/src/api/order.ts:reviewAdminOrderDecision" --direction upstream --repo daodaorv
```

提交或交付前检查当前改动影响：

```powershell
node E:\github-xm\gitnexus\gitnexus\dist\cli\index.js detect-changes --repo daodaorv
```

重建当前项目图谱：

```powershell
cd E:\daodaorv
node E:\github-xm\gitnexus\gitnexus\dist\cli\index.js analyze --force --skills --skip-agents-md --workers 0 --worker-timeout 180 --name daodaorv E:\daodaorv
```

说明：本机 Windows + Node 24 下 worker 池曾出现解析批次空闲超时，当前推荐用 `--workers 0` 顺序解析；会慢一些，但更稳定。

## 3. Web 可视化入口

启动本地 HTTP bridge：

```powershell
node E:\github-xm\gitnexus\gitnexus\dist\cli\index.js serve --host 127.0.0.1 --port 4747
```

浏览器打开：

```text
http://127.0.0.1:4747
```

常用 API 快速验证：

```powershell
Invoke-RestMethod http://127.0.0.1:4747/api/health
Invoke-RestMethod http://127.0.0.1:4747/api/repos
```

## 4. 开发中的正确使用方式

开始改动前：

1. 先读当前仓库真实入口：`AGENTS.md`、`README.md`、`docs/项目现状总览.md`、`docs/contract-sync.md`、`跨端共享业务定义.md`、`miniprogram/docs/小程序端API.md`。
2. 用 `query` 找相关流程和跨端入口，不要只按文件名猜。
3. 对准备修改的函数、类或方法跑 `impact --direction upstream`。
4. 如果 `context` 或 `impact` 返回同名候选，改用完整 UID 消歧。

修改过程中：

1. 先修共享边界和真实合同，再修页面表现。
2. 对支付、订单、履约、托管、营地、旅游、众筹等跨端链路，至少查一次后端路由、管理端 API、小程序 API 和对应测试。
3. 不要因为 GitNexus 给出低风险就跳过项目测试；GitNexus 只说明图谱影响面，不替代类型检查、合同测试和真实联调。

交付前：

1. 跑 `detect-changes --repo daodaorv`，确认受影响符号和执行流符合预期。
2. 跑受影响端的 targeted tests；重要链路继续跑 `npm run lint`、`npm run typecheck`、`npm test`。
3. 如果改动后 `status` 显示 stale，重新 `analyze`。

## 5. 本机部署注意事项

- 本次 GitNexus 源码部署对 `tree-sitter-kotlin` 做了一个小兼容补丁：Kotlin native binding 在 Node 24 / Windows 下不可用时，不再阻断非 Kotlin 项目的语言注册表加载。
- LadybugDB FTS 扩展首次安装时自动下载超时，已手动下载到：

```powershell
C:\Users\Administrator\.lbdb\extension\0.16.0\win_amd64\fts\libfts.lbug_extension
```

- 当前 Windows 上 VECTOR index 不可用，GitNexus 会以 exact-scan 语义降级；本次未生成 embeddings。
- 如后续升级 GitNexus 或 Node，优先重新运行 `doctor`、`build`、`status`、`query` 验证，再重建 daodaorv 图谱。
