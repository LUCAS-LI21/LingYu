# 业务流程闭环页（/flow）设计与数据口径

> 目的：用真实数字和最近事件，把「采集 → 清洗入库 → 查询 → 反馈 → 审核 → 版本生效 → 重采/热点」
> 一次讲清，回答评审「能否真正落地」。
> 页面 `/flow` + 接口 `GET /api/v1/flow`；数字全部来自库内聚合，页面不做任何本地推算或兜底。

## 1. 结论

| 项           | 结果                                                                                                                            |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------- |
| 接口         | `GET /api/v1/flow`，公开只读、无鉴权，响应约 1.2 KB                                                                             |
| 响应耗时     | 本机 5 次实测 62–163 ms（首次含连接池建连），远低于 2 s 门禁                                                                    |
| 页面         | `/flow`，7 张环节卡片 + 底部 E01–E10 证据区，桌面/移动端同一套 testid                                                           |
| 导航         | 「数据洞察 → 闭环演示」二级项；一级菜单仍 4 个（查询分析 / 数据洞察 / 数据中心 / 反馈中心）                                     |
| 数据真实性   | 全部来自 `v_poi` / `feedback` / `poi_version` / `ingest_job` / `hot_region` / `query_log` 的 COUNT、SUM、MAX 与「最近一条」事件 |
| 失败如实呈现 | `ingest.last.status=failed` 直接显示「失败 / 超时」，不计入成功，并给出重试说明                                                 |
| 最近成功任务 | `ingest.lastSuccess` 取 `status IN ('success','partial')` 的最新一条，失败任务不覆盖它                                          |
| 脱敏         | 版本事件剔除字段名含 `demo` 的演示字段，操作人只返回「运营 / 系统」，不返回账号名                                               |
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
    "generatedAt": "2026-12-02 03:46",
    "poi": {
      "total": 5443,
      "bank": 1874,
      "community": 3569,
      "pendingCommunity": 4940,
      "lastUpdatedAt": "2026-11-22 15:18"
    },
    "query": { "total": 3281, "zeroResult": 14, "grids": 31, "lastAt": "2026-12-02 03:46" },
    "feedback": {
      "total": 154,
      "pending": 96,
      "approved": 6,
      "rejected": 49,
      "needRefetch": 3,
      "last": { "code": "FB20261202-0209", "status": "pending", "createdAt": "2026-12-02 03:46" },
      "lastReview": {
        "code": "FB20261202-0207",
        "status": "rejected",
        "reviewedAt": "2026-12-02 03:46"
      }
    },
    "version": {
      "total": 4557,
      "lastId": 5271,
      "lastAt": "2026-11-22 15:18",
      "lastChange": {
        "poiType": "community",
        "changeType": "update",
        "fields": ["built_year", "property_fee"],
        "operator": "系统",
        "createdAt": "2026-11-22 15:18"
      }
    },
    "ingest": {
      "total": 484,
      "success": 9,
      "partial": 286,
      "failed": 189,
      "running": 0,
      "last": {
        "id": 484,
        "status": "failed",
        "triggerType": "hotspot",
        "fetched": 0,
        "inserted": 0,
        "updated": 0,
        "failed": 0,
        "error": "服务重启导致任务中断",
        "createdAt": "2026-11-22 15:39"
      },
      "lastSuccess": {
        "id": 483,
        "status": "partial",
        "fetched": 54,
        "inserted": 0,
        "updated": 30,
        "createdAt": "2026-11-22 15:09"
      }
    },
    "hotspot": {
      "grids": 30,
      "cells": 145,
      "queries": 862,
      "lastDate": "2026-11-30",
      "top": [{ "grid": "114.07,22.55", "count": 146, "lastDate": "2026-11-30" }]
    }
  }
}
```

字段口径：

| 字段                               | 含义                                                                      | 来源                                                       |
| ---------------------------------- | ------------------------------------------------------------------------- | ---------------------------------------------------------- |
| `poi.total` / `bank` / `community` | 在线 POI 总数、银行、小区（等于前两者之和）                               | `v_poi` 的 `COUNT(*)` / 按 `type` 分组                     |
| `poi.pendingCommunity`             | 有名称地址缺坐标、待标注的小区                                            | `community_pending.status='pending'`                       |
| `poi.lastUpdatedAt`                | 主表最近写入时间（字段级更新会刷新）                                      | `v_poi.MAX(updated_at)`                                    |
| `query.total` / `zeroResult`       | 查询日志条数、零结果条数                                                  | `query_log` 的 `COUNT` / `SUM`                             |
| `query.grids`                      | 有查询记录的 0.02° 网格数（空网格不计）                                   | `COUNT(DISTINCT NULLIF(grid,''))`                          |
| `feedback.*`                       | 反馈总数与各状态数                                                        | `feedback` 按 `status` 聚合                                |
| `feedback.last` / `lastReview`     | 最新提交 / 最新审核事件（仅编号、状态、时间）                             | `feedback ORDER BY id` / `reviewed_at`                     |
| `version.total` / `lastId`         | 版本行数 / 最大版本号                                                     | `COUNT(*)` / `MAX(id)`                                     |
| `version.lastChange`               | 最近一次变更：类型、变更类型、**真实字段名**、角色化操作人                | `poi_version` 最新一行；字段值被剔除                       |
| `ingest.*`                         | 抓取任务总数与成功/部分成功/失败/进行中                                   | `ingest_job` 按 `status` 聚合                              |
| `ingest.last`                      | 最近一条任务的状态、抓取/新增/更新/失败数与错误摘要（截断 160 字）        | `ingest_job ORDER BY id DESC LIMIT 1`                      |
| `ingest.lastSuccess`               | 最近一次成功/部分成功任务：`id/status/createdAt/fetched/inserted/updated` | `status IN ('success','partial') ORDER BY id DESC LIMIT 1` |
| `hotspot.grids` / `cells`          | 去重网格数 / 网格×日期行数（两个口径都给）                                | `hot_region` 的 `COUNT(DISTINCT grid)` / `COUNT(*)`        |
| `hotspot.queries` / `top`          | 累计查询次数 / Top 3 热门网格                                             | `SUM(query_count)` / `GROUP BY grid`                       |

脱敏规则（`FlowService`）：

| 项         | 规则                                                                                                |
| ---------- | --------------------------------------------------------------------------------------------------- |
| `fields`   | 字段名（`split("=")[0]`）含 `demo` 的一律剔除，如 `avg_price_demo`；真实字段 `built_year` 等保留    |
| `operator` | 空值返回 `null`；`system*` / 含 `ingest` / `agent` / `scheduler` 返回「系统」；其余账号返回「运营」 |
| 前端兜底   | `FlowView` 再过滤一次 `/demo/i`，并把非「运营/系统」的旧响应映射为「运营」                          |

## 3. 页面结构（7 个环节）

| #   | 卡片        | 数字                                | 最近事件                                                             | 入口              |
| --- | ----------- | ----------------------------------- | -------------------------------------------------------------------- | ----------------- |
| 01  | 采集        | 任务总数 / 成功 / 部分成功 / 失败   | 最近任务 #id、状态、抓取·新增·更新·失败数；下方「最近成功/部分成功」 | `/admin` 抓取任务 |
| 02  | 清洗入库    | 在线 POI / 银行 / 小区 / 待定位小区 | 最近写入时间、待定位说明                                             | `/` 地图          |
| 03  | 查询        | 查询次数 / 零结果 / 覆盖网格        | 最近查询时间、零结果去向                                             | `/stats` 数据洞察 |
| 04  | 反馈        | 反馈总数 / 待审核                   | 最新反馈编号、状态、时间                                             | `/me` 用户后台    |
| 05  | 审核        | 已采纳 / 已驳回 / 待重采            | 最近审核事件                                                         | `/admin` 反馈审核 |
| 06  | 版本生效    | 版本条数 / 最近版本号               | 最近变更的 POI 类型、真实字段、角色化操作人、时间                    | `/list` 详情来源  |
| 07  | 重采 / 热点 | 热点网格 / 累计查询 / 待重采反馈    | Top 3 网格的查询次数与日期                                           | `/stats` 查询热点 |

约定：

- 数字渲染到 `data-testid="flow-number"`，千分位；接口失败时同一位置渲染 `data-testid="flow-empty"` 的「暂无数据」，
  页面顶部同时给出 `data-testid="flow-error"` 横幅，**不会把失败显示成 0**。
- 卡片均带 `data-testid="flow-step"` 与 `data-step="<key>"`，e2e 按 key 定位。
- 采集卡片「最近成功/部分成功」行固定为 `data-testid="flow-last-success"`，文案：
  `最近成功/部分成功 · #任务号 · 时间 · 抓取 N / 新增 N / 更新 N`。
