package com.poiintel.common;

import java.util.ArrayList;
import java.util.List;
import java.util.Locale;

/**
 * robots.txt 最小实现：支持 User-agent、Allow、Disallow、Crawl-delay。
 * 规则按最长匹配生效，同长度 Allow 优先；未匹配默认允许。
 */
public final class RobotsTxt {

    private static final RobotsTxt EMPTY = new RobotsTxt(List.of(), 0);

    private final List<Rule> rules;
    private final int crawlDelaySeconds;

    private RobotsTxt(List<Rule> rules, int crawlDelaySeconds) {
        this.rules = rules;
        this.crawlDelaySeconds = crawlDelaySeconds;
    }

    public static RobotsTxt allowAll() {
        return EMPTY;
    }

    public static RobotsTxt parse(String text, String agent) {
        if (text == null || text.isBlank()) {
            return EMPTY;
        }
        String normalizedAgent = (agent == null ? "" : agent).toLowerCase(Locale.ROOT);
        List<Group> groups = parseGroups(text);
        List<Rule> rules = new ArrayList<>();
        int delay = 0;
        for (Group group : groups) {
            boolean matches = group.agents.stream().anyMatch(a ->
                    "*".equals(a) || normalizedAgent.contains(a));
            if (!matches) {
                continue;
            }
            rules.addAll(group.rules);
            delay = Math.max(delay, group.crawlDelaySeconds);
        }
        return new RobotsTxt(List.copyOf(rules), delay);
    }

    private static List<Group> parseGroups(String text) {
        List<Group> groups = new ArrayList<>();
        Group current = null;
        for (String raw : text.split("\\r?\\n")) {
            String line = raw.split("#", 2)[0].trim();
            if (line.isEmpty()) {
                if (current != null && !current.agents.isEmpty()) {
                    groups.add(current);
                }
                current = null;
                continue;
            }
            int colon = line.indexOf(':');
            if (colon <= 0) {
                continue;
            }
            String key = line.substring(0, colon).trim().toLowerCase(Locale.ROOT);
            String value = line.substring(colon + 1).trim();
            if ("user-agent".equals(key)) {
                if (current == null || !current.rules.isEmpty() || current.crawlDelaySeconds > 0) {
                    if (current != null && !current.agents.isEmpty()) {
                        groups.add(current);
                    }
                    current = new Group();
                }
                current.agents.add(value.toLowerCase(Locale.ROOT));
            } else if (current != null) {
                if ("disallow".equals(key) || "allow".equals(key)) {
                    current.rules.add(new Rule("allow".equals(key), value));
                } else if ("crawl-delay".equals(key)) {
                    try {
                        current.crawlDelaySeconds = Math.max(0, Integer.parseInt(value));
                    } catch (NumberFormatException ignored) {
                        // 非法 Crawl-delay 忽略
                    }
                }
            }
        }
        if (current != null && !current.agents.isEmpty()) {
            groups.add(current);
        }
        return groups;
    }

    public boolean allowed(String path) {
        String target = path == null || path.isBlank() ? "/" : path;
        int bestLength = -1;
        boolean bestAllow = true;
        for (Rule rule : rules) {
            if (rule.path.isEmpty()) {
                continue;
            }
            if (!target.startsWith(rule.path)) {
                continue;
            }
            if (rule.path.length() > bestLength
                    || (rule.path.length() == bestLength && rule.allow && !bestAllow)) {
                bestLength = rule.path.length();
                bestAllow = rule.allow;
            }
        }
        return bestAllow;
    }

    public int crawlDelaySeconds() {
        return crawlDelaySeconds;
    }

    private static final class Group {
        private final List<String> agents = new ArrayList<>();
        private final List<Rule> rules = new ArrayList<>();
        private int crawlDelaySeconds;
    }

    private record Rule(boolean allow, String path) {
    }
}
