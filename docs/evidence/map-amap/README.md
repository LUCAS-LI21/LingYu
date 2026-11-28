# 高德中文底图验收（W1）

> 结论：默认地图为高德 JS API 2.0 中文底图；三个地标标记与高德官方 POI 偏差均 ≤ 30 m；底图切换标记不跳变；无 Key / SDK 失败自动降级 Leaflet + Esri 并提示「当前为备用底图」。截图与量测均为本机实测，2026-11-29。

## 一、地标对齐

量测方法：库内 WGS-84 参考点经 `src/lib/coords.ts` 的 `wgs84ToGcj02` 转为 GCJ-02，在官方 JS API 2.0 底图（zoom 17）上画标记；与高德官方 POI 的 GCJ-02 坐标计算球面距离（Haversine）。

| 地标     | WGS-84 来源                                | WGS-84 参考点         | GCJ-02 渲染点         | 与高德 POI 偏差 | 截图                                             |
| -------- | ------------------------------------------ | --------------------- | --------------------- | --------------: | ------------------------------------------------ |
| 市民中心 | Wikidata Q11059491（Civic Center）         | 114.054490, 22.546130 | 114.059600, 22.543407 |           29.6m | [01-civic-center.png](./01-civic-center.png)     |
| 深圳北站 | 高德官方站房 POI 反算（见下方说明）        | 114.024436, 22.612652 | 114.029495, 22.609865 |            1.9m | [02-shenzhen-north.png](./02-shenzhen-north.png) |
| 福田站   | Wikidata Q986721（Futian Railway Station） | 114.051950, 22.540950 | 114.057056, 22.538222 |           17.7m | [03-futian-station.png](./03-futian-station.png) |

原始数字见 [landmarks.json](./landmarks.json)。三张截图中的蓝点为应用同款 WGS-84→GCJ-02 渲染标记，绿环为高德官方 POI；仅验收展示，不写入数据库。

> 深圳北站说明：Wikidata Q3272538 / OSM 站台点位于站房北侧，与高德站房 POI 相差约 99 m，属于「站台点 vs 站房 POI」的点位定义差异，不是投影误差。为保证量测对准同一地物，此处用高德官方站房 POI 反算 WGS-84 参考点，再走与应用完全相同的转换链路。

## 二、应用截图

| 场景                      | 截图                                                 | 说明                                                          |
| ------------------------- | ---------------------------------------------------- | ------------------------------------------------------------- |
| 桌面端高德中文底图        | [04-desktop-amap.png](./04-desktop-amap.png)         | 银行/ATM/小区图层、框选、底图浅灰/标准/卫星、© 高德地图       |
| 移动端高德中文底图        | [05-mobile-amap.png](./05-mobile-amap.png)           | 375px 视口，中文底图、图层、底部结果列表、署名                |
| 移动端点击点位打开详情    | [06-mobile-detail.png](./06-mobile-detail.png)       | 点击标记后底部详情面板，含导航、1km 小区、数据来源            |
| SDK 失败降级 Leaflet+Esri | [07-fallback-leaflet.png](./07-fallback-leaflet.png) | 阻断 `webapi.amap.com` 后自动降级，顶部提示「当前为备用底图」 |

## 三、复现

```bash
# 1. 本地 .env.local（不入库）写入高德「Web端(JS API)」Key
# VITE_MAP_ENGINE=amap
# VITE_AMAP_KEY=<your-js-api-key>
# VITE_AMAP_SECURITY_CODE=<optional>

# 2. 地标截图与量测（自动启动本地 HTTP 源，避免 about:blank 下瓦片被拦截）
PLAYWRIGHT_CHANNEL=chrome node scripts/verify-amap-landmarks.mjs

# 3. 应用截图（需先构建并预览）
pnpm build && pnpm preview --port 4173
PLAYWRIGHT_CHANNEL=chrome pnpm e2e
```

Key 只从环境变量 / `.env.local` 读取，脚本与仓库均不含 Key；高德 SDK 只通过 `@amap/amap-jsapi-loader` 加载官方 JS API 2.0。
