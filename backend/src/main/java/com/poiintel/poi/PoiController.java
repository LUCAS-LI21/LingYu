package com.poiintel.poi;

import java.util.List;
import java.util.Map;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import com.poiintel.admin.QueryLogService;
import com.poiintel.common.ApiResult;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import lombok.RequiredArgsConstructor;

@RestController
@RequestMapping("/api/v1")
@Tag(name = "poi", description = "公开查询：点位、统计、热点、待定位小区、存量用地")
@RequiredArgsConstructor
public class PoiController {

    private final PoiService poiService;
    private final QueryLogService queryLogService;
    private final CommunityLocateService locateService;
    private final JdbcTemplate jdbcTemplate;
    private final com.poiintel.common.AnonymousRateLimiter rateLimiter;

    @Operation(summary = "健康检查", description = "返回 status 与 db，供探活与容器健康检查使用。")
    @GetMapping("/health")
    public ApiResult<Map<String, Object>> health() {
        Integer one = jdbcTemplate.queryForObject("SELECT 1", Integer.class);
        return ApiResult.ok(Map.of("status", "ok", "db", one != null && one == 1 ? "up" : "down"));
    }

    /** 接口元信息：返回常量与接口清单，供客户端自描述。 */
    @Operation(summary = "接口元信息", description = "返回坐标约定、鉴权方式与公开接口清单，供客户端自描述。")
    @GetMapping("/meta")
    public ApiResult<Map<String, Object>> meta() {
        Map<String, Object> coord = new java.util.LinkedHashMap<>();
        coord.put("storage", "WGS-84");
        coord.put("chineseMap", "GCJ-02");
        coord.put("wgsFields", List.of("lng", "lat"));
        coord.put("gcjFields", List.of("gcjLng", "gcjLat"));

        Map<String, Object> auth = new java.util.LinkedHashMap<>();
        auth.put("type", "Bearer");
        auth.put("login", "POST /api/v1/auth/login");
        auth.put("adminPrefix", "/api/v1/admin");

        List<Map<String, Object>> endpoints = List.of(
                ep("GET", "/api/v1/health", "健康检查"),
                ep("GET", "/api/v1/meta", "元信息（本接口）"),
                ep("GET", "/api/v1/pois", "列表/地图查询：types,district,keyword,bbox,page,size"),
                ep("GET", "/api/v1/pois/{id}", "详情"),
                ep("GET", "/api/v1/pois/nearby", "周边银行：lng,lat,radius,branchType,limit"),
                ep("GET", "/api/v1/pois/{id}/nearest-banks", "最近 N 家银行"),
                ep("GET", "/api/v1/pois/{id}/nearby-communities", "某银行周边小区"),
                ep("GET", "/api/v1/pois/{id}/sources", "字段级来源"),
                ep("GET", "/api/v1/stats", "统计"),
                ep("GET", "/api/v1/community-pending", "待定位小区名录"),
                ep("GET", "/api/v1/community-pending/hint", "待定位小区地图中心"),
                ep("POST", "/api/v1/community-pending/{id}/locate", "提交坐标（众包，待审）"),
                ep("GET", "/api/v1/land-parcels", "存量住宅用地"),
                ep("POST", "/api/v1/feedback", "用户纠错/补充"),
                ep("GET", "/api/v1/live/address", "L2 实时地址（不落库）"),
                ep("GET", "/api/v1/live/pois", "L2 实时周边（不落库）"));

        Map<String, Object> result = new java.util.LinkedHashMap<>();
        result.put("name", "poi-intel");
        result.put("version", "0.1.0");
        result.put("envelope", "{code,message,data}，code=0 表示成功");
        result.put("coord", coord);
        result.put("auth", auth);
        result.put("endpoints", endpoints);
        return ApiResult.ok(result);
    }

    private Map<String, Object> ep(String method, String path, String desc) {
        Map<String, Object> item = new java.util.LinkedHashMap<>();
        item.put("method", method);
        item.put("path", path);
        item.put("desc", desc);
        return item;
    }

