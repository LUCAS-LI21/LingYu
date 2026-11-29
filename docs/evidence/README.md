# 邻域 POI 情报系统 · E01–E10 实测证据包

> 采集时间：2026-11-29 06:19–06:31（Asia/Shanghai）
> 采集环境：Windows 11 + Docker Desktop 29.5.2 + Docker Compose 三服务（MySQL 8.0.46 / Spring Boot / Nginx）
> 数据口径：**1,874 家银行（1,506 网点 + 368 ATM）+ 3,569 个在线小区 = 5,443 个 POI**；46 个接口；17 张表 + 1 个视图
> 截图原则：终端截图来自真实控制台会话（含窗口标题、真实命令输出），页面截图来自 Playwright 实际操作，不使用源码截图凑数；原始日志、SQL 与复现命令随每项归档。

## 一、E01–E10 索引（每条一句话）

| 编号 | 主题           | 证据文件                                                                                           | 一句话说明                                                                                                                                |
| ---- | -------------- | -------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| E01  | 独立部署       | [`E01-docker-compose-ps/screenshot.png`](E01-docker-compose-ps/screenshot.png)                     | `docker compose ps` 显示 mysql / backend / web 三服务均 healthy，端口 3307 / 18080 / 8081 已映射。                                        |
| E02  | 接口实测       | [`E02-api-health-pois/screenshot.png`](E02-api-health-pois/screenshot.png)                         | `curl` 调用 `/api/v1/health` 返回 `db=up`，`/api/v1/pois?size=1` 返回 `total=5443` 与完整 POI（含 WGS-84 与 GCJ-02 坐标）。               |
| E03  | 后端单测       | [`E03-mvn-test/screenshot.png`](E03-mvn-test/screenshot.png)                                       | `mvn -f backend/pom.xml test` 运行 36 个测试全部通过（0 failures / 0 errors），BUILD SUCCESS。                                            |
| E04  | 前端门禁       | [`E04-pnpm-check-e2e/01-check.png`](E04-pnpm-check-e2e/01-check.png)                               | `pnpm check` 通过：lint 0 error、Prettier 通过、vue-tsc 通过、85 个单测全通过。                                                           |
| E04  | 端到端回归     | [`E04-pnpm-check-e2e/02-e2e.png`](E04-pnpm-check-e2e/02-e2e.png)                                   | `pnpm e2e` 运行 30 项：26 passed / 4 skipped / 0 failed（跳过项为移动端后台与框选）。                                                     |
| E05  | 首次导种子     | [`E05-seed-import/screenshot.png`](E05-seed-import/screenshot.png)                                 | 全新 MySQL 容器首次执行 `01-seed.sql`，导入后 `poi_bank=1874`、在线小区 `=3569`、`v_poi=5443`。                                           |
| E06  | 数据库行数     | [`E06-db-poi-tables/01-bank-rows.png`](E06-db-poi-tables/01-bank-rows.png)                         | MySQL 8 客户端实测：`poi_bank=1874`、`poi_community=3598`（在线 3569）、`v_poi=5443`，并列出银行真实样例。                                |
| E06  | 小区样例       | [`E06-db-poi-tables/02-community-rows.png`](E06-db-poi-tables/02-community-rows.png)               | 列出 6 条小区真实样例（均价/建成年份）及字段覆盖率：地址 2,491、均价 1,093、建成年份 173、物业费 113。                                    |
| E07  | 版本与来源     | [`E07-version-source/screenshot.png`](E07-version-source/screenshot.png)                           | `poi_version` 新增 `id=5272`（`phone=0755-22335300 / 0755-22337874`，`feedback_id=176`），`poi_field_source` 记录审核人 operator 与来源。 |
| E08  | 反馈闭环页面   | [`E08-feedback-loop/`](E08-feedback-loop/)                                                         | 页面完整记录：搜索 → 提交电话纠错 `FB20261129-0176` → 后台待审 → 采纳 → 前台电话立即更新 → 触发抓取任务。                                 |
| E08  | 反馈闭环数据库 | [`E08-feedback-loop/09-db-verify.png`](E08-feedback-loop/09-db-verify.png)                         | 数据库对账：feedback `approved`、reviewer=operator；poi_version 新增 1 条；poi_bank.phone 已生效。                                        |
| E09  | 闭环录屏       | [`E09-loop-recording/loop.webm`](E09-loop-recording/loop.webm)                                     | 75 秒真实录屏：纠错 → 后台采纳 → 版本 +1 → 前台更新 → 触发重抓；字幕见 `loop.srt`，封面见 `poster.png`。                                  |
| E10  | 抓取任务日志   | [`E10-ingest-jobs-hotspots/01-admin-jobs.png`](E10-ingest-jobs-hotspots/01-admin-jobs.png)         | 后台「抓取任务」页展示本次 #486 及历史任务的状态、抓取/新增/更新数量与错误摘要。                                                          |
| E10  | 抓取任务数据库 | [`E10-ingest-jobs-hotspots/03-db-jobs.png`](E10-ingest-jobs-hotspots/03-db-jobs.png)               | `ingest_job` 最近 6 条执行记录；状态汇总 success 9 / partial 286 / failed 191，字段含抓取、新增、失败数与时间。                           |
| E10  | 热点网格页面   | [`E10-ingest-jobs-hotspots/02-admin-hotspots.png`](E10-ingest-jobs-hotspots/02-admin-hotspots.png) | 后台「查询行为」实时聚合页：热点网格、查询总量、零结果数、优先级 Top 区域。                                                               |
| E10  | 热点网格数据库 | [`E10-ingest-jobs-hotspots/04-db-hotspots.png`](E10-ingest-jobs-hotspots/04-db-hotspots.png)       | `hot_region` 按 priority 排序 Top 10（最高 40），并汇总 141 个网格 / 798 次查询。                                                         |

