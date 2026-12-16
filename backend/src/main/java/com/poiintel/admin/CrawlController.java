package com.poiintel.admin;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import com.poiintel.common.ApiResult;
import com.poiintel.common.CrawlAuditService;
import com.poiintel.common.RobotsChecker;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import lombok.RequiredArgsConstructor;

/** 采集合规工具：robots 预检与审计查询，仅运营账号可访问。 */
@RestController
@RequestMapping("/api/v1/admin/crawl")
@Tag(name = "admin-crawl", description = "采集审计与 robots 合规检查")
@RequiredArgsConstructor
public class CrawlController {

    private final RobotsChecker robotsChecker;
    private final CrawlAuditService auditService;

    @Operation(summary = "检查 URL 的 robots 合规性", description = "仅接受 https 白名单域名；不会抓取业务正文。")
    @GetMapping("/robots")
    public ApiResult<Map<String, Object>> robots(@RequestParam String url) {
        if (url.length() > 500) {
            throw new IllegalArgumentException("URL 过长");
        }
        long started = System.currentTimeMillis();
        RobotsChecker.Result result = robotsChecker.check(url);
        auditService.record("robots_check", url, "GET", "robots_check", result.allowed(),
                result.status(), result.allowed(), result.status(),
                System.currentTimeMillis() - started, result.allowed() ? null : result.reason());
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("url", url);
        body.put("allowed", result.allowed());
        body.put("robotsUrl", result.robotsUrl());
        body.put("status", result.status());
        body.put("reason", result.reason());
        body.put("crawlDelaySeconds", result.crawlDelaySeconds());
        return ApiResult.ok(body);
    }

    @Operation(summary = "查看最近采集审计", description = "记录来源、策略、robots 结果、HTTP 状态与耗时。")
    @GetMapping("/audits")
    public ApiResult<List<Map<String, Object>>> audits(
            @RequestParam(required = false, defaultValue = "20") int limit) {
        return ApiResult.ok(auditService.recent(limit));
    }
}
