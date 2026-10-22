# 本地开发与 Docker 边界

## 日常开发

默认不重建镜像：

- 后端：本地 JDK + Maven + Spring Boot DevTools。
- 管理端：本地 Node + Vite 热更新。
- 数据库：本机 MySQL 8 服务。
- 缓存：本机 Redis 服务；不需要时允许关闭。
- 文件：本地开发目录，使用统一存储适配器。

## Docker 使用场景

- 干净环境集成测试。
- CI 构建和依赖锁定。
- 预发布验证。
- 生产部署。
- 线上问题复现。

## 本地环境要求

- 固定 JDK、Maven、Node、MySQL 和 Redis 版本。
- 提供 `application-local.yml.example`，不提交真实凭证。
- 提供数据库创建、迁移、种子和清理脚本。
- 开发库、测试库、演示库必须分离。
- 每次运行测试前打印数据库身份，避免误写开发库。

## 迁移策略

新系统先使用全新数据库名，例如 `daodao_rv_next_dev`。旧 `daodao_dev` 不作为新系统目标库，也不执行自动清理。