    @Operation(summary = "POI 列表/地图查询", description = "支持类型、关键词、区、价格/年份区间、bbox、排序与分页；lite=true 只返回列表需要的字段。")
    @GetMapping("/pois")
    public ApiResult<PoiService.PageResult> list(
            @RequestParam(required = false) String types,
            @RequestParam(required = false) String keyword,
            @RequestParam(required = false) String district,
            @RequestParam(required = false, defaultValue = "all") String branchType,
            @RequestParam(required = false) Integer minPrice,
            @RequestParam(required = false) Integer maxPrice,
            @RequestParam(required = false) Integer minYear,
            @RequestParam(required = false) Integer maxYear,
            @RequestParam(required = false) Double west,
            @RequestParam(required = false) Double south,
            @RequestParam(required = false) Double east,
            @RequestParam(required = false) Double north,
            @RequestParam(required = false, defaultValue = "default") String sort,
            @RequestParam(required = false, defaultValue = "false") boolean lite,
            @RequestParam(required = false, defaultValue = "1") int page,
            @RequestParam(required = false, defaultValue = "20") int size) {

        PoiQuery query = new PoiQuery();
        query.setTypes(parseTypes(types));
        query.setLite(lite);
        query.setKeyword(keyword);
        query.setDistrict(district);
        query.setBranchType(branchType == null ? "all" : branchType);
        query.setMinPrice(minPrice);
        query.setMaxPrice(maxPrice);
        query.setMinYear(minYear);
        query.setMaxYear(maxYear);
        query.setWest(west);
        query.setSouth(south);
        query.setEast(east);
        query.setNorth(north);
        query.setSort(sort == null ? "default" : sort);
        // 上限 20000：数据量已超 5000，上限过低会导致前端丢点位
        int safeSize = Math.min(Math.max(size, 1), 20000);
        query.setSize(safeSize);
        // 页码上限 + long 运算：避免 (page-1)*size 整型溢出
        int safePage = Math.min(Math.max(page, 1), 100_000);
        query.setOffset((int) Math.min((long) (safePage - 1) * safeSize, Integer.MAX_VALUE));

        long started = System.currentTimeMillis();
        PoiService.PageResult result = poiService.list(query);

        // 记录查询日志；失败不影响主流程
        Double centerLng = (west != null && east != null) ? (west + east) / 2 : null;
        Double centerLat = (south != null && north != null) ? (south + north) / 2 : null;
        queryLogService.log("list", keyword, district, QueryLogService.gridOf(centerLng, centerLat),
                (int) Math.min(result.total(), Integer.MAX_VALUE),
                System.currentTimeMillis() - started);

        return ApiResult.ok(result);
    }

    @Operation(summary = "周边银行（球面距离）", description = "以 WGS-84 坐标为中心按 ST_Distance_Sphere 过滤，半径 0~20000 米，limit 上限 200。")
    @GetMapping("/pois/nearby")
    public ApiResult<Map<String, Object>> nearby(
            @RequestParam double lng,
            @RequestParam double lat,
            @RequestParam(defaultValue = "1000") double radius,
            @RequestParam(required = false, defaultValue = "all") String branchType,
            @RequestParam(defaultValue = "50") int limit) {

        // 拦截 NaN/Infinity，避免传入 SQL 报 500
        if (!Double.isFinite(lng) || !Double.isFinite(lat) || !Double.isFinite(radius)) {
            throw new IllegalArgumentException("经纬度/半径必须是有效数字");
        }
        if (radius <= 0 || radius > 20000) {
            throw new IllegalArgumentException("半径需在 0~20000 米之间");
        }
        long started = System.currentTimeMillis();
        List<PoiService.NearbyItem> items = poiService.nearby(lng, lat, radius, branchType,
                Math.min(Math.max(limit, 1), 200));
        queryLogService.log("nearby", "", "", QueryLogService.gridOf(lng, lat), items.size(),
                System.currentTimeMillis() - started);
        return ApiResult.ok(Map.of("items", items, "total", items.size()));
    }

