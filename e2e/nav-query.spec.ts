import { expect, test, type Page } from '@playwright/test'

/**
 * 菜单信息架构与组合查询回归。
 * 组合查询断言依赖后端已有 POI 数据；空库环境（CI 全新 MySQL）自动跳过，
 * 与既有后台用例的空库处理保持一致。
 */
async function hasPoiData(page: Page): Promise<boolean> {
  const response = await page.request.get('/api/v1/stats')
  if (!response.ok()) return false
  const body = (await response.json().catch(() => null)) as {
    data?: { total?: number }
  } | null
  return Number(body?.data?.total ?? 0) > 0
}

async function firstPoiName(page: Page, type: 'bank' | 'community'): Promise<string> {
  const response = await page.request.get(`/api/v1/pois?types=${type}&size=1`)
  const body = (await response.json().catch(() => null)) as {
    data?: { items?: Array<{ name?: string }> }
  } | null
  return String(body?.data?.items?.[0]?.name ?? '').trim()
}

/** 选一家“周边有带均价小区”的银行，避免空库/无参考价时断言失败。 */
async function bankWithPricedCommunity(page: Page): Promise<string> {
  const response = await page.request.get('/api/v1/pois?types=bank&size=40')
  const body = (await response.json().catch(() => null)) as {
    data?: { items?: Array<{ id?: string; name?: string }> }
  } | null
  for (const bank of body?.data?.items ?? []) {
    if (!bank.id || !bank.name) continue
    const nearby = await page.request.get(
      `/api/v1/pois/${encodeURIComponent(bank.id)}/nearby-communities?radius=1000&limit=10`,
    )
    const data = (await nearby.json().catch(() => null)) as {
      data?: { items?: Array<{ avgPrice?: number | null }> }
    } | null
    if (data?.data?.items?.some((item) => item.avgPrice !== null && item.avgPrice !== undefined)) {
      return bank.name
    }
  }
  return ''
}

async function openMobileNav(page: Page): Promise<void> {
  await page.getByTestId('nav-mobile-toggle').click()
  await expect(page.getByTestId('nav-drawer')).toBeVisible()
}

test.describe('菜单信息架构', () => {
  test('桌面端一级菜单展开二级并可进入组合查询', async ({ page, isMobile }) => {
    test.skip(isMobile, '仅覆盖桌面端下拉')

    await page.goto('/')
    await page.getByTestId('nav-group-explore').click()
    await expect(page.getByTestId('nav-submenu-explore')).toBeVisible()
    await page.getByTestId('nav-submenu-explore').getByTestId('nav-child-query').click()

    await expect(page).toHaveURL(/\/query$/)
    await expect(page.getByRole('heading', { name: '组合查询' })).toBeVisible()

    // 当前二级项保持高亮，验证信息架构与路由映射一致
    await page.getByTestId('nav-group-explore').click()
    await expect(page.getByTestId('nav-child-query')).toHaveClass(/text-brand-600/)
  })

  test('移动端抽屉打开后进入组合查询', async ({ page, isMobile }) => {
    test.skip(!isMobile, '仅覆盖移动端抽屉')

    await page.goto('/')
    await openMobileNav(page)
    await expect(page.getByTestId('nav-mobile-console')).toBeVisible()
    await page.getByTestId('nav-mobile-query').click()

    await expect(page).toHaveURL(/\/query$/)
    await expect(page.getByTestId('nav-drawer')).toBeHidden()
    await expect(page.getByRole('heading', { name: '组合查询' })).toBeVisible()
  })

  test('未登录点击数据中心/审核队列提示登录且不展示运营数据', async ({ page, isMobile }) => {
    await page.goto('/')

    if (isMobile) {
      await openMobileNav(page)
      await page.getByTestId('nav-mobile-console').click()
    } else {
      await page.getByTestId('nav-link-console').click()
    }

    // toast 2.6s 后消失，先断言再检查路由/标题，避免并行负载下被挤掉
    await expect(page.getByTestId('toast').last()).toContainText('需要运营账号')
    await expect(page).toHaveURL(/\/admin$/)
    await expect(page.getByRole('heading', { name: '管理后台登录' })).toBeVisible()
    await expect(page.getByText('待审核反馈')).toBeHidden()

    // 审核队列同样应落到登录面板
    await page.goto('/')
    if (isMobile) {
      await openMobileNav(page)
      await page.getByTestId('nav-mobile-review').click()
    } else {
      await page.getByTestId('nav-group-feedback').click()
      await page.getByTestId('nav-child-review').click()
    }

    await expect(page.getByTestId('toast').last()).toContainText('需要运营账号')
    await expect(page).toHaveURL(/\/admin$/)
    await expect(page.getByRole('heading', { name: '管理后台登录' })).toBeVisible()
  })
})

