/**
 * E10 后台页面取证：抓取任务列表 + 查询行为（热点网格）。
 * 运行：OPERATOR_PASSWORD=*** node scripts/evidence/capture-admin-panels.mjs
 */
import { chromium } from '@playwright/test'
import { mkdirSync } from 'node:fs'

const BASE = process.env.EVIDENCE_BASE || 'http://127.0.0.1:8081'
const PASSWORD = process.env.OPERATOR_PASSWORD || ''
const OUT = 'docs/evidence/E10-ingest-jobs-hotspots'

const browser = await chromium.launch({ channel: process.env.PLAYWRIGHT_CHANNEL || 'chrome' })
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
mkdirSync(OUT, { recursive: true })

await page.goto(`${BASE}/admin`, { waitUntil: 'domcontentloaded', timeout: 60_000 })
await page.waitForTimeout(1800)
const pwd = page.locator('input[placeholder="请输入口令"]')
if (await pwd.isVisible().catch(() => false)) {
  await pwd.fill(PASSWORD)
  await page.getByRole('button', { name: '登录' }).click()
  await page.getByRole('button', { name: '退出' }).waitFor({ state: 'visible', timeout: 15_000 })
}

await page.getByRole('button', { name: /抓取任务/ }).click()
await page.waitForTimeout(2200)
await page.screenshot({ path: `${OUT}/01-admin-jobs.png` })

await page.getByRole('button', { name: /查询行为/ }).click()
await page.waitForTimeout(2800)
await page.screenshot({ path: `${OUT}/02-admin-hotspots.png` })

console.log('captured admin panels')
await browser.close()
