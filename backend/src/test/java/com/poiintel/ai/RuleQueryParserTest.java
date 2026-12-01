package com.poiintel.ai;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.List;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

class RuleQueryParserTest {

    private final RuleQueryParser parser = new RuleQueryParser();

    @Test
    @DisplayName("10 条验收问句全部按规则解析正确")
    void acceptanceQueries() {
        assertQuery(
                "福田区周末营业、有保管箱的建行",
                "福田区", "中国建设银行", null, List.of("保管箱"),
                true, false, null, null, null, null);
        assertQuery(
                "南山区的招行ATM",
                "南山区", "招商银行", "atm", List.of(),
                false, false, null, null, null, null);
        assertQuery(
                "罗湖有对公业务的工行网点",
                "罗湖区", "中国工商银行", "branch", List.of("对公"),
                false, false, null, null, null, null);
        assertQuery(
                "宝安 5 万以下的小区",
                "宝安区", null, null, List.of(),
                false, false, 0L, 50_000L, null, null);
        assertQuery(
                "2015 年后建成的龙华区小区",
                "龙华区", null, null, List.of(),
                false, false, null, null, 2015L, null);
        assertQuery(
                "福田区均价 5 到 7 万、2005 年前建成",
                "福田区", null, null, List.of(),
                false, false, 50_000L, 70_000L, null, 2005L);
        assertQuery(
                "中国银行的 VIP 网点，节假日营业",
                null, "中国银行", "branch", List.of("VIP"),
                false, true, null, null, null, null);
        assertQuery(
                "龙岗区有保管箱的建行ATM",
                "龙岗区", "中国建设银行", "atm", List.of("保管箱"),
                false, false, null, null, null, null);
        assertQuery(
                "盐田区 11 万以上、2010 年以后的小区",
                "盐田区", null, null, List.of(),
                false, false, 110_000L, null, 2010L, null);
        assertQuery(
                "坪山区邮储银行的对私业务网点",
                "坪山区", "中国邮政储蓄银行", "branch", List.of("对私"),
                false, false, null, null, null, null);
    }

    @Test
    @DisplayName("复合条件生成可读解释与高置信度")
    void explanationAndConfidence() {
        RuleQueryParser.ParseResult result = parser.parse("福田区周末营业、有保管箱的建行");

        assertEquals("解析为：福田区 + 建设银行 + 保管箱 + 周末营业", result.explanation());
        assertTrue(result.confidence() >= 0.8, "复合条件置信度应 >= 0.8");
        assertTrue(result.unsupported().isEmpty());
    }

    @Test
    @DisplayName("未识别概念进入 unsupported，不影响已识别品牌")
    void unsupportedTerms() {
        RuleQueryParser.ParseResult result = parser.parse("附近评分高的建行");

        assertEquals("中国建设银行", result.filters().brand());
        assertEquals(List.of("附近", "评分"), result.unsupported());
        assertTrue(result.confidence() > 0.5);
    }

    @Test
    @DisplayName("上限价格说明不出现 0 万下限")
    void priceExplanation() {
        assertEquals("解析为：宝安区 + 5 万以下", parser.parse("宝安 5 万以下的小区").explanation());
    }

    @Test
    @DisplayName("24 小时营业同时视为周末与节假日可用")
    void allDayOpening() {
        RuleQueryParser.ParseResult result = parser.parse("24小时营业的招行");

        assertEquals(true, result.filters().openingHours().weekend());
        assertEquals(true, result.filters().openingHours().holiday());
    }

    @Test
    @DisplayName("负向营业时间不产生正向筛选，并给出 unsupported")
    void negativeOpening() {
        RuleQueryParser.ParseResult result = parser.parse("周末不营业的建行");

        assertNull(result.filters().openingHours());
        assertTrue(result.unsupported().contains("周末不营业"));
    }

    @Test
    @DisplayName("空文本返回零置信度")
    void emptyText() {
        RuleQueryParser.ParseResult result = parser.parse("  ");

        assertEquals(0.0, result.confidence());
        assertTrue(!result.filters().hasAny());
        assertEquals("未识别出可用的筛选条件", result.explanation());
    }

    private void assertQuery(
            String text,
            String district,
            String brand,
            String branchType,
            List<String> serviceTypes,
            boolean weekend,
            boolean holiday,
            Long minPrice,
            Long maxPrice,
            Long minYear,
            Long maxYear) {
        RuleQueryParser.ParseResult result = parser.parse(text);
        AiQueryFilters filters = result.filters();

        assertEquals(district, filters.district(), text + " 区域");
        assertEquals(brand, filters.brand(), text + " 品牌");
        assertEquals(branchType, filters.branchType(), text + " 类型");
        assertEquals(serviceTypes, filters.serviceTypes(), text + " 服务");
        if (weekend || holiday) {
            assertEquals(weekend, filters.openingHours().weekend(), text + " 周末");
            assertEquals(holiday, filters.openingHours().holiday(), text + " 节假日");
        } else {
            assertNull(filters.openingHours(), text + " 营业时间");
        }
        if (minPrice != null || maxPrice != null) {
            assertEquals(minPrice, filters.priceRange().min(), text + " 最低价");
            assertEquals(maxPrice, filters.priceRange().max(), text + " 最高价");
        } else {
            assertNull(filters.priceRange(), text + " 价格");
        }
        if (minYear != null || maxYear != null) {
            assertEquals(minYear, filters.yearRange().min(), text + " 最早年份");
            assertEquals(maxYear, filters.yearRange().max(), text + " 最晚年份");
        } else {
            assertNull(filters.yearRange(), text + " 年份");
        }
    }
}
