# 叨叨房车新后端（重建版）

这是基于小程序完整业务需求重新设计的后端目录。它与旧 `backend` 完全隔离，不复制旧业务实现、Prisma schema、迁移、Docker 镜像或接口。

## 当前阶段

当前已完成 RuoYi Spring Boot 3 新后端平台、MySQL 迁移、主要业务域 API、权限/审计和隔离 HTTP 验证；旧系统仍保持独立，未被复制或修改。设计入口见：

- [总体设计](docs/总体设计.md)
- [小程序需求倒推矩阵](docs/小程序需求倒推矩阵.md)
- [领域模型](docs/领域模型.md)
- [数据库设计原则](docs/database/数据库设计原则.md)
- [API 分层与约定](docs/api/API分层与约定.md)
- [本地开发与 Docker 边界](docs/operations/本地开发与Docker边界.md)

官方 RuoYi Spring Boot 3 后端源码已放在 `ruoyi-platform` 作为新系统平台底座；它不是旧 `backend` 的副本。正式 PC 前端基线使用官方 `RuoYi-Vue3` 的 `typescript` 分支，源码目录为 `admin-console-next/ruoyi-ui`。

当前本机开发运行态：JDK 17、Maven、MySQL 8.4 均可用；新后端固定运行在 `http://127.0.0.1:3811`，开发数据库为 `daodao_rv_next_dev`，数据库产品为 MySQL。写入型 HTTP 验证固定使用 `3812` 和随机 `daodao_test_run_*` 临时库，开发端 `3811` 保留人工验证码。

## 设计原则

1. 小程序用户流程是业务需求源，不以旧 PC、旧后端和旧数据库为事实源。
2. 资金、订单、库存、车辆时间窗、收益和审批必须先定义状态机，再设计表和接口。
3. RuoYi 只提供后台平台底座；房车业务域全部重新设计。
4. 开发阶段默认本地 Java、MySQL、Redis 和 Vite；Docker 用于集成、CI、预发布和部署。
5. 旧系统不在本目录中复制，也不在本阶段删除。

## 当前交付边界

- 已完成：客户、门店、车型、车辆、媒体、租赁、履约、服务产品、托管、静态停放、众筹、财务内部台账、内容增长和系统治理等主要后台模块。
- 已验证：后端 Maven 测试、PC 生产构建、根级 lint/typecheck，以及多条随机临时库 HTTP 业务闭环。
- 未宣称完成：微信真机、真实支付/退款/银行/OSS/短信/电子签、生产迁移和需要人工验证码的浏览器验收。
