package com.poiintel.feedback;

import java.util.Map;

import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import com.poiintel.common.AnonymousRateLimiter;
import com.poiintel.common.ApiResult;
import com.poiintel.common.NotFoundException;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import lombok.RequiredArgsConstructor;

@RestController
@RequestMapping("/api/v1/feedback")
@Tag(name = "feedback", description = "用户反馈：纠错、关闭、新增")
@RequiredArgsConstructor
public class FeedbackController {

    private final FeedbackService feedbackService;
    private final AnonymousRateLimiter rateLimiter;

    @Operation(summary = "提交纠错/关闭/新增反馈", description = "匿名可写，按 IP 限流。低风险字段（电话、营业时间、均价、物业费、建成年份）自动采纳并写版本，其余进入人工审核；add 类型需重新采集核实。")
    @PostMapping
    public ApiResult<Map<String, Object>> submit(@Valid @RequestBody FeedbackRequest request,
                                                 HttpServletRequest http) {
        // 匿名可写，按 IP 限流
        rateLimiter.checkFeedback(clientIp(http));
        return ApiResult.ok(feedbackService.submit(request));
    }

    /** 凭受理编号查询反馈进展。 */
    @Operation(summary = "按受理编号查询反馈进展", description = "编号不存在时返回业务错误码（404）。")
    @GetMapping("/{code}")
    public ApiResult<Map<String, Object>> status(@PathVariable String code) {
        Map<String, Object> row = feedbackService.findByCode(code);
        if (row == null) {
            throw new NotFoundException("反馈不存在：" + code);
        }
        return ApiResult.ok(row);
    }

    private String clientIp(HttpServletRequest request) {
        String forwarded = request.getHeader("X-Forwarded-For");
        if (forwarded != null && !forwarded.isBlank()) {
            String[] parts = forwarded.split(",");
            String last = parts[parts.length - 1].trim();
            if (!last.isEmpty()) {
                return last;
            }
        }
        return request.getRemoteAddr() == null ? "unknown" : request.getRemoteAddr();
    }
}
