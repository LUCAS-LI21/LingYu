# W0 集成交接：提交 W3、合并 W5/W7、rebase W6

## 复制给开发对话的提示词

```text
仓库：E:\TraeMaven\BISAI-AGENT（main，55245a7）
目标：把已开发完成的分支安全集成到 main，跑通全量门禁。

现状：
- main 暂存区有 W3 的 15 个文件（与 feat/w3-api-openapi 0bd93b0 完全一致），未提交。
- feat/w5-flow-page（b32299e）包含 W4（27ec52c），未合并。
- feat/w7-ai-query（aef695d）包含 W4/W5 + AI 查询 + 周末修复，未合并。
- feat/w6-fields（80e4a6c）已 rebase 到最新 main，但不含 W4/W5；数据快照已排除 sys_user。
- main 工作区还有 7 个旧 docx（早于 W8 分支）、demo 视频删除、未跟踪 .artifacts/ 与 flow2.json；不要提交这些。

步骤：
1. 只提交暂存区 W3：
   git commit -m "feat(api): expose 46 endpoints via springdoc"
   不要 git add -A；docx、demo、.artifacts、flow2.json 保持未提交。

2. 合并 W7（自动带入 W4/W5）：
   git merge --no-ff feat/w7-ai-query
   预期：前端出现 4 个一级菜单、/query、/flow、AI 查询；后端多 /api/v1/flow 与 /api/v1/ai/query。

3. W6 rebase：
   cd E:\TraeMaven\LingYu-w6
   git rebase main
   冲突处理：docs/internal/review/w4-w5-review-2026-11-30.md 取 main 版本；
   其他 W6 文件（data/**、V7 migration、scripts/**）保留。
   pnpm check
   cd backend && mvn test

4. 合并 W6：
   cd E:\TraeMaven\BISAI-AGENT
   git merge --no-ff feat/w6-fields

5. 校验：
   - git log --oneline 确认 W3/W4/W5/W6/W7 均在 main；
   - 后端 48 个接口（Controller 注解 + /v3/api-docs）；
   - pnpm check、pnpm e2e、mvn test、docker compose build 全部通过；
   - 用 data/poi_intel_dump.sql 启动一次性 MySQL，核对：
     在线小区 3,569、均价 1,112、地址 2,494、poi_field_source.license 非空 22 条、无 sys_user。
6. 不合并 W8，不配置 AMap Key，不改 docs/preliminary。

交付：合并后的 git log / 测试结果 / 接口数 / dump 校验 / 未完成项。
```

## 合并后的下一步

- W3 刷新到 48（单独提示词）；
- W2/W8/W1 上线收尾。
