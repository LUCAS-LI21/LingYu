# 业务流程闭环页（/flow）设计与数据口径

> 目的：用真实数字和最近事件，把「采集 → 清洗入库 → 查询 → 反馈 → 审核 → 版本生效 → 重采/热点」
> 一次讲清，回答评审「能否真正落地」。
> 页面 `/flow` + 接口 `GET /api/v1/flow`；数字全部来自库内聚合，页面不做任何本地推算或兜底。

## 1. 结论

| 项           | 结果                                                                                                                            |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------- |
| 接口         | `GET /api/v1/flow`，公开只读、无鉴权，响应约 1.2 KB                                                                             |
| 响应耗时     | 本机 5 次实测 62–163 ms（首次含连接池建连），远低于 2 s 门禁                                                                    |
| 页面加载     | 桌面 1440×1240 首个真实数字 323 ms、移动 393×851 177 ms，整页就绪 < 760 ms                                                      |
| 页面         | `/flow`，7 张环节卡片 + 底部 E01–E10 证据区，桌面/移动端同一套 testid                                                           |
| 数据真实性   | 全部来自 `v_poi` / `feedback` / `poi_version` / `ingest_job` / `hot_region` / `query_log` 的 COUNT、SUM、MAX 与「最近一条」事件 |
| 失败如实呈现 | `ingest.last.status=failed` 直接显示「失败 / 超时」，不计入成功，并给出重试说明                                                 |
| 无 PII       | 不返回 `contact`、`description`、`poi_name`、`keyword`、坐标明细；版本事件只保留字段名                                          |

## 2. 接口契约

```http
GET /api/v1/flow
```

无鉴权（`AdminAuthInterceptor` 只挂 `/api/v1/admin/**`），无写入，无缓存副作用。

```json
{
  "code": 0,
  "message": "ok",
  "data": {
    "generatedAt": "2026-11-30 05:02",
    "poi": {
      "total": 5443,
      "bank": 1874,
      "community": 3569,
      "pendingCommunity": 4940,
      "lastUpdatedAt": "2026-11-29 06:24"
    },
    "query": { "total": 2949, "zeroResult": 14, "grids": 31, "lastAt": "2026-11-30 05:01" },
    "feedback": {
      "total": 130,
      "pending": 77,
      "approved": 7,
      "rejected": 43,
      "needRefetch": 3,
      "last": { "code": "FB20261130-0185", "status": "pending", "createdAt": "2026-11-30 05:01" },
      "lastReview": {
        "code": "FB20261130-0180",
        "status": "rejected",
        "reviewedAt": "2026-11-30 05:00"
      }
    },
    "version": {
      "total": 4558,
      "lastId": 5272,
      "lastAt": "2026-11-29 06:24",
      "lastChange": {
        "poiType": "bank",
        "changeType": "update",
        "fields": ["phone"],
        "operator": "operator",
        "createdAt": "2026-11-29 06:24"
      }
    },
    "ingest": {
      "total": 512,
      "success": 9,
      "partial": 286,
      "failed": 217,
      "running": 0,
      "last": {
        "id": 512,
        "status": "failed",
        "triggerType": "hotspot",
        "fetched": 0,
        "inserted": 0,
        "updated": 0,
        "failed": 0,
        "error": "IllegalStateException: java.net.ConnectException",
        "createdAt": "2026-11-30 04:51"
      }
    },
    "hotspot": {
      "grids": 31,
      "cells": 152,
      "queries": 861,
      "lastDate": "2026-11-30",
      "top": [{ "grid": "114.05,22.55", "count": 153, "lastDate": "2026-11-30" }]
    }
  }
}
```

字段口径：

