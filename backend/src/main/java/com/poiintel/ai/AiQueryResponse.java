package com.poiintel.ai;

import java.util.List;

/** 解析结果：只含筛选条件与说明，不含 SQL、用户原文或数据库写入指令。 */
public record AiQueryResponse(
        AiQueryFilters filters,
        String explanation,
        double confidence,
        String engine,
        List<String> unsupported) {

    public AiQueryResponse {
        unsupported = unsupported == null ? List.of() : List.copyOf(unsupported);
    }
}
