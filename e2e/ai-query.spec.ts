import { expect, test, type Page } from '@playwright/test'

interface AiFilters {
  district?: string
  brand?: string
  branchType?: 'branch' | 'atm' | 'all'
  serviceTypes?: string[]
  openingHours?: { weekend?: boolean; holiday?: boolean }
  priceRange?: { min?: number | null; max?: number | null }
  yearRange?: { min?: number | null; max?: number | null }
}

async function mockAiQuery(page: Page, filters: AiFilters): Promise<void> {
  await page.route('**/api/v1/ai/query', (route) =>
    route.fulfill({
      json: {
        code: 0,
        message: 'ok',
        data: {
          filters,
          explanation: '解析为：南山区 + 招商银行 + 网点',
          confidence: 0.85,
          engine: 'rule',
          unsupported: [],
        },
      },
    }),
  )
}

async function readCount(page: Page): Promise<number> {
  const text = await page.getByTestId('result-count').textContent()
  return Number((text ?? '').replace(/[^\d]/g, ''))
}

test.describe('AI 自然语言查询', () => {
  test('地图页解析条件并应用到结果', async ({ page, isMobile }) => {
    test.skip(isMobile, '地图顶部命令条在桌面布局验证')
    await mockAiQuery(page, {
      district: '南山区',
      brand: '招商银行',
      branchType: 'branch',
    })
    await page.goto('/')
    await expect.poll(() => readCount(page), { timeout: 25_000 }).toBeGreaterThan(100)
    const before = await readCount(page)

    await page.getByTestId('ai-query-input').fill('南山区的招行网点')
    await page.getByTestId('ai-query-submit').click()

    await expect(page.getByTestId('ai-chip-district')).toContainText('南山区')
    await expect(page.getByTestId('ai-chip-brand')).toContainText('招商银行')
    await expect(page.getByTestId('ai-engine')).toContainText('规则解析')
    await expect.poll(() => readCount(page), { timeout: 10_000 }).toBeGreaterThan(0)
    expect(await readCount(page)).toBeLessThan(before)
  })

  test('列表页展示 chip、可删除并保留普通搜索', async ({ page, isMobile }) => {
    test.skip(isMobile, '列表 AI 查询在桌面布局验证')
    await mockAiQuery(page, {
      district: '福田区',
      brand: '中国建设银行',
      branchType: 'branch',
    })
    await page.goto('/list')
    await expect(page.getByTestId('poi-card').first()).toBeVisible({ timeout: 20_000 })

    await page.getByTestId('ai-query-input').fill('福田区的建行网点')
    await page.getByTestId('ai-query-submit').click()

    await expect(page.getByTestId('ai-chip-district')).toContainText('福田区')
    await expect(page.getByTestId('ai-chip-brand')).toContainText('中国建设银行')
    await page.getByTestId('ai-chip-brand').getByTestId('ai-chip-remove').click()
    await expect(page.getByTestId('ai-chip-brand')).toHaveCount(0)

    // 删除 chip 是普通筛选调整，普通搜索仍可用
    await page.getByTestId('list-search').fill('招商')
    await expect(page.getByTestId('poi-card').first()).toBeVisible({ timeout: 10_000 })
  })

  test('失败时提示未理解且不阻断普通搜索', async ({ page, isMobile }) => {
    test.skip(isMobile, '失败提示在桌面列表验证')
    await page.route('**/api/v1/ai/query', (route) => route.fulfill({ status: 500, body: 'boom' }))
    await page.goto('/list')
    await expect(page.getByTestId('poi-card').first()).toBeVisible({ timeout: 20_000 })

    await page.getByTestId('ai-query-input').fill('随便看看')
    await page.getByTestId('ai-query-submit').click()

    await expect(page.getByTestId('ai-query-error')).toHaveText('没理解，已保留原筛选')
    await expect(page.getByTestId('poi-card').first()).toBeVisible()
  })

  test('移动端 AI 输入可用且不撑宽页面', async ({ page, isMobile }) => {
    test.skip(!isMobile, '仅移动端布局')
    await mockAiQuery(page, {
      district: '南山区',
      brand: '招商银行',
      branchType: 'branch',
    })
    await page.goto('/list')
    await expect(page.getByTestId('ai-query-input')).toBeVisible({ timeout: 20_000 })

    await page.getByTestId('ai-query-input').fill('南山区的招行网点')
    await page.getByTestId('ai-query-submit').click()
    await expect(page.getByTestId('ai-chip-district')).toContainText('南山区')

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth + 1,
    )
    expect(overflow).toBe(true)
  })
})