| 字段                               | 含义                                                               | 来源                                                |
| ---------------------------------- | ------------------------------------------------------------------ | --------------------------------------------------- |
| `poi.total` / `bank` / `community` | 在线 POI 总数、银行、小区（等于前两者之和）                        | `v_poi` 的 `COUNT(*)` / 按 `type` 分组              |
| `poi.pendingCommunity`             | 有名称地址缺坐标、待标注的小区                                     | `community_pending.status='pending'`                |
| `poi.lastUpdatedAt`                | 主表最近写入时间（字段级更新会刷新）                               | `v_poi.MAX(updated_at)`                             |
| `query.total` / `zeroResult`       | 查询日志条数、零结果条数                                           | `query_log` 的 `COUNT` / `SUM`                      |
| `query.grids`                      | 有查询记录的 0.02° 网格数（空网格不计）                            | `COUNT(DISTINCT NULLIF(grid,''))`                   |
| `feedback.*`                       | 反馈总数与各状态数                                                 | `feedback` 按 `status` 聚合                         |
| `feedback.last` / `lastReview`     | 最新提交 / 最新审核事件（仅编号、状态、时间）                      | `feedback ORDER BY id` / `reviewed_at`              |
| `version.total` / `lastId`         | 版本行数 / 最大版本号                                              | `COUNT(*)` / `MAX(id)`                              |
| `version.lastChange`               | 最近一次变更：类型、变更类型、字段名、操作人                       | `poi_version` 最新一行；字段值被剔除                |
| `ingest.*`                         | 抓取任务总数与成功/部分成功/失败/进行中                            | `ingest_job` 按 `status` 聚合                       |
| `ingest.last`                      | 最近一条任务的状态、抓取/新增/更新/失败数与错误摘要（截断 160 字） | `ingest_job ORDER BY id DESC LIMIT 1`               |
| `hotspot.grids` / `cells`          | 去重网格数 / 网格×日期行数（两个口径都给）                         | `hot_region` 的 `COUNT(DISTINCT grid)` / `COUNT(*)` |
| `hotspot.queries` / `top`          | 累计查询次数 / Top 3 热门网格                                      | `SUM(query_count)` / `GROUP BY grid`                |

## 3. 页面结构（7 个环节）

| #   | 卡片        | 数字                                | 最近事件                                  | 入口              |
| --- | ----------- | ----------------------------------- | ----------------------------------------- | ----------------- |
| 01  | 采集        | 任务总数 / 成功 / 部分成功 / 失败   | 最近任务 #id、状态、抓取·新增·更新·失败数 | `/admin` 抓取任务 |
| 02  | 清洗入库    | 在线 POI / 银行 / 小区 / 待定位小区 | 最近写入时间、待定位说明                  | `/` 地图          |
| 03  | 查询        | 查询次数 / 零结果 / 覆盖网格        | 最近查询时间、零结果去向                  | `/stats` 数据洞察 |
| 04  | 反馈        | 反馈总数 / 待审核                   | 最新反馈编号、状态、时间                  | `/me` 用户后台    |
| 05  | 审核        | 已采纳 / 已驳回 / 待重采            | 最近审核事件                              | `/admin` 反馈审核 |
| 06  | 版本生效    | 版本条数 / 最近版本号               | 最近变更的 POI 类型、字段、操作人、时间   | `/list` 详情来源  |
| 07  | 重采 / 热点 | 热点网格 / 累计查询 / 待重采反馈    | Top 3 网格的查询次数与日期                | `/stats` 查询热点 |

约定：

- 数字渲染到 `data-testid="flow-number"`，千分位；接口失败时同一位置渲染 `data-testid="flow-empty"` 的「暂无数据」，
  页面顶部同时给出 `data-testid="flow-error"` 横幅，**不会把失败显示成 0**。
- 卡片均带 `data-testid="flow-step"` 与 `data-step="<key>"`，e2e 按 key 定位。
- 一级导航新增「业务流程」（`App.vue` 的 `navItems`），路由 `/flow` 懒加载。
- 底部证据区外链 `docs/evidence/README.md`，并列出 E01–E10 主题。

## 4. 数字对账（2026-11-30 05:02 实测）

抽查同一时刻的接口返回值与直接 SQL（10 项全部一致）：

| 口径         | 接口                              | 直接 SQL                                                        | 一致 |
| ------------ | --------------------------------- | --------------------------------------------------------------- | ---- |
| 在线 POI     | `poi.total = 5443`                | `SELECT COUNT(*) FROM v_poi` → 5443                             | ✅   |
| 银行 / 小区  | `bank = 1874`、`community = 3569` | 按 `type` 分组 → 1874 / 3569（和为 5443）                       | ✅   |
| 反馈总数     | `feedback.total = 130`            | `SELECT COUNT(*) FROM feedback` → 130                           | ✅   |
| 版本行数     | `version.total = 4558`            | `SELECT COUNT(*) FROM poi_version` → 4558                       | ✅   |
| 抓取任务     | `ingest.total = 512`              | `SELECT COUNT(*) FROM ingest_job` → 512                         | ✅   |
| 热点去重网格 | `hotspot.grids = 31`              | `SELECT COUNT(DISTINCT grid) FROM hot_region` → 31              | ✅   |
| 待定位小区   | `poi.pendingCommunity = 4940`     | `COUNT(*) FROM community_pending WHERE status='pending'` → 4940 | ✅   |
| 热点行数     | `hotspot.cells = 152`             | `SELECT COUNT(*) FROM hot_region` → 152                         | ✅   |
| 热点累计查询 | `hotspot.queries = 861`           | `SELECT SUM(query_count) FROM hot_region` → 861                 | ✅   |
| 查询日志     | `query.total = 2949`              | `SELECT COUNT(*) FROM query_log` → 2949                         | ✅   |

