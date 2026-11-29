import { expect, test } from '@playwright/test'

/**
 * 业务闭环页（/flow）冒烟：7 个环节、真实数字、无鉴权、接口失败不伪装成 0。
 * 数字与 /api/v1/flow 对账，但只比对静态表的聚合（POI / 反馈 / 版本），
 * 因为抓取任务会被定时器持续追加，不适合做等值断言。
 */

const cn = (value: number): string => value.toLocaleString('zh-CN')

test.describe('业务闭环页', () => {
  test('未登录可访问，展示 7 个环节与至少 3 个真实数字', async ({ page }) => {
    await page.goto('/flow')

    await expect(page.getByRole('heading', { name: '业务流程闭环' })).toBeVisible()
    await expect(page).toHaveURL(/\/flow$/)

    const steps = page.getByTestId('flow-step')
    await expect(steps).toHaveCount(7, { timeout: 20_000 })

    const numbers = page.getByTestId('flow-number')
    await expect(numbers.first()).toBeVisible({ timeout: 20_000 })
    const count = await numbers.count()
    expect(count).toBeGreaterThanOrEqual(3)

    // 数字必须是数字（允许千分位），不能是占位文案
    for (const text of await numbers.allTextContents()) {
      expect(text.trim()).toMatch(/^\d{1,3}(,\d{3})*$/)
    }

    // 与接口对账：只比对静态聚合（POI、待定位小区、版本行数）。
    // 反馈/查询/抓取任务是活跃计数，页面加载与接口二次请求之间可能被并行写入改变，做等值断言会 flaky。
    const response = await page.request.get('/api/v1/flow')
    expect(response.ok()).toBeTruthy()
    const body = (await response.json()) as {
      data: {
        poi: { total: number; pendingCommunity: number }
        version: { total: number }
      }
    }
    const flow = body.data
    // CI 的空库没有种子数据，此时只校验结构，不校验数值
    if (flow.poi.total > 0) {
      const cleanCard = page.locator('[data-testid="flow-step"][data-step="clean"]')
      await expect(cleanCard).toContainText(cn(flow.poi.total))
      await expect(cleanCard).toContainText(cn(flow.poi.pendingCommunity))
    }
    if (flow.version.total > 0) {
      await expect(page.locator('[data-testid="flow-step"][data-step="version"]')).toContainText(
        cn(flow.version.total),
      )
    }

    // 每个环节都要有可点的对应入口
    for (let i = 0; i < 7; i += 1) {
      await expect(steps.nth(i).locator('a[href]')).toHaveCount(1)
    }

    // 底部证据区指向 docs/evidence/README.md（E01–E10）
    const evidence = page.getByTestId('flow-evidence-link')
    await expect(evidence).toBeVisible()
    await expect(evidence).toHaveAttribute('href', /docs\/evidence\/README\.md$/)
  })

  test('接口失败时显示暂无数据而不是 0', async ({ page }) => {
    await page.route('**/api/v1/flow*', (route) =>
      route.fulfill({
        status: 500,
        contentType: 'application/json',
        body: JSON.stringify({ code: 500, message: 'e2e 模拟接口故障' }),
      }),
    )

    await page.goto('/flow')

    await expect(page.getByTestId('flow-error')).toBeVisible({ timeout: 15_000 })
    await expect(page.getByTestId('flow-step')).toHaveCount(7)
    await expect(page.getByTestId('flow-empty').first()).toBeVisible()
    // 关键：失败时不能把数字渲染成 0
    await expect(page.getByTestId('flow-number')).toHaveCount(0)
  })
})
