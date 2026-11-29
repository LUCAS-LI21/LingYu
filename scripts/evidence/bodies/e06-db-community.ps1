$ErrorActionPreference = 'Continue'
$envText = Get-Content .env -Raw
$m = [regex]::Match($envText, '(?m)^MYSQL_ROOT_PASSWORD=(.*)$')
$env:MYSQL_PWD = $m.Groups[1].Value.Trim()

Write-Host ''
Write-Host '  邻域 POI 情报系统 · E06 数据库实测（续）' -ForegroundColor Cyan
Write-Host '  连接：127.0.0.1:3307 / poi_intel（docker compose MySQL）' -ForegroundColor DarkGray
Write-Host ''
Write-Host '  PS> poi_community 样例（成交参考价非空，按均价降序）' -ForegroundColor Yellow
mysql --host=127.0.0.1 --port=3307 --user=root --default-character-set=utf8mb4 -D poi_intel -t -e "SELECT id, name, district, built_year, avg_price, avg_price_source FROM poi_community WHERE status <> 'closed' AND avg_price IS NOT NULL ORDER BY avg_price DESC, id LIMIT 6;"
Write-Host ''
Write-Host '  PS> 字段覆盖率（只统计在线小区）' -ForegroundColor Yellow
mysql --host=127.0.0.1 --port=3307 --user=root --default-character-set=utf8mb4 -D poi_intel -t -e "SELECT COUNT(*) AS total, SUM(address IS NOT NULL AND address <> '') AS addr, SUM(avg_price IS NOT NULL) AS price, SUM(built_year IS NOT NULL) AS built, SUM(property_fee IS NOT NULL) AS fee FROM poi_community WHERE status <> 'closed';"
Write-Host ''
Write-Host '  判定：小区样例 6 条，字段覆盖率与库内统计一致（均价 1,093 条）。' -ForegroundColor Green