与任务书示例值 / E10 快照的差异，逐条说明：

| 项                | 任务书示例          | 当前接口          | 原因                                                                                         |
| ----------------- | ------------------- | ----------------- | -------------------------------------------------------------------------------------------- |
| `feedback` 各状态 | 99 / 3 / 90 / 6     | 130 / 77 / 7 / 43 | 当前数据卷来自 `data/poi_intel_dump.sql`（含 121 条反馈），此后反馈与 e2e 继续写入；以库为准 |
| `version.total`   | 5272                | 4558              | 5272 是 `MAX(id)`（即 `version.lastId`），不是行数；行数为 4558                              |
| `ingest.total`    | 486                 | 512               | 定时任务每 30 分钟追加一条，总数随时间增长                                                   |
| `hotspot.grids`   | 141                 | 31（行数 152）    | 141/152 是「网格×日期」行数，去重网格为 31；接口同时返回 `grids` 与 `cells` 两个口径         |
| 其余 `poi`        | 5443/1874/3569/4940 | 完全一致          | —                                                                                            |

> 差异不影响验收：要求是「字段与数据库一致」，上表已用同一时刻的 SQL 抽查 10 项。
> 页面永远显示调用时刻的真实值；示例数字只作形状参考，不写死在代码或文档断言里。
> 查询、反馈、抓取任务属于活跃计数，随访问与定时任务变化（当前环境有并行 e2e 在写入），
> 截图 `docs` 外的对账以本节时间点为准；POI、版本、待定位小区、热点网格为静态量，长期不变。

## 5. 实现与范围

新增/修改：

- `backend/src/main/java/com/poiintel/flow/FlowController.java`（新增，路由 `/api/v1/flow`）
- `backend/src/main/java/com/poiintel/flow/FlowService.java`（新增，只读聚合）
- `src/views/FlowView.vue`（新增，7 环节卡片 + 证据区）
- `src/router/index.ts`、`src/App.vue`（新增路由与一级菜单「业务流程」）
- `e2e/flow.spec.ts`（新增：7 环节、≥3 个数字、接口失败回退）
- 本文件

未改动：`docs/preliminary/**`、`docs/api/openapi.yaml`（W3 负责，合并后重跑导出）、地图引擎、采集逻辑、既有接口。
`/api/v1/meta` 的接口清单未加入 `/flow`，避免改动既有响应；如需自描述，由 W3 在 OpenAPI 中登记。

## 6. 验收与复现

```bash
# 后端（本机 MySQL 3307）
cd backend && mvn -q -DskipTests package
java -jar target/poi-intel.jar --app.ingest.enabled=false

# 接口：公开可访问，无 token
curl -s http://127.0.0.1:8080/api/v1/flow | head -c 400

# 前端门禁与 e2e
pnpm check
pnpm e2e            # 新增 e2e/flow.spec.ts

# 后端单测
cd backend && mvn test
```

e2e 覆盖：

1. 未登录打开 `/flow`：7 张环节卡片、≥3 个数字可见、数字格式合法、静态聚合（在线 POI / 待定位小区 / 版本行数）与接口一致、每张卡有一个入口、底部证据链接指向 `docs/evidence/README.md`。
2. 接口 500：顶部错误横幅可见、7 张卡片仍渲染、出现「暂无数据」且**没有**任何数字节点（不显示 0）。

## 7. 已知限制

1. `ingest_job` 由定时器持续写入，`ingest.total` / `last` 在演示中会变化；截图与文档中的数字以采集时刻为准。
2. 当前库中最近若干条抓取任务均因宿主代理不可达而失败（`java.net.ConnectException`），页面如实显示失败并说明可手动重跑，未做任何「成功」美化。
3. `hotspot` 的 `grids`（去重）与 `cells`（网格×日期行数）是两个口径，页面与文档同时给出，避免与 E10 的「141 个网格」混淆。
4. `/api/v1/flow` 未加入 `/api/v1/meta` 的接口清单（避免改动既有接口响应），OpenAPI 由 W3 统一登记。
