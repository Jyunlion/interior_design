import { expect, test } from './fixtures.ts'
import { logIn, openHome } from './designer.ts'
import { uniqueSuffix } from './journey.ts'

test('snooze options sit on their own line and keep the row title wide at 360', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 780 })
  const caseName = `E2E 長名稱的王宅整層翻新 ${uniqueSuffix()}`
  const created = await (await (async () => {
    await logIn(page)
    return page.request.post('/api/cases', { data: { name: caseName, clientName: '王先生' } })
  })()).json()
  await page.route('**/api/cases', async (route) => {
    if (route.request().method() !== 'GET') {
      return route.continue()
    }
    const response = await route.fetch()
    const cases = (await response.json()) as { id: number; summary: Record<string, unknown> }[]
    const patched = cases.filter((c) => c.id === created.id).map((c) => ({ ...c, summary: { ...c.summary, billingReady: 2 } }))
    return route.fulfill({ response, json: patched })
  })
  await openHome(page)
  const row = page.getByRole('listitem').filter({ hasText: '可以請款' }).filter({ hasText: caseName }).filter({ hasNot: page.getByRole('listitem') })
  await expect(row).toBeVisible()
  const before = await row.getByRole('link').boundingBox()
  await row.getByRole('button', { name: /稍後再提醒/ }).click()
  await expect(row.getByRole('button', { name: /^明天 .*再提醒/ })).toBeVisible()
  const after = await row.getByRole('link').boundingBox()
  expect(after?.width).toBeGreaterThanOrEqual((before?.width ?? 0) - 1)
  const optionsBox = await row.getByRole('group', { name: '延後到' }).boundingBox()
  expect(optionsBox?.y).toBeGreaterThanOrEqual((after?.y ?? 0) + (after?.height ?? 0) - 1)
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
  await row.screenshot({ path: '/tmp/snooze-360-open.png' })
  await row.getByRole('button', { name: /^明天 .*再提醒/ }).click()
  await page.getByRole('button', { name: /已延後 1 項/ }).click()
  await page.getByRole('region', { name: '今天要做的事' }).screenshot({ path: '/tmp/snooze-360-list.png' })
})
