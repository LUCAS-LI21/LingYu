import { expect, test, type Locator, type Page } from '@playwright/test'

/**
 * 地图交互回归。
 *
 * 默认高德 JS API 2.0；无 Key / SDK 失败时降级 Leaflet + Esri。
 * 用例不假设具体引擎，只按 data-map-engine 分支断言。
 */

type Engine = 'amap' | 'leaflet'

interface PinBox {
  id: string
  x: number
  y: number
  width: number
  height: number
}

async function readCount(page: Page): Promise<number> {
  const text = await page.getByTestId('result-count').textContent()
  return Number((text ?? '').replace(/[^\d]/g, ''))
}

/** 等 SDK 加载/降级完成：容器已出现即不再白屏。 */
async function waitForMap(page: Page): Promise<{ map: Locator; engine: Engine }> {
  await page.goto('/')
  const map = page.getByTestId('map-canvas')
  await expect(map).toBeVisible({ timeout: 30_000 })
  await expect
    .poll(
      async () => {
        const engine = await map.getAttribute('data-map-engine')
        if (engine === 'amap' && (await page.locator('.amap-container').count())) return 'amap'
        if (engine === 'leaflet' && (await page.locator('.leaflet-container').count()))
          return 'leaflet'
        return 'loading'
      },
      { timeout: 30_000 },
    )
    .toMatch(/amap|leaflet/)
  return { map, engine: (await map.getAttribute('data-map-engine')) as Engine }
}

async function pinBoxes(page: Page): Promise<PinBox[]> {
  return page.locator('.poi-pin').evaluateAll((nodes) =>
    nodes.map((node) => {
      const rect = node.getBoundingClientRect()
      return {
        id: node.getAttribute('data-poi-id') ?? '',
        x: rect.x,
        y: rect.y,
        width: rect.width,
        height: rect.height,
      }
    }),
  )
}

/** 选一个中心点未被左右面板、顶部 AI 查询条等浮层遮挡的点位。 */
async function pickFreePin(page: Page, map: Locator): Promise<PinBox> {
  const box = await map.boundingBox()
  if (!box) throw new Error('地图未渲染')
  const boxes = await pinBoxes(page)
  const candidates = boxes.filter(
    (item) =>
      item.x > box.x + box.width * 0.28 &&
      item.x < box.x + box.width * 0.7 &&
      item.y > box.y + box.height * 0.12 &&
      item.y < box.y + box.height * 0.58,
  )
  for (const pin of candidates) {
    // 命中测试：中心点必须落在该 marker 自身，否则会被浮层拦截点击
    const free = await page.evaluate(
      ({ index, x, y }) => {
        const node = document.querySelectorAll('.poi-pin')[index]
        const hit = document.elementFromPoint(x, y)
        return Boolean(node && hit && (hit === node || node.contains(hit)))
      },
      { index: boxes.indexOf(pin), x: pin.x + pin.width / 2, y: pin.y + pin.height / 2 },
    )
    if (free) return pin
  }
  throw new Error('视野内没有未被浮层遮挡的点位')
}

