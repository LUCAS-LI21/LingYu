package com.poiintel.flow;

import java.util.Map;

import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import com.poiintel.common.ApiResult;

import lombok.RequiredArgsConstructor;

/**
 * 公开只读闭环聚合接口。无鉴权（鉴权拦截器只挂 /api/v1/admin/**），
 * 只返回聚合数字与最近一条事件的非敏感字段。
 */
@RestController
@RequestMapping("/api/v1")
@RequiredArgsConstructor
public class FlowController {

    private final FlowService flowService;

    @GetMapping("/flow")
    public ApiResult<Map<String, Object>> flow() {
        return ApiResult.ok(flowService.snapshot());
    }
}
