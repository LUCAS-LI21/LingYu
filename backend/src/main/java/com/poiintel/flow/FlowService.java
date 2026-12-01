package com.poiintel.flow;

import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;

import lombok.RequiredArgsConstructor;

/**
 * 公开闭环页的只读聚合：采集 → 清洗入库 → 查询 → 反馈 → 审核 → 版本生效 → 重采/热点。
 * 只执行 COUNT/SUM/MAX 与「最近一条」事件查询；不返回反馈联系方式等个人信息。
 */
@Service
@RequiredArgsConstructor
public class FlowService {

    private static final DateTimeFormatter MINUTE = DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm");
    private static final int ERROR_PREVIEW = 160;

    private final JdbcTemplate jdbcTemplate;

    public Map<String, Object> snapshot() {
        Map<String, Object> result = new LinkedHashMap<>();
        result.put("generatedAt", LocalDateTime.now().format(MINUTE));
        result.put("poi", poi());
        result.put("query", query());
        result.put("feedback", feedback());
        result.put("version", version());
        result.put("ingest", ingest());
        result.put("hotspot", hotspot());
        return result;
    }

    private Map<String, Object> poi() {
        Map<String, Object> row = jdbcTemplate.queryForMap("""
                SELECT
                    (SELECT COUNT(*) FROM v_poi)                                       AS poi_total,
                    (SELECT COUNT(*) FROM v_poi WHERE type = 'bank')                   AS poi_bank,
                    (SELECT COUNT(*) FROM v_poi WHERE type = 'community')              AS poi_community,
                    (SELECT COUNT(*) FROM community_pending WHERE status = 'pending')  AS pending_community,
                    (SELECT DATE_FORMAT(MAX(updated_at), '%Y-%m-%d %H:%i') FROM v_poi) AS last_updated
                """);
        Map<String, Object> block = new LinkedHashMap<>();
        block.put("total", longValue(row, "poi_total"));
        block.put("bank", longValue(row, "poi_bank"));
        block.put("community", longValue(row, "poi_community"));
        block.put("pendingCommunity", longValue(row, "pending_community"));
        block.put("lastUpdatedAt", row.get("last_updated"));
        return block;
    }

    private Map<String, Object> query() {
        Map<String, Object> row = jdbcTemplate.queryForMap("""
                SELECT COUNT(*)                                                  AS total,
                       SUM(CASE WHEN result_count = 0 THEN 1 ELSE 0 END)         AS zero_result,
                       COUNT(DISTINCT NULLIF(grid, ''))                          AS grids,
                       DATE_FORMAT(MAX(created_at), '%Y-%m-%d %H:%i')            AS last_at
                FROM query_log
                """);
        Map<String, Object> block = new LinkedHashMap<>();
        block.put("total", longValue(row, "total"));
        block.put("zeroResult", longValue(row, "zero_result"));
        block.put("grids", longValue(row, "grids"));
        block.put("lastAt", row.get("last_at"));
        return block;
    }

    private Map<String, Object> feedback() {
        Map<String, Object> row = jdbcTemplate.queryForMap("""
                SELECT COUNT(*)                       AS total,
                       SUM(status = 'pending')        AS pending,
                       SUM(status = 'approved')       AS approved,
                       SUM(status = 'rejected')       AS rejected,
                       SUM(status = 'need_refetch')   AS need_refetch
                FROM feedback
                """);
        Map<String, Object> block = new LinkedHashMap<>();
        block.put("total", longValue(row, "total"));
        block.put("pending", longValue(row, "pending"));
        block.put("approved", longValue(row, "approved"));
        block.put("rejected", longValue(row, "rejected"));
        block.put("needRefetch", longValue(row, "need_refetch"));
        block.put("last", first(jdbcTemplate.queryForList("""
                SELECT code, status, DATE_FORMAT(created_at, '%Y-%m-%d %H:%i') AS createdAt
                FROM feedback ORDER BY id DESC LIMIT 1
                """)));
        block.put("lastReview", first(jdbcTemplate.queryForList("""
                SELECT code, status, DATE_FORMAT(reviewed_at, '%Y-%m-%d %H:%i') AS reviewedAt
                FROM feedback WHERE reviewed_at IS NOT NULL
                ORDER BY reviewed_at DESC, id DESC LIMIT 1
                """)));
        return block;
    }

    private Map<String, Object> version() {
        Map<String, Object> row = jdbcTemplate.queryForMap("""
                SELECT COUNT(*)                                        AS total,
                       COALESCE(MAX(id), 0)                            AS last_id,
                       DATE_FORMAT(MAX(created_at), '%Y-%m-%d %H:%i')  AS last_at
                FROM poi_version
                """);
        Map<String, Object> block = new LinkedHashMap<>();
        block.put("total", longValue(row, "total"));
        block.put("lastId", longValue(row, "last_id"));
        block.put("lastAt", row.get("last_at"));
        block.put("lastChange", lastChange());
        return block;
    }

