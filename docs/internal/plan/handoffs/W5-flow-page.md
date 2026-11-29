# W5 交接：业务闭环可视化页

## 前提

W4 已合并；基于最新 main 开工作区。

```powershell
cd E:\TraeMaven\BISAI-AGENT
git worktree add E:\TraeMaven\LingYu-w5 -b feat/w5-flow-page
cd E:\TraeMaven\LingYu-w5
```

## 复制给开发对话的提示词

```text
仓库：E:\TraeMaven\LingYu-w5（分支 feat/w5-flow-page）
项目：邻域 POI 平台，D 赛题。main 已含 W4 菜单 IA。

任务：新增公开页面 /flow，把“采集→清洗→存储→查询→反馈→审核→重采/热点”闭环用真实数字和最近事件展示出来，解决评委“是否能真正应用不清晰”。

一、后端（只读聚合接口）
新增 GET /api/v1/flow，返回：
{
  "poi": { "total": 5443, "bank": 1874, "community": 3569, "pendingCommunity": 4940 },
  "feedback": { "total": 99, "pending": 3, "approved": 90, "rejected": 6 },
  "version": { "total": 5272, "lastAt": "..." },
  "ingest": { "total": 486, "last": { "id": 486, "status": "failed", "createdAt": "...", "fetched": 0, "inserted": 0 } },
  "hotspot": { "grids": 141, "top": [{ "grid": "114.05,22.55", "count": 143 }] }
}
要求：只读、无鉴权、不返回 PII；SQL 只查聚合；接口 200 且字段齐全；不改现有接口。

二、前端 /flow
1. 7 个环节卡片：采集 → 清洗入库 → 查询 → 反馈 → 审核 → 版本生效 → 重采/热点。
2. 每张卡显示：真实数字、最近一次事件、对应入口（后台/证据）。
3. 失败任务如实显示“失败/超时”，不要伪装成功；可加“失败重试”说明。
4. 底部“证据”区链接到 docs/evidence/README.md 的 E01–E10（静态链接即可）。
5. 加入一级菜单“闭环演示”或“业务流程”，桌面/移动端可用。
6. 数字全部来自 /api/v1/flow，不写死；接口失败显示“暂无数据”而不是 0。

三、范围
只改：backend/src/main/java/**（新增 FlowController/Service）、src/router、导航、新增 src/views/FlowView.vue、样式、e2e 冒烟、docs/design/flow-page.md。
不改：docs/preliminary/**、docs/api/openapi.yaml（W3 负责，完成后重跑导出）、地图引擎、采集逻辑。

验收：
- /api/v1/flow 返回字段与数据库一致（抽查 3 个数字）；
- /flow 桌面与移动端可用，加载 <2 秒；
- 无鉴权可访问；无敏感信息；
- pnpm check、pnpm e2e、mvn test 通过；
- 新增 e2e：打开 /flow，断言 7 个环节与至少 3 个数字可见。

交付：提交哈希 / 改动文件 / 接口示例 / 页面截图 / 数字对账 / 测试结果 / 未完成项。
```

## 边界

- 不写文档格式（W8 最后统一）。
- 不改采集与反馈逻辑，只读聚合。
- 上线后需重跑 W3 的 `export-openapi` 与 `check-api-count`（新增 1 个接口，总数变 47）。
