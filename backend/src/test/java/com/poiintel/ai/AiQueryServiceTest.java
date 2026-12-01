package com.poiintel.ai;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.poiintel.agent.DeepSeekClient;

class AiQueryServiceTest {

    private final ObjectMapper objectMapper = new ObjectMapper();

    @Test
    @DisplayName("规则能解析时不调用 LLM")
    void rulePathDoesNotCallLlm() {
        StubClient client = new StubClient(true, null, null);
        AiQueryService service = new AiQueryService(new RuleQueryParser(), client, objectMapper);

        AiQueryResponse response = service.parse("福田区周末营业的建行");

        assertEquals("rule", response.engine());
        assertEquals("福田区", response.filters().district());
        assertEquals(0, client.calls);
    }

    @Test
    @DisplayName("规则无法解析且配置 Key 时才调用 LLM，并清洗输出")
    void llmPathSanitizesJson() {
        StubClient client = new StubClient(true, """
                ```json
                {
                  "filters": {
                    "district": "南山区",
                    "brand": "招商银行",
                    "branchType": "atm",
                    "serviceTypes": ["对私", "不存在的服务"],
                    "openingHours": {"weekend": true},
                    "priceRange": {"min": 0, "max": 50000}
                  }
                }
                ```
                """, null);
        AiQueryService service = new AiQueryService(new RuleQueryParser(), client, objectMapper);

        AiQueryResponse response = service.parse("帮我找点好吃的");

        assertEquals("llm", response.engine());
        assertEquals(1, client.calls);
        assertEquals("南山区", response.filters().district());
        assertEquals("招商银行", response.filters().brand());
        assertEquals("atm", response.filters().branchType());
        assertEquals(1, response.filters().serviceTypes().size());
        assertEquals("对私", response.filters().serviceTypes().get(0));
        assertTrue(response.filters().openingHours().weekend());
        assertEquals(50_000L, response.filters().priceRange().max());
    }

    @Test
    @DisplayName("LLM 失败自动回退规则引擎，不抛异常")
    void llmFailureFallsBack() {
        StubClient client = new StubClient(true, null, new IllegalStateException("timeout"));
        AiQueryService service = new AiQueryService(new RuleQueryParser(), client, objectMapper);

        AiQueryResponse response = service.parse("帮我找点好吃的");

        assertEquals("rule", response.engine());
        assertEquals(1, client.calls);
        assertEquals(0.0, response.confidence());
        assertTrue(!response.filters().hasAny());
    }

    @Test
    @DisplayName("无 DEEPSEEK Key 时规则引擎照常工作")
    void noKeyUsesRulesOnly() {
        StubClient client = new StubClient(false, null, null);
        AiQueryService service = new AiQueryService(new RuleQueryParser(), client, objectMapper);

        AiQueryResponse response = service.parse("宝安 5 万以下的小区");

        assertEquals("rule", response.engine());
        assertEquals(0, client.calls);
        assertEquals(50_000L, response.filters().priceRange().max());
    }

    @Test
    @DisplayName("LLM 返回 SQL 片段等非法值被丢弃，回落规则")
    void invalidLlmValuesAreIgnored() {
        StubClient client = new StubClient(true, """
                {"district":"福田区'; DROP TABLE poi_bank; --","brand":"不存在的银行"}
                """, null);
        AiQueryService service = new AiQueryService(new RuleQueryParser(), client, objectMapper);

        AiQueryResponse response = service.parse("帮我查一下");

        assertEquals("rule", response.engine());
        assertNull(response.filters().district());
        assertNull(response.filters().brand());
    }

    private static final class StubClient extends DeepSeekClient {

        private final boolean enabled;
        private final String payload;
        private final RuntimeException failure;
        private int calls;

        private StubClient(boolean enabled, String payload, RuntimeException failure) {
            super(new ObjectMapper());
            this.enabled = enabled;
            this.payload = payload;
            this.failure = failure;
        }

        @Override
        public boolean enabled() {
            return enabled;
        }

        @Override
        public ChatResult chatJson(String system, String user, int maxTokens) {
            calls++;
            if (failure != null) {
                throw failure;
            }
            return new ChatResult(payload, 0, 0, 0);
        }
    }
}
