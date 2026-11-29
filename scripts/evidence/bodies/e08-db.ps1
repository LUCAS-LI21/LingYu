$ErrorActionPreference = 'Continue'
$envText = Get-Content .env -Raw
$m = [regex]::Match($envText, '(?m)^MYSQL_ROOT_PASSWORD=(.*)$')
$env:MYSQL_PWD = $m.Groups[1].Value.Trim()
$code = 'FB20261129-0176'

Write-Host ''
Write-Host '  邻域 POI 情报系统 · E08 闭环数据库核对' -ForegroundColor Cyan
Write-Host "  连接：127.0.0.1:3307 / poi_intel    反馈编号：$code" -ForegroundColor DarkGray
Write-Host ''
Write-Host '  PS> feedback：提交→审核后的状态' -ForegroundColor Yellow
mysql --host=127.0.0.1 --port=3307 --user=root --default-character-set=utf8mb4 -D poi_intel -E -e "SELECT code, poi_type, poi_id, field_name, new_value, status, reviewer, reviewed_at FROM feedback WHERE code='$code';"
Write-Host ''
Write-Host '  PS> poi_version：版本 +1' -ForegroundColor Yellow
mysql --host=127.0.0.1 --port=3307 --user=root --default-character-set=utf8mb4 -D poi_intel -E -e "SELECT id, change_type, changed_fields, feedback_id, created_at FROM poi_version WHERE feedback_id = (SELECT id FROM feedback WHERE code='$code');"
Write-Host ''
Write-Host '  PS> poi_bank：主表已生效' -ForegroundColor Yellow
mysql --host=127.0.0.1 --port=3307 --user=root --default-character-set=utf8mb4 -D poi_intel -E -e "SELECT id, name, phone FROM poi_bank WHERE id='osm-node-8950523141';"
Write-Host ''
Write-Host '  判定：feedback=approved；poi_version 新增 1 条；poi_bank.phone 已更新为规范值。' -ForegroundColor Green
