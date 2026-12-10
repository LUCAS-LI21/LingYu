# 生成 docs/evidence 下的原始日志与可复现命令（不写入任何密钥）。
# 用法：pwsh -File scripts/evidence/collect-raw.ps1
$ErrorActionPreference = 'Continue'
$root = (Get-Location).Path
$ev = Join-Path $root 'docs\evidence'

function Save-Text($path, $text) {
  New-Item -ItemType Directory -Force (Split-Path -Parent $path) | Out-Null
  [System.IO.File]::WriteAllText($path, ($text -join "`r`n"), (New-Object System.Text.UTF8Encoding($true)))
}

# ---------- E01 ----------
$e01 = Join-Path $ev 'E01-docker-compose-ps'
Save-Text (Join-Path $e01 'command.txt') @(
  'docker compose --env-file .env ps',
  'docker compose --env-file .env port web 80',
  'docker compose --env-file .env port backend 8080',
  'docker compose --env-file .env port mysql 3306'
)
Save-Text (Join-Path $e01 'raw.txt') @(docker compose --env-file .env ps | Out-String)

# ---------- E02 ----------
$e02 = Join-Path $ev 'E02-api-health-pois'
Save-Text (Join-Path $e02 'command.txt') @(
  'curl -s http://127.0.0.1:18080/api/v1/health',
  'curl -s "http://127.0.0.1:18080/api/v1/pois?size=1"'
)
curl.exe -s http://127.0.0.1:18080/api/v1/health -o (Join-Path $e02 'health.json')
Copy-Item .verify_tmp\pois-size1.json (Join-Path $e02 'raw-pois.json') -Force
Save-Text (Join-Path $e02 'raw-health.txt') @(curl.exe -s http://127.0.0.1:18080/api/v1/health)

# ---------- E03 ----------
$e03 = Join-Path $ev 'E03-mvn-test'
Copy-Item .verify_tmp\mvn-test.log (Join-Path $e03 'mvn-test.log') -Force
Save-Text (Join-Path $e03 'command.txt') @(
  'cd backend',
  'mvn test',
  '# 或在仓库根目录：mvn -f backend/pom.xml test'
)

# ---------- E04 ----------
$e04 = Join-Path $ev 'E04-pnpm-check-e2e'
Copy-Item .verify_tmp\pnpm-check-final2.log (Join-Path $e04 'pnpm-check.log') -Force
Copy-Item .verify_tmp\pnpm-e2e-final.log (Join-Path $e04 'pnpm-e2e.log') -Force
Save-Text (Join-Path $e04 'command.txt') @(
  'pnpm check',
  'pnpm e2e'
)

# ---------- E05 ----------
$e05 = Join-Path $ev 'E05-seed-import'
Save-Text (Join-Path $e05 'command.txt') @(
  'docker rm -f poi-seed-evidence',
  'docker run -d --name poi-seed-evidence -e MYSQL_ROOT_PASSWORD=*** -e MYSQL_DATABASE=poi_intel -p 127.0.0.1:3308:3306 -v "$PWD/data/poi_intel_dump.sql:/docker-entrypoint-initdb.d/01-seed.sql:ro" mysql:8.0',
  'docker logs poi-seed-evidence',
  'docker exec poi-seed-evidence sh -c ''mysql -uroot -p"$MYSQL_ROOT_PASSWORD" -D poi_intel -e "SELECT COUNT(*) FROM v_poi"'''
)
Save-Text (Join-Path $e05 'raw-seed.log') @(docker logs poi-seed-evidence 2>&1 | Out-String)
docker exec poi-seed-evidence sh -c 'mysql -uroot -p"$MYSQL_ROOT_PASSWORD" --default-character-set=utf8mb4 -D poi_intel -t -e "SELECT ''poi_bank'' AS item, COUNT(*) AS n FROM poi_bank UNION ALL SELECT ''poi_community(active)'', COUNT(*) FROM poi_community WHERE status<>''closed'' UNION ALL SELECT ''v_poi(total)'', COUNT(*) FROM v_poi;"' *> (Join-Path $e05 'raw-counts.txt')

# ---------- database common ----------
$envText = Get-Content (Join-Path $root '.env') -Raw
$env:MYSQL_PWD = ([regex]::Match($envText, '(?m)^MYSQL_ROOT_PASSWORD=(.*)$')).Groups[1].Value.Trim()
$MYSQL = @('--host=127.0.0.1', '--port=3307', '--user=root', '--default-character-set=utf8mb4', '-D', 'poi_intel')

# ---------- E06 ----------
$e06 = Join-Path $ev 'E06-db-poi-tables'
Save-Text (Join-Path $e06 'command.txt') @(
  'mysql -h127.0.0.1 -P3307 -uroot -D poi_intel -e "SELECT COUNT(*) FROM poi_bank"',
  'mysql -h127.0.0.1 -P3307 -uroot -D poi_intel -e "SELECT id,name,district,lng,lat FROM poi_bank WHERE brand=''招商银行'' LIMIT 5"',
  'mysql -h127.0.0.1 -P3307 -uroot -D poi_intel -e "SELECT id,name,district,built_year,avg_price FROM poi_community WHERE status<>''closed'' LIMIT 6"'
)
& mysql @MYSQL -t -e "SELECT 'poi_bank' AS item, COUNT(*) AS n FROM poi_bank UNION ALL SELECT 'poi_community(all)', COUNT(*) FROM poi_community UNION ALL SELECT 'poi_community(active)', COUNT(*) FROM poi_community WHERE status <> 'closed' UNION ALL SELECT 'v_poi(total)', COUNT(*) FROM v_poi;" *> (Join-Path $e06 'raw-counts.txt')
& mysql @MYSQL -B -e "SELECT id, name, district, lng, lat FROM poi_bank WHERE brand='招商银行' AND phone IS NOT NULL ORDER BY id LIMIT 5;" *> (Join-Path $e06 'raw-bank-samples.tsv')
& mysql @MYSQL -B -e "SELECT id, name, district, built_year, avg_price, avg_price_source FROM poi_community WHERE status <> 'closed' AND avg_price IS NOT NULL ORDER BY avg_price DESC, id LIMIT 6;" *> (Join-Path $e06 'raw-community-samples.tsv')

# ---------- E07 ----------
$e07 = Join-Path $ev 'E07-version-source'
$code = (& mysql @MYSQL -N -B -e "SELECT code FROM feedback WHERE status='approved' ORDER BY id DESC LIMIT 1;")
$poiId = (& mysql @MYSQL -N -B -e "SELECT poi_id FROM feedback WHERE code='$code';")
Save-Text (Join-Path $e07 'command.txt') @(
  "SELECT id,poi_id,change_type,changed_fields,operator,feedback_id FROM poi_version WHERE feedback_id=(SELECT id FROM feedback WHERE code='$code');",
  "SELECT field,source,source_url,updated_at FROM poi_field_source WHERE poi_id='$poiId' AND field='phone';"
)
& mysql @MYSQL -E -e "SELECT id, poi_id, change_type, changed_fields, operator, feedback_id, created_at FROM poi_version WHERE feedback_id = (SELECT id FROM feedback WHERE code='$code');" *> (Join-Path $e07 'raw-version.txt')
& mysql @MYSQL -E -e "SELECT field, source, source_url, updated_at FROM poi_field_source WHERE poi_id='$poiId' AND field='phone';" *> (Join-Path $e07 'raw-field-source.txt')

# ---------- E08 ----------
$e08 = Join-Path $ev 'E08-feedback-loop'
& mysql @MYSQL -E -e "SELECT code,poi_type,poi_id,field_name,new_value,status,reviewer,reviewed_at FROM feedback WHERE code='$code'; SELECT id,change_type,changed_fields,feedback_id,created_at FROM poi_version WHERE feedback_id=(SELECT id FROM feedback WHERE code='$code'); SELECT id,name,phone FROM poi_bank WHERE id='$poiId';" *> (Join-Path $e08 'raw-db.txt')
Save-Text (Join-Path $e08 'command.txt') @(
  'node scripts/evidence/capture-feedback-loop.mjs  # 需要 OPERATOR_PASSWORD 与 docker compose 栈',
  "mysql -h127.0.0.1 -P3307 -uroot -D poi_intel -e `"SELECT code,status,reviewer FROM feedback WHERE code='$code'`""
)

# ---------- E09 ----------
$e09 = Join-Path $ev 'E09-loop-recording'
Copy-Item (Join-Path $e08 '07-frontend-updated.png') (Join-Path $e09 'poster.png') -Force
Save-Text (Join-Path $e09 'command.txt') @(
  'OPERATOR_PASSWORD=*** node scripts/evidence/capture-feedback-loop.mjs',
  '# 产物：loop.webm（67 秒，9 条字幕各一次）+ loop.srt + poster.png'
)

# ---------- E10 ----------
$e10 = Join-Path $ev 'E10-ingest-jobs-hotspots'
& mysql @MYSQL -t -e "SELECT id,trigger_type,status,fetched_count,inserted_count,updated_count,failed_count,created_at,finished_at FROM ingest_job ORDER BY id DESC LIMIT 6; SELECT status,COUNT(*) AS n FROM ingest_job GROUP BY status; SELECT id,trigger_type,status,fetched_count,inserted_count,updated_count,failed_count,created_at,finished_at FROM ingest_job WHERE status IN ('success','partial') ORDER BY id DESC LIMIT 3;" *> (Join-Path $e10 'raw-jobs.txt')
& mysql @MYSQL -t -e "SELECT id,trigger_type,status,fetched_count AS fetched,inserted_count AS inserted,updated_count AS updated,failed_count AS failed,started_at,finished_at,LEFT(error_summary,60) AS note FROM ingest_job WHERE status IN ('success','partial') ORDER BY id DESC LIMIT 3;" *> (Join-Path $e10 'raw-success.txt')
& mysql @MYSQL -t -e "SELECT id,grid,stat_date,query_count,zero_result_count,priority FROM hot_region ORDER BY priority DESC,id LIMIT 10; SELECT COUNT(*) AS grids,MAX(priority) AS max_priority,SUM(query_count) AS queries FROM hot_region;" *> (Join-Path $e10 'raw-hotspots.txt')
Save-Text (Join-Path $e10 'command.txt') @(
  'node scripts/evidence/capture-admin-panels.mjs  # 后台任务与热点页面截图',
  'pwsh -File scripts/evidence/lib/capture-console.ps1 -Title "E10 jobs db" -Body scripts/evidence/bodies/e10-db-jobs.ps1 -OutPng docs/evidence/E10-ingest-jobs-hotspots/03-db-jobs.png -Cols 150 -Rows 40 -FontSize 16',
  'pwsh -File scripts/evidence/lib/capture-console.ps1 -Title "E10 success partial" -Body scripts/evidence/bodies/e10-db-success.ps1 -OutPng docs/evidence/E10-ingest-jobs-hotspots/05-db-success-partial.png -Cols 150 -Rows 40 -FontSize 16',
  'mysql -h127.0.0.1 -P3307 -uroot -D poi_intel -e "SELECT * FROM ingest_job WHERE status IN (''success'',''partial'') ORDER BY id DESC LIMIT 3"',
  'mysql -h127.0.0.1 -P3307 -uroot -D poi_intel -e "SELECT * FROM hot_region ORDER BY priority DESC LIMIT 10"'
)


Write-Output 'raw evidence collected'
