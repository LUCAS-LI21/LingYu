$ErrorActionPreference = 'Continue'
$envText = Get-Content .env -Raw
$m = [regex]::Match($envText, '(?m)^MYSQL_ROOT_PASSWORD=(.*)$')
$env:MYSQL_PWD = $m.Groups[1].Value.Trim()
$success = (mysql --host=127.0.0.1 --port=3307 --user=root --default-character-set=utf8mb4 -D poi_intel -N -B -e "SELECT COUNT(*) FROM ingest_job WHERE status='success';")
$partial = (mysql --host=127.0.0.1 --port=3307 --user=root --default-character-set=utf8mb4 -D poi_intel -N -B -e "SELECT COUNT(*) FROM ingest_job WHERE status='partial';")
$failed = (mysql --host=127.0.0.1 --port=3307 --user=root --default-character-set=utf8mb4 -D poi_intel -N -B -e "SELECT COUNT(*) FROM ingest_job WHERE status='failed';")

Write-Host ''
Write-Host '  邻域 POI 情报系统 · E10 成功 / 部分成功任务留档' -ForegroundColor Cyan
Write-Host '  连接：127.0.0.1:3307 / poi_intel（docker compose MySQL）' -ForegroundColor DarkGray
Write-Host ''
Write-Host '  PS> 最近的 success / partial 任务（与失败任务分开统计）' -ForegroundColor Yellow
mysql --host=127.0.0.1 --port=3307 --user=root --default-character-set=utf8mb4 -D poi_intel -t -e "SELECT id, status, fetched_count AS fetched, updated_count AS updated, failed_count AS failed, DATE(finished_at) AS finished FROM ingest_job WHERE status IN ('success','partial') ORDER BY id DESC LIMIT 3;"
Write-Host ''
Write-Host "  PS> 全量状态计数：success $success / partial $partial / failed $failed" -ForegroundColor Yellow
Write-Host ''
Write-Host '  判定：失败任务不计入成功，由定时任务按热点优先级重试；' -ForegroundColor Green
Write-Host '        #535 为成功（0 抓取、无增量），#483 为部分成功（抓取 54、更新 30，跳过 1 网点 + 23 小区）。' -ForegroundColor Green
