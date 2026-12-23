import { expect, test } from './fixtures.ts'
import { logIn, openHome } from './designer.ts'
import { apiCall, uniqueSuffix } from './journey.ts'

for (const viewport of [{ width: 390, height: 844 }, { width: 360, height: 640 }]) {
  test(`postponing one case leaves the others on the row at ${viewport.width}`, async ({ page }) => {
    await page.setViewportSize(viewport)
    await logIn(page)
    const suffix = uniqueSuffix()
    const names = [`林宅 ${suffix}`, `陳宅 ${suffix}`, `王宅整層翻新 ${suffix}`]
    const ids: number[] = []
    for (const name of names) {
      ids.push((await apiCall<{ id: number }>(page, 'POST', '/cases', { name, clientName: '業主' })).id)
    }
    await page.route('**/api/cases', async (route) => {
      const response = await route.fetch()
      const cases = (await response.json()) as { id: number; summary: Record<string, unknown> }[]
      return route.fulfill({ response, json: cases.filter(({ id }) => ids.includes(id)).map((c) => ({ ...c, summary: { ...c.summary, billingReady: ids.indexOf(c.id) + 1 } })) })
    })
    await openHome(page)
    const today = page.getByRole('region', { name: '今天要做的事' })
    const rows = today.getByRole('link', { name: /^可以請款 \d 期(?!，)/ })
    await expect(rows).toHaveCount(3)

    const second = today.getByRole('button', { name: new RegExp(`^稍後再提醒：.*${names[1]}`) })
    expect((await second.boundingBox())?.height).toBeGreaterThanOrEqual(44)
    await second.click()
    await today.screenshot({ path: `/tmp/wt84/snooze-one-${viewport.width}.png` })
    await today.getByRole('button', { name: new RegExp(`^明天 .*${names[1]}`) }).click()
    await expect(today.getByRole('link', { name: new RegExp(names[1]) })).toHaveCount(0)
    await expect(today.getByRole('button', { name: /^還有 1 案：可以請款 4 期/ })).toBeVisible()

    await page.goto('/')
    await expect(rows).toHaveCount(1)
    const leading = (await rows.textContent()) ?? ''
    await today.getByRole('button', { name: /^稍後再提醒：可以請款/ }).click()
    await expect(today.getByRole('group', { name: '2 案都延後' })).toBeVisible()
    await today.screenshot({ path: `/tmp/wt84/snooze-row-${viewport.width}.png` })
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
    await today.getByRole('group', { name: '只延後這一案' }).getByRole('button', { name: /^明天/ }).click()
    await expect(rows).toHaveCount(1)
    await expect(rows).not.toHaveText(leading)
    await expect(rows).toBeFocused()
    await today.getByRole('button', { name: /^已延後 \d+ 項/ }).click()
    await expect(today.getByRole('button', { name: new RegExp(`^取消延後：可以請款 .*${suffix}`) })).toHaveCount(2)
    await today.screenshot({ path: `/tmp/wt84/snooze-next-${viewport.width}.png` })
  })
}

test('a removed off-day and a restored draft can both be taken back at 360', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 640 })
  await logIn(page)
  const { id } = await apiCall<{ id: number }>(page, 'POST', '/cases', { name: `反悔測試 ${uniqueSuffix()}`, clientName: '業主' })
  await page.goto(`/cases/${id}/edit`)
  await page.getByLabel(/其他不施工日/).fill('2027-01-09')
  await page.getByRole('button', { name: '加入', exact: true }).click()
  await page.getByRole('button', { name: '移除 1/9（六）' }).click()
  const undo = page.getByRole('button', { name: '復原「1/9（六）」' })
  await expect(undo).toBeInViewport()
  expect((await undo.boundingBox())?.height).toBeGreaterThanOrEqual(44)
  await page.screenshot({ path: '/tmp/wt84/undo-offday.png' })
  await undo.click()
  await expect(page.getByRole('button', { name: '移除 1/9（六）' })).toBeFocused()

  await page.goto(`/cases/${id}/site-logs/new`)
  await page.getByLabel(/做了什麼|今日|施工內容|進度/).first().fill('木工封板')
  await page.reload()
  await page.getByRole('button', { name: '清空重寫', exact: true }).click()
  await page.screenshot({ path: '/tmp/wt84/discard-draft.png' })
  await page.getByRole('button', { name: '留著' }).click()
  await expect(page.locator('textarea').filter({ hasText: '木工封板' })).toBeVisible()
})
