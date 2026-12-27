---
name: daodaorv-ui-standard
description: Use when designing, modifying, or visually auditing any UI page, component, style, or visual asset in daodaorv (admin-console, miniprogram, or mobile-admin).
---

# 叨叨房车 UI 设计标准与视觉验收工作流

本 Skill 定义 `daodaorv` 三端（PC 管理端 `admin-console`、微信小程序 `miniprogram`、移动管理端 `mobile-admin`）统一的 UI 设计、开发、实渲、截图、视觉审查与修复闭环。

## Step 0｜权限闸门与前置必读

在任何设计、改代码或验收动作前，**必须先完成**：

1. **确认任务权限模式**：
   - **唯一前端主写者（Write Mode）**：仅允许修改任务单授权的 UI 文件（布局、样式、静态资产、交互表现层）；严禁修改后端、数据库、业务逻辑、状态机、权限/计算规则、API 契约或未授权文件。
   - **只读验收者（Read-Only Mode）**：**严禁修改任何仓库文件**，仅采集截图/日志证据并输出缺陷与修复清单。
2. **强制读取唯一设计真相源**：
   - 本目录 [DESIGN.md](./DESIGN.md)（仓库副本位于 `docs/ui/DESIGN.md`）
   - 仓库根 `AGENTS.md` 与 `shared/ui/direction-b.css`
   - 若涉及 Logo 或图标，核对 `D:\叨叨房车相关\叨叨VI\叨叨房车-VI-定稿交付-20261219\`。

## Step 1｜静态 Tokens 与品牌预检

执行仓库静态扫描脚本（**务必通过 `node` 解释器调用**）：

```bash
node scripts/ui-check-tokens.mjs
```

如需阻断式校验或导出 JSON 报告：

```bash
node scripts/ui-check-tokens.mjs --strict --out <path/to/token-audit.json>
```

重点核对：
- 严禁出现已废止旅途蓝 `#0B5E6B`（统一 `#055E6B`）或旧硬编码色 `#1D2129`、`#FFD700`；
- 确认新增样式优先复用 `--dd-*` 变量（色彩、4px/8rpx 间距、字号、圆角、阴影、层级）；
- 用户可见文案全部简体中文，品牌名统一「叨叨房车」。

## Step 2｜受控实现与仓库硬门禁（仅主写模式）

仅在授权文件内完成修改后，严格按仓库 `AGENTS.md` 顺序执行硬门禁：

```bash
npm run lint
npm run typecheck
npm run build --prefix admin-console
```

任一步失败均不得交付，须记录失败命令与原因；涉及后端/契约/数据库时另跑 `npm test` 或 `npm run check:full`。

## Step 3｜分端实际渲染与截图取证

1. **PC 管理端（`admin-console`）—— 自动化多视口实渲**：
   在构建出 `admin-console/dist` 后，运行 Playwright 视觉巡检脚本（零依赖新增，使用 Mock `/api/**` 拦截，不触碰真实库）：

   ```bash
   node scripts/ui-visual-audit.mjs --dist <path/to/admin-console/dist> --out-dir <path/to/screenshots>
   ```

   可选 `--routes /login,/dashboard,/orders,/system/settings` 限定本单页面。脚本会自动抓取：
   - 三档视口实渲 PNG 截图：`1440×900`（标准桌面）、`1280×800`（1080p 基准）、`1024×768`（紧凑本/横屏平板）；
   - 空态 / 错误态等关键状态截图；
   - `visual-audit-report.json` 与 `visual-audit-summary.md`（页面级横向溢出 `scrollWidth > clientWidth`、断图、Console 错误、pageerror、关键 Tokens 生效情况）。

2. **小程序端（`miniprogram`）与移动管理端（`mobile-admin`）—— 分轨实测**：
   - 命令行可做静态 Tokens 扫描、SFC 编译与逻辑/单元测试；
   - **真实视觉验收必须在 HBuilderX 人工编译后，分别在微信开发者工具、模拟器、真机上执行并截图记录**；
   - 未实际运行的端**必须在报告中明标「未测 / 待验」**，严禁用 PC 浏览器预览替代小程序或真机。

## Step 4｜六维视觉审查

逐张打开实际渲染截图并结合 `visual-audit-report.json` 按以下 6 维审查，不得跳过或凭源码臆测：

1. **视觉层级与品牌**：主操作是否突出、管理端是否满屏橙（单行/单视图最多 1 个实心橙主钮）、警告是否误用品牌橙、Logo/字标规范是否正确。
2. **4px / 8rpx 留白与间距**：区块与表单间距是否遵循阶梯、是否贴边拥挤或无意义大面积留白。
3. **对齐与栅格秩序**：表头与内容、图标与文案、多列卡片基线、金额 `tabular-nums` 右对齐。
4. **溢出与多视口稳健性**：`1440 / 1280 / 1024`（或移动逻辑宽）下是否出现页面级横向滚动条、内容裁切、按钮折行变形、断图或 Console 报错。
5. **8 态完整性**：默认、悬停、按下、键盘聚焦、禁用、加载防重入、空态（含中文引导）、错误态（保草稿+可重试）。
6. **对比度与热区**：正文 ≥4.5:1、大字/KPI ≥3:1（浅橙禁小字）、移动端热区 ≥88rpx / 44pt。

## Step 5｜闭环修复或只读移交

- **主写模式**：
  - 对审查发现的错位、留白不合理、视觉层级混乱、溢出等问题，仅在授权文件内主动修复；
  - 每次修复后重新执行 **Step 2（硬门禁）→ Step 3（重渲重截）→ Step 4（前后对比复审）**；
  - 最多循环 **3 轮**；若 3 轮仍未收敛或需修改未授权/非 UI 文件，停止扩写并附完整证据上报协调者。
- **只读验收模式**：
  - 保持工作树 0 修改；
  - 输出结构化验收记录：**页面入口｜操作步骤｜预期与实际结果｜空态/错误态｜截图与日志｜分端验证矩阵（PC 浏览器 / 微信开发者工具 / 模拟器 / 真机 / HBuilderX 人工编译）**。

## 硬性禁令

- 严禁擅自修改业务规则、后端接口、数据库或自动测试（除非任务单明确授权）；
- 严禁未经明确授权执行 `git commit`、`git push`、开 PR、合并、部署或对外发布；
- 严禁伪造截图、跳过报错或以“浏览器已通过”冒充小程序/真机验收；
- 遇到 429 或持续 503 冷却时立即停止，记录入口、模型、错误码、工作树、HEAD、未提交改动与待办并汇报。
