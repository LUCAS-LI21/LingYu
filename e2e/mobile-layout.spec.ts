import { expect, test } from '@playwright/test'

/** 窄屏布局回归：320px 下不允许页面横向溢出，筛选与底图按钮必须可见可点。 */
test.describe('移动端窄屏布局', () => {
  test('320px 地图/查询/洞察无横向溢出，筛选面板可用', async ({ page, isMobile }) => {
    test.skip(!isMobile, '仅覆盖移动端项目')
    await page.setViewportSize({ width: 320, height: 640 })

    await page.goto('/map')
    await expect(page.getByTestId('open-filter-sheet')).toBeVisible()
    await expect(page.getByTestId('basemap-satellite')).toBeVisible()
    const mapOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
    )
    expect(mapOverflow).toBe(false)

    await page.getByTestId('open-filter-sheet').click()
    const sheet = page.getByTestId('mobile-detail-sheet')
    await expect(sheet).toBeVisible()
    await sheet.getByRole('button', { name: '完成' }).click()
    await expect(sheet).toBeHidden()

    for (const route of ['/query', '/stats']) {
      await page.goto(route)
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
      )
      expect(overflow, `${route} 横向溢出`).toBe(false)
    }
  })
})
