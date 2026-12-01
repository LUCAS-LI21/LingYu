package com.poiintel.ai;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.validation.beanvalidation.LocalValidatorFactoryBean;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.poiintel.agent.DeepSeekClient;
import com.poiintel.common.AnonymousRateLimiter;
import com.poiintel.common.GlobalExceptionHandler;

class AiQueryControllerTest {

    private MockMvc mockMvc;
    private AnonymousRateLimiter limiter;

    @BeforeEach
    void setUp() {
        ObjectMapper objectMapper = new ObjectMapper();
        DeepSeekClient client = new DeepSeekClient(objectMapper) {
            @Override
            public boolean enabled() {
                return false;
            }
        };
        AiQueryService service = new AiQueryService(new RuleQueryParser(), client, objectMapper);
        limiter = new AnonymousRateLimiter();
        ReflectionTestUtils.setField(limiter, "aiQueryPerMinute", 3);

        LocalValidatorFactoryBean validator = new LocalValidatorFactoryBean();
        validator.afterPropertiesSet();
        mockMvc = MockMvcBuilders
                .standaloneSetup(new AiQueryController(service, limiter))
                .setControllerAdvice(new GlobalExceptionHandler())
                .setValidator(validator)
                .build();
    }

    @Test
    @DisplayName("POST /api/v1/ai/query 返回结构化筛选条件")
    void returnsFilters() throws Exception {
        mockMvc.perform(post("/api/v1/ai/query")
                        .contentType("application/json")
                        .content("{\"text\":\"福田区周末营业的建行\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.code").value(0))
                .andExpect(jsonPath("$.data.engine").value("rule"))
                .andExpect(jsonPath("$.data.filters.district").value("福田区"))
                .andExpect(jsonPath("$.data.filters.brand").value("中国建设银行"))
                .andExpect(jsonPath("$.data.filters.openingHours.weekend").value(true))
                .andExpect(jsonPath("$.data.explanation").value("解析为：福田区 + 建设银行 + 周末营业"));
    }

    @Test
    @DisplayName("空文本与超长文本返回 400")
    void rejectsInvalidText() throws Exception {
        mockMvc.perform(post("/api/v1/ai/query")
                        .contentType("application/json")
                        .content("{\"text\":\"  \"}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value(400));

        String tooLong = "建".repeat(201);
        mockMvc.perform(post("/api/v1/ai/query")
                        .contentType("application/json")
                        .content("{\"text\":\"" + tooLong + "\"}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value(400));
    }

    @Test
    @DisplayName("同一 IP 超过 3 次/分钟返回 429")
    void rateLimit() throws Exception {
        for (int i = 0; i < 3; i++) {
            mockMvc.perform(post("/api/v1/ai/query")
                            .contentType("application/json")
                            .content("{\"text\":\"建行\"}"))
                    .andExpect(status().isOk());
        }

        mockMvc.perform(post("/api/v1/ai/query")
                        .contentType("application/json")
                        .content("{\"text\":\"建行\"}"))
                .andExpect(status().isTooManyRequests())
                .andExpect(jsonPath("$.code").value(429));
    }
}
