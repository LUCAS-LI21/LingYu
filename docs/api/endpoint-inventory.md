# 接口清单

> 自动生成，勿手改。来源：Controller 注解 → `/v3/api-docs` → `node scripts/export-openapi.mjs`。

共 51 个接口：公开 25 个（无需鉴权），后台 26 个（需 `Authorization: Bearer <token>`）。

## 公开接口

| 方法 | 路径                                    | 处理函数             | 控制器                        | 鉴权 | 说明                            |
| ---- | --------------------------------------- | -------------------- | ----------------------------- | ---- | ------------------------------- |
| POST | `/api/v1/ai/query`                      | query                | AiQueryController.java        | —    |                                 |
| POST | `/api/v1/auth/login`                    | login                | AuthController.java           | —    | 运营登录                        |
| GET  | `/api/v1/community-pending`             | communityPending     | PoiController.java            | —    | 待定位小区名录                  |
| GET  | `/api/v1/community-pending/hint`        | communityPendingHint | PoiController.java            | —    | 待定位小区地图中心              |
| POST | `/api/v1/community-pending/{id}/locate` | locate               | PoiController.java            | —    | 提交小区坐标（众包）            |
| POST | `/api/v1/feedback`                      | submit               | FeedbackController.java       | —    | 提交纠错/关闭/新增反馈          |
| GET  | `/api/v1/feedback/{code}`               | status               | FeedbackController.java       | —    | 按受理编号查询反馈进展          |
| GET  | `/api/v1/flow`                          | flow                 | FlowController.java           | —    |                                 |
| GET  | `/api/v1/health`                        | health               | PoiController.java            | —    | 健康检查                        |
| GET  | `/api/v1/hotspots`                      | hotspots             | PoiController.java            | —    | 热点排行（公开）                |
| GET  | `/api/v1/land-parcels`                  | landParcels          | PoiController.java            | —    | 存量住宅用地                    |
| GET  | `/api/v1/live/address`                  | address              | LiveController.java           | —    | L2 实时地址（高德，不落库）     |
| GET  | `/api/v1/live/facilities`               | facilities           | LiveController.java           | —    | L2 实时周边配套（高德，不落库） |
| GET  | `/api/v1/live/pois`                     | around               | LiveController.java           | —    | L2 实时周边 POI（高德，不落库） |
| GET  | `/api/v1/meta`                          | meta                 | PoiController.java            | —    | 接口元信息                      |
| GET  | `/api/v1/pois`                          | list                 | PoiController.java            | —    | POI 列表/地图查询               |
| GET  | `/api/v1/pois/nearby`                   | nearby               | PoiController.java            | —    | 周边银行（球面距离）            |
| GET  | `/api/v1/pois/{id}`                     | detail               | PoiController.java            | —    | POI 详情                        |
| GET  | `/api/v1/pois/{id}/nearby-communities`  | nearbyCommunities    | PoiController.java            | —    | 某点位周边小区                  |
| GET  | `/api/v1/pois/{id}/nearest-banks`       | nearestBanks         | PoiController.java            | —    | 最近 N 家银行                   |
| GET  | `/api/v1/pois/{id}/sources`             | sources              | PoiController.java            | —    | 字段级来源                      |
| GET  | `/api/v1/reference-price`               | overview             | ReferencePriceController.java | —    | 二手房参考价分区概览            |
| GET  | `/api/v1/reference-price/items`         | items                | ReferencePriceController.java | —    | 二手房参考价明细                |
| GET  | `/api/v1/sources`                       | list                 | SourceController.java         | —    | 数据源清单                      |
| GET  | `/api/v1/stats`                         | stats                | PoiController.java            | —    | 聚合统计                        |

## 后台接口（需登录）

| 方法 | 路径                                                | 处理函数               | 控制器               | 鉴权   | 说明                      |
| ---- | --------------------------------------------------- | ---------------------- | -------------------- | ------ | ------------------------- |
| POST | `/api/v1/admin/agent/batch`                         | batch                  | AgentController.java | Bearer | 批量补全建议              |
| POST | `/api/v1/admin/agent/propose`                       | propose                | AgentController.java | Bearer | 生成字段建议              |
| GET  | `/api/v1/admin/agent/quality`                       | quality                | AgentController.java | Bearer | 数据质量巡检              |
| GET  | `/api/v1/admin/agent/runs`                          | runs                   | AgentController.java | Bearer | 最近运行记录              |
| GET  | `/api/v1/admin/agent/status`                        | status                 | AgentController.java | Bearer | Agent 状态                |
| POST | `/api/v1/admin/agent/{runId}/apply`                 | apply                  | AgentController.java | Bearer | 采纳 Agent 建议           |
| POST | `/api/v1/admin/community-pending/{id}/locate`       | locateCommunity        | AdminController.java | Bearer | 管理员标注小区坐标        |
| POST | `/api/v1/admin/community-pending/{id}/reject`       | rejectCommunityPending | AdminController.java | Bearer | 驳回待定位小区            |
| GET  | `/api/v1/admin/coordinate-submissions`              | coordinateSubmissions  | AdminController.java | Bearer | 用户坐标提交列表          |
| POST | `/api/v1/admin/coordinate-submissions/{id}/approve` | approveCoordinate      | AdminController.java | Bearer | 通过坐标提交              |
| POST | `/api/v1/admin/coordinate-submissions/{id}/reject`  | rejectCoordinate       | AdminController.java | Bearer | 驳回坐标提交              |
| GET  | `/api/v1/admin/crawl/audits`                        | audits                 | CrawlController.java | —      | 查看最近采集审计          |
| GET  | `/api/v1/admin/crawl/robots`                        | robots                 | CrawlController.java | —      | 检查 URL 的 robots 合规性 |
| GET  | `/api/v1/admin/feedback`                            | feedback               | AdminController.java | Bearer | 反馈列表                  |
| POST | `/api/v1/admin/feedback/{code}/approve`             | approve                | AdminController.java | Bearer | 采纳反馈并生效            |
| POST | `/api/v1/admin/feedback/{code}/reject`              | reject                 | AdminController.java | Bearer | 驳回反馈                  |
| GET  | `/api/v1/admin/hotspots`                            | hotspots               | AdminController.java | Bearer | 热点排行（后台）          |
| POST | `/api/v1/admin/hotspots/recompute`                  | recompute              | AdminController.java | Bearer | 重算热点                  |
| POST | `/api/v1/admin/import`                              | importPois             | AdminController.java | Bearer | 导入政府开放数据（L1）    |
| GET  | `/api/v1/admin/jobs`                                | jobs                   | AdminController.java | Bearer | 抓取任务列表              |
| POST | `/api/v1/admin/jobs`                                | createJob              | AdminController.java | Bearer | 手动触发 OSM 抓取         |
| GET  | `/api/v1/admin/overview`                            | overview               | AdminController.java | Bearer | 运营概览                  |
| GET  | `/api/v1/admin/pending`                             | pending                | AdminController.java | Bearer | 待定位网点列表            |
| POST | `/api/v1/admin/pending/import`                      | importPending          | AdminController.java | Bearer | 导入无坐标网点到暂存表    |
| POST | `/api/v1/admin/pending/{id}/promote`                | promote                | AdminController.java | Bearer | 暂存网点转正              |
| POST | `/api/v1/admin/pois/{id}/reopen`                    | reopen                 | AdminController.java | Bearer | 重新开启网点              |