    @Operation(summary = "POI 详情", description = "已关闭网点不在视图内；点位不存在时返回业务错误码。")
    @GetMapping("/pois/{id}")
    public ApiResult<PoiRow> detail(@PathVariable String id) {
        return ApiResult.ok(poiService.detail(id));
    }

    /** 查询热点（公开）：query_log 聚合的热门网格。 */
    @Operation(summary = "热点排行（公开）", description = "近 7 日热门搜索词与网格热度，keywords 供前台展示，网格明细供运营使用。")
    @GetMapping("/hotspots")
    public ApiResult<Map<String, Object>> hotspots(
            @RequestParam(defaultValue = "8") int limit) {
        int safeLimit = Math.min(Math.max(limit, 1), 50);
        List<Map<String, Object>> rows = jdbcTemplate.queryForList("""
                SELECT grid, SUM(query_count) AS queryCount, SUM(zero_result_count) AS zeroResultCount,
                       MAX(priority) AS priority, MAX(stat_date) AS lastDate
                FROM hot_region
                GROUP BY grid
                ORDER BY queryCount DESC
                LIMIT ?
                """, safeLimit);
        long total = 0;
        for (Map<String, Object> row : rows) {
            total += ((Number) row.get("queryCount")).longValue();
        }
        // 面向用户的热门搜索词（网格坐标仅运营后台使用）
        List<Map<String, Object>> keywords = jdbcTemplate.queryForList("""
                SELECT keyword, COUNT(*) AS searchCount
                FROM query_log
                WHERE keyword <> '' AND created_at >= DATE_SUB(NOW(), INTERVAL 7 DAY)
                GROUP BY keyword
                ORDER BY searchCount DESC
                LIMIT ?
                """, safeLimit);
        Map<String, Object> result = new java.util.LinkedHashMap<>();
        result.put("items", rows);
        result.put("keywords", keywords);
        // 热门搜索总次数独立统计，与网格维度 totalQueries 不混用
        Long searches = jdbcTemplate.queryForObject("""
                SELECT COUNT(*) FROM query_log
                WHERE keyword <> '' AND created_at >= DATE_SUB(NOW(), INTERVAL 7 DAY)
                """, Long.class);
        result.put("totalSearches", searches == null ? 0 : searches);
        result.put("totalQueries", total);
        return ApiResult.ok(result);
    }

    /** 字段级来源：各字段最后的写入方。 */
    @Operation(summary = "字段级来源", description = "返回每个字段的写入方、来源链接与更新时间，用于溯源。")
    @GetMapping("/pois/{id}/sources")
    public ApiResult<java.util.List<Map<String, Object>>> sources(@PathVariable String id) {
        return ApiResult.ok(jdbcTemplate.queryForList("""
                SELECT field, source, source_url, updated_at
                FROM poi_field_source WHERE poi_id = ? ORDER BY field
                """, id));
    }

