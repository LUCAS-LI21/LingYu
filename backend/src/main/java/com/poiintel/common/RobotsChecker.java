package com.poiintel.common;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

/** robots.txt 合规检查：仅允许 https 白名单域名，结果按 host 缓存，失败按保守策略拒绝。 */
@Service
public class RobotsChecker {

    private static final long CACHE_TTL_MS = 3_600_000;
    private static final HttpClient HTTP = HttpClient.newBuilder()
            .connectTimeout(Duration.ofSeconds(4))
            .followRedirects(HttpClient.Redirect.NORMAL)
            .build();

    private final Map<String, Cached> cache = new ConcurrentHashMap<>();

    @Value("${app.crawl.user-agent:LingYuBot/1.0 (+https://lucas-li21.github.io/LingYu/)}")
    private String userAgent;

    public record Result(boolean allowed, String robotsUrl, int status, String reason,
                         int crawlDelaySeconds) {
    }

    public Result check(String url) {
        if (!SourcePolicy.allowed(url)) {
            return new Result(false, "", 0, SourcePolicy.rejectReason(url), 0);
        }
        URI uri;
        try {
            uri = URI.create(url);
        } catch (IllegalArgumentException ex) {
            return new Result(false, "", 0, "来源地址无效", 0);
        }
        String origin = uri.getScheme() + "://" + uri.getHost();
        String robotsUrl = origin + "/robots.txt";
        Cached cached = cache.get(origin);
        long now = System.currentTimeMillis();
        if (cached != null && now - cached.at < CACHE_TTL_MS) {
            return evaluate(cached, uri, robotsUrl);
        }
        try {
            HttpRequest request = HttpRequest.newBuilder(URI.create(robotsUrl))
                    .header("User-Agent", userAgent)
                    .timeout(Duration.ofSeconds(5))
                    .GET()
                    .build();
            HttpResponse<String> response = HTTP.send(request, HttpResponse.BodyHandlers.ofString());
            int status = response.statusCode();
            RobotsTxt robots;
            if (status == 404 || status == 410 || status == 204) {
                robots = RobotsTxt.allowAll();
            } else if (status == 401 || status == 403) {
                return new Result(false, robotsUrl, status, "robots.txt 拒绝访问（HTTP " + status + "）", 0);
            } else if (status >= 200 && status < 300) {
                robots = RobotsTxt.parse(response.body(), userAgent);
            } else {
                return new Result(false, robotsUrl, status, "robots.txt 不可用（HTTP " + status + "）", 0);
            }
            Cached entry = new Cached(robots, status, now);
            cache.put(origin, entry);
            return evaluate(entry, uri, robotsUrl);
        } catch (Exception ex) {
            return new Result(false, robotsUrl, 0,
                    "robots.txt 获取失败：" + ex.getClass().getSimpleName(), 0);
        }
    }

    private Result evaluate(Cached cached, URI uri, String robotsUrl) {
        String path = uri.getRawPath() == null || uri.getRawPath().isEmpty() ? "/" : uri.getRawPath();
        if (uri.getRawQuery() != null) {
            path = path + "?" + uri.getRawQuery();
        }
        boolean allowed = cached.robots.allowed(path);
        return new Result(allowed, robotsUrl, cached.status,
                allowed ? "robots 允许" : "robots 禁止该路径",
                cached.robots.crawlDelaySeconds());
    }

    private record Cached(RobotsTxt robots, int status, long at) {
    }
}
