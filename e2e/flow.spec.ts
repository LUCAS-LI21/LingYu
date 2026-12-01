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
        ingest: { lastSuccess: { id: number; createdAt: string } | null }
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

    // 采集卡片同时展示最近失败与最近成功/部分成功：成功后失败任务不覆盖它
    if (flow.ingest.lastSuccess) {
      const lastSuccess = page.getByTestId('flow-last-success')
      await expect(lastSuccess).toBeVisible()
      await expect(lastSuccess).toContainText(`#${flow.ingest.lastSuccess.id}`)
      await expect(lastSuccess).toContainText(flow.ingest.lastSuccess.createdAt)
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

test.describe('导航集成与脱敏', () => {
  test('桌面端：数据洞察 → 闭环演示，一级菜单仍 4 个', async ({ page, isMobile }) => {
    test.skip(isMobile, '仅覆盖桌面端下拉')

    await page.goto('/')
    // 一级菜单仍为 4 个，/flow 不新增第五个一级入口
    await expect(
      page.locator('[data-testid^="nav-group-"], [data-testid^="nav-link-"]'),
    ).toHaveCount(4)

    await page.getByTestId('nav-group-insight').click()
    const submenu = page.getByTestId('nav-submenu-insight')
    await expect(submenu).toBeVisible()
    await expect(submenu.getByTestId('nav-child-flow')).toContainText('闭环演示')
    await submenu.getByTestId('nav-child-flow').click()

    await expect(page).toHaveURL(/\/flow$/)
    await expect(page.getByRole('heading', { name: '业务流程闭环' })).toBeVisible()

    // 二级项高亮跟随路由
    await page.getByTestId('nav-group-insight').click()
    await expect(page.getByTestId('nav-child-flow')).toHaveClass(/text-brand-600/)
  })

  test('移动端：抽屉内进入闭环演示', async ({ page, isMobile }) => {
    test.skip(!isMobile, '仅覆盖移动端抽屉')

    await page.goto('/')
    await page.getByTestId('nav-mobile-toggle').click()
    await expect(page.getByTestId('nav-drawer')).toBeVisible()
    await page.getByTestId('nav-mobile-flow').click()

    await expect(page).toHaveURL(/\/flow$/)
    await expect(page.getByRole('heading', { name: '业务流程闭环' })).toBeVisible()
  })

  test('版本事件过滤 demo 字段并脱敏操作人，采集显示最近成功任务', async ({ page }) => {
    await page.route('**/api/v1/flow*', (route) =>
      route.fulfill({
        json: {
          code: 0,
          message: 'ok',
          data: {
            generatedAt: '2026-12-02 03:40',
            poi: {
              total: 5443,
              bank: 1874,
              community: 3569,
              pendingCommunity: 4940,
              lastUpdatedAt: '2026-11-22 15:18',
            },
            query: { total: 2949, zeroResult: 14, grids: 31, lastAt: '2026-12-02 03:39' },
            feedback: {
              total: 130,
              pending: 77,
              approved: 7,
              rejected: 43,
              needRefetch: 3,
              last: null,
              lastReview: null,
            },
            version: {
              total: 4558,
              lastId: 5271,
              lastAt: '2026-11-22 15:18',
              lastChange: {
                poiType: 'community',
                changeType: 'update',
                fields: ['built_year', 'avg_price_demo', 'property_fee'],
                operator: 'system:ingest',
                createdAt: '2026-11-22 15:18',
              },
            },
            ingest: {
              total: 484,
              success: 9,
              partial: 286,
              failed: 217,
              running: 0,
              last: {
                id: 484,
                status: 'failed',
                triggerType: 'hotspot',
                fetched: 0,
                inserted: 0,
                updated: 0,
                failed: 0,
                error: 'ConnectException',
                createdAt: '2026-11-22 15:39',
              },
              lastSuccess: {
                id: 483,
                status: 'partial',
                fetched: 54,
                inserted: 0,
                updated: 30,
                createdAt: '2026-11-22 15:09',
              },
            },
            hotspot: { grids: 31, cells: 152, queries: 861, lastDate: '2026-11-22', top: [] },
          },
        },
      }),
    )

    await page.goto('/flow')

    const versionCard = page.locator('[data-testid="flow-step"][data-step="version"]')
    await expect(versionCard).toBeVisible()
    await expect(versionCard).toContainText('built_year')
    await expect(versionCard).toContainText('property_fee')
    await expect(versionCard).not.toContainText('avg_price_demo')
    await expect(versionCard).toContainText('操作人 系统')
    await expect(versionCard).not.toContainText('system:ingest')

    const ingestCard = page.locator('[data-testid="flow-step"][data-step="ingest"]')
    await expect(ingestCard).toContainText('错误摘要：ConnectException')

    const lastSuccess = ingestCard.getByTestId('flow-last-success')
    await expect(lastSuccess).toBeVisible()
    await expect(lastSuccess).toContainText('最近成功/部分成功')
    await expect(lastSuccess).toContainText('#483')
    await expect(lastSuccess).toContainText('2026-11-22 15:09')
    await expect(lastSuccess).toContainText('抓取 54 / 新增 0 / 更新 30')

    // 「最近成功/部分成功」位于失败信息下方
    await expect(ingestCard.locator('ul li').first()).toContainText('#484')
    await expect(ingestCard.locator('ul li').last()).toHaveAttribute(
      'data-testid',
      'flow-last-success',
    )
  })
})
