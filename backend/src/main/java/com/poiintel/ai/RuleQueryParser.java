package com.poiintel.ai;

import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

import org.springframework.stereotype.Component;

/**
 * 规则解析器：不依赖外部 Key，先把深圳区域、银行品牌、网点类型、服务、营业时间、
 * 价格与建成年份映射成结构化条件。任何未识别的部分进入 unsupported，不阻塞其它条件。
 */
@Component
public class RuleQueryParser {

    private static final long WAN = 10_000L;
    private static final long MAX_PRICE = 1_000_000_000L;
    private static final long MIN_YEAR = 1980L;
    private static final long MAX_YEAR = 2100L;

    private static final List<DistrictRule> DISTRICT_RULES = List.of(
            new DistrictRule("大鹏新区", "大鹏新区"),
            new DistrictRule("福田区", "福田区"),
            new DistrictRule("罗湖区", "罗湖区"),
            new DistrictRule("南山区", "南山区"),
            new DistrictRule("盐田区", "盐田区"),
            new DistrictRule("宝安区", "宝安区"),
            new DistrictRule("龙岗区", "龙岗区"),
            new DistrictRule("龙华区", "龙华区"),
            new DistrictRule("坪山区", "坪山区"),
            new DistrictRule("光明区", "光明区"),
            new DistrictRule("福田", "福田区"),
            new DistrictRule("罗湖", "罗湖区"),
            new DistrictRule("南山", "南山区"),
            new DistrictRule("盐田", "盐田区"),
            new DistrictRule("宝安", "宝安区"),
            new DistrictRule("龙岗", "龙岗区"),
            new DistrictRule("龙华", "龙华区"),
            new DistrictRule("坪山", "坪山区"),
            new DistrictRule("光明", "光明区"),
            new DistrictRule("大鹏", "大鹏新区"));

    private static final List<BrandRule> BRAND_RULES = List.of(
            new BrandRule("中国建设银行", "中国建设银行"),
            new BrandRule("中国工商银行", "中国工商银行"),
            new BrandRule("中国农业银行", "中国农业银行"),
            new BrandRule("中国邮政储蓄银行", "中国邮政储蓄银行"),
            new BrandRule("上海浦东发展银行", "上海浦东发展银行"),
            new BrandRule("中国光大银行", "中国光大银行"),
            new BrandRule("中国民生银行", "中国民生银行"),
            new BrandRule("深圳农商银行", "深圳农商银行"),
            new BrandRule("中国银行", "中国银行"),
            new BrandRule("招商银行", "招商银行"),
            new BrandRule("交通银行", "交通银行"),
            new BrandRule("中信银行", "中信银行"),
            new BrandRule("华夏银行", "华夏银行"),
            new BrandRule("广发银行", "广发银行"),
            new BrandRule("兴业银行", "兴业银行"),
            new BrandRule("平安银行", "平安银行"),
            new BrandRule("建设银行", "中国建设银行"),
            new BrandRule("工商银行", "中国工商银行"),
            new BrandRule("农业银行", "中国农业银行"),
            new BrandRule("邮政储蓄银行", "中国邮政储蓄银行"),
            new BrandRule("浦东发展银行", "上海浦东发展银行"),
            new BrandRule("农商银行", "深圳农商银行"),
            new BrandRule("邮储银行", "中国邮政储蓄银行"),
            new BrandRule("建行", "中国建设银行"),
            new BrandRule("工行", "中国工商银行"),
            new BrandRule("农行", "中国农业银行"),
            new BrandRule("中行", "中国银行"),
            new BrandRule("招行", "招商银行"),
            new BrandRule("交行", "交通银行"),
            new BrandRule("邮储", "中国邮政储蓄银行"),
            new BrandRule("中信", "中信银行"),
            new BrandRule("光大", "中国光大银行"),
            new BrandRule("华夏", "华夏银行"),
            new BrandRule("广发", "广发银行"),
            new BrandRule("兴业", "兴业银行"),
            new BrandRule("民生", "中国民生银行"),
            new BrandRule("平安", "平安银行"),
            new BrandRule("浦发", "上海浦东发展银行"),
            new BrandRule("农商", "深圳农商银行"));

