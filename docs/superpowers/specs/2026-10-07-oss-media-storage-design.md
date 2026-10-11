# 全项目 OSS 媒体存储设计

## 目标

所有新上传的图片、视频、证件、履约证据、财务凭证、合同附件和内容装修媒体统一写入 OSS；公共媒体按业务实体 ID 归档，私有媒体按业务实体 ID 隔离并通过后端鉴权读取。项目尚未正式运营，不设计旧文件迁移、历史 URL 兼容或旧目录双写。

## 范围

覆盖 PC 管理端、小程序端、移动管理端和后端的所有媒体上传与引用入口，包括媒体中心、车辆、营地、旅游、社区、评价、内容装修、帮助、门店、众筹、特惠、商城、订单、履约、售后、静态停放、用户身份资料、财务凭证和合同文件。

完整的业务入口盘点见 [`docs/modules/media/OSS-MEDIA-INVENTORY.md`](../../modules/media/OSS-MEDIA-INVENTORY.md)，该清单是后续执行和验收的范围基线。

## 已确认现状

- 统一上传入口为 `backend/src/lib/upload-asset.ts` 的 `persistMultipartUpload`。
- 当前 OSS 判定依赖 `kind`、`mediaOnly` 和 OSS 配置完整性，不同业务的结果不一致。
- 车辆、社区、评价、商城卖车和部分静态停放媒体已经可能进入 OSS。
- 内容装修、身份资料、履约证据、合同模板和多类财务资料仍可能写入本地。
- 多数业务只在 JSON 或数组中保存 URL，尚未建立统一的业务资产引用。
- 社区上传接口未严格限制图片类型；分润凭证 OSS 成功后存在按本地路径读取的缺陷。

## 目录规范

稳定实体 ID 是目录主键，标题只作为展示字段，不作为 OSS key 的唯一组成部分。

```text
public/{domain}/{entityId}/{purpose}/
private/{domain}/{entityId}/{purpose}/
```

公共目录至少覆盖：

```text
media-library, vehicle-models, vehicles, campsites, tours, community,
ratings, content-pages, help, rental-rules, stores, crowdfunding,
special-offers, mall/sell-applications
```

私有目录至少覆盖：

```text
users, vehicle-documents, fulfillment, service-work-orders,
vehicle-acceptance, static-parking, finance, payments, mall,
aftersale, contracts
```

新业务对象没有 ID 时使用 `draft/{uploadSessionId}/{purpose}/`，保存成功后绑定资产引用并迁移或更新正式 key。

## 数据模型

继续使用 `FileAsset` 保存文件元数据，并新增 `FileAssetReference` 业务引用。引用至少包含：`assetId`、`ownerType`、`ownerId`、`field`、`purpose`、`sort`、`visibility`。

业务表中的 `images`、`imageUrls` 和 `attachments` 新写入统一资产 ID 或引用对象；不再接受未经后端校验的任意外部 URL 作为新业务媒体。

## 可见性与读取

- `public` 媒体可通过 CDN/公开 URL 读取，但 URL 仍由资产服务生成。
- `private` 媒体不返回永久公开 URL。
- 私有读取使用后端鉴权接口，校验账号、订单、任务、财务单据或合同归属后再从 OSS 流式返回。
- 大文件在线播放如确有需要，再增加短时效签名 URL；敏感资料默认不使用公开 URL。

## 上传失败和一致性

- OSS 不可用时正式上传直接失败，不再落本地等待同步。
- OSS 上传成功、数据库写入失败时删除已上传对象。
- 业务对象保存失败时清理未绑定草稿资产。
- 业务删除前检查引用；先删除或解绑资产，再按引用保护规则删除 OSS 对象。

## 类型与安全

- 图片、视频和普通附件分别校验扩展名、MIME 和文件魔数。
- 社区图片接口不得接收视频；视频必须走视频用途。
- 身份证件、支付凭证、履约证据、财务凭证和合同文件全部视为私有。
- 不允许 SVG、HTML、JS、XML 等主动内容进入可公开媒体路径。

## 验收边界

验收必须覆盖四端上传、数据库引用、OSS key、刷新后读取、删除、权限越权、OSS 故障和错误类型文件。旧资源不迁移、不兼容、不作为本次验收对象。
