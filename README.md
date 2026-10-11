# 叨叨房车四端同步仓库

更新日期：2026-09-20

本仓库是 `miniprogram`、`backend`、`admin-console`、`mobile-admin` 四端同步开发与验证工作区。仓库内只保留当前仍然有效的结果文档；历史过程性 PRD、测试计划、差距盘点和临时协作文档已从仓库移除。

## 当前文档入口

- [项目现状总览](docs/项目现状总览.md)
- [项目文档索引](docs/文档索引.md)
- [跨端契约现状](docs/contract-sync.md)
- [Codex 项目协作手册](docs/Codex项目协作手册.md)
- [GitNexus 代码图谱使用指南](docs/GitNexus代码图谱使用指南.md)
- [本地环境与验证](docs/development-environment.md)
- [GitHub 自动发布与宝塔部署](docs/github-actions-baota-deployment.md)`n- H5 站点：`ydadmin.daodaorv.com`（移动管理端）、`h5.daodaorv.com`（用户端）
- [测试数据初始化与验收清单](docs/测试数据初始化与验收清单.md)
- [小程序图片资产清单与提示词](docs/小程序图片资产清单与提示词.md)
- [四端用户培训 FAQ](docs/四端用户培训FAQ.md)
- [统一需求与开发计划（唯一需求入口）](docs/后续开发目标与执行计划.md)
- [UI 设计标准](docs/ui-design-standards.md)
- [跨端共享业务定义](跨端共享业务定义.md)
- [小程序端 API 契约](miniprogram/docs/小程序端API.md)

新增需求、方案、开发顺序与验收标准统一维护在上述需求入口；合作车辆、商城及统一验收单见其第9章。当前实现与接口事实仍分别由现状及契约文档维护。

## 当前验证基线

```powershell
cd D:\codex-xm\daodaorv
npm run lint
npm run typecheck
npm run build --prefix admin-console
```

截至 2026-10-10，当前 Windows 工作副本路径为 `D:\codex-xm\daodaorv`。仓库级 lint、typecheck 和 PC 管理端 build 已通过；根 `npm test` 按当前数据库政策不运行，因为它会创建、迁移并 seed 已删除的 `daodao_test`。需要可写验收时必须使用独立、可销毁且以 `_test` 结尾的测试数据库，不能把 `daodao_dev` 当作测试库。HBuilderX、微信开发者工具、真机和生产第三方验收仍需独立记录。


## 正式小程序支付接入（2026-09-17）

租车、营地和旅游支付现接入微信 APIv3 / 支付宝 RSA2 正式下单协议，替换 status_refresh 占位参数；缺商户配置拒绝下单。创建支付增加可选 `authCode`（在线支付必需，余额无需），由后端交换付款人身份。回调固定 `/api/v1/payments/notify/wechat`（原始 JSON、验签解密、成功 204）和 `/api/v1/payments/notify/alipay`（form 表单、RSA2 验签、成功纯文本 success），不使用自定义 CHANNEL_CALLBACK_SECRETS。

重复通知在数据库事务中防重；状态回查可向渠道查单补记。取消订单迟到收款只记录待财务核查，不恢复订单。未实现自动关单、渠道退款、公钥自动轮换或完整平台账号绑定。PC 财务沿用现有事实源，移动管理端不新增支付审核功能。正式环境禁用原平台快捷登录的默认测试账号，暂用手机号登录。

材料、配置、Docker 复现和验收边界见[正式支付准备清单](docs/小程序正式支付准备清单.md)；配置检查使用 `npm run payment:online-readiness`。代码对接不等于真实商户联调完成，仍需凭证、公网 HTTPS 回调和两平台真机验收。