    private static final Map<String, String> BRAND_DISPLAY = Map.ofEntries(
            Map.entry("中国建设银行", "建设银行"),
            Map.entry("中国工商银行", "工商银行"),
            Map.entry("中国农业银行", "农业银行"),
            Map.entry("中国邮政储蓄银行", "邮储银行"),
            Map.entry("上海浦东发展银行", "浦发银行"),
            Map.entry("中国光大银行", "光大银行"),
            Map.entry("中国民生银行", "民生银行"),
            Map.entry("深圳农商银行", "农商银行"));

    private static final List<String> SERVICE_ORDER = List.of("对公", "对私", "保管箱", "VIP", "自助");

    private static final List<String> UNSUPPORTED_TERMS = List.of(
            "附近", "周边", "离我最近", "评分", "好评", "人多", "安静", "停车",
            "地铁", "学区", "医院", "商场", "咖啡", "餐厅", "排队", "步行");

    private static final Pattern PRICE_BETWEEN = Pattern.compile(
            "(\\d+(?:\\.\\d+)?)\\s*(万|w|W)?\\s*(?:元)?\\s*(?:-|~|—|–|至|到)\\s*"
                    + "(\\d+(?:\\.\\d+)?)\\s*(万|w|W)?\\s*(?:元)?");

    private static final Pattern PRICE_BELOW_SUFFIX = Pattern.compile(
            "(\\d+(?:\\.\\d+)?)\\s*(万|w|W|元)?\\s*(?:以下|以内|之内)");

    private static final Pattern PRICE_BELOW_PREFIX = Pattern.compile(
            "(?:低于|少于|小于|不超过|不到)\\s*(\\d+(?:\\.\\d+)?)\\s*(万|w|W|元)?");

    private static final Pattern PRICE_ABOVE_SUFFIX = Pattern.compile(
            "(\\d+(?:\\.\\d+)?)\\s*(万|w|W|元)?\\s*(?:以上|起|往上)");

    private static final Pattern PRICE_ABOVE_PREFIX = Pattern.compile(
            "(?:高于|大于|超过|不低于|至少)\\s*(\\d+(?:\\.\\d+)?)\\s*(万|w|W|元)?");

    private static final Pattern YEAR_BETWEEN = Pattern.compile(
            "((?:19|20)\\d{2})\\s*(?:-|~|—|–|至|到)\\s*((?:19|20)\\d{2})\\s*年");

    private static final Pattern YEAR_AFTER = Pattern.compile(
            "((?:19|20)\\d{2})\\s*年\\s*(?:后|以后|之后|起|及以后|及之后)");

    private static final Pattern YEAR_BEFORE = Pattern.compile(
            "((?:19|20)\\d{2})\\s*年\\s*(?:前|以前|之前|及以前)");

    public ParseResult parse(String rawText) {
        String text = normalizeText(rawText);
        if (text.isEmpty()) {
            return emptyResult(List.of());
        }

        String lower = text.toLowerCase(Locale.ROOT);
        String district = firstDistrict(text);
        String brand = firstBrand(text);
        String branchType = branchType(text, lower);
        List<String> serviceTypes = services(text, lower);
        AiQueryFilters.OpeningHours openingHours = openingHours(text);
        AiQueryFilters.NumericRange priceRange = priceRange(text);
        AiQueryFilters.NumericRange yearRange = yearRange(text);

        Set<String> unsupported = new LinkedHashSet<>();
        for (String term : UNSUPPORTED_TERMS) {
            if (text.contains(term)) {
                unsupported.add(term);
            }
        }
        if (containsAny(text, "周末不营业", "周末休息", "周末休业", "周末闭店", "周六休息", "周日休息", "双休日休息")) {
            unsupported.add("周末不营业");
        }
        if (containsAny(text, "节假日不营业", "节假日休息", "节假日休业", "法定假日休息")) {
            unsupported.add("节假日不营业");
        }

        AiQueryFilters filters = new AiQueryFilters(
                district,
                brand,
                branchType,
                serviceTypes,
                openingHours,
                priceRange,
                yearRange);

        return new ParseResult(filters, explain(filters), confidence(filters), List.copyOf(unsupported));
    }

