# W4 菜单 IA 与组合查询 · 证据

> 分支 `feat/w4-menu-ia`，2026-11-30。截图取构建产物 preview，桌面 1440×900，移动 Pixel 5。
> 页面数据来自本地 Spring Boot 真实库（隔离克隆 `poi_intel_w4`，隔离实例 8099），未使用静态假数据。

## 截图

| 文件                            | 内容                                                   |
| ------------------------------- | ------------------------------------------------------ |
| `01-desktop-menu-dropdown.png`  | 一级横排 + 查询分析二级下拉，当前项高亮                |
| `02-query-form.png`             | `/query` 表单：已选小区、半径 500/1000/2000            |
| `03-query-community-banks.png`  | Tab 1 结果：接口路径、耗时、银行/ATM、距离、地址       |
| `04-query-bank-communities.png` | Tab 2 结果：小区、距离、参考均价（缺失显示未提供）     |
| `05-login-required.png`         | 未登录点击数据中心：toast + `/admin` 登录面板，无数据  |
| `06-mobile-nav-drawer.png`      | 移动端抽屉：分组二级链接，锁图标表示需登录             |
| `07-mobile-query-result.png`    | 移动端结果：单列卡片，无横向溢出                       |

## 命令与结果

| 项             | 命令                     | 结果                                                      |
| -------------- | ------------------------ | --------------------------------------------------------- |
| 质量门禁       | `pnpm check`             | lint 0 error、Prettier 通过、vue-tsc 通过、85/85 单测通过 |
| 端到端         | `pnpm e2e`               | 36 passed / 6 skipped（chromium + mobile）                |
| 组合查询接口   | `nearest-banks`          | HTTP 200，10 条银行/ATM                                   |
| 反向关联接口   | `nearby-communities`     | HTTP 200，10 条小区，含距离与均价                         |

完整 e2e 输出见 `pnpm-e2e.log`，质量门禁输出见 `pnpm-check.log`，接口响应见 `api-evidence.txt`。

## 环境说明

- 本机 8080 后端由其他任务启动，未配置本次可用的运营口令；e2e 因此使用同库克隆 `poi_intel_w4` 起独立实例 8099，并注入 `OPERATOR_PASSWORD`。CI 由 workflow 注入该变量。
- 移动端首轮截图发现结果卡片被长名称撑宽（布局视口 393 → 574），已在结果网格加 `grid-cols-1`、卡片加 `min-w-0 overflow-hidden` 修复并复测。
