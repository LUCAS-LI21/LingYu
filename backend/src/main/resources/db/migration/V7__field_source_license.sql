-- 字段级来源补许可列：新增/修改字段时必须同时写入 source、source_url、license
ALTER TABLE poi_field_source
  ADD COLUMN license VARCHAR(32) NOT NULL DEFAULT '' COMMENT '来源许可/授权说明' AFTER source_url;
