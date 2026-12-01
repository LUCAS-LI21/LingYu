# W6 部署快照与迁移校验（2026-12-02）

## 结论

- **rebase**：`feat/w6-fields` 已位于 `main`（`55245a7`）之上，`git rebase main` 为 up-to-date；`docs/internal/review/w4-w5-review-2026-11-30.md` 与 main 完全一致（99 行、删除行 0），等价于冲突时取 main 版本。
- **V7 可执行**：在全新库按 `V1 → V7` 顺序执行成功；V2 的 2 个重复列报 `42S21`，属 `SchemaMigrator` 明确容忍的“已应用”错误；V7 成功新增 `poi_field_source.license`。
- **部署快照**：`data/poi_intel_dump.sql` 已重导（11,022,031 bytes，sha256 `083c00f7…6114e`），包含 license 列与 W6 的 22 条写入，删除全部 `sys_user` INSERT；导入一次性库后 3,569 / 1,112 / 2,494 / license 22 全部吻合。
- **前置差异（未完成项）**：本地 `main`（工作区 `E:\TraeMaven\BISAI-AGENT`）的 W3 合并**尚未提交**：`MERGE_HEAD = 0bd93b0`（`feat/w3-api-openapi`，冲突已解决、停在 commit 前），W4/W5 分支也未合入；`origin` 访问超时（github.com:443）。因此无法 rebase 到“已合并 W3/W5（含 W4）的最新 main”。W6 与这批合并内容无文件交集（只改 `docs/internal/**`、`data/**`、`scripts/**`），等 main 合并提交后重跑 rebase 即可，快照本身不受影响。

## 1. rebase 与冲突文件

```text
$ git rebase main
Current branch feat/w6-fields is up to date.
$ git diff --stat main -- docs/internal/review/w4-w5-review-2026-11-30.md
（空）
```

| 检查项 | 结果 |
| --- | --- |
| HEAD 父提交 | `55245a7`（main） |
| review 文档与 main 差异 | 0 行 |
| review 文档行数 | 99 行 |
| 删除行数 | 0 |
| 是否改写前端/接口 | 否 |

## 2. V7 迁移序列校验

在一次性库 `poi_w6_migrate` 上按文件名顺序执行 `backend/src/main/resources/db/migration/V*.sql`：

| 版本 | 结果 |
| --- | --- |
| V1__baseline | 成功 |
| V2__price_split | `1060 42S21`：`community_pending.avg_price` / `avg_price_source` 重复（V1 已建列），`SchemaMigrator` 按“已应用”跳过 |
| V3–V6 | 成功 |
| V7__field_source_license | 成功，`poi_field_source.license` 存在 |

线上库 `schema_version` 已含 `V7__field_source_license`；dump 导入后同样存在（`v7 = 1`）。

## 3. dump 导出

导出脚本：`node scripts/export-deploy-dump.mjs`（可重复执行，两次导出 sha256 一致）。

处理规则：

- 保留 `sys_user` 表结构（V1 已记录迁移，缺表会让首次启动鉴权失败），删除其全部 `INSERT`，口令哈希不入库；
- 删除 `-- Dump completed on …` 时间戳注释，保证同数据下输出稳定；
- 自检 license 列、V7 迁移、22 条 W6 来源。

安全检查（`data/poi_intel_dump.sql`）：

| 检查 | 命中 |
| --- | --- |
| `INSERT INTO sys_user` | 0 |
| 旧口令哈希样例（oKxBMU / W//EED） | 0 |
| `AUTH_SECRET` / `AMAP_KEY` / `SZ_KEY` / `appKey` | 0 |
| `CREATE TABLE sys_user`（仅结构） | 1 |

## 4. 导入一次性库校验

环境未运行 Docker，使用本机 MySQL 的独立库 `poi_w6_verify` 模拟一次性实例（导入前 `DROP/CREATE`，与容器首次初始化等价）。

