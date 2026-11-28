# 接口清单（自动生成）

共 46 个接口：公开 22 个，后台 24 个。

## 公开接口

| 方法 | 路径                                    | 处理函数             | 控制器                        |
| ---- | --------------------------------------- | -------------------- | ----------------------------- |
| POST | `/api/v1/auth/login`                    | login                | AuthController.java           |
| GET  | `/api/v1/community-pending`             | communityPending     | PoiController.java            |
| GET  | `/api/v1/community-pending/hint`        | communityPendingHint | PoiController.java            |
| POST | `/api/v1/community-pending/{id}/locate` | locate               | PoiController.java            |
| POST | `/api/v1/feedback`                      | submit               | FeedbackController.java       |
| GET  | `/api/v1/feedback/{code}`               | status               | FeedbackController.java       |
| GET  | `/api/v1/health`                        | health               | PoiController.java            |
| GET  | `/api/v1/hotspots`                      | hotspots             | PoiController.java            |
| GET  | `/api/v1/land-parcels`                  | landParcels          | PoiController.java            |
| GET  | `/api/v1/live/address`                  | address              | LiveController.java           |
| GET  | `/api/v1/live/facilities`               | facilities           | LiveController.java           |
| GET  | `/api/v1/live/pois`                     | around               | LiveController.java           |
| GET  | `/api/v1/meta`                          | meta                 | PoiController.java            |
| GET  | `/api/v1/pois`                          | list                 | PoiController.java            |
| GET  | `/api/v1/pois/nearby`                   | nearby               | PoiController.java            |
| GET  | `/api/v1/pois/{id}`                     | detail               | PoiController.java            |
| GET  | `/api/v1/pois/{id}/nearby-communities`  | nearbyCommunities    | PoiController.java            |
| GET  | `/api/v1/pois/{id}/nearest-banks`       | nearestBanks         | PoiController.java            |
| GET  | `/api/v1/pois/{id}/sources`             | sources              | PoiController.java            |
| GET  | `/api/v1/reference-price`               | overview             | ReferencePriceController.java |
| GET  | `/api/v1/reference-price/items`         | items                | ReferencePriceController.java |
| GET  | `/api/v1/stats`                         | stats                | PoiController.java            |

## 后台接口（需登录）

| 方法 | 路径                                                | 处理函数               | 控制器               |
| ---- | --------------------------------------------------- | ---------------------- | -------------------- |
| POST | `/api/v1/admin/agent/batch`                         | batch                  | AgentController.java |
| POST | `/api/v1/admin/agent/propose`                       | propose                | AgentController.java |
| GET  | `/api/v1/admin/agent/quality`                       | quality                | AgentController.java |
| GET  | `/api/v1/admin/agent/runs`                          | runs                   | AgentController.java |
| GET  | `/api/v1/admin/agent/status`                        | status                 | AgentController.java |
| POST | `/api/v1/admin/agent/{runId}/apply`                 | apply                  | AgentController.java |
| POST | `/api/v1/admin/community-pending/{id}/locate`       | locateCommunity        | AdminController.java |
| POST | `/api/v1/admin/community-pending/{id}/reject`       | rejectCommunityPending | AdminController.java |
| GET  | `/api/v1/admin/coordinate-submissions`              | coordinateSubmissions  | AdminController.java |
| POST | `/api/v1/admin/coordinate-submissions/{id}/approve` | approveCoordinate      | AdminController.java |
| POST | `/api/v1/admin/coordinate-submissions/{id}/reject`  | rejectCoordinate       | AdminController.java |
| GET  | `/api/v1/admin/feedback`                            | feedback               | AdminController.java |
| POST | `/api/v1/admin/feedback/{code}/approve`             | approve                | AdminController.java |
| POST | `/api/v1/admin/feedback/{code}/reject`              | reject                 | AdminController.java |
| GET  | `/api/v1/admin/hotspots`                            | hotspots               | AdminController.java |
| POST | `/api/v1/admin/hotspots/recompute`                  | recompute              | AdminController.java |
| POST | `/api/v1/admin/import`                              | importPois             | AdminController.java |
| GET  | `/api/v1/admin/jobs`                                | jobs                   | AdminController.java |
| POST | `/api/v1/admin/jobs`                                | createJob              | AdminController.java |
| GET  | `/api/v1/admin/overview`                            | overview               | AdminController.java |
| GET  | `/api/v1/admin/pending`                             | pending                | AdminController.java |
| POST | `/api/v1/admin/pending/import`                      | importPending          | AdminController.java |
| POST | `/api/v1/admin/pending/{id}/promote`                | promote                | AdminController.java |
| POST | `/api/v1/admin/pois/{id}/reopen`                    | reopen                 | AdminController.java |
