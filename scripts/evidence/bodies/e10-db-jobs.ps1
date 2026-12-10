$ErrorActionPreference = 'Continue'
$envText = Get-Content .env -Raw
$m = [regex]::Match($envText, '(?m)^MYSQL_ROOT_PASSWORD=(.*)$')
$env:MYSQL_PWD = $m.Groups[1].Value.Trim()
$latest = (mysql --host=127.0.0.1 --port=3307 --user=root --default-character-set=utf8mb4 -D poi_intel -N -B -e "SELECT MAX(id) FROM ingest_job;")
$success = (mysql --host=127.0.0.1 --port=3307 --user=root --default-character-set=utf8mb4 -D poi_intel -N -B -e "SELECT COUNT(*) FROM ingest_job WHERE status='success';")
$partial = (mysql --host=127.0.0.1 --port=3307 --user=root --default-character-set=utf8mb4 -D poi_intel -N -B -e "SELECT COUNT(*) FROM ingest_job WHERE status='partial';")
$failed = (mysql --host=127.0.0.1 --port=3307 --user=root --default-character-set=utf8mb4 -D poi_intel -N -B -e "SELECT COUNT(*) FROM ingest_job WHERE status='failed';")

Write-Host ''
Write-Host '  邻域 POI 情报系统 · E10 抓取任务执行日志' -ForegroundColor Cyan
Write-Host '  连接：127.0.0.1:3307 / poi_intel（docker compose MySQL）' -ForegroundColor DarkGray
Write-Host ''
Write-Host '  PS> ingest_job 最近 6 条执行记录（最新为定时/手动触发）' -ForegroundColor Yellow
mysql --host=127.0.0.1 --port=3307 --user=root --default-character-set=utf8mb4 -D poi_intel -t -e "SELECT id, trigger_type, status, fetched_count AS fetched, failed_count AS failed, created_at FROM ingest_job ORDER BY id DESC LIMIT 6;"
Write-Host ''
Write-Host "  PS> ingest_job 状态汇总（latest=#$latest）" -ForegroundColor Yellow
mysql --host=127.0.0.1 --port=3307 --user=root --default-character-set=utf8mb4 -D poi_intel -t -e "SELECT status, COUNT(*) AS n FROM ingest_job GROUP BY status;"
Write-Host ''
Write-Host "  判定：success $success / partial $partial / failed $failed；失败不计入成功（定时重试）；成功/部分成功见 05 图。" -ForegroundColor Green