```sql
-- poi_w6_verify，由 data/poi_intel_dump.sql 全量导入
SELECT COUNT(*) AS online,
       SUM(avg_price IS NOT NULL) AS avg_price,
       SUM(address <> '') AS address,
       SUM(built_year IS NOT NULL) AS built_year,
       SUM(property_fee IS NOT NULL) AS property_fee,
       SUM(developer <> '') AS developer,
       SUM(rent_dc IS NOT NULL OR rent_gc IS NOT NULL OR rent_dmd IS NOT NULL) AS rent
FROM poi_community WHERE status = 'active';

SELECT COUNT(*) AS communities FROM poi_community;
SELECT COUNT(*) AS field_sources, SUM(license <> '') AS licensed FROM poi_field_source;
SELECT COUNT(*) AS sys_users FROM sys_user;
SELECT COUNT(*) AS v7 FROM schema_version WHERE version = 'V7__field_source_license';
```

| 指标 | 本地库 | dump 导入 | 一致 |
| --- | --- | --- | --- |
| 在线小区 | 3,569 | 3,569 | 是 |
| 均价 | 1,112 | 1,112 | 是 |
| 地址 | 2,494 | 2,494 | 是 |
| 建成年份 | 173 | 173 | 是 |
| 物业费 | 113 | 113 | 是 |
| 建设单位 | 248 | 248 | 是 |
| 租金（任一） | 1,088 | 1,088 | 是 |
| 小区总数 | 3,598 | 3,598 | 是 |
| 字段来源 | 10,836 | 10,836 | 是 |
| license 非空 | 22 | 22 | 是 |
| W6 22 条逐条核对 | — | 22/22 | 是 |
| sys_user | 1 | 0（按设计） | 预期差异 |
| 表数量 | 18 | 18 | 是 |

逐表行数对比：除 `sys_user`（按设计清空）与 `query_log`（导出后本地又写入 3 条动态日志，3499 vs 3496）外，其余 16 张表完全一致。

## 5. 可选：存量 license 回填（未执行）

按 source 可确定的映射与行数：

| source | 可回填 | 建议 license |
| --- | --- | --- |
| OpenStreetMap | 333 | ODbL |
| `深圳市政府数据开放平台%` | 5,156 | 政府公开信息（署名） |
| 深圳市住宅小区二手住房成交参考价格表（2021） | 1,093 | 政府公开信息（署名） |
| 深圳公共资源交易中心-阳光物业招投标平台 | 100 | 政府公开信息（署名） |
| 合计 | 6,682 | — |

**未执行**，原因：

1. 验收口径要求 `license` 非空为 **22 条**；回填后变为 6,704 条，与固定断言冲突。
2. 无法确定的部分共 4,132 条（各银行官网 4,117、南山区物业管理协会 14、用户反馈 1），没有可引用的许可条款，按“无法确定则留空”保留 `''`。

需要时可按上述映射执行：

```sql
UPDATE poi_field_source SET license = 'ODbL' WHERE license = '' AND source = 'OpenStreetMap';
UPDATE poi_field_source SET license = '政府公开信息（署名）'
 WHERE license = '' AND source LIKE '深圳市政府数据开放平台%';
UPDATE poi_field_source SET license = '政府公开信息（署名）'
 WHERE license = '' AND source = '深圳市住宅小区二手住房成交参考价格表（2021）';
UPDATE poi_field_source SET license = '政府公开信息（署名）'
 WHERE license = '' AND source = '深圳公共资源交易中心-阳光物业招投标平台';
```

## 6. 门禁

| 项 | 结果 |
| --- | --- |
| `pnpm check` | 通过：eslint 0 error、prettier 通过、`vue-tsc` 通过、vitest 85/85 |
| `mvn -f backend/pom.xml test` | 通过：36 个用例、0 失败 |

## 7. 未完成项

- 无法 rebase 到“已合并 W3/W5（含 W4）”的 main：main 工作区停在 W3 合并提交前（`MERGE_HEAD=0bd93b0`），W4/W5 也未合入，`origin` 不可达。需待 main 合并提交完成后重跑 `git rebase main`；W6 提交未触碰前端/接口，且与 W3 改动无文件交集，预计无冲突。
- `query_log` 在导出后新增 3 条动态日志，dump 与本地不一致属预期；如需严格一致需停写后重导。
- 存量 license 回填按第 5 节暂缓，避免与验收断言冲突。
