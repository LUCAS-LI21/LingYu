$ErrorActionPreference = 'Continue'
$envText = Get-Content .env -Raw
$m = [regex]::Match($envText, '(?m)^MYSQL_ROOT_PASSWORD=(.*)$')
$env:MYSQL_PWD = $m.Groups[1].Value.Trim()
$grids = (mysql --host=127.0.0.1 --port=3307 --user=root --default-character-set=utf8mb4 -D poi_intel -N -B -e "SELECT COUNT(*) FROM hot_region;")
$queries = (mysql --host=127.0.0.1 --port=3307 --user=root --default-character-set=utf8mb4 -D poi_intel -N -B -e "SELECT SUM(query_count) FROM hot_region;")

Write-Host ''
Write-Host '  邻域 POI 情报系统 · E10 热点网格（query_log 聚合）' -ForegroundColor Cyan
Write-Host '  连接：127.0.0.1:3307 / poi_intel（docker compose MySQL）' -ForegroundColor DarkGray
Write-Host ''
Write-Host '  PS> hot_region 优先级 Top 10' -ForegroundColor Yellow
mysql --host=127.0.0.1 --port=3307 --user=root --default-character-set=utf8mb4 -D poi_intel -t -e "SELECT id, grid, stat_date, query_count, zero_result_count, priority FROM hot_region ORDER BY priority DESC, id LIMIT 10;"
Write-Host ''
Write-Host "  PS> 热点汇总（grids=$grids / queries=$queries）" -ForegroundColor Yellow
mysql --host=127.0.0.1 --port=3307 --user=root --default-character-set=utf8mb4 -D poi_intel -t -e "SELECT COUNT(*) AS grids, MAX(priority) AS max_priority, SUM(query_count) AS queries FROM hot_region;"
Write-Host ''
Write-Host '  判定：网格按 priority 排序；priority 由查询量与零结果加权，驱动 hotspot 类型抓取任务。' -ForegroundColor Green
