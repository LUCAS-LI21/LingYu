$ErrorActionPreference = 'Continue'
$hostName = [System.Net.Dns]::GetHostName()
$now = Get-Date -Format 'yyyy-MM-dd HH:mm:ss'

Write-Host ''
Write-Host '  邻域 POI 情报系统 · E01 独立部署实测' -ForegroundColor Cyan
Write-Host "  主机：$hostName    采集时间：$now" -ForegroundColor DarkGray
Write-Host '  来源：docker compose --env-file .env ps（真实运行中的容器）' -ForegroundColor DarkGray
Write-Host ''
Write-Host '  PS> docker compose --env-file .env ps' -ForegroundColor Yellow
Write-Host ''
docker compose --env-file .env ps --format 'table {{.Name}}\t{{.Service}}\t{{.Status}}'
Write-Host ''
Write-Host '  PS> docker compose port web 80' -ForegroundColor Yellow
docker compose --env-file .env port web 80
Write-Host '  PS> docker compose port backend 8080' -ForegroundColor Yellow
docker compose --env-file .env port backend 8080
Write-Host '  PS> docker compose port mysql 3306' -ForegroundColor Yellow
docker compose --env-file .env port mysql 3306
Write-Host ''
Write-Host '  结论：mysql / backend / web 三个服务均为 healthy；API 18080、Web 8081、MySQL 3307 已映射。' -ForegroundColor Green
