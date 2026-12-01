# W5 返修：rebase 到 W4 + 页面细节

## 工作区

```powershell
cd E:\TraeMaven\LingYu-w5
git status
```

## 复制给开发对话的提示词

```text
仓库：E:\TraeMaven\LingYu-w5（分支 feat/w5-flow-page）
前置：W4 已通过（feat/w4-menu-ia，27ec52c），但当前 W5 不包含 W4，直接合并会冲突。

任务：把 W5 rebase 到 W4，修复导航集成与三个页面细节；不新增功能。

一、rebase
git rebase feat/w4-menu-ia

冲突处理：
1. src/router/index.ts：保留 W4 的 /query 与 W5 的 /flow。
2. src/App.vue：接受 W4 版本（AppNav 组件），删除 W5 对旧 navItems 的修改。
3. src/router/menu.ts：在“数据洞察”下新增二级项：
   { key: 'flow', label: '闭环演示', to: '/flow', hint: '采集→清洗→查询→反馈→审核→重采' }
   不要新增第五个一级菜单。

二、后端 P1（FlowService）
1. 版本事件过滤字段名含 demo 的项（avg_price_demo 等），只展示真实字段。
2. operator 脱敏：返回“运营”或“系统”，不返回账号名。
3. ingest 增加最近一次成功/部分成功任务（status in success/partial，按 id desc limit 1），
   字段：id/status/createdAt/fetched/inserted/updated；页面显示“最近成功任务”。

三、前端 P1（FlowView）
1. 采集卡片在“最近任务失败”下方增加“最近成功/部分成功：任务号 · 时间 · 抓取/新增/更新”。
2. 版本卡片不显示 demo 字段；操作人显示“运营/系统”。
3. 保持现有 testid，新增字段用 data-testid="flow-last-success"。

四、范围
只改：src/App.vue、src/router/index.ts、src/router/menu.ts、src/views/FlowView.vue、
backend FlowService.java、FlowView 相关 e2e、docs/design/flow-page.md。
不改：docs/api/openapi.yaml、docs/preliminary/**、W3 脚本、地图引擎。

验收：
- git log 显示 W5 提交在 W4 之后（rebase 完成）；
- /flow 导航位于“数据洞察 → 闭环演示”，一级菜单仍 4 个；
- 页面不再出现 avg_price_demo 与 operator 账号；
- 采集卡片同时显示最近失败与最近成功/部分成功；
- pnpm check 85/85、pnpm e2e 全通过（含 /query 与 /flow）、mvn test 36/36。

交付：提交哈希 / rebase 后的 git log / 页面截图 / 测试结果 / 未完成项。
```

## 边界

- 不更新 OpenAPI（接口已从 46 变 47，等 W3/W8 收尾统一重导出）。
- 不写文档格式。
- 只 `git add` 自己范围，禁止 `git add -A`。