- 导航入口为「数据洞察 → 闭环演示」（`src/router/menu.ts` 的 `insight.children`），`/flow` 路由懒加载；
  一级菜单保持 4 个，不新增一级项。
- 底部证据区外链 `docs/evidence/README.md`，并列出 E01–E10 主题。

## 4. 数字对账（2026-12-02 03:46 采样）

抽查同一时刻的接口返回值与直接 SQL：

| 口径         | 接口                              | 直接 SQL                                                         | 一致 |
| ------------ | --------------------------------- | ---------------------------------------------------------------- | ---- |
| 在线 POI     | `poi.total = 5443`                | `SELECT COUNT(*) FROM v_poi` → 5443                              | ✅   |
| 银行 / 小区  | `bank = 1874`、`community = 3569` | 按 `type` 分组 → 1874 / 3569（和为 5443）                        | ✅   |
| 反馈总数     | `feedback.total = 154`            | `SELECT COUNT(*) FROM feedback` → 154                            | ✅   |
| 版本行数     | `version.total = 4557`            | `SELECT COUNT(*) FROM poi_version` → 4557                        | ✅   |
| 抓取任务     | `ingest.total = 484`              | `SELECT COUNT(*) FROM ingest_job` → 484                          | ✅   |
| 最近成功任务 | `lastSuccess.id = 483`、`partial` | `status IN ('success','partial') ORDER BY id DESC LIMIT 1` → 483 | ✅   |
| 热点去重网格 | `hotspot.grids = 30`              | `SELECT COUNT(DISTINCT grid) FROM hot_region` → 30               | ✅   |
| 待定位小区   | `poi.pendingCommunity = 4940`     | `COUNT(*) FROM community_pending WHERE status='pending'` → 4940  | ✅   |
| 热点行数     | `hotspot.cells = 145`             | `SELECT COUNT(*) FROM hot_region` → 145                          | ✅   |
| 热点累计查询 | `hotspot.queries = 862`           | `SELECT SUM(query_count) FROM hot_region` → 862                  | ✅   |
| 查询日志     | `query.total = 3281`              | `SELECT COUNT(*) FROM query_log` → 3281                          | ✅   |

