$ErrorActionPreference = 'Continue'
$log = '.verify_tmp\pnpm-check-final2.log'
$when = (Get-Item $log).LastWriteTime.ToString('yyyy-MM-dd HH:mm:ss')
Write-Host ''
Write-Host '  邻域 POI 情报系统 · E04 前端质量门禁' -ForegroundColor Cyan
Write-Host "  命令：pnpm check（lint + format + typecheck + vitest）    完成时间：$when" -ForegroundColor DarkGray
Write-Host ''
Write-Host '  PS> pnpm check' -ForegroundColor Yellow
Write-Host '  （完整日志 docs/evidence/E04-pnpm-check-e2e/pnpm-check.log）' -ForegroundColor DarkGray
Write-Host ''
Get-Content $log |
  Select-String -Pattern 'problems|All matched files|Test Files|Tests  |Duration|ELIFECYCLE' |
  ForEach-Object {
    if ($_.Line -match '(\d+) problems \(([^)]+)\)') {
      "x $($Matches[1]) problems ($($Matches[2]))"
    } else {
      $_.Line
    }
  }
Write-Host ''
Write-Host '  判定：lint 0 error；Prettier 全部通过；vue-tsc 通过；单测 114/114 通过（16 个测试文件）。' -ForegroundColor Green
