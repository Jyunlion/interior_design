import type { Locator, Page } from '@playwright/test'
import { accessibilityChecker } from './accessibility.ts'
import { logIn } from './designer.ts'
import { expect, test } from './fixtures.ts'
import { apiCall, expectNoSidewaysScroll, failedApiCalls, seedConfirmedQuote, taipeiDaysFromToday, uniqueSuffix, worksEveryDay } from './journey.ts'

test.use({ viewport: { width: 1280, height: 800 }, contextOptions: { reducedMotion: 'reduce' } })

async function edges(locator: Locator) {
  const box = await locator.boundingBox()
  expect(box).not.toBeNull()
  const { x, y, width, height } = box!
  return { left: Math.round(x), top: Math.round(y), right: Math.round(x + width), bottom: Math.round(y + height) }
}

test('on a laptop the navigation stays beside the page, and the case summary stays beside its tabs', async ({ page, browser }) => {
  await logIn(page)
  const suffix = uniqueSuffix()
  const caseId = await seedConfirmedQuote(page, `E2E 書桌 ${suffix}`, [{ trade: '水電', name: '配管', unit: '式', quantity: 1, unitPrice: 200000 }])
  for (let index = 1; index <= 12; index++) {
    await apiCall(page, 'POST', `/cases/${caseId}/change-orders`, { title: `追加 ${index}`, reason: '現場追加', items: [{ trade: '水電', name: '插座', unit: '式', quantityMilli: 1000, unitPrice: 1000, brandModel: '', note: '' }], photoIds: [], extraDays: 0, replyDays: 3 })
  }
  const accessibility = accessibilityChecker(page)
  const nav = page.getByRole('navigation', { name: '主要導覽' })

  await test.step('home shows today beside the cases', async () => {
    await accessibility.open('寬螢幕首頁', '/')
    await expect(nav).toHaveCount(1)
    const today = await edges(page.getByRole('region', { name: '今天的行程' }))
    const cases = await edges(page.getByRole('region', { name: '案件清單' }))
    expect(today.left).toBeGreaterThanOrEqual((await edges(nav)).right)
    expect(cases.left).toBeGreaterThan(today.right)
  })

  await test.step('the case summary and the tabs stay while the tab scrolls, and the bar lines up with the tab', async () => {
    await accessibility.open('寬螢幕案件頁', `/cases/${caseId}?tab=changes`)
    await expect(nav).toHaveCount(1)
    await expect(page.getByText('#1 追加 1', { exact: true })).toBeAttached()
    const summary = page.getByRole('region', { name: '業主與地點' })
    const tabs = page.getByRole('tablist')
    const before = await edges(summary)
    await page.mouse.move(900, 400)
    await page.mouse.wheel(0, 600)
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(200)
    expect(await edges(summary)).toEqual(before)
    await expect(tabs).toBeInViewport({ ratio: 1 })
    const tabsEdges = await edges(tabs)
    expect(tabsEdges.left).toBeGreaterThan(before.right)
    const main = await edges(page.getByRole('link', { name: '開變更單', exact: true }))
    expect(main.right).toBe(tabsEdges.right)
    expect(main.left).toBeGreaterThanOrEqual(tabsEdges.left)
  })

  await test.step('a sheet opened from the summary is a dialog in the middle, over the tabs and the bar', async () => {
    const opener = page.getByRole('button', { name: '選封面照片' })
    await opener.click()
    const sheet = page.getByRole('dialog', { name: '封面照片' })
    await expect(sheet).toBeVisible()
    const dialog = await edges(sheet)
    expect(dialog.top).toBeGreaterThan(0)
    expect(Math.abs(dialog.top - (800 - dialog.bottom))).toBeLessThanOrEqual(2)
    const covered = await sheet.evaluate((element) => {
      const { left, right, top } = element.getBoundingClientRect()
      return [left + 30, right - 30].every((x) => element.contains(document.elementFromPoint(x, top + 30)))
    })
    expect(covered).toBe(true)
    await sheet.getByRole('button', { name: '關閉', exact: true }).focus()
    await page.keyboard.press('Escape')
    await expect(sheet).toHaveCount(0)
  })

  await test.step('a second action waits behind ⋯ until the mouse or the keyboard reaches its row, and touch always shows it', async () => {
    await apiCall(page, 'POST', `/cases/${caseId}/site-logs`, { logDate: taipeiDaysFromToday(0), summary: '配管完成', concealedWork: false, photoIds: [] })
    const diaryPath = `/cases/${caseId}?tab=logs`
    await page.goto(diaryPath)
    const day = page.getByRole('listitem').filter({ hasText: '配管完成' })
    const edit = day.getByRole('link', { name: /^編輯 .* 日誌$/ })
    const word = edit.getByText('編輯', { exact: true })
    await page.mouse.move(5, 5)
    await expect(word).toHaveCSS('opacity', '0')
    await day.hover()
    await expect(word).toHaveCSS('opacity', '1')
    await page.mouse.move(5, 5)
    await expect(word).toHaveCSS('opacity', '0')
    await edit.focus()
    await expect(word).toHaveCSS('opacity', '1')

    const touch = await browser.newContext({ viewport: { width: 1280, height: 800 }, hasTouch: true, isMobile: true, storageState: await page.context().storageState() })
    const tablet = await touch.newPage()
    await tablet.goto(diaryPath)
    await expect(tablet.getByRole('link', { name: /^編輯 .* 日誌$/ }).getByText('編輯', { exact: true })).toHaveCSS('opacity', '1')
    await touch.close()
  })
})

