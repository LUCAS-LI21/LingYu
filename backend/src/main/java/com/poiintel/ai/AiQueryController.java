package com.poiintel.ai;

import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import com.poiintel.common.AnonymousRateLimiter;
import com.poiintel.common.ApiResult;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;

/** 自然语言查询接口：只做条件解析，不直接访问数据库。 */
@RestController
@RequestMapping("/api/v1/ai")
@RequiredArgsConstructor
public class AiQueryController {

    private final AiQueryService aiQueryService;
    private final AnonymousRateLimiter rateLimiter;

    @PostMapping("/query")
    public ApiResult<AiQueryResponse> query(
            @Valid @RequestBody AiQueryRequest request,
            HttpServletRequest httpRequest) {
        rateLimiter.checkAiQuery(clientIp(httpRequest));
        return ApiResult.ok(aiQueryService.parse(request.text()));
    }

    /** 单实例按来源 IP 限流；不信任可伪造的 X-Forwarded-For。 */
    private String clientIp(HttpServletRequest request) {
        String remote = request.getRemoteAddr();
        return remote == null || remote.isBlank() ? "unknown" : remote;
    }
}
