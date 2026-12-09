package com.poiintel.admin;

import java.util.List;
import java.util.Map;

import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import com.poiintel.auth.AuthService;
import com.poiintel.common.ApiResult;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import lombok.RequiredArgsConstructor;

@RestController
@RequestMapping("/api/v1/admin")
@Tag(name = "admin", description = "运营接口（需 Bearer token）")
@SecurityRequirement(name = "bearerAuth")
@RequiredArgsConstructor
public class AdminController {

    private final AdminService adminService;
    private final IngestService ingestService;
    private final ImportService importService;
    private final PendingBankService pendingBankService;
    private final com.poiintel.poi.CommunityLocateService communityLocateService;
    private final AuthService authService;

    /** 审核人取自 token 主体，不信任请求体 */
    private String reviewerOf(String authorization) {
        if (authorization != null && authorization.startsWith("Bearer ")) {
            return authService.verify(authorization.substring(7)).orElse("unknown");
        }
        return "unknown";
    }

    @Operation(summary = "运营概览", description = "待审反馈、任务成功/失败/运行数、热点网格数、版本数与平均新鲜度（小时）。")
    @GetMapping("/overview")
    public ApiResult<Map<String, Object>> overview() {
        return ApiResult.ok(adminService.overview());
    }

    @Operation(summary = "反馈列表", description = "按状态分页查询，默认只看待审；size 上限 100。")
    @GetMapping("/feedback")
    public ApiResult<Map<String, Object>> feedback(
            @RequestParam(required = false, defaultValue = "pending") String status,
            @RequestParam(required = false, defaultValue = "1") int page,
            @RequestParam(required = false, defaultValue = "20") int size) {
        return ApiResult.ok(adminService.feedbackPage(status, page, Math.min(Math.max(size, 1), 100)));
    }

    @Operation(summary = "采纳反馈并生效", description = "写 poi_version 并同步主表。新增点位先入待定位暂存表，再围绕锚点重抓 OSM；审核人取自 token 主体。")
    @PostMapping("/feedback/{code}/approve")
    public ApiResult<Map<String, Object>> approve(
            @PathVariable String code,
            @RequestHeader(value = "Authorization", required = false) String authorization) {
        Map<String, Object> result = adminService.approve(code, reviewerOf(authorization));

        // 「新增点位」审核通过后：先入待定位暂存表，再围绕锚点重抓
        if ("need_refetch".equals(result.get("status"))) {
            try {
                Map<String, Object> fb = pendingBankService.feedbackOf(code);
                if (fb != null) {
                    // 按点位类型分流到 bank_pending / community_pending
                    String poiType = String.valueOf(fb.get("poiType"));
                    String name = String.valueOf(fb.get("name"));
                    String address = fb.get("address") == null ? "" : String.valueOf(fb.get("address"));
                    if ("community".equals(poiType)) {
                        communityLocateService.stagePending(name, pendingBankService.addressOf(code), "用户反馈（新增小区）", code);
                    } else {
                        pendingBankService.importRows(new PendingBankService.Request(
                                "用户反馈（新增点位）",
                                "feedback:" + code,
                                List.of(new PendingBankService.Row(name, address, "", "", ""))));
                    }
                    result.put("pendingStaged", true);
                    result.put("pendingKind", poiType);
                }
            } catch (Exception ex) {
                result.put("pendingError", ex.getMessage());
            }

            // 围绕锚点重抓，补齐 OSM 邻居点位
            if (result.get("anchorLng") != null) {
                double lng = ((Number) result.get("anchorLng")).doubleValue();
                double lat = ((Number) result.get("anchorLat")).doubleValue();
                double span = 0.012; // 0.012° ≈ 1.3km
                try {
                    long jobId = ingestService.createJob("feedback", lat - span, lng - span, lat + span, lng + span, code);
                    ingestService.runJob(jobId, lat - span, lng - span, lat + span, lng + span);
                    result.put("jobId", jobId);
                } catch (IllegalStateException busy) {
                    // 任务被占用不算失败：点位已入暂存表，可稍后重试
                    result.put("jobError", busy.getMessage());
                }
            }
        }
        return ApiResult.ok(result);
    }

