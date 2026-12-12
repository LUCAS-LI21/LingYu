package com.poiintel.seed;

import java.io.InputStream;
import java.util.ArrayList;
import java.util.List;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.core.io.ClassPathResource;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.poiintel.poi.Districts;

import lombok.RequiredArgsConstructor;

/** 首次启动导入 OSM 种子数据（ODbL）；只导入名称/地址/坐标，无来源的价格与年份保持空值。 */
@Component
@RequiredArgsConstructor
public class SeedRunner implements ApplicationRunner {

    private static final Logger log = LoggerFactory.getLogger(SeedRunner.class);

    private final JdbcTemplate jdbcTemplate;
    private final ObjectMapper objectMapper;

    @Override
    public void run(ApplicationArguments args) throws Exception {
        Integer existing = jdbcTemplate.queryForObject(
                "SELECT (SELECT COUNT(*) FROM poi_bank) + (SELECT COUNT(*) FROM poi_community)", Integer.class);
        if (existing != null && existing > 0) {
            log.info("[seed] 已存在 {} 条 POI，跳过导入", existing);
            return;
        }

        try (InputStream in = new ClassPathResource("seed/pois.json").getInputStream()) {
            JsonNode root = objectMapper.readTree(in);
            JsonNode pois = root.path("pois");
            if (!pois.isArray() || pois.isEmpty()) {
                log.warn("[seed] 种子文件为空，跳过");
                return;
            }

            List<Object[]> banks = new ArrayList<>();
            List<Object[]> communities = new ArrayList<>();

            for (JsonNode node : pois) {
                String type = node.path("type").asText();
                double lng = node.path("lng").asDouble();
                double lat = node.path("lat").asDouble();
                String district = Districts.nearest(lng, lat);
                String name = node.path("name").asText("").trim();
                if (name.isEmpty()) {
                    continue;
                }

                if ("bank".equals(type)) {
                    banks.add(new Object[]{
                            node.path("id").asText(),
                            name,
                            node.path("brand").asText(""),
                            node.path("branchType").asText("branch"),
                            node.path("address").asText(""),
                            district,
                            lng,
                            lat,
                            node.path("phone").asText(""),
                            node.path("openingHours").asText(""),
                            node.path("source").asText("OpenStreetMap"),
                            node.path("license").asText("ODbL"),
                            node.path("sourceLevel").asText("L1")
                    });
                } else if ("community".equals(type)) {
                    communities.add(new Object[]{
                            node.path("id").asText(),
                            name,
                            node.path("address").asText(""),
                            district,
                            lng,
                            lat,
                            null,
                            null,
                            null,
                            node.path("source").asText("OpenStreetMap"),
                            node.path("license").asText("ODbL"),
                            node.path("sourceLevel").asText("L1")
                    });
                }
            }

            jdbcTemplate.batchUpdate("""
                    INSERT INTO poi_bank
                        (id, name, brand, branch_type, address, district, lng, lat, phone, opening_hours,
                         source, license, source_level)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    ON DUPLICATE KEY UPDATE name = VALUES(name)
                    """, banks);

            jdbcTemplate.batchUpdate("""
                    INSERT INTO poi_community
                        (id, name, address, district, lng, lat, built_year, avg_price_demo, property_fee,
                         source, license, source_level, demo_attributes)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)
                    ON DUPLICATE KEY UPDATE name = VALUES(name)
                    """, communities);

            log.info("[seed] 导入完成：银行 {} 条，小区 {} 条", banks.size(), communities.size());
        }
    }
}
