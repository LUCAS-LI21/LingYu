package com.poiintel.agent;

import java.util.List;
import java.util.Map;

import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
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

/** 数据接入 Agent 接口（仅管理员）：propose 只出建议，apply 才写库。 */
@RestController
@RequestMapping("/api/v1/admin/agent")
@Tag(name = "agent", description = "数据接入 Agent（需 Bearer token）")
@SecurityRequirement(name = "bearerAuth")
@RequiredArgsConstructor
public class AgentController {

    private final AgentService agentService;
    private final DeepSeekClient deepSeekClient;
    private final AuthService authService;

    private String reviewerOf(String authorization) {
        if (authorization != null && authorization.startsWith("Bearer ")) {
            return authService.verify(authorization.substring(7)).orElse("unknown");
        }
        return "unknown";
    }

    @Operation(summary = "Agent 状态", description = "返回模型配置是否就绪与当日调用情况，不返回密钥。")
    @GetMapping("/status")
    public ApiResult<Map<String, Object>> status() {
        return ApiResult.ok(deepSeekClient.status());
    }

    /** 数据质量巡检：楼栋编号、纯数字、过短名称（规则版）。 */
    @Operation(summary = "数据质量巡检", description = "规则版巡检（不调模型）：扫描小区名称中的楼栋编号、纯数字等异常，最多返回 50 条。")
    @GetMapping("/quality")
    public ApiResult<Map<String, Object>> quality() {
        return ApiResult.ok(agentService.quality());
    }

    @Operation(summary = "生成字段建议", description = "按实体与字段生成候选值，来源需通过白名单校验；只出建议不写库。")
    @PostMapping("/propose")
    public ApiResult<Map<String, Object>> propose(
            @RequestParam String entityType,
            @RequestParam String entityId,
            @RequestParam String field) {
        return ApiResult.ok(agentService.propose(entityType, entityId, field));
    }

    @Operation(summary = "采纳 Agent 建议", description = "仅 ready 状态的建议可采纳；写库并记录审核人。")
    @PostMapping("/{runId}/apply")
    public ApiResult<Map<String, Object>> apply(
            @PathVariable long runId,
            @RequestHeader(value = "Authorization", required = false) String authorization) {
        return ApiResult.ok(agentService.apply(runId, reviewerOf(authorization)));
    }

    @Operation(summary = "最近运行记录", description = "默认 20 条，上限 100。")
    @GetMapping("/runs")
    public ApiResult<List<Map<String, Object>>> runs(@RequestParam(defaultValue = "20") int limit) {
        return ApiResult.ok(agentService.recentRuns(Math.min(Math.max(limit, 1), 100)));
    }

    /** 批量补全：一次最多 20 条，只出建议不写库 */
    @Operation(summary = "批量补全建议", description = "挑出缺该字段的实体逐条生成建议，一次最多 20 条，只出建议不写库。")
    @PostMapping("/batch")
    public ApiResult<Map<String, Object>> batch(
            @RequestParam(defaultValue = "bank") String entityType,
            @RequestParam(defaultValue = "address") String field,
            @RequestParam(defaultValue = "10") int limit,
            @RequestParam(defaultValue = "false") boolean branchOnly) {
        return ApiResult.ok(agentService.batch(entityType, field, limit, branchOnly));
    }
}
