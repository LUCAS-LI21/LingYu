# W3 交接：接口清单与 OpenAPI 统一

## 工作区（先做，避免与 W8 冲突）

```powershell
cd E:\TraeMaven\BISAI-AGENT
git worktree add E:\TraeMaven\LingYu-w3 -b feat/w3-api-openapi
cd E:\TraeMaven\LingYu-w3
```

之后所有改动都在 `LingYu-w3` 完成，不要动主工作区。

## 复制给开发对话的提示词

```text
仓库：E:\TraeMaven\LingYu-w3（分支 feat/w3-api-openapi）
项目：邻域 POI 平台，D 赛题。当前 main 已含高德底图与 E01–E10 证据。

任务：接口清单与 OpenAPI 统一，解决评委指出的“44/46 口径不一、接口清单不可读”。

现状：
- 控制器实际 46 个接口（公开 17 + 后台 29），见 docs/api/endpoint-inventory.md。
- docs/api/openapi.yaml 只有 17 个公开接口。
- 文档里曾出现 44/46 混用。

要求：
1. 后端引入 springdoc-openapi（springdoc-openapi-starter-webmvc-ui），暴露 /v3/api-docs，确认 operations = 46。
2. 给 7 个 Controller 加 @Tag；给后台 29 个接口补 @Operation(summary, description)；鉴权接口标注 Bearer。
3. 新增 scripts/export-openapi.mjs：从运行中的后端拉取 /v3/api-docs，写出 docs/api/openapi.yaml（YAML，排序稳定）。
4. 新增 scripts/check-api-count.mjs：解析 Controller 注解数量、OpenAPI operations 数量、endpoint-inventory 行数，三者必须都为 46，否则退出码 1。
5. 重新生成 docs/api/endpoint-inventory.md（保持公开/后台分组）。
6. 只改这些范围：backend/pom.xml、backend/src/main/java/**（仅注解，不改逻辑）、docs/api/**、scripts/export-openapi.mjs、scripts/check-api-count.mjs。
7. 不要改：src/**、miniprogram/**、docs/preliminary/**（W8 负责）、docs/04-testing.md（证据口径由 W2 负责）、README.md。

验收：
- mvn test 36/36 通过；
- 启动后端后 curl /v3/api-docs 返回 200，jq 统计 operations=46；
- node scripts/check-api-count.mjs 退出码 0；
- docs/api/openapi.yaml 与 endpoint-inventory.md 均为 46；
- 全仓搜索“44 个接口/44 接口”为 0 处（docs/preliminary 除外，交给 W8）。

交付报告：
提交哈希 / 改动文件 / 46 数量证明（curl + jq 输出）/ 脚本退出码 / 未完成项。
```

## 边界

- 不改业务逻辑、不改数据库、不改前端。
- 不碰 `docs/preliminary/**`，否则和 W8 冲突。
- 提交只 `git add` 上述范围，禁止 `git add -A`。
