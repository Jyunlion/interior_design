import type { Locator } from '@playwright/test'
import { accessibilityChecker } from './accessibility.ts'
import { logIn } from './designer.ts'
import { expect, test } from './fixtures.ts'
import { apiCall, seedConfirmedQuote, uniqueSuffix } from './journey.ts'

test.use({ viewport: { width: 1280, height: 800 }, contextOptions: { reducedMotion: 'reduce' } })

async function edges(locator: Locator) {
  const box = await locator.boundingBox()
  expect(box).not.toBeNull()
  const { x, y, width, height } = box!
  return { left: Math.round(x), top: Math.round(y), right: Math.round(x + width), bottom: Math.round(y + height) }
}

test('on a laptop the navigation stays beside the page, and the case summary stays beside its tabs', async ({ page }) => {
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
})