    @Operation(summary = "驳回反馈", description = "记录审核人与驳回说明，不改主表数据。")
    @PostMapping("/feedback/{code}/reject")
    public ApiResult<Map<String, Object>> reject(
            @PathVariable String code,
            @RequestHeader(value = "Authorization", required = false) String authorization,
            @RequestBody(required = false) Map<String, String> body) {
        String note = body == null ? "" : body.getOrDefault("note", "");
        return ApiResult.ok(adminService.reject(code, reviewerOf(authorization), note));
    }

    /** 关闭为单向操作，提供恢复入口 */
    @Operation(summary = "重新开启网点", description = "关闭是单向操作，通过本接口恢复为营业状态并记版本。")
    @PostMapping("/pois/{id}/reopen")
    public ApiResult<Map<String, Object>> reopen(
            @PathVariable String id,
            @RequestHeader(value = "Authorization", required = false) String authorization) {
        return ApiResult.ok(adminService.reopen(id, reviewerOf(authorization)));
    }

    /** 导入政府开放数据（L1）：官方文件按列映射后提交，来源可追溯。 */
    @Operation(summary = "导入政府开放数据（L1）", description = "官方文件按列映射后提交，逐行记录来源与许可，来源可追溯。")
    @PostMapping("/import")
    public ApiResult<Map<String, Object>> importPois(@RequestBody ImportService.Request request) {
        return ApiResult.ok(importService.importRows(request));
    }

    /** 导入无坐标网点到暂存表；无坐标不写 poi_bank。 */
    @Operation(summary = "导入无坐标网点到暂存表", description = "缺坐标的网点只入暂存表，不写 poi_bank，待人工定位后转正。")
    @PostMapping("/pending/import")
    public ApiResult<Map<String, Object>> importPending(@RequestBody PendingBankService.Request request) {
        return ApiResult.ok(pendingBankService.importRows(request));
    }

    @Operation(summary = "待定位网点列表", description = "按状态与条数查询暂存表，统一返回 {items,total,limit}。")
    @GetMapping("/pending")
    public ApiResult<Map<String, Object>> pending(
            @RequestParam(required = false) String status,
            @RequestParam(defaultValue = "50") int limit) {
        // 列表统一返回 {items,total,limit}
        List<Map<String, Object>> items = pendingBankService.list(status, limit);
        Map<String, Object> page = new java.util.LinkedHashMap<>();
        page.put("items", items);
        page.put("total", items.size());
        page.put("limit", limit);
        return ApiResult.ok(page);
    }

    /** 驳回待定位小区 */
    @Operation(summary = "驳回待定位小区", description = "记录驳回原因，不写小区主表。")
    @PostMapping("/community-pending/{id}/reject")
    public ApiResult<Map<String, Object>> rejectCommunityPending(
            @PathVariable String id,
            @RequestBody(required = false) Map<String, Object> body,
            @RequestHeader(value = "Authorization", required = false) String authorization) {
        String reason = body == null || body.get("reason") == null ? "" : String.valueOf(body.get("reason"));
        return ApiResult.ok(communityLocateService.rejectPending(id, reviewerOf(authorization), reason));
    }

    /** 人工确认坐标后转正 */
    @Operation(summary = "暂存网点转正", description = "给定 lng/lat 后写入 poi_bank 并记版本，审核人取自 token 主体。")
    @PostMapping("/pending/{id}/promote")
    public ApiResult<Map<String, Object>> promote(
            @PathVariable long id,
            @RequestParam double lng,
            @RequestParam double lat,
            @RequestHeader(value = "Authorization", required = false) String authorization) {
        return ApiResult.ok(pendingBankService.promote(id, lng, lat, reviewerOf(authorization)));
    }

    // ---------- 待定位小区：众包坐标 ----------

