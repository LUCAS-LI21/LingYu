package com.poiintel.common;

import java.net.URI;
import java.util.List;
import java.util.Map;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;

import lombok.RequiredArgsConstructor;

/** 采集审计：记录每次对外请求的来源、策略、robots 与结果，失败不阻断业务。 */
@Service
@RequiredArgsConstructor
public class CrawlAuditService {

    private static final Logger log = LoggerFactory.getLogger(CrawlAuditService.class);

    private final JdbcTemplate jdbcTemplate;

    public void record(String sourceCode, String url, String method, String policy,
                       boolean allowed, Integer robotsStatus, Boolean robotsAllowed,
                       Integer httpStatus, long durationMs, String error) {
        String host = "";
        String path = "";
        try {
            URI uri = URI.create(url == null ? "" : url);
            host = uri.getHost() == null ? "" : uri.getHost();
            path = uri.getRawPath() == null ? "" : uri.getRawPath();
            if (uri.getRawQuery() != null) {
                path = path + "?" + uri.getRawQuery();
            }
        } catch (IllegalArgumentException ignored) {
            // 非法 URL 仍记录，host/path 留空
        }
        try {
            jdbcTemplate.update("""
                    INSERT INTO crawl_audit
                        (source_code, host, path, method, policy, allowed, robots_status,
                         robots_allowed, http_status, duration_ms, error)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """, truncate(sourceCode, 64), truncate(host, 255), truncate(path, 512),
                    truncate(method, 8), truncate(policy, 32), allowed,
                    robotsStatus, robotsAllowed, httpStatus, (int) Math.min(durationMs, Integer.MAX_VALUE),
                    truncate(error, 255));
        } catch (Exception ex) {
            log.debug("采集审计写入失败：{}", ex.getMessage());
        }
    }

    public List<Map<String, Object>> recent(int limit) {
        return jdbcTemplate.queryForList("""
                SELECT id, source_code, host, path, method, policy, allowed,
                       robots_status, robots_allowed, http_status, duration_ms, error, created_at
                FROM crawl_audit ORDER BY id DESC LIMIT ?
                """, Math.min(Math.max(limit, 1), 100));
    }

    public Map<String, Object> summary() {
        return jdbcTemplate.queryForMap("""
                SELECT COUNT(*) AS total,
                       COALESCE(SUM(allowed = 1), 0) AS allowedCount,
                       COALESCE(SUM(allowed = 0), 0) AS blockedCount,
                       MAX(created_at) AS lastAt
                FROM crawl_audit
                """);
    }

    private static String truncate(String value, int max) {
        if (value == null) {
            return "";
        }
        return value.length() > max ? value.substring(0, max) : value;
    }
}
