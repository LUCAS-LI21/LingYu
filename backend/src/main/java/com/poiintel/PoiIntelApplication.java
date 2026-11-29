package com.poiintel;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.scheduling.annotation.EnableAsync;
import org.springframework.scheduling.annotation.EnableScheduling;

import io.swagger.v3.oas.annotations.OpenAPIDefinition;
import io.swagger.v3.oas.annotations.enums.SecuritySchemeType;
import io.swagger.v3.oas.annotations.info.Info;
import io.swagger.v3.oas.annotations.security.SecurityScheme;
import io.swagger.v3.oas.annotations.tags.Tag;

/**
 * OpenAPI 元信息唯一来源：/v3/api-docs 由控制器注解 + 本类定义生成，
 * 文档产物（docs/api/openapi.yaml）通过 scripts/export-openapi.mjs 导出，不手写维护。
 */
@OpenAPIDefinition(
        info = @Info(
                title = "邻域 POI 情报系统 API",
                version = "0.1.0",
                description = "银行/小区 POI 采集与查询系统。统一响应体 {code, message, data}，code=0 表示成功。"
                        + "运营接口（/api/v1/admin/**）需 Authorization: Bearer <token>。"
                        + "坐标存储为 WGS-84，高德相关接口内部转换 GCJ-02，L2 实时数据不落库。"),
        tags = {
                @Tag(name = "poi", description = "公开查询：点位、统计、热点、待定位小区、存量用地"),
                @Tag(name = "live", description = "L2 实时层（高德，即取即显、不落库）"),
                @Tag(name = "feedback", description = "用户反馈：纠错、关闭、新增"),
                @Tag(name = "auth", description = "运营鉴权"),
                @Tag(name = "reference-price", description = "二手房参考价（政府开放数据）"),
                @Tag(name = "admin", description = "运营接口（需 Bearer token）"),
                @Tag(name = "agent", description = "数据接入 Agent（需 Bearer token）")
        })
@SecurityScheme(
        name = "bearerAuth",
        type = SecuritySchemeType.HTTP,
        scheme = "bearer",
        bearerFormat = "token",
        description = "POST /api/v1/auth/login 获取 token，按 Authorization: Bearer <token> 传递")
@EnableAsync
@EnableScheduling
@SpringBootApplication
public class PoiIntelApplication {

    public static void main(String[] args) {
        SpringApplication.run(PoiIntelApplication.class, args);
    }
}
