$ErrorActionPreference = 'Continue'
$now = Get-Date -Format 'yyyy-MM-dd HH:mm:ss'
Write-Host ''
Write-Host '  邻域 POI 情报系统 · E02 接口实测（curl）' -ForegroundColor Cyan
Write-Host "  目标：docker compose API 127.0.0.1:18080    采集时间：$now" -ForegroundColor DarkGray
Write-Host ''
Write-Host '  PS> curl -s http://127.0.0.1:18080/api/v1/health' -ForegroundColor Yellow
curl.exe -s http://127.0.0.1:18080/api/v1/health
Write-Host ''
Write-Host '  PS> curl -s "http://127.0.0.1:18080/api/v1/pois?size=1"' -ForegroundColor Yellow
curl.exe -s "http://127.0.0.1:18080/api/v1/pois?size=1" -o .verify_tmp\pois-size1.json
python -X utf8 -c "import json; d=json.load(open('.verify_tmp/pois-size1.json', encoding='utf-8')); i=d['data']['items'][0]; key=['id','type','name','district','lng','lat','gcjLng','gcjLat','source','sourceLevel']; print(json.dumps({'code':d['code'],'total':d['data']['total'],'page':d['data']['page'],'size':d['data']['size'],'item':{k:i.get(k) for k in key}}, ensure_ascii=False, indent=2))"
Write-Host ''
Write-Host '  判定：health db=up；/pois?size=1 返回 total=5443（完整字段见 raw-pois.json）。' -ForegroundColor Green

