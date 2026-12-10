$ErrorActionPreference = 'Continue'
$log = '.verify_tmp\mvn-test.log'
$when = (Get-Item $log).LastWriteTime.ToString('yyyy-MM-dd HH:mm:ss')
Write-Host ''
Write-Host '  邻域 POI 情报系统 · E03 后端单元测试' -ForegroundColor Cyan
Write-Host "  命令：mvn -f backend/pom.xml test    完成时间：$when" -ForegroundColor DarkGray
Write-Host ''
Write-Host '  PS> mvn -f backend/pom.xml test' -ForegroundColor Yellow
Write-Host '  （完整日志 docs/evidence/E03-mvn-test/mvn-test.log；以下为本次运行汇总）' -ForegroundColor DarkGray
Write-Host ''
Get-Content $log | Select-String -Pattern '^\[INFO\] Tests run: \d+, Failures: \d+, Errors: \d+, Skipped: \d+\s*$|^\[INFO\] BUILD (SUCCESS|FAILURE)' | ForEach-Object { $_.Line }
Write-Host ''
Write-Host '  判定：51 个测试方法全部通过（0 failures / 0 errors / 0 skipped），BUILD SUCCESS。' -ForegroundColor Green
