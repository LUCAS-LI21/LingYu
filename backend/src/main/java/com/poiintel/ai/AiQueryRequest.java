package com.poiintel.ai;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

/** AI 查询入参：一句话，长度受限，避免把超长文本送进模型。 */
public record AiQueryRequest(
        @NotBlank(message = "不能为空")
        @Size(max = 200, message = "不能超过 200 字")
        String text) {
}
