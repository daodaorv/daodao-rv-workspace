# UI 视觉验收结果

更新日期：2026-06-10

## 验收范围

本次使用 Codex in-app Browser 对当前本地已启动三端做逐页视觉烟测，使用 `localhost` 访问本地服务，避开 `127.0.0.1` 在 in-app Browser 中可能触发的 `ERR_BLOCKED_BY_CLIENT`。

| 端 | 地址 | 页面来源 | 覆盖数量 |
| --- | --- | --- | --- |
| PC 管理端 | `http://localhost:5173` | `admin-console/src/router/routes.ts` | 39 |
| 小程序 H5 | `http://localhost:5174` | `miniprogram/pages.json` | 79 |
| 移动管理端 H5 | `http://localhost:5175` | `mobile-admin/pages.json` | 5 |
| 小程序 H5 参数化补测 | `http://localhost:5174` | 真实本地 API 业务 ID | 34 |

## 检查项

- 页面能通过真实本地服务打开，不出现白屏。
- 页面正文不包含 Vite 运行时错误、`TypeError`、`ReferenceError`、404/加载失败等错误态。
- 浏览器控制台无当前端错误日志。
- 移动视口无页面级横向溢出。
- 每个页面均保存首屏截图，便于复核设计落地。

## 结果产物

- 截图目录：`output/ui-visual-qa/all-pages/`
- PC 报告：`output/ui-visual-qa/all-pages/admin-signal-report.json`
- 小程序报告：
  - `output/ui-visual-qa/all-pages/miniprogram-report-0-25.json`
  - `output/ui-visual-qa/all-pages/miniprogram-report-25-50.json`
  - `output/ui-visual-qa/all-pages/miniprogram-report-50-79.json`
- 移动管理端报告：`output/ui-visual-qa/all-pages/mobile-admin-report.json`
- 小程序参数化补测：
  - 截图目录：`output/ui-visual-qa/parameterized-miniprogram/`
  - 报告：`output/ui-visual-qa/parameterized-miniprogram/parameterized-miniprogram-report.json`

## 验收结论

- PC 管理端 39/39 路由通过。
- 小程序 H5 79/79 页面通过。
- 移动管理端 H5 5/5 页面通过。
- 小程序 H5 参数化页面 34/34 通过，覆盖车辆、订单、支付、续租、申报、托管、众筹、营地、路线、优惠券、帮助、门店、评价和社区详情/主页/发布入口。
- 未发现页面级横向溢出、白屏、运行时错误文本或当前端控制台错误。

## 本轮补充修复

- 修复小程序社区详情与用户主页的可见中文乱码。
- 修复小程序评价创建页在 390px 移动视口下的横向溢出。
- 参数化补测使用真实临时订单、已确认订单、已审核众筹项目与份额、社区帖子、营地/路线/优惠/门店/帮助种子数据，不使用 mock 页面数据。