    public Optional<String> resolveDistrict(String value) {
        if (value == null) {
            return Optional.empty();
        }
        String normalized = normalizeText(value).replace("深圳市", "");
        for (DistrictRule rule : DISTRICT_RULES) {
            if (normalized.equals(rule.alias()) || normalized.equals(rule.canonical())) {
                return Optional.of(rule.canonical());
            }
        }
        return Optional.empty();
    }

    public Optional<String> resolveBrand(String value) {
        if (value == null) {
            return Optional.empty();
        }
        String normalized = normalizeText(value);
        for (BrandRule rule : BRAND_RULES) {
            if (normalized.equals(rule.alias()) || normalized.equals(rule.canonical())) {
                return Optional.of(rule.canonical());
            }
        }
        return Optional.empty();
    }

    public Optional<String> resolveService(String value) {
        if (value == null) {
            return Optional.empty();
        }
        String normalized = normalizeText(value);
        String lower = normalized.toLowerCase(Locale.ROOT);
        if (normalized.equals("对公") || normalized.equals("企业业务") || normalized.equals("企业客户")) {
            return Optional.of("对公");
        }
        if (normalized.equals("对私") || normalized.equals("个人业务") || normalized.equals("个人客户")) {
            return Optional.of("对私");
        }
        if (normalized.equals("保管箱") || normalized.equals("保管箱业务") || normalized.equals("保险箱")) {
            return Optional.of("保管箱");
        }
        if (lower.equals("vip") || normalized.equals("贵宾")) {
            return Optional.of("VIP");
        }
        if (normalized.equals("自助") || normalized.equals("自助银行") || normalized.equals("自助设备")) {
            return Optional.of("自助");
        }
        return Optional.empty();
    }

    public Optional<String> resolveBranchType(String value) {
        if (value == null) {
            return Optional.empty();
        }
        String normalized = normalizeText(value).toLowerCase(Locale.ROOT);
        return switch (normalized) {
            case "branch", "网点", "营业网点", "支行", "分行" -> Optional.of("branch");
            case "atm", "atm机", "取款机", "自动柜员机", "自助银行" -> Optional.of("atm");
            case "all", "全部", "不限" -> Optional.of("all");
            default -> Optional.empty();
        };
    }

    public String explain(AiQueryFilters filters) {
        List<String> parts = new ArrayList<>();
        if (filters.district() != null) {
            parts.add(filters.district());
        }
        if (filters.brand() != null) {
            parts.add(BRAND_DISPLAY.getOrDefault(filters.brand(), filters.brand()));
        }
        if (filters.branchType() != null) {
            parts.add(switch (filters.branchType()) {
                case "atm" -> "ATM";
                case "all" -> "网点及 ATM";
                default -> "网点";
            });
        }
        parts.addAll(filters.serviceTypes());
        if (filters.openingHours() != null) {
            if (filters.openingHours().weekend()) {
                parts.add("周末营业");
            }
            if (filters.openingHours().holiday()) {
                parts.add("节假日营业");
            }
        }
        if (filters.priceRange() != null) {
            parts.add(priceLabel(filters.priceRange()));
        }
        if (filters.yearRange() != null) {
            parts.add(yearLabel(filters.yearRange()));
        }
        if (parts.isEmpty()) {
            return "未识别出可用的筛选条件";
        }
        return "解析为：" + String.join(" + ", parts);
    }

    public double confidence(AiQueryFilters filters) {
        int fields = filters.fieldCount();
        if (fields == 0) {
            return 0.0;
        }
        double score = Math.min(0.95, 0.45 + fields * 0.1);
        return Math.round(score * 100) / 100.0;
    }

