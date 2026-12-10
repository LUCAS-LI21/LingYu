/**
 * E08/E09：真实纠错闭环取证 + 60–90 秒录屏。
 *
 * 流程：列表搜索 → 打开网点 → 提交电话格式纠错 → 后台登录 → 采纳生效
 *       → 已采纳状态 → 前台详情立即更新 → 触发定向抓取。
 *
 * 目标数据：import-1008194691（招商银行深圳松岗支行，宝安区联投东方华府）
 * 原值 (0755)27713287 → 规范值 0755-27713287
 * 只规范区号与分隔符，号码本身不改，避免“造数据”。
 *
 * 时间轴约束：每条字幕只出现一次，录屏 60–90 秒，SRT 与画面同步。
 *
 * 运行：OPERATOR_PASSWORD=*** node scripts/evidence/capture-feedback-loop.mjs
 * 前置：docker compose 栈已启动（Web 8081 / API 8080 / MySQL 3307）
 */
import { chromium } from '@playwright/test'
import { copyFileSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const BASE = process.env.EVIDENCE_BASE || 'http://127.0.0.1:8081'
const PASSWORD = process.env.OPERATOR_PASSWORD || ''
const OUT_E08 = 'docs/evidence/E08-feedback-loop'
const OUT_E09 = 'docs/evidence/E09-loop-recording'
const RAW = '.verify_tmp/evidence-video'

const TARGET_NAME = '招商银行深圳松岗支行'
const TARGET_ADDR = '联投东方华府'
const POI_ID = 'import-1008194691'
const BEFORE = '(0755)27713287'
const AFTER = '0755-27713287'
const NOTE = '原值区号用括号包裹且与号码相连；按深圳固话格式规范为 0755-27713287，号码本身未改动。'
const MIN_DURATION_MS = 66_000

const captions = []
let startedAt = 0
let pageRef = null

async function paint(text) {
  if (!pageRef) return
  await pageRef
    .evaluate((t) => {
      try {
        localStorage.setItem('evidence-caption', t)
      } catch {
        console.warn('caption storage unavailable')
      }
      const el = document.getElementById('evidence-caption')
      if (el) el.textContent = t
    }, text)
    .catch(() => {})
}

async function mark(text) {
  const now = Date.now() - startedAt
  const last = captions[captions.length - 1]
  if (last && now - last.ms < 800) last.text = text
  else captions.push({ ms: now, text })
  // 必须等 localStorage 写完再导航，否则新页读不到当前字幕
  await paint(text)
}

function srtTime(ms) {
  const h = String(Math.floor(ms / 3600000)).padStart(2, '0')
  const m = String(Math.floor((ms % 3600000) / 60000)).padStart(2, '0')
  const s = String(Math.floor((ms % 60000) / 1000)).padStart(2, '0')
  const f = String(ms % 1000).padStart(3, '0')
  return `${h}:${m}:${s},${f}`
}

function writeSrt(durationMs, name) {
  const srt = []
  captions.forEach((cap, i) => {
    const next = captions[i + 1]?.ms ?? durationMs
    srt.push(
      String(i + 1),
      `${srtTime(cap.ms)} --> ${srtTime(Math.max(cap.ms + 500, next - 100))}`,
      cap.text,
      '',
    )
  })
  writeFileSync(join(OUT_E09, `${name}.srt`), srt.join('\n'), 'utf8')
}

async function main() {
  if (!PASSWORD) throw new Error('缺少 OPERATOR_PASSWORD')
  for (const dir of [OUT_E08, OUT_E09]) mkdirSync(dir, { recursive: true })
  rmSync(RAW, { recursive: true, force: true })
  mkdirSync(RAW, { recursive: true })

  const browser = await chromium.launch({ channel: process.env.PLAYWRIGHT_CHANNEL || 'chrome' })
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    recordVideo: { dir: RAW, size: { width: 1280, height: 720 } },
  })

  await context.addInitScript(() => {
    const ensure = () => {
      if (!document.body) return
      let el = document.getElementById('evidence-caption')
      if (!el) {
        el = document.createElement('div')
        el.id = 'evidence-caption'
        el.style.cssText =
          'position:fixed;left:50%;bottom:26px;transform:translateX(-50%);max-width:86%;' +
          'padding:9px 16px;border-radius:8px;background:rgba(15,23,42,.9);color:#fff;' +
          'font:600 22px/1.4 system-ui,"Microsoft YaHei",sans-serif;text-align:center;' +
          'z-index:2147483647;pointer-events:none;box-shadow:0 4px 16px rgba(0,0,0,.35)'
        document.body.appendChild(el)
      }
      let text = ''
      try {
        text = localStorage.getItem('evidence-caption') || ''
      } catch {
        console.warn('caption storage unavailable')
      }
      if (el.textContent !== text) el.textContent = text
    }
    setInterval(ensure, 200)
  })

  const page = await context.newPage()
  pageRef = page
  const shot = async (name) => {
    await page.screenshot({ path: join(OUT_E08, name) })
  }
  startedAt = Date.now()
  const video = page.video()

  // 1. 搜索并打开目标网点
  await mark('① 用户搜索「招商银行深圳松岗支行」，打开联投东方华府网点')
  await page.goto(`${BASE}/list`, { waitUntil: 'domcontentloaded', timeout: 60_000 })
  // 首屏加载后立即补画，保证 0 秒处的字幕与画面一致
  await paint('① 用户搜索「招商银行深圳松岗支行」，打开联投东方华府网点')
  await page.waitForTimeout(2600)
  await page.getByPlaceholder('搜索名称 / 地址').fill(TARGET_NAME)
  await page.waitForTimeout(2400)
  const card = page.getByTestId('poi-card').filter({ hasText: TARGET_ADDR }).first()
  await card.waitFor({ state: 'visible', timeout: 15_000 })
  await shot('01-user-search.png')
  await page.waitForTimeout(1600)

  // 2. 详情：核对原电话
  await mark(`② 详情页原电话：${BEFORE}（区号带括号、与号码相连）`)
  await card.click()
  await page.waitForTimeout(2400)
  await shot('02-user-detail-before.png')
  await page.waitForTimeout(1600)

  // 3. 提交纠错
  await mark('③ 提交纠错：只规范区号与分隔符，号码本身不变')
  await page.getByRole('button', { name: '提交纠错' }).first().click()
  await page.waitForTimeout(1200)
  await page.locator('select').last().selectOption({ label: '电话' })
  await page.getByPlaceholder('例如：9:00-17:30').fill(AFTER)
  await page.getByPlaceholder('请描述你看到的情况，例如：该网点已搬迁至对面').fill(NOTE)
  await page.waitForTimeout(1200)
  await shot('03-user-submit.png')
  await page.waitForTimeout(1200)

  // 4. 受理编号
  await page.getByRole('button', { name: '提交反馈' }).click()
  await page.waitForTimeout(1200)
  const bodyText = await page.locator('body').innerText()
  const code = (bodyText.match(/FB\d{8}-\d{4}/) || [''])[0]
  if (!code) throw new Error('未取得反馈受理编号')
  await mark(`④ 受理编号 ${code}，进入待审核队列`)
  await shot('04-user-submitted.png')
  await page.waitForTimeout(2600)

  // 5. 后台登录 + 待审
  await mark('⑤ 运营后台登录，打开「反馈审核」待审队列')
  await page.goto(`${BASE}/admin`, { waitUntil: 'domcontentloaded', timeout: 60_000 })
  await page.waitForTimeout(1800)
  const pwd = page.locator('input[placeholder="请输入口令"]')
  if (await pwd.isVisible().catch(() => false)) {
    await pwd.fill(PASSWORD)
    await page.getByRole('button', { name: '登录' }).click()
    await page.getByRole('button', { name: '退出' }).waitFor({ state: 'visible', timeout: 15_000 })
  }
  await page.getByRole('button', { name: /反馈审核/ }).click()
  await page.waitForTimeout(1500)
  const row = page.locator('li', { hasText: code }).first()
  await row.waitFor({ state: 'visible', timeout: 15_000 })
  await shot('05-admin-pending.png')
  await page.waitForTimeout(2000)

  // 6. 采纳生效
  await mark('⑥ 采纳生效：写主表 + poi_version（版本 +1）+ poi_field_source')
  await row.getByRole('button', { name: '采纳生效' }).click()
  await page.waitForTimeout(1600)
  await page.getByRole('button', { name: '已采纳', exact: true }).click()
  await page.waitForTimeout(1200)
  await shot('06-admin-approved.png')
  await page.waitForTimeout(3000)

  // 7. 前台立即更新
  await mark('⑦ 前台重新打开同一网点，电话立即变为规范值')
  await page.goto(`${BASE}/list`, { waitUntil: 'domcontentloaded', timeout: 60_000 })
  await page.waitForTimeout(1800)
  await page.getByPlaceholder('搜索名称 / 地址').fill(TARGET_NAME)
  await page.waitForTimeout(1800)
  await page.getByTestId('poi-card').filter({ hasText: TARGET_ADDR }).first().click()
  await page.waitForTimeout(2000)
  const afterText = await page.locator('body').innerText()
  if (!afterText.includes(AFTER)) {
    throw new Error('前台未显示规范后的电话')
  }
  await shot('07-frontend-updated.png')
  await page.waitForTimeout(3000)

  // 8. 触发定向抓取（请求可能在录屏结束后才返回，任务已落库）
  await mark('⑧ 触发定向重抓，生成 ingest_job 任务')
  await page.goto(`${BASE}/admin`, { waitUntil: 'domcontentloaded', timeout: 60_000 })
  await page.waitForTimeout(1500)
  await page.getByRole('button', { name: '触发抓取' }).click()
  await page.waitForTimeout(1800)
  await page.getByRole('button', { name: /抓取任务/ }).click()
  await page.waitForTimeout(1200)
  await shot('08-trigger-job.png')
  const jobText = await page.locator('body').innerText()
  const jobId = (jobText.match(/#(\d+)/) || [])[1] || '—'
  await page.waitForTimeout(2000)

  // 9. 结论只出现一次，停留到 60–90 秒区间
  await mark(`⑨ 闭环完成：${code} 已采纳，电话已更新，抓取任务 #${jobId} 已创建`)
  while (Date.now() - startedAt < MIN_DURATION_MS) await page.waitForTimeout(1000)
  const duration = Date.now() - startedAt
  await context.close()
  await browser.close()

  const raw = await video?.path()
  if (raw) copyFileSync(raw, join(OUT_E09, 'loop.webm'))
  copyFileSync(join(OUT_E08, '07-frontend-updated.png'), join(OUT_E09, 'poster.png'))
  writeSrt(duration, 'loop')
  writeFileSync(
    join(OUT_E08, 'result.json'),
    JSON.stringify(
      {
        code,
        before: BEFORE,
        after: AFTER,
        poiId: POI_ID,
        durationMs: duration,
        jobText: jobText.slice(0, 2000),
      },
      null,
      2,
    ),
    'utf8',
  )
  console.log(JSON.stringify({ code, durationSec: Math.round(duration / 1000), video: raw }))
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
