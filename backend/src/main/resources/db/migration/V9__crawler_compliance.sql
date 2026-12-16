-- 数据源合规元数据与采集审计。
ALTER TABLE ds_source
    ADD COLUMN license VARCHAR(128) NOT NULL DEFAULT '',
    ADD COLUMN crawl_policy VARCHAR(32) NOT NULL DEFAULT 'rate_limited';

UPDATE ds_source SET license = 'ODbL 1.0', crawl_policy = 'api_policy' WHERE code = 'osm_overpass';
UPDATE ds_source SET license = '公开经营信息（银行官网）', crawl_policy = 'robots_respected' WHERE code LIKE 'bank_%';
UPDATE ds_source SET license = '政府开放数据许可', crawl_policy = 'open_data_terms' WHERE code LIKE 'sz_%';
UPDATE ds_source SET license = '高德服务协议（仅实时展示）', crawl_policy = 'display_only' WHERE code = 'amap_live';
UPDATE ds_source SET license = 'Esri 授权（仅底图展示）', crawl_policy = 'display_only' WHERE code = 'esri_tiles';
UPDATE ds_source SET license = '用户授权（可撤回）', crawl_policy = 'none' WHERE code = 'user_feedback';

CREATE TABLE crawl_audit (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    source_code VARCHAR(64) NOT NULL,
    host VARCHAR(255) NOT NULL,
    path VARCHAR(512) NOT NULL,
    method VARCHAR(8) NOT NULL,
    policy VARCHAR(32) NOT NULL,
    allowed TINYINT(1) NOT NULL,
    robots_status INT NULL,
    robots_allowed TINYINT(1) NULL,
    http_status INT NULL,
    duration_ms INT NULL,
    error VARCHAR(255) NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_crawl_created (created_at),
    INDEX idx_crawl_source (source_code, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
