import type { Locator } from '@playwright/test'
import { accessibilityChecker } from './accessibility.ts'
import { logIn } from './designer.ts'
import { expect, test } from './fixtures.ts'
import { apiCall, expectNoSidewaysScroll, seedConfirmedQuote, uniqueSuffix } from './journey.ts'

const upright = { width: 820, height: 1180 }
const sideways = { width: 1180, height: 820 }

test.use({ viewport: upright, hasTouch: true, contextOptions: { reducedMotion: 'reduce' } })

async function edges(locator: Locator) {
  const box = await locator.boundingBox()
  expect(box).not.toBeNull()
  const { x, y, width, height } = box!
  return { left: Math.round(x), top: Math.round(y), right: Math.round(x + width), bottom: Math.round(y + height) }
}

test('on an upright tablet the pages use the width, and turning it keeps the place and the typing', async ({ page }) => {
  await logIn(page)
  const suffix = uniqueSuffix()
  const caseId = await seedConfirmedQuote(page, `E2E 直放平板 ${suffix}`, [{ trade: '水電', name: '配管', unit: '式', quantity: 1, unitPrice: 200000 }])
  const needs = Array.from({ length: 24 }, (_, index) => ({ space: '客廳', text: `收納需求 ${index + 1}`, priority: 'want', sourceKey: '' }))
  await apiCall(page, 'POST', `/cases/${caseId}/needs`, { needs })
  const accessibility = accessibilityChecker(page)

  await test.step('home keeps the navigation at the bottom and shows cases side by side', async () => {
    await accessibility.open('直放平板首頁', '/')
    const nav = await edges(page.getByRole('navigation', { name: '主要導覽' }))
    expect(nav).toMatchObject({ left: 0, right: upright.width, bottom: upright.height })
    const list = await edges(page.getByRole('region', { name: '案件清單' }))
    expect(list.right - list.left).toBeGreaterThan(700)
    const first = await edges(page.getByRole('region', { name: '案件清單' }).getByRole('listitem').first())
    expect(first.right - first.left).toBeLessThan((list.right - list.left) / 2 + 2)
    await expectNoSidewaysScroll(page)
  })

  await test.step('a sheet is a dialog in the middle and the bar lines up with the page', async () => {
    await accessibility.open('直放平板案件頁', `/cases/${caseId}`)
    const head = await edges(page.getByRole('region', { name: '業主與地點' }))
    const add = await edges(page.getByRole('button', { name: /^快速新增/ }))
    expect(add.right).toBe(head.right)
    await page.getByRole('button', { name: '選封面照片' }).click()
    const dialog = await edges(page.getByRole('dialog', { name: '封面照片' }))
    expect(Math.abs(dialog.left - (upright.width - dialog.right))).toBeLessThanOrEqual(1)
    expect(Math.abs(dialog.top - (upright.height - dialog.bottom))).toBeLessThanOrEqual(2)
    await page.getByRole('button', { name: '關閉', exact: true }).click()
  })

  await test.step('turning it keeps the row being read on screen', async () => {
    await accessibility.open('直放平板需求清單', `/cases/${caseId}/needs`)
    await expectNoSidewaysScroll(page)
    const row = page.getByRole('button', { name: /收納需求 12/ })
    await page.waitForLoadState('networkidle')
    await row.evaluate((element) => window.scrollBy(0, element.getBoundingClientRect().top - window.innerHeight * 0.28))
    await page.waitForTimeout(500)
    await page.setViewportSize(sideways)
    await expect(page.getByRole('link', { name: '工班行程' })).toBeVisible()
    await expect(row).toBeInViewport({ ratio: 1 })
    await page.waitForTimeout(700)
    await page.setViewportSize(upright)
    await expect(page.getByRole('link', { name: '工班行程' })).toHaveCount(0)
    await expect(row).toBeInViewport({ ratio: 1 })
  })

  await test.step('turning it keeps what is being typed, with the cursor in the field', async () => {
    await page.goto(`/cases/${caseId}?tab=expenses`)
    await page.getByRole('button', { name: '記一筆支出' }).click()
    const amount = page.getByLabel(/^金額/).first()
    await amount.fill('12800')
    for (const size of [sideways, upright]) {
      await page.setViewportSize(size)
      await page.waitForTimeout(700)
      await expect(amount).toHaveValue('12800')
      await expect(amount).toBeFocused()
      await expect(amount).toBeInViewport()
    }
  })
})
