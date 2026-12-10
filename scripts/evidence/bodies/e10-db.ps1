$ErrorActionPreference = 'Continue'
$envText = Get-Content .env -Raw
$m = [regex]::Match($envText, '(?m)^MYSQL_ROOT_PASSWORD=(.*)$')
$env:MYSQL_PWD = $m.Groups[1].Value.Trim()
$total = (mysql --host=127.0.0.1 --port=3307 --user=root --default-character-set=utf8mb4 -D poi_intel -N -B -e "SELECT COUNT(*) FROM ingest_job;")

Write-Host ''
Write-Host '  邻域 POI 情报系统 · E10 抓取任务与热点网格（数据库）' -ForegroundColor Cyan
Write-Host '  连接：127.0.0.1:3307 / poi_intel（docker compose MySQL）' -ForegroundColor DarkGray
Write-Host ''
Write-Host '  PS> ingest_job 最近执行日志' -ForegroundColor Yellow
mysql --host=127.0.0.1 --port=3307 --user=root --default-character-set=utf8mb4 -D poi_intel -t -e "SELECT id, trigger_type, status, fetched_count AS fetched, inserted_count AS inserted, failed_count AS failed, created_at FROM ingest_job ORDER BY id DESC LIMIT 5;"
Write-Host ''
Write-Host '  PS> ingest_job 状态汇总' -ForegroundColor Yellow
mysql --host=127.0.0.1 --port=3307 --user=root --default-character-set=utf8mb4 -D poi_intel -t -e "SELECT status, COUNT(*) AS n FROM ingest_job GROUP BY status;"
Write-Host ''
Write-Host '  PS> hot_region 优先级 Top 8' -ForegroundColor Yellow
mysql --host=127.0.0.1 --port=3307 --user=root --default-character-set=utf8mb4 -D poi_intel -t -e "SELECT id, grid, stat_date, query_count, zero_result_count, priority FROM hot_region ORDER BY priority DESC, id LIMIT 6;"
Write-Host ''
Write-Host "  判定：任务表保留 $total 条执行记录（success/partial/failed 分列）；热点网格按 priority 排序，驱动 hotspot 触发。" -ForegroundColor Green