    private static ParseResult emptyResult(List<String> unsupported) {
        AiQueryFilters filters = AiQueryFilters.empty();
        return new ParseResult(filters, "未识别出可用的筛选条件", 0.0, unsupported);
    }

    private static String normalizeText(String raw) {
        return raw == null ? "" : raw.trim().replace('\u3000', ' ');
    }

    private static String firstDistrict(String text) {
        for (DistrictRule rule : DISTRICT_RULES) {
            if (text.contains(rule.alias())) {
                return rule.canonical();
            }
        }
        return null;
    }

    private static String firstBrand(String text) {
        for (BrandRule rule : BRAND_RULES) {
            if (text.contains(rule.alias())) {
                return rule.canonical();
            }
        }
        return null;
    }

    private static String branchType(String text, String lower) {
        boolean atm = lower.contains("atm")
                || text.contains("取款机")
                || text.contains("自动柜员机")
                || text.contains("自助取款")
                || text.contains("自助银行");
        boolean branch = text.contains("网点")
                || text.contains("支行")
                || text.contains("分行")
                || text.contains("营业厅");
        if (atm && branch) {
            return "all";
        }
        if (atm) {
            return "atm";
        }
        return branch ? "branch" : null;
    }

    private static List<String> services(String text, String lower) {
        Set<String> found = new LinkedHashSet<>();
        if (text.contains("对公") || text.contains("企业业务") || text.contains("企业客户")) {
            found.add("对公");
        }
        if (text.contains("对私") || text.contains("个人业务") || text.contains("个人客户")) {
            found.add("对私");
        }
        if (text.contains("保管箱") || text.contains("保险箱")) {
            found.add("保管箱");
        }
        if (lower.contains("vip") || text.contains("贵宾")) {
            found.add("VIP");
        }
        if (text.contains("自助")) {
            found.add("自助");
        }
        List<String> ordered = new ArrayList<>();
        for (String service : SERVICE_ORDER) {
            if (found.contains(service)) {
                ordered.add(service);
            }
        }
        return ordered;
    }

    private static AiQueryFilters.OpeningHours openingHours(String text) {
        boolean weekendNegative = containsAny(
                text, "周末不营业", "周末休息", "周末休业", "周末闭店", "周六休息", "周日休息", "双休日休息");
        boolean holidayNegative = containsAny(text, "节假日不营业", "节假日休息", "节假日休业", "法定假日休息");

        boolean allDay = containsAny(text, "全年无休", "每日", "24小时", "7×24", "7x24", "七天");
        boolean weekend = !weekendNegative && (allDay || containsAny(
                text, "周末", "周六", "周日", "星期六", "星期天", "双休日"));
        boolean holiday = !holidayNegative && (allDay || containsAny(text, "节假日", "法定假日", "法定节假日"));
        if (!weekend && !holiday) {
            return null;
        }
        return new AiQueryFilters.OpeningHours(weekend, holiday);
    }

