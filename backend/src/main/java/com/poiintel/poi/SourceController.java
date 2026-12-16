package com.poiintel.poi;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import com.poiintel.common.ApiResult;
import com.poiintel.common.CrawlAuditService;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import lombok.RequiredArgsConstructor;

/** 公开数据源清单：展示多源分层、许可与采集合规策略。 */
@RestController
@RequestMapping("/api/v1/sources")
@Tag(name = "sources", description = "数据源与采集合规清单")
@RequiredArgsConstructor
public class SourceController {

    private final JdbcTemplate jdbcTemplate;
    private final CrawlAuditService auditService;

    @Operation(summary = "数据源清单", description = "返回启用的数据源、许可、存储策略、采集策略及最近审计汇总。")
    @GetMapping
    public ApiResult<Map<String, Object>> list() {
        List<Map<String, Object>> rows = jdbcTemplate.queryForList("""
                SELECT code, name, type, storage_policy AS storagePolicy, license,
                       crawl_policy AS crawlPolicy, rate_limit_qps AS rateLimitQps,
                       notes, enabled
                FROM ds_source
                WHERE enabled = 1
                ORDER BY FIELD(type, 'open_data', 'official_site', 'commercial_api',
                               'commercial_tile', 'user'), code
                """);
        Map<String, Integer> byType = new LinkedHashMap<>();
        Map<String, Integer> byStoragePolicy = new LinkedHashMap<>();
        for (Map<String, Object> row : rows) {
            String type = String.valueOf(row.getOrDefault("type", "other"));
            String policy = String.valueOf(row.getOrDefault("storagePolicy", "unknown"));
            byType.merge(type, 1, Integer::sum);
            byStoragePolicy.merge(policy, 1, Integer::sum);
        }
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("total", rows.size());
        body.put("categoryCount", byType.size());
        body.put("byType", byType);
        body.put("byStoragePolicy", byStoragePolicy);
        body.put("sources", rows);
        body.put("audit", auditSummary());
        return ApiResult.ok(body);
    }

    private Map<String, Object> auditSummary() {
        Map<String, Object> raw = auditService.summary();
        Map<String, Object> summary = new LinkedHashMap<>();
        summary.put("total", raw.get("total"));
        summary.put("allowed", raw.get("allowedCount"));
        summary.put("blocked", raw.get("blockedCount"));
        summary.put("lastAt", raw.get("lastAt"));
        return summary;
    }
}