## 二、验收项 → 证据编号

| 验收项                                  | 证据编号  | 关键结果                                      |
| --------------------------------------- | --------- | --------------------------------------------- |
| Docker Compose 三服务可用               | E01       | 3/3 healthy                                   |
| 健康检查与列表接口                      | E02       | health `db=up`；`total=5443`                  |
| 后端单元测试                            | E03       | 36 / 36 通过                                  |
| 前端 lint / format / type / 单测        | E04       | 0 error；85 / 85 通过                         |
| Playwright 端到端                       | E04       | 26 passed / 4 skipped / 0 failed              |
| 首次部署导入种子                        | E05       | 5,443 条                                      |
| `poi_bank` / `poi_community` 行数与样例 | E06       | 1,874 / 3,598（在线 3,569）                   |
| 版本与字段级来源                        | E07       | `poi_version#5272`；`poi_field_source` 可追溯 |
| 反馈提交 → 审核 → 状态变化              | E08       | `FB20261129-0176`：pending → approved         |
| 版本 +1 / 前台更新 / 重抓               | E08 + E09 | 主表电话更新；版本 +1；`ingest_job#486`       |
| 抓取任务执行日志 + 热点网格             | E10       | 486 条任务；141 个热点网格                    |

## 三、复现方式

### 1. 启动完整栈

```bash
cp .env.example .env    # 填写 DB_PASSWORD / AUTH_SECRET / OPERATOR_PASSWORD
docker compose --env-file .env up -d --build
curl -s http://127.0.0.1:18080/api/v1/health
# Web: http://127.0.0.1:8081
```

> `.env` 已在 `.gitignore`，本文与截图均不包含密钥。E01 截图中的服务名、端口和 healthy 状态与 `raw.txt` 原始输出一致。

### 2. 终端截图

```powershell
# 每个 E 项对应 scripts/evidence/bodies/*.ps1；脚本会启动真实控制台窗口，
# 执行命令，再用 PrintWindow 截取带标题栏的窗口。
pwsh -File scripts/evidence/lib/capture-console.ps1 `
  -Title "E01 deploy healthy" `
  -Body scripts/evidence/bodies/e01-compose.ps1 `
  -OutPng docs/evidence/E01-docker-compose-ps/screenshot.png `
  -Cols 150 -Rows 32 -FontSize 16
```

### 3. 反馈闭环与录屏

```powershell
$env:OPERATOR_PASSWORD = "从 .env 读取，勿写入脚本"
$env:EVIDENCE_BASE = "http://127.0.0.1:8081"
node scripts/evidence/capture-feedback-loop.mjs
node scripts/evidence/capture-admin-panels.mjs
```

### 4. 原始日志

```powershell
pwsh -File scripts/evidence/collect-raw.ps1
```