    /** 待定位小区名录（有名称地址、缺坐标）；定位经高德外链，不解析不存储坐标。 */
    @Operation(summary = "待定位小区名录", description = "有名称地址、缺坐标的小区；可按区/关键词筛选并分页。")
    @GetMapping("/community-pending")
    public ApiResult<Map<String, Object>> communityPending(
            @RequestParam(required = false) String district,
            @RequestParam(required = false) String keyword,
            @RequestParam(defaultValue = "1") int page,
            @RequestParam(defaultValue = "20") int size) {
        int safeSize = Math.min(Math.max(size, 1), 100);
        int safePage = Math.min(Math.max(page, 1), 100_000);
        List<Object> args = new java.util.ArrayList<>();
        StringBuilder where = new StringBuilder(" WHERE status = 'pending' ");
        if (district != null && !district.isBlank()) {
            where.append(" AND district = ? ");
            args.add(district.trim());
        }
        if (keyword != null && !keyword.isBlank()) {
            where.append(" AND (name LIKE ? OR address LIKE ?) ");
            String like = "%" + keyword.trim() + "%";
            args.add(like);
            args.add(like);
        }
        String base = " FROM community_pending " + where;
        Integer total = jdbcTemplate.queryForObject("SELECT COUNT(*)" + base, Integer.class, args.toArray());
        List<Object> pageArgs = new java.util.ArrayList<>(args);
        pageArgs.add(safeSize);
        pageArgs.add((int) Math.min((long) (safePage - 1) * safeSize, Integer.MAX_VALUE));
        List<Map<String, Object>> items = jdbcTemplate.queryForList(
                "SELECT id, name, address, district, street, attribute, avg_price" + base
                        + " ORDER BY district, name LIMIT ? OFFSET ?",
                pageArgs.toArray());

        Map<String, Object> result = new java.util.LinkedHashMap<>();
        result.put("total", total == null ? 0 : total);
        result.put("page", safePage);
        result.put("size", safeSize);
        result.put("items", items);
        return ApiResult.ok(result);
    }

    /** 待定位小区的地图初始中心（按区给一个近似中心，含 GCJ 版） */
    @Operation(summary = "待定位小区地图中心", description = "按区返回近似中心坐标，附 GCJ-02 版本供高德底图使用。")
    @GetMapping("/community-pending/hint")
    public ApiResult<Map<String, Object>> communityPendingHint(
            @RequestParam(required = false) String district) {
        return ApiResult.ok(locateService.hint(district));
    }

    /** 用户提交坐标（众包）：进待审队列，管理员通过后转正。 */
    @Operation(summary = "提交小区坐标（众包）", description = "匿名可写，按 IP 限流；提交进入待审队列，管理员通过后才写回主表。")
    @PostMapping("/community-pending/{id}/locate")
    public ApiResult<Map<String, Object>> locate(
            @PathVariable String id,
            @RequestBody Map<String, Object> body,
            jakarta.servlet.http.HttpServletRequest http) {
        // 匿名可写，按 IP 限流
        String forwarded = http.getHeader("X-Forwarded-For");
        String ip = forwarded == null || forwarded.isBlank()
                ? (http.getRemoteAddr() == null ? "unknown" : http.getRemoteAddr())
                : forwarded.split(",")[forwarded.split(",").length - 1].trim();
        rateLimiter.checkLocate(ip);
        double lng = number(body.get("lng"));
        double lat = number(body.get("lat"));
        String note = body.get("note") == null ? "" : String.valueOf(body.get("note"));
        return ApiResult.ok(locateService.submit(id, lng, lat, "user", "web", note));
    }

    private double number(Object value) {
        if (value instanceof Number n) {
            return n.doubleValue();
        }
        if (value == null) {
            throw new IllegalArgumentException("缺少坐标");
        }
        return Double.parseDouble(String.valueOf(value));
    }

    /** 反向关联：某银行网点周边的小区，按球面距离升序。 */
    @Operation(summary = "某点位周边小区", description = "反向关联查询，按球面距离升序返回小区名称、距离、均价与建成年份。")
    @GetMapping("/pois/{id}/nearby-communities")
    public ApiResult<Map<String, Object>> nearbyCommunities(
            @PathVariable String id,
            @RequestParam(defaultValue = "1000") double radius,
            @RequestParam(defaultValue = "10") int limit) {
        PoiRow poi = poiService.detail(id);
        int safeLimit = Math.min(Math.max(limit, 1), 50);
        List<PoiService.NearbyItem> items =
                poiService.nearbyCommunities(poi.getLng(), poi.getLat(), radius, safeLimit);
        List<Map<String, Object>> list = new java.util.ArrayList<>();
        for (PoiService.NearbyItem item : items) {
            PoiRow community = item.poi();
            Map<String, Object> row = new java.util.LinkedHashMap<>();
            row.put("id", community.getId());
            row.put("name", community.getName());
            row.put("address", community.getAddress());
            row.put("district", community.getDistrict());
            row.put("distance", Math.round(item.distance()));
            row.put("avgPrice", community.getAvgPrice());
            row.put("builtYear", community.getBuiltYear());
            list.add(row);
        }
        Map<String, Object> result = new java.util.LinkedHashMap<>();
        result.put("poiId", id);
        result.put("radius", radius);
        result.put("items", list);
        return ApiResult.ok(result);
    }

