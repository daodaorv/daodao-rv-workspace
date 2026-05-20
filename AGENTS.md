AGENTS.md
本仓库是叨叨房车四端同步实现工作区：miniprogram、backend、admin-console、mobile-admin。接手任务时先以仓库事实为准，不沿用聊天里的过期判断。

必读入口
先读这些文件，再决定改哪里：

README.md
docs/项目现状总览.md
docs/contract-sync.md
docs/Codex项目协作手册.md
跨端共享业务定义.md
miniprogram/docs/小程序端API.md
docs/development-environment.md
硬规则
小程序端是真实业务锚点；共享字段、状态、金额口径和页面入口先对齐小程序契约与当前代码。
接口边界固定：小程序/用户侧 /api/v1/*，PC 管理端 /api/admin/v1/*，移动管理端 /api/ops/v1/*。
不用 mock、页面壳、假成功态或占位接口冒充完成；完成节点必须有真实后端、相关端接入、自动化验证和结果文档同步。
仓库只长期保留结果文档。临时 PRD、测试计划、差距盘点完成后要收口回 docs/项目现状总览.md、docs/contract-sync.md 或对应结果文档。
所有面向用户、运营和现场执行员的可见文案使用中文；英文只用于代码标识、接口、枚举、脚本和第三方专名。
不要把 backend Docker 默认镜像改回公共 node:24-alpine；当前默认通过 BACKEND_BASE_IMAGE=daodao-backend-base:24-alpine 使用本地 alias。
不要覆盖未理解的既有改动。本仓库经常有大批未提交业务变更，只改任务范围内文件。
执行方式
先找真实来源：小程序 pages.json、miniprogram/docs/小程序端API.md、跨端共享业务定义.md、后端路由、管理端路由和当前测试。
优先修共享边界和合同测试，再修页面症状；不要在每个页面散落同一类兜底。
Windows/中文路径下用 PowerShell -LiteralPath；终端乱码先按显示问题处理，不直接判定源文件损坏。
涉及运行时错误时，从第一处失败边界入手：401、空数组、请求参数、上传、Docker 后端、WXSS 字体等都有既有处理口径，见协作手册。
验证闸门
默认完成前在根目录运行：

npm run lint
npm run typecheck
npm test
小改动至少运行受影响端的 targeted test 和所属端验证。需要真实 API 时先确认 npm run docker:up、docker compose ps、Invoke-RestMethod http://127.0.0.1:3001/ready。

若本文件与 docs/项目现状总览.md 或 docs/contract-sync.md 冲突，以后两者和当前通过验证的代码为准，并同步修正文档。