    /** 最近一次写入的版本事件：字段名保留，字段值（可能含联系方式）不对外。 */
    private Map<String, Object> lastChange() {
        Map<String, Object> row = first(jdbcTemplate.queryForList("""
                SELECT poi_type       AS poiType,
                       change_type    AS changeType,
                       changed_fields AS changedFields,
                       operator,
                       DATE_FORMAT(created_at, '%Y-%m-%d %H:%i') AS createdAt
                FROM poi_version ORDER BY id DESC LIMIT 1
                """));
        if (row == null) {
            return null;
        }
        List<String> fields = new ArrayList<>();
        Object changed = row.get("changedFields");
        if (changed != null) {
            for (String part : String.valueOf(changed).split(",")) {
                String field = part.split("=", 2)[0].trim();
                // 演示字段（avg_price_demo 等）不是真实来源，前台不展示
                if (!field.isEmpty() && !field.toLowerCase(Locale.ROOT).contains("demo")) {
                    fields.add(field);
                }
            }
        }
        Map<String, Object> event = new LinkedHashMap<>();
        event.put("poiType", row.get("poiType"));
        event.put("changeType", row.get("changeType"));
        event.put("fields", fields);
        event.put("operator", operatorLabel(row.get("operator")));
        event.put("createdAt", row.get("createdAt"));
        return event;
    }

    /** 操作人只暴露角色：写入账号名不对外，避免泄露内部账号。 */
    private String operatorLabel(Object raw) {
        if (raw == null) {
            return null;
        }
        String value = String.valueOf(raw).trim();
        if (value.isEmpty()) {
            return null;
        }
        if ("运营".equals(value) || "系统".equals(value)) {
            return value;
        }
        String lower = value.toLowerCase(Locale.ROOT);
        if (lower.startsWith("system") || lower.contains("ingest")
                || lower.contains("agent") || lower.contains("scheduler")) {
            return "系统";
        }
        return "运营";
    }

    private Map<String, Object> ingest() {
        Map<String, Object> row = jdbcTemplate.queryForMap("""
                SELECT COUNT(*)                 AS total,
                       SUM(status = 'success')  AS success,
                       SUM(status = 'partial')  AS partial,
                       SUM(status = 'failed')   AS failed,
                       SUM(status = 'running')  AS running
                FROM ingest_job
                """);
        Map<String, Object> block = new LinkedHashMap<>();
        block.put("total", longValue(row, "total"));
        block.put("success", longValue(row, "success"));
        block.put("partial", longValue(row, "partial"));
        block.put("failed", longValue(row, "failed"));
        block.put("running", longValue(row, "running"));
        block.put("last", lastJob());
        block.put("lastSuccess", lastSuccessJob());
        return block;
    }

    /** 最近一条抓取任务：失败如实返回失败状态与错误摘要，便于前台标注「失败/超时」。 */
    private Map<String, Object> lastJob() {
        Map<String, Object> row = first(jdbcTemplate.queryForList("""
                SELECT id, status, trigger_type AS triggerType,
                       fetched_count AS fetched, inserted_count AS inserted,
                       updated_count AS updated, failed_count AS failed,
                       LEFT(error_summary, ?) AS error,
                       DATE_FORMAT(created_at, '%Y-%m-%d %H:%i') AS createdAt
                FROM ingest_job ORDER BY id DESC LIMIT 1
                """, ERROR_PREVIEW));
        return row;
    }

    /** 最近一次成功/部分成功任务：失败任务不覆盖它，成功后仍能看到最近一次可用结果。 */
    private Map<String, Object> lastSuccessJob() {
        return first(jdbcTemplate.queryForList("""
                SELECT id, status,
                       fetched_count  AS fetched,
                       inserted_count AS inserted,
                       updated_count  AS updated,
                       DATE_FORMAT(created_at, '%Y-%m-%d %H:%i') AS createdAt
                FROM ingest_job WHERE status IN ('success', 'partial')
                ORDER BY id DESC LIMIT 1
                """));
    }

    private Map<String, Object> hotspot() {
        Map<String, Object> row = jdbcTemplate.queryForMap("""
                SELECT COUNT(DISTINCT grid)             AS grids,
                       COUNT(*)                         AS cells,
                       SUM(query_count)                 AS queries,
                       DATE_FORMAT(MAX(stat_date), '%Y-%m-%d') AS last_date
                FROM hot_region
                """);
        List<Map<String, Object>> rows = jdbcTemplate.queryForList("""
                SELECT grid, SUM(query_count) AS cnt,
                       DATE_FORMAT(MAX(stat_date), '%Y-%m-%d') AS lastDate
                FROM hot_region
                GROUP BY grid
                ORDER BY cnt DESC
                LIMIT 3
                """);
        List<Map<String, Object>> top = new ArrayList<>();
        for (Map<String, Object> item : rows) {
            Map<String, Object> cell = new LinkedHashMap<>();
            cell.put("grid", item.get("grid"));
            cell.put("count", longValue(item, "cnt"));
            cell.put("lastDate", item.get("lastDate"));
            top.add(cell);
        }
        Map<String, Object> block = new LinkedHashMap<>();
        block.put("grids", longValue(row, "grids"));
        block.put("cells", longValue(row, "cells"));
        block.put("queries", longValue(row, "queries"));
        block.put("lastDate", row.get("last_date"));
        block.put("top", top);
        return block;
    }

    /** COUNT/SUM 在 MySQL 驱动下可能是 Long / BigDecimal，统一转 long。 */
    private long longValue(Map<String, Object> row, String key) {
        Object value = row == null ? null : row.get(key);
        return value instanceof Number number ? number.longValue() : 0L;
    }

    private Map<String, Object> first(List<Map<String, Object>> rows) {
        return rows.isEmpty() ? null : rows.get(0);
    }
}