> 查询、反馈、抓取任务属于活跃计数，e2e 运行期间会继续写入，静态量（POI、版本、待定位小区、热点网格）长期不变。
> 页面永远显示调用时刻的真实值，示例数字只作形状参考，不写死在代码或文档断言里。

## 5. 实现与范围

W5 已 rebase 到 W4（`feat/w4-menu-ia`，27ec52c），冲突处理：

- `src/router/index.ts`：保留 W4 的 `/query` 与 W5 的 `/flow`。
- `src/App.vue`：采用 W4 版本（`AppNav` 组件），删除 W5 对旧 `navItems` 的改动。
- `src/router/menu.ts`：在「数据洞察」下新增二级项「闭环演示」，并保留「数据看板」二级项，一级菜单仍 4 个。

本轮 P1 修改：

- `backend/src/main/java/com/poiintel/flow/FlowService.java`：版本字段过滤 demo、操作人角色化、`ingest.lastSuccess`
- `src/views/FlowView.vue`：采集卡片最近成功/部分成功行、版本卡片 demo 过滤与操作人兜底
- `e2e/flow.spec.ts`：导航位置、一级菜单数量、脱敏、最近成功任务断言
- `docs/design/flow-page.md`：本文件
- `docs/evidence/w5-flow/*.png`：页面与导航截图

