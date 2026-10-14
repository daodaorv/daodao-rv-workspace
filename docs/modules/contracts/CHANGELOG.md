# 合同媒体模块变更记录

## 2026-10-14 · contracts-vin-archive-cleanup

- 契约/模板：租赁、买卖和托管合同准备包的车辆标识统一为车辆 ID、车辆名称和车牌，移除 `vehicleVin`、`vin`、`vinRule` 等现行模板字段。
- 归档清理：删除仓内含 VIN/车架号文本的历史合同交付包和 `backend/storage/private-contracts/contract-1` 私有归档；外部 OSS/第三方签署平台对象不在本机权限范围内，仍需逐对象核验。
- 验证：使用 bundled `pypdf`/DOCX XML 只读扫描确认待清理归档集合存在 VIN 文本后精确删除；随后又删除重复合同 ZIP 和含 VIN 的隐私政策 DOCX，复核上述文件/目录均不存在，剩余 PDF/DOCX/ZIP 未检出业务 VIN 文本。合同归档业务代码和测试目录结构保留；根级 `npm test` 退出 0。
- 回滚边界：本次删除不可由代码回退恢复；仅保留现行模板说明、迁移后开发库恢复点和结果文档，不恢复含 VIN 的历史归档。

## 2026-10-07 合同模板进入私有 OSS

- 版本：contracts-media-2026.10.07.1
- 代码/API：合同模板上传改为 `private/contracts/{templateId}/{purpose}` 对象；上传完成后写入 `FileAsset` 和 `FileAssetReference`；发布校验、电子合同发送和后台读取均从 OSS `objectKey` 读取，并返回私有缓存控制头。
- 兼容边界：项目未正式运营，旧本地模板不迁移、不兼容；旧草稿没有已发布 OSS 模板时要求重新建版本。
- 验证：backend typecheck 通过；真实 OSS 合同上传和君子签回调仍需在测试凭据配置完成后验收。
- 回滚：回退合同模板路由和电子合同读取改动；不删除已上传私有对象。