test.describe('组合查询 /query', () => {
  test('小区周边银行：真实调用 nearest-banks 并返回数据', async ({ page }) => {
    test.skip(!(await hasPoiData(page)), '空库环境无 POI 数据')

    const communityName = await firstPoiName(page, 'community')
    expect(communityName).not.toBe('')
    await page.goto('/query')
    await page.getByTestId('query-tab-community-banks').click()
    await page.getByTestId('query-search').fill(communityName)

    const suggestion = page
      .getByTestId('query-suggestion')
      .filter({ has: page.getByText(communityName, { exact: true }) })
      .first()
    await expect(suggestion).toBeVisible()
    await suggestion.click()
    await expect(page.getByTestId('query-selected')).toContainText(communityName)

    await page.getByTestId('query-radius-2000').click()
    const responsePromise = page.waitForResponse(
      (response) => response.url().includes('/nearest-banks') && response.status() === 200,
    )
    await page.getByTestId('query-submit').click()
    expect((await responsePromise).ok()).toBeTruthy()

    await expect(page.getByTestId('query-endpoint')).toContainText('nearest-banks')
    await expect(page.getByTestId('query-endpoint')).toContainText('radius=2000')

    const firstResult = page.getByTestId('query-result').first()
    await expect(firstResult).toBeVisible()
    await expect(firstResult).toContainText(/\d+(\.\d+)?\s*(m|km)/)
    await expect(firstResult).toContainText(/网点|ATM/)

    await firstResult.click()
    await expect(page.getByText('数据来源')).toBeVisible()
  })

  test('银行周边小区：真实调用 nearby-communities 并返回均价', async ({ page }) => {
    test.skip(!(await hasPoiData(page)), '空库环境无 POI 数据')

    const bankName = await bankWithPricedCommunity(page)
    test.skip(!bankName, '当前数据没有带参考均价的周边小区')
    await page.goto('/query?tab=bank-communities')
    await expect(page.getByTestId('query-search-bank')).toBeVisible()

    await page.getByTestId('query-search-bank').fill(bankName)
    const suggestion = page
      .getByTestId('query-suggestion')
      .filter({ has: page.getByText(bankName, { exact: true }) })
      .first()
    await expect(suggestion).toBeVisible()
    await suggestion.click()

    const responsePromise = page.waitForResponse(
      (response) => response.url().includes('/nearby-communities') && response.status() === 200,
    )
    await page.getByTestId('query-submit').click()
    expect((await responsePromise).ok()).toBeTruthy()

    await expect(page.getByTestId('query-endpoint')).toContainText('nearby-communities')
    await expect(page.getByTestId('query-endpoint')).toContainText('radius=1000')
    await expect(page.getByTestId('query-result').first()).toBeVisible()
    // 至少一条政府参考均价可见；缺失值显示「均价未提供」而不是伪造价格
    await expect(
      page
        .getByTestId('query-result')
        .filter({ hasText: /元\/㎡/ })
        .first(),
    ).toBeVisible()
  })

  test('空结果展示提示并可扩大半径重查', async ({ page }) => {
    await page.route('**/nearest-banks**', (route) =>
      route.fulfill({
        json: { code: 0, message: 'ok', data: { poiId: 'mock', items: [] } },
      }),
    )

    await page.goto('/query')
    await page.getByTestId('query-suggestion').first().click()
    await page.getByTestId('query-submit').click()

    await expect(page.getByTestId('query-empty')).toBeVisible()
    await expect(page.getByTestId('query-empty')).toContainText('没有银行网点')
    await expect(page.getByRole('button', { name: '扩大到 2000 m 再查' })).toBeVisible()
  })
})
