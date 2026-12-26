# 生产依赖审计与复审

从仓库根目录执行 `node --test scripts/verify-dependency-audit.test.mjs`，再执行 `node scripts/verify-dependency-audit.mjs`。脚本逐目录使用 `npm audit --registry=https://registry.npmjs.org --omit=dev --audit-level=high --json`。CI 在 Ubuntu 24.04 上从仓库根运行，原始五份报告存入 `RUNNER_TEMP`，由 `quality-evidence` 归档。网络故障、异常退出、报告结构或统计异常均会失败。

## 2026-12-26 基线

| 目录 | 调整前 High / Critical | 调整后 High / Critical | 处置 |
| --- | --- | --- | --- |
| 根目录 | 0 / 0 | 0 / 0 | 严格阻断 |
| backend | 10 / 1 | 0 / 0 | 严格阻断，另有低危 1、中危 3 |
| admin-console | 5 / 0 | 0 / 0 | 严格阻断 |
| mobile-admin | 16 / 1 | 16 / 1 | 14 条通告，含传递影响共 17 个包 |
| miniprogram | 16 / 1 | 16 / 1 | 14 条通告，含传递影响共 17 个包 |

后端锁定 fast-jwt 6.3.8、@fastify/busboy 3.2.7、undici 7.30.5、fast-uri 3.1.9 与 4.2.4、brace-expansion 5.1.6、sharp 0.35.6、Zod 4.6.7。Prisma、客户端和 @prisma/config 均维持 6.19.3。仅在 @prisma/config 下覆盖 deepmerge-ts 8.0.3 和 effect 3.22.6，上游解除固定版本后复核并撤销覆盖。PC 更新 axios 1.23.0、follow-redirects 1.16.3、Vue 和渲染器 3.5.48、source-map-js 1.3.0。

## 移动端复审

`scripts/dependency-audit-exceptions.json` 的 entries 逐端记录包、版本、GHSA、等级、影响、原因和复审截止日。chains 约束受影响包路径与高危传递关系。按 UTC 日期，截至 2027-01-15 有效，次日起仍命中即阻断。新增包、路径、通告、等级变化或未获准的高危依赖链均须处理，禁止直接重生成豁免清单消除失败。

两端已更新可独立调整的 PostCSS 等锁项。uni-app 3.0.0-5020620260917001 固定渲染器、国际化、解压、样式与源码映射依赖。Vite 虽在根清单列为开发依赖，也被 uni-h5 → uni-h5-vite → @vitejs/plugin-basic-ssl 的对等依赖引入，vite-plugin-uni 精确要求 5.2.8。禁止向公网开放开发服务器，避免处理不可信的归档、消息及构建输入。复审时用 `npm explain vite` 和锁文件确认依赖路径，核对配套 uni-app、Vue 和编译工具版本，在 HBuilderX 完成两端编译验证后移除已修复项，并重跑审计及项目门禁。

## Zod 行为核对清单

- `backend/src/routes/admin-brand-models.ts` 的 10 个默认字段与 `cooperation-management.ts` 的 6 个默认字段在局部更新前去除默认值。创建保留默认值，更新仅传递已提交字段。
- `admin-reception-channels.ts` 的 fields、`ops-vehicle-library.ts` 的 complianceFields、`ops-vehicle-profile.ts` 的 previous 和 changes 均无待移除的默认值。合计核对六处 partial 调用。
- 原本没有 trim 的 URL 包括 `config/env.ts` 的 PUBLIC_BASE_URL、OSS_MEDIA_BASE_URL 和 `lib/rich-content.ts` 的资源地址。使用 URL.canParse 校验并返回原文。其余显式 trim 的 URL 保持原处理。
- 33 处字典明确字符串键。特惠套餐创建复用细化前对象，营地缺少责任门店时保留中文提示，系统配置保留输出类型。未发现 `error.errors` 读取，统一响应插件继续按 ZodError 返回中文提示。
- `backend/tests/zod-upgrade.test.ts` 对照同包 v3 与 v4，覆盖原文、无效输入、邮箱样例、缺省值与显式更新。v3 仅用于测试。
