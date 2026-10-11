# 合同媒体模块变更记录

## 2026-10-07 合同模板进入私有 OSS

- 版本：contracts-media-2026.10.07.1
- 代码/API：合同模板上传改为 `private/contracts/{templateId}/{purpose}` 对象；上传完成后写入 `FileAsset` 和 `FileAssetReference`；发布校验、电子合同发送和后台读取均从 OSS `objectKey` 读取，并返回私有缓存控制头。
- 兼容边界：项目未正式运营，旧本地模板不迁移、不兼容；旧草稿没有已发布 OSS 模板时要求重新建版本。
- 验证：backend typecheck 通过；真实 OSS 合同上传和君子签回调仍需在测试凭据配置完成后验收。
- 回滚：回退合同模板路由和电子合同读取改动；不删除已上传私有对象。