    /** 管理员标注坐标：直接转正；用户提交走审核队列。 */
    @Operation(summary = "管理员标注小区坐标", description = "管理员标注直接转正并写版本；用户提交需走 coordinate-submissions 审核队列。")
    @PostMapping("/community-pending/{id}/locate")
    public ApiResult<Map<String, Object>> locateCommunity(
            @PathVariable String id,
            @RequestBody Map<String, Object> body,
            @RequestHeader(value = "Authorization", required = false) String authorization) {
        double lng = Double.parseDouble(String.valueOf(body.get("lng")));
        double lat = Double.parseDouble(String.valueOf(body.get("lat")));
        String note = body.get("note") == null ? "" : String.valueOf(body.get("note"));
        return ApiResult.ok(communityLocateService.submit(id, lng, lat, "admin",
                reviewerOf(authorization), note));
    }

    /** 用户提交的坐标（默认只看待审） */
    @Operation(summary = "用户坐标提交列表", description = "默认只看待审，可按状态与条数过滤。")
    @GetMapping("/coordinate-submissions")
    public ApiResult<List<Map<String, Object>>> coordinateSubmissions(
            @RequestParam(required = false, defaultValue = "pending") String status,
            @RequestParam(defaultValue = "50") int limit) {
        return ApiResult.ok(communityLocateService.submissions(status, limit));
    }

    @Operation(summary = "通过坐标提交", description = "审核通过后写回小区坐标并记版本，审核人取自 token 主体。")
    @PostMapping("/coordinate-submissions/{id}/approve")
    public ApiResult<Map<String, Object>> approveCoordinate(
            @PathVariable long id,
            @RequestHeader(value = "Authorization", required = false) String authorization) {
        return ApiResult.ok(communityLocateService.approve(id, reviewerOf(authorization)));
    }

    @Operation(summary = "驳回坐标提交", description = "记录审核结果，不修改小区坐标。")
    @PostMapping("/coordinate-submissions/{id}/reject")
    public ApiResult<Map<String, Object>> rejectCoordinate(
            @PathVariable long id,
            @RequestHeader(value = "Authorization", required = false) String authorization) {
        return ApiResult.ok(communityLocateService.reject(id, reviewerOf(authorization)));
    }

    @Operation(summary = "抓取任务列表", description = "按页查询 OSM 抓取任务，size 上限 100。")
    @GetMapping("/jobs")
    public ApiResult<Map<String, Object>> jobs(
            @RequestParam(required = false, defaultValue = "1") int page,
            @RequestParam(required = false, defaultValue = "20") int size) {
        return ApiResult.ok(adminService.jobs(page, Math.min(Math.max(size, 1), 100)));
    }

    /** 手动触发 OSM 采集：默认福田中心区范围。 */
    @Operation(summary = "手动触发 OSM 抓取", description = "默认福田中心区范围（22.520~22.560N，114.030~114.090E）；同步执行并返回 jobId，任务被占用时返回错误码。")
    @PostMapping("/jobs")
    public ApiResult<Map<String, Object>> createJob(@RequestBody(required = false) Map<String, Object> body) {
        double south = number(body, "south", 22.520);
        double west = number(body, "west", 114.030);
        double north = number(body, "north", 22.560);
        double east = number(body, "east", 114.090);
        String trigger = body == null ? "manual" : String.valueOf(body.getOrDefault("trigger", "manual"));

        long jobId = ingestService.createJob(trigger, south, west, north, east);
        ingestService.runJob(jobId, south, west, north, east);

        return ApiResult.ok(Map.of("jobId", jobId, "status", "pending"));
    }

    @Operation(summary = "热点排行（后台）", description = "网格维度热度明细，含优先级与查询量，仅运营使用。")
    @GetMapping("/hotspots")
    public ApiResult<List<Map<String, Object>>> hotspots() {
        return ApiResult.ok(adminService.hotspots());
    }

    @Operation(summary = "重算热点", description = "热度 = query_count + 2 × zero_result_count，按天聚合后写 hot_region。")
    @PostMapping("/hotspots/recompute")
    public ApiResult<Map<String, Object>> recompute() {
        return ApiResult.ok(adminService.recomputeHotspots());
    }

    private double number(Map<String, Object> body, String key, double fallback) {
        if (body == null || body.get(key) == null) {
            return fallback;
        }
        Object value = body.get(key);
        return value instanceof Number n ? n.doubleValue() : Double.parseDouble(String.valueOf(value));
    }
}
