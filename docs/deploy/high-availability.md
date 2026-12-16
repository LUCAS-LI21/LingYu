# 高可用与容灾

## 1. 多实例负载均衡

`docker-compose.yml` 启动两个无状态后端实例 `backend` / `backend-b`，共享 MySQL 与同一 `AUTH_SECRET`，JWT 会话可跨实例使用。

| 组件           | 配置                                                 | 作用                      |
| -------------- | ---------------------------------------------------- | ------------------------- |
| Nginx upstream | `poi_backend`，`least_conn`                          | 把 API 请求分发到两个后端 |
| 被动健康检查   | `max_fails=2 fail_timeout=10s`                       | 单实例失败后暂时摘除      |
| 重试           | `proxy_next_upstream error timeout http_502/503/504` | 请求级故障转移            |
| 连接复用       | `keepalive 32`                                       | 降低连接开销              |
| 实例标识       | 响应头 `X-Instance-Id`                               | 验证请求分布与排障        |

验证：

```bash
docker compose --env-file .env up -d --build
node scripts/verify-load-balance.mjs http://127.0.0.1:8081 30
```

预期输出两个实例均收到请求，失败为 0。

2026-12-16 实测（Docker Compose，30 次 `/api/v1/stats`）：

- `backend`：16/30，`backend-b`：14/30，失败 0/30；
- 停止 `poi-backend-b` 后 12/12 由 `backend` 响应，0 失败；
- 恢复后 10 次请求重新分布为 6/4。

## 2. 应用层降级

- 高德 JS API 不可用或未配置 Key：前端自动降级 Leaflet + Esri；高德瓦片/服务失败不影响主流程。
- 高德 Web 服务配额耗尽：`LiveService` 返回 `throttled` 或本地库兜底，响应不落库。
- Overpass 多镜像：`app.ingest.endpoints` 顺序重试，单镜像失败自动切换；`CrawlAuditService` 记录失败。
- 第三方接口超时：`LiveService` 固定超时与每日/周边预算，不阻塞主查询。

## 3. 数据备份与恢复

```bash
node scripts/backup-db.mjs 14
```

- 通过 `docker compose exec mysql mysqldump --single-transaction` 导出；
- 压缩为 `backups/poi-<时间>.sql.gz`，默认保留最近 14 份；
- 恢复示例：

```bash
gunzip -c backups/poi-YYYY-MM-DD.sql.gz | docker compose --env-file .env exec -T mysql mysql -uroot -p"$MYSQL_ROOT_PASSWORD" poi_intel
```

MySQL 数据卷 `mysql-data` 持久化，容器 `restart: unless-stopped`，健康检查失败自动重启。

## 4. 采集容灾

- Overpass 端点失败按轮次退避重试；
- 每次请求记录 `crawl_audit`（来源、策略、HTTP 状态、耗时、错误）；
- 单实例限速与审计失败不会阻断主流程；
- 采集任务失败只影响对应任务，不阻塞查询与反馈闭环。

## 5. 已知边界

- 当前 MySQL 为单实例，具备持久化卷与逻辑备份；生产级主从复制不在本项目部署范围内。
- 匿名限流为单实例内存窗口；多实例时为每实例独立计数，后续可替换为 Redis。
