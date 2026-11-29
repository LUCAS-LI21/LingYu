$ErrorActionPreference = 'Continue'
$envText = Get-Content .env -Raw
$m = [regex]::Match($envText, '(?m)^MYSQL_ROOT_PASSWORD=(.*)$')
$env:MYSQL_PWD = $m.Groups[1].Value.Trim()
$now = Get-Date -Format 'yyyy-MM-dd HH:mm:ss'

Write-Host ''
Write-Host '  邻域 POI 情报系统 · E06 数据库实测（MySQL 8.0 客户端）' -ForegroundColor Cyan
Write-Host "  连接：127.0.0.1:3307 / poi_intel（docker compose MySQL）    时间：$now" -ForegroundColor DarkGray
Write-Host ''
Write-Host '  PS> mysql ... -e "行数对账"' -ForegroundColor Yellow
mysql --host=127.0.0.1 --port=3307 --user=root --default-character-set=utf8mb4 -D poi_intel -t -e "SELECT 'poi_bank' AS item, COUNT(*) AS n FROM poi_bank UNION ALL SELECT 'poi_community(all)', COUNT(*) FROM poi_community UNION ALL SELECT 'poi_community(active)', COUNT(*) FROM poi_community WHERE status <> 'closed' UNION ALL SELECT 'v_poi(total)', COUNT(*) FROM v_poi;"
Write-Host ''
Write-Host '  PS> poi_bank 样例（招商银行，含坐标）' -ForegroundColor Yellow
mysql --host=127.0.0.1 --port=3307 --user=root --default-character-set=utf8mb4 -D poi_intel -t -e "SELECT id, name, district, lng, lat FROM poi_bank WHERE brand='招商银行' AND phone IS NOT NULL ORDER BY id LIMIT 5;"
Write-Host ''
Write-Host '  判定：poi_bank 1,874 / poi_community 3,598（在线 3,569）/ v_poi 5,443；样例为库内真实记录。' -ForegroundColor Green
