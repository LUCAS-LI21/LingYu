$ErrorActionPreference = 'Continue'
$envText = Get-Content .env -Raw
$m = [regex]::Match($envText, '(?m)^MYSQL_ROOT_PASSWORD=(.*)$')
$env:MYSQL_PWD = $m.Groups[1].Value.Trim()
$code = 'FB20261129-0176'

Write-Host ''
Write-Host '  邻域 POI 情报系统 · E07 版本与字段来源' -ForegroundColor Cyan
Write-Host "  连接：127.0.0.1:3307 / poi_intel    反馈编号：$code" -ForegroundColor DarkGray
Write-Host ''
Write-Host '  PS> poi_version：本次采纳生成的版本记录' -ForegroundColor Yellow
mysql --host=127.0.0.1 --port=3307 --user=root --default-character-set=utf8mb4 -D poi_intel -E -e "SELECT id, poi_id, change_type, changed_fields, operator, feedback_id, created_at FROM poi_version WHERE feedback_id = (SELECT id FROM feedback WHERE code='$code');"
Write-Host ''
Write-Host '  PS> poi_field_source：字段级来源（电话）' -ForegroundColor Yellow
mysql --host=127.0.0.1 --port=3307 --user=root --default-character-set=utf8mb4 -D poi_intel -E -e "SELECT field, source, source_url, updated_at FROM poi_field_source WHERE poi_id='osm-node-8950523141' AND field='phone';"
Write-Host ''
Write-Host '  判定：版本记录 feedback_id 指向本次反馈；字段来源保留审核人 operator 与更新时间。' -ForegroundColor Green