    private static AiQueryFilters.NumericRange priceRange(String text) {
        Matcher between = PRICE_BETWEEN.matcher(text);
        while (between.find()) {
            boolean leftWan = isWan(between.group(2));
            boolean rightWan = isWan(between.group(4));
            boolean yuan = between.group().contains("元");
            if (!leftWan && !rightWan && !yuan) {
                continue;
            }
            long left = toYuan(between.group(1), leftWan || rightWan);
            long right = toYuan(between.group(3), rightWan || leftWan);
            if (validPrice(left) && validPrice(right)) {
                return normalizeRange(left, right);
            }
        }

        Matcher belowSuffix = PRICE_BELOW_SUFFIX.matcher(text);
        if (belowSuffix.find()) {
            long value = toYuan(belowSuffix.group(1), isWan(belowSuffix.group(2)));
            if (validPrice(value)) {
                return new AiQueryFilters.NumericRange(0L, value);
            }
        }
        Matcher belowPrefix = PRICE_BELOW_PREFIX.matcher(text);
        if (belowPrefix.find()) {
            long value = toYuan(belowPrefix.group(1), isWan(belowPrefix.group(2)));
            if (validPrice(value)) {
                return new AiQueryFilters.NumericRange(0L, value);
            }
        }

        Matcher aboveSuffix = PRICE_ABOVE_SUFFIX.matcher(text);
        if (aboveSuffix.find()) {
            long value = toYuan(aboveSuffix.group(1), isWan(aboveSuffix.group(2)));
            if (validPrice(value)) {
                return new AiQueryFilters.NumericRange(value, null);
            }
        }
        Matcher abovePrefix = PRICE_ABOVE_PREFIX.matcher(text);
        if (abovePrefix.find()) {
            long value = toYuan(abovePrefix.group(1), isWan(abovePrefix.group(2)));
            if (validPrice(value)) {
                return new AiQueryFilters.NumericRange(value, null);
            }
        }
        return null;
    }

    private static AiQueryFilters.NumericRange yearRange(String text) {
        Matcher between = YEAR_BETWEEN.matcher(text);
        if (between.find()) {
            long left = Long.parseLong(between.group(1));
            long right = Long.parseLong(between.group(2));
            if (validYear(left) && validYear(right)) {
                return normalizeRange(left, right);
            }
        }
        Matcher after = YEAR_AFTER.matcher(text);
        if (after.find()) {
            long value = Long.parseLong(after.group(1));
            if (validYear(value)) {
                return new AiQueryFilters.NumericRange(value, null);
            }
        }
        Matcher before = YEAR_BEFORE.matcher(text);
        if (before.find()) {
            long value = Long.parseLong(before.group(1));
            if (validYear(value)) {
                return new AiQueryFilters.NumericRange(null, value);
            }
        }
        return null;
    }

    private static boolean isWan(String unit) {
        return unit != null && (unit.equals("万") || unit.equalsIgnoreCase("w"));
    }

    private static long toYuan(String number, boolean wan) {
        double value = Double.parseDouble(number);
        double multiplier = wan ? WAN : 1.0;
        return Math.round(value * multiplier);
    }

    private static boolean validPrice(long value) {
        return value > 0 && value <= MAX_PRICE;
    }

    private static boolean validYear(long value) {
        return value >= MIN_YEAR && value <= MAX_YEAR;
    }

    private static AiQueryFilters.NumericRange normalizeRange(long left, long right) {
        long min = Math.min(left, right);
        long max = Math.max(left, right);
        return new AiQueryFilters.NumericRange(min, max);
    }

    private static String priceLabel(AiQueryFilters.NumericRange range) {
        Long min = range.min();
        Long max = range.max();
        if (min != null && min == 0 && max != null) {
            return formatWan(max) + "以下";
        }
        if (min != null && max != null) {
            return formatWan(min) + "–" + formatWan(max);
        }
        if (max != null) {
            return formatWan(max) + "以下";
        }
        return formatWan(min) + "以上";
    }

    private static String yearLabel(AiQueryFilters.NumericRange range) {
        Long min = range.min();
        Long max = range.max();
        if (min != null && max != null) {
            return min + "–" + max + " 年建成";
        }
        if (min != null) {
            return min + " 年后建成";
        }
        return max + " 年前建成";
    }

    private static String formatWan(long value) {
        if (value % WAN == 0) {
            return (value / WAN) + " 万";
        }
        return String.format(Locale.ROOT, "%.1f 万", value / (double) WAN);
    }

    private static boolean containsAny(String text, String... terms) {
        for (String term : terms) {
            if (text.contains(term)) {
                return true;
            }
        }
        return false;
    }

    public record ParseResult(
            AiQueryFilters filters,
            String explanation,
            double confidence,
            List<String> unsupported) {
    }

    private record DistrictRule(String alias, String canonical) {
    }

    private record BrandRule(String alias, String canonical) {
    }
}
