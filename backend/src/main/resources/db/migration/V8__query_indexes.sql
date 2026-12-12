-- 查询性能索引：覆盖列表、统计、闭环与后台审核的常用过滤条件。
CREATE INDEX idx_bank_status_district ON poi_bank (status, district);
CREATE INDEX idx_bank_status_brand ON poi_bank (status, brand);
CREATE INDEX idx_comm_status_district ON poi_community (status, district);
CREATE INDEX idx_comm_status_price ON poi_community (status, avg_price);
CREATE INDEX idx_feedback_status_created ON feedback (status, created_at);
CREATE INDEX idx_hot_priority ON hot_region (priority);
CREATE INDEX idx_job_status_id ON ingest_job (status, id);
