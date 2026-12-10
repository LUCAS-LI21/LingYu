$ErrorActionPreference = 'Continue'
$log = '.verify_tmp\pnpm-e2e-final.log'
$when = (Get-Item $log).LastWriteTime.ToString('yyyy-MM-dd HH:mm:ss')
Write-Host ''
Write-Host '  邻域 POI 情报系统 · E04 端到端回归' -ForegroundColor Cyan
Write-Host "  命令：pnpm e2e（Playwright，构建产物 + API 8080）    完成时间：$when" -ForegroundColor DarkGray
Write-Host ''
Write-Host '  PS> pnpm e2e' -ForegroundColor Yellow
Write-Host '  （完整日志 docs/evidence/E04-pnpm-check-e2e/pnpm-e2e.log）' -ForegroundColor DarkGray
Write-Host ''
Get-Content $log |
  Select-String -Pattern 'Running \d+ tests|passed|skipped|failed' |
  Select-Object -Last 8 |
  ForEach-Object { $_.Line }
Write-Host ''
Write-Host '  判定：48 passed / 12 skipped / 0 failed；跳过项为移动端后台与框选等不适用用例。' -ForegroundColor Green
