# 采集合规与数据源

## 1. 多源分层（不少于 3 类）

启用数据源 19 个、5 类（对应 `GET /api/v1/sources`）：

| 类型          | 数量 | 代表来源                                       | 许可/条款           | 存储策略              |
| ------------- | ---- | ---------------------------------------------- | ------------------- | --------------------- |
| 政府/开放数据 | 5    | 深圳市政府数据开放平台、住建/物业/水务公开数据 | 政府开放数据许可    | 可入库 L1             |
| 银行官网      | 11   | 工行、建行、招行、农行等网点页                 | 公开经营信息        | 可入库 L1             |
| 商业实时接口  | 1    | 高德 Web 服务                                  | 高德服务协议 3.5 条 | 仅实时展示 L2，不落库 |
| 商业底图      | 1    | Esri 底图                                      | Esri 授权           | 仅展示 L2             |
| 用户          | 1    | 用户反馈/纠错                                  | 用户授权            | 可入库 L1             |
| 开放数据      | 1    | OpenStreetMap Overpass                         | ODbL 1.0            | 可入库 L1             |

高德地图为默认底图（JS API 2.0），并保留 Leaflet + Esri 降级链路。

## 2. 采集合规控制

| 控制            | 实现                                                                                                                     |
| --------------- | ------------------------------------------------------------------------------------------------------------------------ |
| 域名白名单      | `SourcePolicy`：仅 https，限定银行官网、政府、OSM/Overpass、开放数据域名                                                 |
| robots.txt      | `RobotsTxt` 解析 + `RobotsChecker`；支持 `User-agent`、`Allow`、`Disallow`、`Crawl-delay`，按最长匹配、同长度 Allow 优先 |
| robots 预检接口 | `GET /api/v1/admin/crawl/robots?url=...`（运营鉴权，不抓正文）                                                           |
| 来源限速        | 采集按 host 最小间隔 `INGEST_MIN_INTERVAL_MS`（默认 1200ms）；`LiveQuota` 另有限额                                       |
| 采集审计        | `crawl_audit` 表记录来源、策略、robots 结果、HTTP 状态、耗时与错误；`GET /api/v1/admin/crawl/audits` 查看                |
| User-Agent      | `LingYuBot/1.0 (+https://lucas-li21.github.io/LingYu/)`                                                                  |
| 失败重试        | Overpass 多镜像顺序重试 + 退避；单镜像失败不影响其他镜像                                                                 |
| 不入库边界      | 高德/Esri 只提供实时显示；响应带 `stored:false` / `no-store`；字段缺失显示“暂无”                                         |
| 数据来源可追溯  | 字段来源表 `poi_field_source` + 版本表 `poi_version`；审核记录操作人                                                     |

### API 源与网页爬取的区别

- 银行官网等 **HTML 页面抓取**（`scripts/scrape-*.mjs`）基于 `scripts/probe-*.mjs` 的 robots 探测结论与低频率运行；接口侧 `RobotsChecker` 提供同一套检查能力，运营可随时用 `/api/v1/admin/crawl/robots` 复核。
- Overpass 是 **公开 API**，按其使用条款与公共实例限速访问，不使用浏览器爬取；其 `robots.txt` 禁止 `/api/` 是面向网页爬虫的规则，API 调用仍受使用条款约束。系统保留该结果供审计，并在 `docs/deploy/high-availability.md` 说明边界。

## 3. 数据源口径

- 银行：OSM 网点骨架 + 银行官网公开经营信息 + 用户反馈审核；高德仅实时补全，不写库。
- 小区：OSM 住宅面 + 政府开放数据参考价/物业/水务等 + 用户反馈；无来源的均价/年份/物业费保持 NULL。
- 删除一切哈希演示值；`demo_attributes=0`，前端对缺失值显示“暂无/未提供”。

## 4. 验证

```bash
curl -s http://127.0.0.1:8080/api/v1/sources
# 运营登录后
curl -s -H "Authorization: Bearer $TOKEN" \
  "http://127.0.0.1:8080/api/v1/admin/crawl/robots?url=https://www.ccb.com/cn/home/indexv3.html"
curl -s -H "Authorization: Bearer $TOKEN" \
  "http://127.0.0.1:8080/api/v1/admin/crawl/audits?limit=10"
```

实测：`/api/v1/sources` 返回 19 个启用来源、5 类；CCB 页面 robots=404 允许；Overpass `/api/interpreter` robots=200 禁止，系统能返回拒绝原因并写入审计。