    /** 最近 N 家银行，按球面距离升序；默认半径 5km，无结果返回空列表。 */
    @Operation(summary = "最近 N 家银行", description = "默认半径 5000 米、返回 3 家，按球面距离升序；无结果返回空列表。")
    @GetMapping("/pois/{id}/nearest-banks")
    public ApiResult<Map<String, Object>> nearestBanks(
            @PathVariable String id,
            @RequestParam(defaultValue = "3") int limit,
            @RequestParam(defaultValue = "5000") double radius) {
        PoiRow poi = poiService.detail(id);
        if (poi == null) {
            throw new IllegalArgumentException("点位不存在");
        }
        int safeLimit = Math.min(Math.max(limit, 1), 10);
        List<PoiService.NearbyItem> items = poiService.nearby(poi.getLng(), poi.getLat(), radius, "all", safeLimit);
        List<Map<String, Object>> list = new java.util.ArrayList<>();
        for (PoiService.NearbyItem item : items) {
            PoiRow bank = item.poi();
            Map<String, Object> row = new java.util.LinkedHashMap<>();
            row.put("id", bank.getId());
            row.put("name", bank.getName());
            row.put("brand", bank.getBrand());
            row.put("address", bank.getAddress());
            row.put("branchType", bank.getBranchType());
            row.put("distance", Math.round(item.distance()));
            list.add(row);
        }
        Map<String, Object> result = new java.util.LinkedHashMap<>();
        result.put("poiId", id);
        result.put("items", list);
        return ApiResult.ok(result);
    }

    /** 存量住宅用地（宗地级）：政府开放数据旁证，独立查询。 */
    @Operation(summary = "存量住宅用地", description = "深圳市政府开放数据的宗地级旁证，可按区筛选，按供地时间倒序。")
    @GetMapping("/land-parcels")
    public ApiResult<Map<String, Object>> landParcels(
            @RequestParam(required = false) String district,
            @RequestParam(defaultValue = "20") int limit) {
        int safeLimit = Math.min(Math.max(limit, 1), 200);
        boolean filtered = district != null && !district.isBlank();
        String where = filtered ? "WHERE district_street LIKE ? " : "";
        Object[] args = filtered ? new Object[]{"%" + district.trim() + "%"} : new Object[0];
        Map<String, Object> result = new java.util.LinkedHashMap<>();
        result.put("total", jdbcTemplate.queryForObject("SELECT COUNT(*) FROM land_parcel " + where,
                Integer.class, args));
        result.put("items", jdbcTemplate.queryForList(
                "SELECT id, district_street, location, area_ha, housing_type, build_status, developer, "
                        + "project_name, supply_date FROM land_parcel " + where
                        + "ORDER BY supply_date DESC LIMIT " + safeLimit, args));
        return ApiResult.ok(result);
    }

    @Operation(summary = "聚合统计", description = "品牌 Top8、价格分桶与 2km 网格密度，供图表页使用。")
    @GetMapping("/stats")
    public ApiResult<Map<String, Object>> stats() {
        return ApiResult.ok(poiService.stats());
    }

    private List<String> parseTypes(String types) {
        if (types == null || types.isBlank()) {
            return List.of("bank", "community");
        }
        return List.of(types.split(",")).stream().map(String::trim).filter(s -> !s.isEmpty()).toList();
    }
}
