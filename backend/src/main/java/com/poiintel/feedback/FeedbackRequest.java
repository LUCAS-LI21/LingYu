package com.poiintel.feedback;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

public record FeedbackRequest(
        @NotBlank(message = "不能为空") @Size(max = 16, message = "最多 16 字") String poiType,
        @NotBlank(message = "不能为空") @Size(max = 64, message = "最多 64 字") String poiId,
        @Size(max = 128, message = "最多 128 字") String poiName,
        @NotBlank(message = "不能为空") @Size(max = 16, message = "最多 16 字") String type,
        @Size(max = 32, message = "最多 32 字") String field,
        @Size(max = 255, message = "最多 255 字") String newValue,
        @NotBlank(message = "不能为空") @Size(max = 1000, message = "最多 1000 字") String description,
        @Size(max = 128, message = "最多 128 字") String contact) {
}