test.describe('地图交互', () => {
  test('默认引擎加载成功，底图可在浅灰/标准/卫星之间切换并记忆', async ({ page }) => {
    const { map, engine } = await waitForMap(page)
    // 不白屏：地图容器有实际高度
    const box = await map.boundingBox()
    expect(box?.height ?? 0).toBeGreaterThan(200)

    await expect(map).toHaveAttribute('data-basemap', 'basemap-light')

    await page.getByTestId('basemap-color').click()
    await expect(map).toHaveAttribute('data-basemap', 'basemap-color')
    // Leaflet 彩色模式必须去掉灰度滤镜；高德模式不套滤镜
    if (engine === 'leaflet') {
      const filter = await page.evaluate(() => {
        const pane = document.querySelector('.leaflet-tile-pane')
        return pane ? getComputedStyle(pane).filter : 'none'
      })
      expect(filter).toBe('none')
    }

    await page.getByTestId('basemap-satellite').click()
    await expect(map).toHaveAttribute('data-basemap', 'basemap-satellite')

    // 署名必须随底图来源保留
    const attribution =
      engine === 'amap'
        ? page.getByTestId('map-attribution')
        : page.locator('.leaflet-control-attribution')
    await expect(attribution).toContainText(engine === 'amap' ? '高德地图' : 'Esri')

    // 刷新后记住选择
    await page.reload()
    await expect(page.getByTestId('map-canvas')).toHaveAttribute(
      'data-basemap',
      'basemap-satellite',
    )
  })

  test('底图切换时标记位置不跳变', async ({ page }) => {
    const { map } = await waitForMap(page)
    await expect(page.locator('.poi-pin').first()).toBeVisible({ timeout: 30_000 })
    await page.waitForTimeout(600)

    const before = (await pinBoxes(page)).slice(0, 8).filter((pin) => pin.id)
    expect(before.length).toBeGreaterThan(0)

    await page.getByTestId('basemap-satellite').click()
    await expect(map).toHaveAttribute('data-basemap', 'basemap-satellite')
    await page.waitForTimeout(800)

    const after = new Map((await pinBoxes(page)).map((pin) => [pin.id, pin]))
    for (const pin of before) {
      const next = after.get(pin.id)
      expect(next, `标记 ${pin.id} 切换底图后消失`).toBeTruthy()
      expect(Math.abs((next as PinBox).x - pin.x)).toBeLessThanOrEqual(1.5)
      expect(Math.abs((next as PinBox).y - pin.y)).toBeLessThanOrEqual(1.5)
    }
  })

  test('框选返回点位，数量与结果列表一致', async ({ page, isMobile }) => {
    // 框选入口在移动端隐藏（sm:flex），本用例只覆盖桌面
    test.skip(isMobile, '移动端没有框选入口')
    const { map } = await waitForMap(page)
    await expect(page.locator('.poi-pin').first()).toBeVisible({ timeout: 30_000 })
    await page.waitForTimeout(800)

    const before = await readCount(page)
    expect(before).toBeGreaterThan(0)

    await page.getByRole('button', { name: '框选' }).click()
    await expect(page.locator('[data-box-mode="1"]')).toHaveCount(1, { timeout: 5000 })
    await page.waitForTimeout(150)
    const box = await map.boundingBox()
    if (!box) throw new Error('地图未渲染')

    // 从地图中部拖一个矩形；框选模式下标记不拦截鼠标
    await page.mouse.move(box.x + box.width * 0.42, box.y + box.height * 0.4)
    await page.mouse.down()
    await page.mouse.move(box.x + box.width * 0.62, box.y + box.height * 0.62, { steps: 12 })
    await page.mouse.up()

    await expect(page.getByText('已框选')).toBeVisible({ timeout: 5000 })
    await expect.poll(() => readCount(page), { timeout: 5000 }).toBeLessThan(before)
    const after = await readCount(page)
    expect(after).toBeGreaterThan(0)

    // 右侧结果头部与隐藏计数器同源，数量必须一致
    await expect(page.getByTestId('result-total-desktop')).toHaveText(String(after))

    await page.getByRole('button', { name: '清除' }).click()
    await expect(page.getByText('已框选')).toBeHidden({ timeout: 5000 })
    await expect(page.getByTestId('result-count')).toHaveText(String(before))
  })

  test('点击标记弹出信息窗并可进入详情', async ({ page, isMobile }) => {
    const { map } = await waitForMap(page)
    await expect(page.locator('.poi-pin').first()).toBeVisible({ timeout: 30_000 })
    await page.waitForTimeout(600)

    const pin = await pickFreePin(page, map)
    const x = pin.x + pin.width / 2
    const y = pin.y + pin.height / 2
    // Playwright 的合成 touch 事件不会触发高德 Marker 的 click；移动端布局仍用鼠标事件验证弹窗与详情
    await page.mouse.click(x, y)

    const popup = page.locator('.poi-popup').first()
    await expect(popup).toBeVisible({ timeout: 5000 })
    await expect(popup).toContainText(/银行|小区|ATM/)

    if (isMobile) {
      // 移动端点标记会同时打开底部详情面板，这是移动端的主详情入口
      const sheet = page.getByTestId('mobile-detail-sheet')
      await expect(sheet).toBeVisible({ timeout: 5000 })
      await expect(sheet.getByText('数据来源')).toBeVisible()
    } else {
      await popup.getByRole('button', { name: '查看详情' }).click()
      await expect(page.getByText('数据来源')).toBeVisible({ timeout: 5000 })
    }
  })

  test('任何缩放级别都只用白环小点，不做聚合大圆', async ({ page }) => {
    const { map } = await waitForMap(page)
    await expect(page.locator('.poi-pin').first()).toBeVisible({ timeout: 30_000 })
    await page.waitForTimeout(500)

    expect(await page.locator('.poi-pin').count()).toBeGreaterThan(0)
    expect(await page.locator('.poi-cluster').count()).toBe(0)

    // 两种引擎都支持地图内滚轮缩放
    const box = await map.boundingBox()
    if (!box) throw new Error('地图未渲染')
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
    await page.mouse.wheel(0, -240)
    await page.waitForTimeout(1200)
    await expect(page.locator('.poi-pin').first()).toBeVisible()
    expect(await page.locator('.poi-cluster').count()).toBe(0)
  })

  test('高德 SDK 加载失败时自动降级并提示当前为备用底图', async ({ page }) => {
    test.skip(process.env.VITE_MAP_ENGINE === 'leaflet', '显式配置 Leaflet 时不应出现降级提示')
    // 即使有 Key，也阻断高德 SDK 请求，验证兜底路径
    await page.route('**/webapi.amap.com/**', (route) => route.abort())
    await page.goto('/')
    const map = page.getByTestId('map-canvas')
    await expect(map).toBeVisible({ timeout: 30_000 })
    await expect(map).toHaveAttribute('data-map-engine', 'leaflet', { timeout: 30_000 })
    await expect(page.getByTestId('map-fallback-banner')).toContainText('当前为备用底图')
    await expect(page.locator('.leaflet-container')).toBeVisible()
    await expect(page.locator('.poi-pin').first()).toBeVisible({ timeout: 30_000 })
  })
})
