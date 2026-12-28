import { expect, test } from './fixtures.ts'
import { logIn, openHome } from './designer.ts'
import { apiCall, failedApiCalls, seedConfirmedQuote, taipeiDaysFromToday, uniqueSuffix } from './journey.ts'

function monthDay(isoDate: string): string {
  const [, month, day] = isoDate.split('-').map(Number)
  return `${month}/${day}`
}

test('a home task snoozed to tomorrow says so where it was, shows under 已延後 with the case name, can be undone, and returns when its day arrives', async ({ page }) => {
  const suffix = uniqueSuffix()
  const caseName = `E2E 延後待辦 ${suffix}`
  const title = `延後測試公告 ${suffix}`
  const taskLabel = `${title}：還有 1 案沒通知`
  const tomorrow = taipeiDaysFromToday(1)
  const designerFailures = failedApiCalls(page)
  await logIn(page)
  const caseId = await seedConfirmedQuote(page, caseName, [{ trade: '拆除', name: '室內拆除', unit: '式', quantity: 1, unitPrice: 30000 }], '台北市大安區和平東路 9 號')
  const notice = await apiCall<{ id: number }>(page, 'POST', '/stop-notices', {
    title,
    startsOn: taipeiDaysFromToday(1),
    endsOn: taipeiDaysFromToday(6),
    message: '停工期間不施工',
    caseIds: [caseId],
  })

  const today = page.getByRole('region', { name: '今天要做的事' })
  const row = today.getByRole('listitem').filter({ hasText: title })
  const snoozedToggle = today.getByRole('button', { name: /^已延後 \d+ 項/ })
  const snoozedRow = today.getByRole('listitem').filter({ hasText: title }).filter({ hasText: '再提醒' })

  await test.step('snoozing to tomorrow leaves 已延後 in its place, and 復原 brings it back', async () => {
    await openHome(page)
    await expect(row).toBeVisible()
    await expect(row).toContainText(caseName)
    await row.getByRole('button', { name: `稍後再提醒：${taskLabel}`, exact: true }).click()
    const place = await row.boundingBox()
    await row.getByRole('button', { name: `明天 ${monthDay(tomorrow)} 再提醒：${taskLabel}`, exact: true }).click()
    await expect(row).toContainText(`已延後，${monthDay(tomorrow)} 再提醒`)
    expect((await row.boundingBox())?.y).toBe(place?.y)
    const undo = row.getByRole('button', { name: `復原：${taskLabel}`, exact: true })
    expect((await undo.boundingBox())?.height).toBeGreaterThanOrEqual(44)
    await undo.click()
    await expect(row.getByRole('link')).toContainText(caseName)
    await row.getByRole('button', { name: `稍後再提醒：${taskLabel}`, exact: true }).click()
    await row.getByRole('button', { name: `明天 ${monthDay(tomorrow)} 再提醒：${taskLabel}`, exact: true }).click()
    await expect(row).toContainText(`已延後，${monthDay(tomorrow)} 再提醒`)
  })

  await test.step('it sits under 已延後 with the case name and the reminder date, and stays there after a reload', async () => {
    await openHome(page)
    await expect(today).toBeVisible()
    await expect(row).toHaveCount(0)
    await snoozedToggle.click()
    await expect(snoozedRow).toHaveCount(1)
    await expect(snoozedRow).toContainText(caseName)
    await expect(snoozedRow).toContainText(`${monthDay(tomorrow)} 再提醒`)
  })

  await test.step('undoing the snooze brings it back', async () => {
    await snoozedRow.getByRole('button', { name: `取消延後：${taskLabel}`, exact: true }).click()
    await expect(row).toHaveCount(1)
    await expect(snoozedRow).toHaveCount(0)
    await openHome(page)
    await expect(row).toBeVisible()
  })

  await test.step('a snoozed task returns once the reminder day arrives', async () => {
    await row.getByRole('button', { name: `稍後再提醒：${taskLabel}`, exact: true }).click()
    await row.getByRole('button', { name: `明天 ${monthDay(tomorrow)} 再提醒：${taskLabel}`, exact: true }).click()
    await expect(row).toContainText(`已延後，${monthDay(tomorrow)} 再提醒`)
    await page.clock.setFixedTime(new Date(`${taipeiDaysFromToday(3)}T12:00:00+08:00`))
    await openHome(page)
    await expect(row).toBeVisible()
    await expect(row).toContainText(caseName)
  })

  await page.request.delete(`/api/stop-notices/${notice.id}`)
  expect(designerFailures).toEqual([])
})
