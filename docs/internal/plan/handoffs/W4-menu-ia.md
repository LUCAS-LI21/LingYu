# W4 交接：一级/二级菜单与功能映射

## 工作区

```powershell
cd E:\TraeMaven\BISAI-AGENT
git worktree add E:\TraeMaven\LingYu-w4 -b feat/w4-menu-ia
cd E:\TraeMaven\LingYu-w4
```

## 复制给开发对话的提示词

```text
仓库：E:\TraeMaven\LingYu-w4（分支 feat/w4-menu-ia）
项目：邻域 POI 平台，D 赛题。main 已含高德底图、E01–E10 证据、W3 接口清单（若未合并则以 main 为准）。

任务：解决评委“功能没有细化到一级/二级菜单、业务流程是否真能用不清晰”的问题。做菜单信息架构 + 一个真正可用的组合查询页，不改已有业务逻辑。

一、信息架构（写进 docs/design/feature-menu-map.md）
一级菜单 4 个：
1. 查询分析
   - 地图查询（/map）
   - 列表查询（/list）
   - 组合查询（/query，新建）
2. 数据洞察（/stats）
3. 数据中心（/admin，仅运营可见；未登录点击跳登录）
4. 反馈中心
   - 提交纠错（复用现有弹窗）
   - 我的反馈（复用现有反馈查询）
   - 审核队列（/admin 内反馈审核）

映射表必须覆盖赛题全部功能点：采集、清洗、存储、版本、地图、列表、组合查询、统计、反馈、审核、热点、部署。
列：赛题功能点 | 一级菜单 | 二级菜单 | 页面/路由 | 接口 | 状态。

二、导航实现
1. 桌面端：一级菜单横排，二级菜单下拉；移动端：抽屉/折叠菜单，不遮挡地图。
2. 保留 /map、/list、/stats、/admin 路由兼容，新增 /query。
3. 数据中心与审核队列需要登录：未登录时菜单可见但点击提示登录，不泄露后台数据。
4. 不修改地图、列表、洞察、后台的内部逻辑。

三、组合查询页 /query
用现有接口实现两个 Tab：
- 小区周边银行：选小区（搜索选择）+ 半径（500/1000/2000m）→ 调 /api/v1/pois/{id}/nearest-banks，展示银行/ATM、距离、地址。
- 银行周边小区：选银行 + 半径 → 调 /api/v1/pois/{id}/nearby-communities，展示小区、距离、均价。
要求：结果可点进详情；空结果有提示；移动端可用；不做新后端接口。

四、范围
只改：src/router/**、src/App.vue 或导航组件、新增 src/views/QueryView.vue、相关样式、e2e 导航用例、docs/design/feature-menu-map.md。
不改：backend/**、docs/preliminary/**、docs/api/**、scripts/**、地图引擎。

验收：
- 赛题每个功能点都能在映射表找到入口；
- /query 两个 Tab 真实调接口并返回数据；
- 桌面/移动端菜单可用，e2e 通过（pnpm check、pnpm e2e）；
- 原有路由与测试不回归。

交付：提交哈希 / 改动文件 / 菜单截图 / 映射表 / 测试结果 / 未完成项。
```

## 边界

- 不写 `/flow`（W5 负责）。
- 不新增后端接口。
- 只 `git add` 自己范围，禁止 `git add -A`。
