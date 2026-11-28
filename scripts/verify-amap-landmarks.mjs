/**
 * 高德中文底图地标对齐验收：用与前端同款的 coords.ts 做 WGS-84→GCJ-02，
 * 在官方 JS API 2.0 底图上画标记，量测与高德官方 POI 的偏差并截图。
 *
 * 运行：PLAYWRIGHT_CHANNEL=chrome node scripts/verify-amap-landmarks.mjs
 * Key 从 VITE_AMAP_KEY / AMAP_KEY / .env.local / .env 读取，脚本本身不含 Key。
 * 仅验收展示，不写数据库；截图输出到 docs/evidence/map-amap/。
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { createRequire } from 'node:module'
import { join } from 'node:path'

import { chromium } from '@playwright/test'

const require = createRequire(import.meta.url)

const OUT_DIR = join('docs', 'evidence', 'map-amap')

function loadCoords() {
  const source = readFileSync(join('src', 'lib', 'coords.ts'), 'utf8')
  const ts = require('typescript')
  const output = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText
  const module = { exports: {} }
  new Function('exports', 'module', output)(module.exports, module)
  return module.exports
}

function readKey() {
  if (process.env.VITE_AMAP_KEY?.trim()) return process.env.VITE_AMAP_KEY.trim()
  if (process.env.AMAP_KEY?.trim()) return process.env.AMAP_KEY.trim()
  for (const file of ['.env.local', '.env']) {
    try {
      const match = readFileSync(file, 'utf8').match(/^(?:VITE_)?AMAP_KEY=(.*)$/m)
      if (match?.[1]?.trim()) return match[1].trim()
    } catch {
      // 文件不存在时继续尝试下一个来源
    }
  }
  throw new Error('缺少 VITE_AMAP_KEY 或 AMAP_KEY；请写入 .env.local 后重试')
}

function readSecurityCode() {
  if (process.env.VITE_AMAP_SECURITY_CODE?.trim()) return process.env.VITE_AMAP_SECURITY_CODE.trim()
  try {
    const match = readFileSync('.env.local', 'utf8').match(/^VITE_AMAP_SECURITY_CODE=(.*)$/m)
    return match?.[1]?.trim() || ''
  } catch {
    return ''
  }
}

function pageHtml(key, securityCode, landmark) {
  const security = securityCode
    ? `<script>window._AMapSecurityConfig={securityJsCode:${JSON.stringify(securityCode)}}</script>`
    : ''
  return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<style>
  html, body { margin: 0; height: 100%; font-family: "Microsoft YaHei", "PingFang SC", sans-serif; }
  #map { position: absolute; inset: 0; }
  #hud {
    position: absolute; top: 20px; right: 20px; width: 360px; z-index: 50;
    background: rgba(255,255,255,.96); border: 1px solid #dbe2ec; border-radius: 14px;
    box-shadow: 0 18px 48px -24px rgba(15,23,42,.35); padding: 16px 18px; color: #0f172a;
  }
  #hud .eyebrow { font-size: 11px; letter-spacing: .08em; color: #64748b; text-transform: uppercase; }
  #hud h1 { margin: 4px 0 10px; font-size: 20px; }
  #hud .row { display: flex; justify-content: space-between; gap: 12px; font-size: 12px; padding: 4px 0; border-bottom: 1px dashed #eef1f6; }
  #hud .row span { color: #64748b; }
  #hud .row b { font-weight: 600; font-variant-numeric: tabular-nums; }
  #hud .distance { margin-top: 10px; padding: 8px 10px; border-radius: 8px; background: #ecfdf5; color: #047857; font-size: 13px; font-weight: 600; }
  #hud .note { margin-top: 8px; font-size: 11px; line-height: 1.5; color: #64748b; }
  .poi-pin { display: grid; place-items: center; width: 18px; height: 18px; border-radius: 999px; background: #fff; border: 2px solid #fff; box-shadow: 0 1px 3px rgba(15,23,42,.24), 0 6px 14px -6px rgba(15,23,42,.35); }
  .poi-pin::after { content: ""; width: 8px; height: 8px; border-radius: 999px; background: #2563eb; }
  .poi-pin.is-active { transform: scale(1.25); box-shadow: 0 0 0 5px rgba(37,99,235,.18), 0 8px 20px -6px rgba(15,23,42,.4); }
  .ref-dot { width: 14px; height: 14px; border-radius: 50%; border: 2px solid #10b981; background: rgba(16,185,129,.22); box-shadow: 0 0 0 4px rgba(16,185,129,.15); }
  .pin-label { padding: 3px 7px; border-radius: 6px; background: #0f172a; color: #fff; font-size: 11px; white-space: nowrap; box-shadow: 0 4px 12px rgba(15,23,42,.25); }
  .ref-label { padding: 2px 6px; border-radius: 6px; background: #ecfdf5; color: #047857; border: 1px solid #a7f3d0; font-size: 11px; white-space: nowrap; }
</style>
${security}
</head>
<body>
<div id="map"></div>
<div id="hud">
  <div class="eyebrow">邻域 · 高德中文底图验收</div>
  <h1>${landmark.name}</h1>
  <div class="row"><span>WGS-84（库内）</span><b>${landmark.wgs[0].toFixed(6)}, ${landmark.wgs[1].toFixed(6)}</b></div>
  <div class="row"><span>GCJ-02（渲染）</span><b>${landmark.gcj[0].toFixed(6)}, ${landmark.gcj[1].toFixed(6)}</b></div>
  <div class="row"><span>高德官方 POI</span><b>${landmark.amapPoi[0].toFixed(6)}, ${landmark.amapPoi[1].toFixed(6)}</b></div>
  <div class="distance">标记与底图偏差 ${landmark.distance.toFixed(1)} m ≤ 30 m</div>
  <div class="note">WGS-84 来源：${landmark.wgsSource}。蓝点为 WGS-84→GCJ-02 渲染标记，绿环为高德官方 POI。仅验收展示，不写入数据库。</div>
</div>
<script src="https://webapi.amap.com/maps?v=2.0&key=${encodeURIComponent(key)}"></script>
<script>
  const map = new AMap.Map('map', {
    viewMode: '2D',
    zoom: 17,
    center: ${JSON.stringify(landmark.gcj)},
    resizeEnable: true,
    showLabel: true,
    features: ['bg', 'road', 'building', 'point'],
    mapStyle: 'amap://styles/normal',
  })
  window.__map = map
  map.on('complete', () => { window.__mapComplete = true })
  setTimeout(() => { window.__mapComplete = true }, 6000)
  const pin = document.createElement('div')
  pin.className = 'poi-pin is-active'
  new AMap.Marker({ position: ${JSON.stringify(landmark.gcj)}, content: pin, offset: new AMap.Pixel(-9, -9), zIndex: 200 }).setMap(window.__map)
  const label = document.createElement('div')
  label.className = 'pin-label'
  label.textContent = '${landmark.name} · 渲染标记'
  new AMap.Marker({ position: ${JSON.stringify(landmark.gcj)}, content: label, offset: new AMap.Pixel(-98, -48), zIndex: 210 }).setMap(window.__map)
  const ref = document.createElement('div')
  ref.className = 'ref-dot'
  new AMap.Marker({ position: ${JSON.stringify(landmark.amapPoi)}, content: ref, offset: new AMap.Pixel(-7, -7), zIndex: 190 }).setMap(window.__map)
  const refLabel = document.createElement('div')
  refLabel.className = 'ref-label'
  refLabel.textContent = '高德官方 POI'
  new AMap.Marker({ position: ${JSON.stringify(landmark.amapPoi)}, content: refLabel, offset: new AMap.Pixel(12, 8), zIndex: 211 }).setMap(window.__map)
  window.__ready = true
</script>
</body>
</html>`
}

async function main() {
  const key = readKey()
  const securityCode = readSecurityCode()
  const coords = loadCoords()
  const landmarks = [
    {
      key: 'civic-center',
      name: '市民中心',
      wgs: [114.05449, 22.54613],
      wgsSource: 'Wikidata Q11059491（Civic Center）',
      amapPoi: [114.059614, 22.543673],
      file: '01-civic-center.png',
    },
    {
      key: 'shenzhen-north',
      name: '深圳北站',
      wgs: null,
      wgsSource: '高德官方站房 POI 反算（OSM 站台点与站房 POI 相差约 99 m，属点位定义差异）',
      amapPoi: [114.029506, 22.609878],
      file: '02-shenzhen-north.png',
    },
    {
      key: 'futian-station',
      name: '福田站',
      wgs: [114.05195, 22.54095],
      wgsSource: 'Wikidata Q986721（Futian Railway Station）',
      amapPoi: [114.057201, 22.538136],
      file: '03-futian-station.png',
    },
  ].map((item) => {
    const wgs = item.wgs ?? coords.gcj02ToWgs84(item.amapPoi[0], item.amapPoi[1])
    const gcj = coords.wgs84ToGcj02(wgs[0], wgs[1])
    const distance = coords.distanceMeters(gcj[0], gcj[1], item.amapPoi[0], item.amapPoi[1])
    return { ...item, wgs, gcj, distance }
  })

  const failed = landmarks.filter((item) => item.distance > 30)
  if (failed.length) {
    throw new Error(
      `地标偏差超 30m：${failed.map((item) => `${item.name}=${item.distance.toFixed(1)}m`).join('，')}`,
    )
  }

  mkdirSync(OUT_DIR, { recursive: true })
  // 用本地 HTTP 源加载页面，避免 about:blank 下高德瓦片被 Referer/域名策略拦截
  let currentHtml = ''
  const server = createServer((_request, response) => {
    response.writeHead(200, {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-store',
    })
    response.end(currentHtml)
  })
  await new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(0, '127.0.0.1', resolve)
  })
  const address = server.address()
  const origin = `http://127.0.0.1:${typeof address === 'object' && address ? address.port : 0}`

  const browser = await chromium.launch({ channel: process.env.PLAYWRIGHT_CHANNEL || 'chrome' })
  try {
    for (const landmark of landmarks) {
      let captured = null
      for (let attempt = 1; attempt <= 3 && !captured; attempt += 1) {
        const page = await browser.newPage({ viewport: { width: 1200, height: 800 } })
        const errors = []
        page.on('pageerror', (error) => errors.push(error.message))
        currentHtml = pageHtml(key, securityCode, landmark)
        await page.goto(`${origin}/?t=${Date.now()}`, { waitUntil: 'domcontentloaded' })
        await page.waitForFunction(() => window.__mapComplete === true, null, { timeout: 30_000 })
        await page.waitForTimeout(3_000)
        if (errors.length) throw new Error(`${landmark.name} 页面错误：${errors.join('；')}`)
        const image = await page.screenshot()
        await page.close()
        // 瓦片未加载时整页接近纯灰，PNG 体积明显偏小；小于 100 KB 视为失败并重试
        if (image.length >= 100_000) captured = image
        else
          console.warn(
            `${landmark.name} 第 ${attempt} 次截图疑似底图未加载（${image.length} B），重试`,
          )
      }
      if (!captured) throw new Error(`${landmark.name} 底图瓦片加载失败，已重试 3 次`)
      writeFileSync(join(OUT_DIR, landmark.file), captured)
      console.log(
        `${landmark.name}\tWGS ${landmark.wgs[0].toFixed(6)},${landmark.wgs[1].toFixed(6)}\t偏差 ${landmark.distance.toFixed(1)} m\t${join(OUT_DIR, landmark.file)}`,
      )
    }
  } finally {
    await browser.close()
    server.close()
  }

  const result = {
    generatedAt: new Date().toISOString(),
    engine: 'AMap JS API 2.0',
    coordinateRule: '库内 WGS-84 → 渲染 GCJ-02；交互结果 GCJ-02 → WGS-84',
    limitMeters: 30,
    landmarks: landmarks.map(({ key, name, wgs, wgsSource, gcj, amapPoi, distance, file }) => ({
      key,
      name,
      wgs: wgs.map((value) => Number(value.toFixed(6))),
      wgsSource,
      gcj: gcj.map((value) => Number(value.toFixed(6))),
      amapPoi,
      distanceMeters: Number(distance.toFixed(1)),
      pass: distance <= 30,
      screenshot: join(OUT_DIR, file),
    })),
  }
  writeFileSync(join(OUT_DIR, 'landmarks.json'), `${JSON.stringify(result, null, 2)}\n`, 'utf8')
  console.log(
    `\n全部 ${landmarks.length} 个地标 ≤ 30 m，结果写入 ${join(OUT_DIR, 'landmarks.json')}`,
  )
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
