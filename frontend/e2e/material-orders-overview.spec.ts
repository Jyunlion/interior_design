import { expect, test } from './fixtures.ts'
import { logIn, openHome } from './designer.ts'
import { apiCall, failedApiCalls, openOrder, taipeiDaysFromToday, uniqueSuffix } from './journey.ts'

test('designer reviews unarrived materials across two cases, filters by vendor and marks one arrived then undoes it', async ({ page }) => {
  const suffix = uniqueSuffix()
  const overdueCase = `E2E 逾期宅 ${suffix}`
  const lateCase = `E2E 晚到宅 ${suffix}`
  const overdueItem = `進口檜木地板${suffix}`
  const lateItem = `義大利花磚${suffix}`
  const overdueVendor = `木森行${suffix}`
  const lateVendor = `磚匠坊${suffix}`
  const failures = failedApiCalls(page)
  await logIn(page)

  await test.step('seed two cases with orders from two vendors', async () => {
    const first = await apiCall<{ id: number }>(page, 'POST', '/cases', { name: overdueCase })
    const second = await apiCall<{ id: number }>(page, 'POST', '/cases', { name: lateCase })
    await apiCall(page, 'POST', `/cases/${second.id}/schedule`, { trade: '泥作', startsOn: taipeiDaysFromToday(20), endsOn: taipeiDaysFromToday(22) })
    await apiCall(page, 'POST', `/cases/${first.id}/material-orders`, {
      item: overdueItem,
      vendor: overdueVendor,
      note: '',
      trade: '',
      orderedOn: taipeiDaysFromToday(-10),
      expectedOn: taipeiDaysFromToday(-3),
    })
    await apiCall(page, 'POST', `/cases/${second.id}/material-orders`, {
      item: lateItem,
      vendor: lateVendor,
      note: '',
      trade: '泥作',
      orderedOn: taipeiDaysFromToday(-1),
      expectedOn: taipeiDaysFromToday(21),
    })
  })

  const overdueRow = page.getByRole('listitem').filter({ hasText: overdueItem })
  const lateRow = page.getByRole('listitem').filter({ hasText: lateItem })

  await test.step('home links to the overview because two cases are involved', async () => {
    const today = await openHome(page)
    await today.getByRole('link', { name: /^材料到貨要追 \d+ 項，一起看/ }).click()
    await expect(page).toHaveURL(/\/materials$/)
    await expect(page.getByRole('heading', { name: '材料未到貨', level: 1 })).toBeVisible()
  })

  await test.step('groups list the overdue order after the one later than the crew start', async () => {
    await expect(overdueRow).toBeVisible()
    await expect(lateRow).toBeVisible()
    const overdueGroup = page.getByRole('region', { name: '逾期未到' })
    const lateGroup = page.getByRole('region', { name: '會耽誤進場' })
    await expect(overdueGroup.getByRole('listitem').filter({ hasText: overdueItem })).toBeVisible()
    await expect(lateGroup.getByRole('listitem').filter({ hasText: lateItem })).toBeVisible()
    const titles = await page.getByRole('heading', { level: 2 }).allTextContents()
    const overdueAt = titles.findIndex((title) => title.startsWith('逾期未到'))
    const lateAt = titles.findIndex((title) => title.startsWith('會耽誤進場'))
    expect(lateAt).toBe(0)
    expect(overdueAt).toBeGreaterThan(lateAt)
    await expect(lateRow.getByText(/^泥作 .*進場，晚 1 天到$/)).toBeVisible()
    await expect(lateRow.getByRole('link', { name: `LINE 問廠商：${lateItem}` })).toHaveAttribute('href', /line\.me/)
  })

  await test.step('a day the vendor answered is saved in place, leads to the crew entry and can be undone', async () => {
    await openOrder(lateRow, lateItem)
    await lateRow.getByRole('button', { name: `改到貨日：${lateItem}` }).click()
    await lateRow.getByLabel('預計到貨日').fill(taipeiDaysFromToday(23))
    await expect(lateRow.getByRole('alert').filter({ hasText: /^泥作 .*進場，晚 3 天到/ })).toBeVisible()
    await expect(lateRow.getByRole('link', { name: '改泥作進場日' })).toHaveAttribute('href', /tab=schedule#schedule-\d+$/)
    await lateRow.getByRole('button', { name: `復原到貨日：${lateItem}` }).click()
    await expect(lateRow.getByText(/^✓ 已改回/)).toBeVisible()
    await expect(lateRow.getByText(/^泥作 .*進場，晚 1 天到/)).toBeVisible()
  })

  await test.step('vendor chip filters the list and a second tap clears it', async () => {
    const chips = page.getByRole('group', { name: '依廠商篩選' })
    await chips.getByRole('button', { name: `${lateVendor} 1`, exact: true }).click()
    await expect(page).toHaveURL(new RegExp(`vendor=`))
    await expect(lateRow).toBeVisible()
    await expect(overdueRow).toHaveCount(0)
    await chips.getByRole('button', { name: `${lateVendor} 1`, exact: true }).click()
    await expect(overdueRow).toBeVisible()
  })

  await test.step('marking arrived keeps the row in place and undo restores it', async () => {
    await openOrder(overdueRow, overdueItem)
    await overdueRow.getByRole('button', { name: `已到貨：${overdueItem}`, exact: true }).click()
    await expect(overdueRow.getByText('今天到貨', { exact: true })).toBeVisible()
    await expect(overdueRow.getByRole('button', { name: `復原（改回未到）：${overdueItem}`, exact: true })).toBeVisible()
    await overdueRow.getByRole('button', { name: `復原（改回未到）：${overdueItem}`, exact: true }).click()
    await expect(overdueRow.getByRole('button', { name: `已到貨：${overdueItem}`, exact: true })).toBeVisible()
    await expect(overdueRow.getByText('今天到貨', { exact: true })).toHaveCount(0)
  })

  expect(failures).toEqual([])
})
