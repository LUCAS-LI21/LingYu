package com.poiintel.common;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import org.junit.jupiter.api.Test;

class RobotsTxtTest {

    @Test
    void respectsDisallowAndLongestAllow() {
        String text = """
                User-agent: *
                Disallow: /api/
                Allow: /api/public/
                Disallow: /private
                Crawl-delay: 2
                """;
        RobotsTxt robots = RobotsTxt.parse(text, "LingYuBot/1.0");
        assertFalse(robots.allowed("/api/interpreter"));
        assertTrue(robots.allowed("/api/public/health"));
        assertFalse(robots.allowed("/private/page"));
        assertTrue(robots.allowed("/about"));
        assertEquals(2, robots.crawlDelaySeconds());
    }

    @Test
    void agentSpecificGroupCombinesWithWildcard() {
        String text = """
                User-agent: OtherBot
                Disallow: /all

                User-agent: LingYuBot
                Disallow: /secret

                User-agent: *
                Disallow: /tmp
                """;
        RobotsTxt robots = RobotsTxt.parse(text, "LingYuBot/1.0");
        assertTrue(robots.allowed("/all"));
        assertFalse(robots.allowed("/secret/1"));
        assertFalse(robots.allowed("/tmp/x"));
    }

    @Test
    void emptyRulesAllowEverything() {
        assertTrue(RobotsTxt.allowAll().allowed("/anything"));
        assertTrue(RobotsTxt.parse("", "bot").allowed("/anything"));
    }
}