async function picture(page: Page, background: string, text = ''): Promise<Buffer> {
  const maker = await page.context().newPage()
  await maker.setViewportSize({ width: 800, height: 600 })
  await maker.setContent(`<body style="margin:0;background:${background}">${text}`)
  const image = await maker.screenshot()
  await maker.close()
  return image
}

test('on a laptop the designer prices items in a table, moves through photos with the arrows and finds an outlet on the drawing', async ({ page }) => {
  await logIn(page)
  const suffix = uniqueSuffix()
  const failures = failedApiCalls(page)
  const accessibility = accessibilityChecker(page)
  const items = ['甲', '乙'].map((name) => `${name}${suffix}`)
  for (const name of items) {
    await apiCall(page, 'POST', '/catalog', { trade: `工種${suffix}`, name, unit: '式', unitPrice: 1000, brandModel: '', unitCost: 700 })
  }

  await test.step('two prices are typed one under the other, and cost stays hidden until asked for', async () => {
    await accessibility.open('寬螢幕報價項目庫', '/catalog')
    await page.getByRole('button', { name: new RegExp(`^工種${suffix}`) }).click()
    const table = page.getByRole('table', { name: '報價項目' })
    await expect(table.getByRole('row')).toHaveCount(3)
    await expect(table.getByRole('columnheader', { name: '成本單價' })).toHaveCount(0)
    const prices = table.getByRole('textbox', { name: /，單價$/ })
    await prices.first().fill('1200')
    await page.keyboard.press('Enter')
    await expect(prices.nth(1)).toBeFocused()
    await page.keyboard.type('1300')
    await page.keyboard.press('Enter')
    await expect(page.getByText(/^✓ 已儲存/)).toBeVisible()
    await page.reload()
    await page.getByLabel('搜尋項目庫').fill(suffix)
    await expect(prices).toHaveCount(2)
    expect((await prices.evaluateAll((inputs) => inputs.map((input) => (input as HTMLInputElement).value))).sort()).toEqual(['1,200', '1,300'])
    await expectNoSidewaysScroll(page)
  })

  await test.step('photos open beside the board and the arrows follow the rows on screen', async () => {
    const photoIds: number[] = []
    for (const colour of ['#a33', '#3a3', '#33a', '#aa3', '#3aa']) {
      const uploaded = await page.request.post('/api/inspiration-photos', { multipart: { photo: { name: 'look.png', mimeType: 'image/png', buffer: await picture(page, colour, suffix) } } })
      photoIds.push(((await uploaded.json()) as { id: number }).id)
    }
    await apiCall(page, 'POST', '/inspirations', { photoIds, room: 'kitchen', styles: [], note: suffix, source: '' })
    await page.goto('/catalog/inspiration')
    await page.getByRole('button', { name: '搜尋', exact: true }).click()
    await page.getByLabel('搜尋靈感圖庫').fill(suffix)
    const tiles = page.getByRole('button', { name: /^照片 \d/ })
    await expect(tiles).toHaveCount(5)
    await tiles.first().click()
    const beside = page.getByRole('button', { name: '放大' })
    await expect(beside).toBeVisible()
    const first = await edges(tiles.first())
    expect(first.right).toBeLessThan((await edges(beside)).left)
    await page.keyboard.press('ArrowDown')
    const current = page.locator('[data-tile][aria-current="true"]')
    await expect(tiles.first()).not.toHaveAttribute('aria-current', 'true')
    expect((await edges(current)).top).toBeGreaterThanOrEqual(first.bottom)
    await accessibility.check('寬螢幕靈感圖庫')
    await page.keyboard.press('Escape')
    await expect(beside).toHaveCount(0)
  })

  await test.step('a pin on the drawing opens its row in the list', async () => {
    const { id: caseId } = await apiCall<{ id: number }>(page, 'POST', '/cases', { ...worksEveryDay, name: `E2E 圖邊清單 ${suffix}` })
    const line = { quantity: 1, heightCm: 30, note: '' }
    const { outlets } = await apiCall<{ outlets: { id: number }[] }>(page, 'POST', `/cases/${caseId}/outlets`, { outlets: [{ ...line, space: '客廳', kind: '雙插', purpose: '電視櫃' }, { ...line, space: '廚房', kind: '單插', purpose: '冰箱' }] })
    const drawing = await page.request.post(`/api/cases/${caseId}/documents`, { multipart: { file: { name: 'plan.png', mimeType: 'image/png', buffer: await picture(page, '#fff') }, category: 'drawing', note: '', clientVisible: 'true', title: '水電配置圖', trades: '水電' } })
    const { id: documentId } = (await drawing.json()) as { id: number }
    await apiCall(page, 'POST', `/documents/${documentId}/pins`, { kind: 'outlet', itemId: outlets[1].id, note: '', x: 0.5, y: 0.5 })
    await accessibility.open('寬螢幕開關插座表', `/cases/${caseId}/outlets`)
    const plan = page.getByRole('region', { name: '水電配置圖上的位置' })
    await plan.locator('[data-pin="1"]').scrollIntoViewIfNeeded()
    const pin = await edges(plan.locator('[data-pin="1"]'))
    const row = page.locator(`#item-${outlets[1].id}`)
    expect(pin.right).toBeLessThan((await edges(row)).left)
    await page.mouse.click((pin.left + pin.right) / 2, pin.top + 10)
    await expect(row.getByRole('button', { expanded: true }).first()).toBeVisible()
  })

  const { id: materialId } = await apiCall<{ id: number }>(page, 'POST', '/materials', { trade: '泥作', name: `地磚${suffix}`, spec: '', vendor: '', vendorContact: '', price: 1800, unit: '坪', note: '', photoIds: [], leadDays: 0 })
  await accessibility.open('寬螢幕材料庫', `/catalog/materials/${materialId}`)
  await expect(page.getByRole('region', { name: `地磚${suffix}` })).toBeVisible()
  await test.step('a material half edited beside the grid is not lost by opening another one', async () => {
    const other = `壁磚${suffix}`
    await apiCall(page, 'POST', '/materials', { trade: '泥作', name: other, spec: '', vendor: '', vendorContact: '', price: 900, unit: '坪', note: '', photoIds: [], leadDays: 0 })
    await page.reload()
    await page.getByLabel('參考價（NT$，選填）').fill('2000')
    await page.getByRole('link', { name: new RegExp(other) }).click()
    await page.getByRole('alertdialog', { name: '還沒儲存' }).getByRole('button', { name: '儲存後離開' }).click()
    await expect(page.getByRole('region', { name: other })).toBeVisible()
    await expect(page.getByRole('link', { name: new RegExp(`地磚${suffix}.*2,000`) })).toBeVisible()
  })

  await accessibility.open('寬螢幕收支', '/money')
  await accessibility.open('寬螢幕現金流', '/money/cash-flow')
  await test.step('an imaginary income is tried and dropped again', async () => {
    await page.getByRole('button', { name: /^試算/ }).click()
    await page.getByRole('button', { name: '＋ 加一筆', exact: true }).click()
    const sheet = page.getByRole('dialog', { name: '加一筆試算' })
    await sheet.getByLabel('金額（NT$）').fill('30萬')
    await sheet.getByRole('button', { name: '兩週後' }).click()
    await accessibility.check('現金流加一筆試算')
    await sheet.getByRole('button', { name: '加進試算' }).click()
    await expect(page.getByRole('region', { name: '試算改了什麼' })).toContainText('多一筆收入')
    await accessibility.check('現金流試算')
    await page.getByRole('button', { name: '回到原本' }).click()
    await expect(page.getByRole('heading', { name: '試算中' })).toHaveCount(0)
  })
  await test.step('a whole next case is tried over half a year', async () => {
    await page.getByRole('button', { name: '再接一案看看' }).click()
    const sheet = page.getByRole('dialog', { name: '再接一案' })
    await sheet.getByLabel('總價', { exact: true }).fill('120')
    await accessibility.check('再接一案')
    await sheet.getByRole('button', { name: '看撐不撐得住' }).click()
    await expect(page.getByText(/以後只看大概/)).toBeVisible()
    await accessibility.check('再接一案試算')
    await page.getByRole('link', { name: /太滿/ }).click()
    await expect(page.getByRole('link', { name: '新案子' })).toBeVisible()
    await accessibility.check('接下來半年')
  })
  expect(failures).toEqual([])
})
