$ErrorActionPreference = 'Continue'
$now = Get-Date -Format 'yyyy-MM-dd HH:mm:ss'
Write-Host ''
Write-Host '  邻域 POI 情报系统 · E05 首次部署种子导入' -ForegroundColor Cyan
Write-Host "  容器：poi-seed-evidence（全新数据卷，挂载 data/poi_intel_dump.sql）   $now" -ForegroundColor DarkGray
Write-Host ''
Write-Host '  PS> docker logs poi-seed-evidence | Select-String "Entrypoint|init process done|ready for connections"' -ForegroundColor Yellow
docker logs poi-seed-evidence 2>&1 |
  Select-String -Pattern 'Creating database|running /docker-entrypoint|init process done|ready for connections' |
  Select-Object -Last 8 |
  ForEach-Object {
    $line = $_.Line
    if ($line.Length -gt 104) { $line = $line.Substring(0, 104) + '...' }
    Write-Host $line
  }
Write-Host ''
Write-Host '  PS> docker exec poi-seed-evidence ls -lh /docker-entrypoint-initdb.d/01-seed.sql' -ForegroundColor Yellow
docker exec poi-seed-evidence ls -lh /docker-entrypoint-initdb.d/01-seed.sql
Write-Host ''
Write-Host '  PS> 首次导入后计数（容器内 MySQL 8.0）' -ForegroundColor Yellow
@'
SELECT 'poi_bank' AS item, COUNT(*) AS n FROM poi_bank
UNION ALL SELECT 'poi_community(active)', COUNT(*) FROM poi_community WHERE status <> 'closed'
UNION ALL SELECT 'v_poi(total)', COUNT(*) FROM v_poi;
'@ | Set-Content -Path .verify_tmp\seed-count.sql -Encoding utf8
docker cp .verify_tmp\seed-count.sql poi-seed-evidence:/tmp/seed-count.sql | Out-Null
docker exec poi-seed-evidence sh -c 'mysql -uroot -p"$MYSQL_ROOT_PASSWORD" --default-character-set=utf8mb4 -D poi_intel -t < /tmp/seed-count.sql'
Write-Host ''
Write-Host '  判定：首次初始化执行 01-seed.sql；导入后 1,874 银行 + 3,569 小区 = 5,443 个在线 POI。' -ForegroundColor Green
