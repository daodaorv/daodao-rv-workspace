# 富文本 JSON 契约统一改造

日期：2026-10-06

## 目标

四端所有面向用户的富文本统一存储为 `RichContentDocument` JSON，删除 HTML 字段、HTML 兼容读取和旧接口字段。编辑器、渲染器、纯文本索引和媒体资源均围绕同一契约实现。

## 数据契约

`RichContentDocument` 包含 `schema`、`version`、`nodes` 和 `assets`。节点支持 text、paragraph、heading、list、image、video；媒体节点通过 assetId 引用 assets，assets 保存 CDN URL、版本和内容哈希。

## 数据库替换

- Vehicle.description -> Vehicle.richContent
- BrandModelProfile.description -> BrandModelProfile.richContent
- Campsite.descriptionHtml -> Campsite.richContent
- HelpArticle.content -> HelpArticle.richContent
- CommunityPost.content -> CommunityPost.richContent
- RentalRuleDocument.sections[].content -> sections[].richContent

旧字段直接删除，不做迁移回退或双写。项目处于预运营阶段，seed 直接写新 JSON。

## 运行链路

PC 统一编辑器直接输出 JSON；小程序和移动管理端使用统一渲染适配器；后端只接受 Schema 校验后的 JSON；FlexSearch 从文档派生纯文本建立索引；图片视频统一经过资源服务生成 CDN 版本地址。

## 验证

Prisma schema/migration、后端契约测试、PC/mobile typecheck、微信端源码检查、搜索索引测试和浏览器录入验收全部通过后才算完成。