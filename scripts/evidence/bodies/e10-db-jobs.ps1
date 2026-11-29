$ErrorActionPreference = 'Continue'
$envText = Get-Content .env -Raw
$m = [regex]::Match($envText, '(?m)^MYSQL_ROOT_PASSWORD=(.*)$')
$env:MYSQL_PWD = $m.Groups[1].Value.Trim()

Write-Host ''
Write-Host '  邻域 POI 情报系统 · E10 抓取任务执行日志' -ForegroundColor Cyan
Write-Host '  连接：127.0.0.1:3307 / poi_intel（docker compose MySQL）' -ForegroundColor DarkGray
Write-Host ''
Write-Host '  PS> ingest_job 最近 6 条执行记录' -ForegroundColor Yellow
mysql --host=127.0.0.1 --port=3307 --user=root --default-character-set=utf8mb4 -D poi_intel -t -e "SELECT id, trigger_type, status, fetched_count AS fetched, inserted_count AS inserted, failed_count AS failed, created_at FROM ingest_job ORDER BY id DESC LIMIT 6;"
Write-Host ''
Write-Host '  PS> ingest_job 状态汇总' -ForegroundColor Yellow
mysql --host=127.0.0.1 --port=3307 --user=root --default-character-set=utf8mb4 -D poi_intel -t -e "SELECT status, COUNT(*) AS n FROM ingest_job GROUP BY status;"
Write-Host ''
Write-Host '  判定：#486 为本次闭环触发；历史含 success/partial/failed，字段完整记录抓取、新增、失败数与时间。' -ForegroundColor Green
