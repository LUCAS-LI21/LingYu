package com.poiintel.ai;

import java.util.List;

import com.fasterxml.jackson.annotation.JsonInclude;

/**
 * 结构化筛选条件。字段与前端现有 Filters 对齐，不包含 SQL 片段或自由文本。
 * 空字段不序列化，避免响应里出现大量 null。
 */
@JsonInclude(JsonInclude.Include.NON_EMPTY)
public record AiQueryFilters(
        String district,
        String brand,
        String branchType,
        List<String> serviceTypes,
        OpeningHours openingHours,
        NumericRange priceRange,
        NumericRange yearRange) {

    public AiQueryFilters {
        serviceTypes = serviceTypes == null ? List.of() : List.copyOf(serviceTypes);
    }

    public static AiQueryFilters empty() {
        return new AiQueryFilters(null, null, null, List.of(), null, null, null);
    }

    public boolean hasAny() {
        return district != null
                || brand != null
                || branchType != null
                || !serviceTypes.isEmpty()
                || openingHours != null
                || priceRange != null
                || yearRange != null;
    }

    /** 用于置信度：每个独立条件计 1 分。 */
    public int fieldCount() {
        int count = 0;
        if (district != null) {
            count++;
        }
        if (brand != null) {
            count++;
        }
        if (branchType != null) {
            count++;
        }
        count += serviceTypes.size();
        if (openingHours != null) {
            if (openingHours.weekend()) {
                count++;
            }
            if (openingHours.holiday()) {
                count++;
            }
        }
        if (priceRange != null) {
            count++;
        }
        if (yearRange != null) {
            count++;
        }
        return count;
    }

    /** 只在银行网点上有意义的条件。 */
    public boolean hasBankConditions() {
        return brand != null || branchType != null || !serviceTypes.isEmpty() || openingHours != null;
    }

    /** 只在小区上有意义的条件。 */
    public boolean hasCommunityConditions() {
        return priceRange != null || yearRange != null;
    }

    @JsonInclude(JsonInclude.Include.NON_EMPTY)
    public record OpeningHours(boolean weekend, boolean holiday) {
    }

    @JsonInclude(JsonInclude.Include.NON_EMPTY)
    public record NumericRange(Long min, Long max) {
    }
}