新增：`FlowController.java`（`/api/v1/flow`）、`FlowService.java`、`FlowView.vue`、`flow.spec.ts`。

未改动：`docs/api/openapi.yaml`、`docs/preliminary/**`、W3 脚本、地图引擎、采集逻辑、既有接口。
`/api/v1/meta` 的接口清单未加入 `/flow`，避免改动既有响应；如需自描述，由 W3 在 OpenAPI 中登记。

## 6. 验收与复现

```bash
# 后端（本机 MySQL 3306）
cd backend && mvn test          # 36/36
mvn -q -DskipTests package
java -jar target/poi-intel.jar --app.ingest.enabled=false

# 接口：公开可访问，无 token
curl -s http://127.0.0.1:8080/api/v1/flow

# 前端门禁与 e2e
pnpm check                      # 85/85
pnpm e2e                        # 44 passed / 8 skipped
```

e2e 覆盖：

1. 未登录打开 `/flow`：7 张环节卡片、≥3 个数字可见、数字格式合法、静态聚合与接口一致、每张卡有一个入口、
   底部证据链接指向 `docs/evidence/README.md`，`ingest.lastSuccess` 存在时展示任务号与时间。
2. 接口 500：顶部错误横幅可见、7 张卡片仍渲染、出现「暂无数据」且**没有**任何数字节点（不显示 0）。
3. 导航：桌面端「数据洞察」展开后进入「闭环演示」，一级菜单恰好 4 个；移动端抽屉同样可进入。
4. 脱敏：mock 响应含 `avg_price_demo` 与 `system:ingest`，页面只显示 `built_year / property_fee` 与「操作人 系统」；
   采集卡片在失败信息下方显示 `#483 · 2026-11-22 15:09 · 抓取 54 / 新增 0 / 更新 30`。

截图：

| 文件                                               | 内容                               |
| -------------------------------------------------- | ---------------------------------- |
| `docs/evidence/w5-flow/01-flow-desktop.png`        | 桌面 1440×1200 全页                |
| `docs/evidence/w5-flow/02-ingest-last-success.png` | 采集卡片：失败 + 最近成功/部分成功 |
| `docs/evidence/w5-flow/03-version-fields.png`      | 版本卡片：真实字段 + 操作人        |
| `docs/evidence/w5-flow/04-nav-insight-flow.png`    | 「数据洞察 → 闭环演示」下拉        |
| `docs/evidence/w5-flow/05-flow-mobile.png`         | 移动 393×851 全页                  |
| `docs/evidence/w5-flow/06-nav-mobile-drawer.png`   | 移动端抽屉                         |

## 7. 已知限制

1. `ingest_job` 由定时器持续写入，`ingest.total` / `last` 在演示中会变化；截图与文档中的数字以采样时刻为准。
2. 当前库最近一条抓取任务是失败（`服务重启导致任务中断`），最近成功任务为 `#483 partial`；页面同时展示两者，未做任何美化。
3. `hotspot` 的 `grids`（去重）与 `cells`（网格×日期行数）是两个口径，页面与文档同时给出，避免混淆。
4. `/api/v1/flow` 未加入 `/api/v1/meta` 的接口清单（避免改动既有接口响应），OpenAPI 由 W3 统一登记。
