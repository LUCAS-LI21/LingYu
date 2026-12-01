# W6 交接：小区字段补齐

## 工作区

```powershell
cd E:\TraeMaven\BISAI-AGENT
git worktree add E:\TraeMaven\LingYu-w6 -b feat/w6-fields
```

## 复制给开发对话的提示词

```text
仓库：E:\TraeMaven\LingYu-w6（分支 feat/w6-fields）
项目：邻域 POI 平台，D 赛题。当前 3,569 个在线小区，字段覆盖：
地址 2,491、均价 1,093、建成年份 173、物业费 113、建设单位 248。

任务：用已有政府开放数据补齐小区字段，不造数据、不覆盖已审核值。

可用数据（data/）：
- sz-reference-price-2021.csv：3,595 行，名称/区/街道/参考价
- ref-price-official.sql：已匹配的均价来源
- completion-filing.sql：竣工验收备案（建成年份/地址）
- property-fee-city.sql、property-fee.sql：物业费
- rent-reference.sql：租金
- backfill-community.sql、import-*.mjs：已有导入管线

要求：
1. 先做字段盘点：每个文件能补哪些字段、可匹配多少小区、匹配键是什么（名称+区/地址）。
2. 只补空字段，不覆盖已有值；新增/修改必须写 poi_field_source（source、source_url、license）。
3. 匹配策略：规范化名称（去括号/空格/深圳市）+ 区，必要时用地址相似度；冲突时人工抽检 20 条。
4. 不新增小区、不写坐标、不改地图与接口；只更新 poi_community 字段与来源。
5. 输出覆盖率报告：补齐前/后数量、按来源分布、未匹配原因 Top 5。
6. 目标：建成年份 ≥1,000、物业费 ≥800、均价 ≥2,000；达不到写清数据源限制，不硬凑。

验收：
- SQL 统计对比（补齐前/后）；
- 抽检 20 条字段值能在来源文件中找到原文；
- 无 demo_attributes=1 的新值；
- mvn test、pnpm check 通过；
- 回滚脚本或可重复执行的导入脚本。

交付：提交哈希 / 覆盖报告 / 抽检记录 / 来源统计 / 未完成项。
```

## 边界

- 只做数据与导入脚本；不改前端、不改接口、不加坐标。
- 不碰 docs/preliminary、docs/api、地图引擎。
- 只 `git add` 自己范围，禁止 `git add -A`。