`collect-raw.ps1` 会重新生成 `command.txt`、`raw-*.txt/.json` 与 SQL 输出；MySQL 口令从 `.env` 读取，不打印到屏幕或文件。

> E07/E08 中的 `FB20261129-0176` 是本次采集的受理编号；重跑 `capture-feedback-loop.mjs` 会生成新编号，SQL 需替换为当次最新 `feedback.code`。

## 四、数据与统计口径

- 银行：`poi_bank` 1,874 条 = 1,506 个网点 + 368 台 ATM。
- 小区：`poi_community` 3,598 条，其中 `status=closed` 29 条，在线 3,569 条。
- 在线 POI：`v_poi` 5,443 条，与 `/api/v1/stats` 的 `total` 一致。
- 接口：46 个（以 [`docs/api/endpoint-inventory.md`](../api/endpoint-inventory.md) 为准；自动统计）。
- 表：17 张业务表 + `v_poi` 视图。
- 种子：`data/poi_intel_dump.sql` 于 2026-11-29 06:20 从本机 `poi_intel` 重新导出，E05 用全新容器验证首次导入为 5,443 条。

## 五、证据方式说明

| 类型       | 采集方式                                                                   | 可信点                                                          |
| ---------- | -------------------------------------------------------------------------- | --------------------------------------------------------------- |
| 终端截图   | 真实 `cmd` → PowerShell 会话，`PrintWindow(PW_RENDERFULLCONTENT)` 截取窗口 | 标题栏、主机名、采集时间、命令与输出同屏；原始 `raw.txt` 同目录 |
| 数据库截图 | MySQL 8 官方命令行客户端（`mysql`），连接 `127.0.0.1:3307`                 | 使用真实 SQL；行数、样例、版本、来源均可由 `command.txt` 复跑   |
| 页面截图   | Playwright 1.64.1 + Chrome，真实登录与点击                                 | 操作路径、受理编号、状态变化同屏；不修改 DOM 伪造数据           |
| 录屏       | Playwright `recordVideo`，1280×720，75 秒                                  | 显示完整闭环步骤；字幕同时写入页面与 `loop.srt`                 |

## 六、未完成 / 限制

1. **E09 中 #486 抓取失败**：宿主机代理 `host.docker.internal:7892` 在本次采集环境不可达，任务以 `java.net.ConnectException` 结束；但任务创建、入库、状态与错误日志均真实可见。历史任务 #483 为 partial 成功（抓取 54、更新 30），E10 同时保留成功/部分成功/失败记录。
2. **E03/E04 数量与初赛文档不同**：初赛记录为 32 项后端、75 项前端单测、20 项 E2E；本次分支已新增高德地图与降级用例，实测为 36 / 85 / 26 passed + 4 skipped，全部通过。以本次实测数字为准，不沿用旧数字。
3. **E05 使用独立 MySQL 容器**：为避免清空正在运行的 `poi-intel_mysql-data` 卷，E05 用同一份 `data/poi_intel_dump.sql` 启动一次性容器复现“首次导入”；与 Compose 的首次初始化逻辑一致。
4. **数据库客户端**：E06/E07/E08/E10 使用 MySQL 8 官方命令行客户端取证；如需图形客户端，可用任意 MySQL 客户端连接 `127.0.0.1:3307` 复跑 `command.txt` 中的 SQL。
5. **`docs/evidence/map-amap/`**：为高德底图补充截图，不属于 E01–E10 验收链，未计入本索引。

## 七、目录

```text
docs/evidence/
├── README.md
├── E01-docker-compose-ps/      # compose ps + 端口映射
├── E02-api-health-pois/        # curl health / pois
├── E03-mvn-test/               # mvn test 36
├── E04-pnpm-check-e2e/         # pnpm check 85 / e2e 26+4
├── E05-seed-import/            # 首次导入 5,443
├── E06-db-poi-tables/          # 行数 + 样例
├── E07-version-source/         # poi_version / poi_field_source
├── E08-feedback-loop/          # 页面 + 数据库
├── E09-loop-recording/         # 75 秒录屏 + 字幕 + 封面
├── E10-ingest-jobs-hotspots/   # 任务日志 + 热点网格
└── map-amap/                   # 高德底图补充材料（非 E01–E10）
```
