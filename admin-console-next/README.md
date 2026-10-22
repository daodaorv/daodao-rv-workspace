# 叨叨房车新 PC 管理端（重建版）

新管理端与旧 `admin-console` 隔离。当前目录先保存产品信息架构、交互线框和后续实现边界，不复制旧页面。

`ruoyi-ui` 是官方 `RuoYi-Vue3` 的 `typescript` 分支正式基线，来源为 `https://gitcode.com/yangzongzhuan/RuoYi-Vue3/tree/typescript`；`ruoyi-ui-js-reference` 仅保留先前误下载的 JavaScript 主分支作为参考，不参与正式构建。新业务页面必须在正式 TypeScript 基线上重组，不直接把官方示例菜单当成叨叨房车业务菜单。

## 设计入口

- [完整 PC 线框图](wireframes/pc-admin-wireframe.html)
- [线框说明](docs/线框说明.md)
- [菜单与岗位](docs/菜单与岗位.md)

## 设计原则

- 首屏是运营待办和风险，不是系统设置。
- 以工作台、详情、时间线和动作面板组织业务。
- 按岗位控制菜单、数据范围和动作权限。
- 资金、订单和状态只能通过后端动作接口改变。
