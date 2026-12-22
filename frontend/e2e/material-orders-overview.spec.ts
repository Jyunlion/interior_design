import { expect, test } from './fixtures.ts'
import { logIn } from './designer.ts'
import { apiCall, failedApiCalls, taipeiDaysFromToday, uniqueSuffix } from './journey.ts'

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
    await apiCall(page, 'POST', `/cases/${second.id}/schedule`, { trade: '泥作', startsOn: taipeiDaysFromToday(2), endsOn: taipeiDaysFromToday(4) })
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
      expectedOn: taipeiDaysFromToday(3),
    })
  })

  const overdueRow = page.getByRole('listitem').filter({ hasText: overdueItem })
  const lateRow = page.getByRole('listitem').filter({ hasText: lateItem })

  await test.step('home links to the overview because two cases are involved', async () => {
    await page.goto('/')
    const today = page.getByRole('region', { name: '今天要做的事' })
    await today.getByRole('link', { name: /材料到貨要追 \d+ 項/ }).click()
    await expect(page).toHaveURL(/\/materials$/)
    await expect(page.getByRole('heading', { name: '材料未到貨', level: 1 })).toBeVisible()
  })

  await test.step('groups list the overdue order before the one later than the crew start', async () => {
    await expect(overdueRow).toBeVisible()
    await expect(lateRow).toBeVisible()
    const overdueGroup = page.getByRole('region', { name: '逾期未到' })
    const lateGroup = page.getByRole('region', { name: '到貨晚於進場' })
    await expect(overdueGroup.getByRole('listitem').filter({ hasText: overdueItem })).toBeVisible()
    await expect(lateGroup.getByRole('listitem').filter({ hasText: lateItem })).toBeVisible()
    const titles = await page.getByRole('heading', { level: 2 }).allTextContents()
    const overdueAt = titles.findIndex((title) => title.startsWith('逾期未到'))
    const lateAt = titles.findIndex((title) => title.startsWith('到貨晚於進場'))
    expect(overdueAt).toBeGreaterThanOrEqual(0)
    expect(lateAt).toBeGreaterThan(overdueAt)
  })

  await test.step('vendor chip filters the list and a second tap clears it', async () => {
    const chips = page.getByRole('group', { name: '依廠商篩選' })
    await chips.getByRole('button', { name: `${lateVendor} 1`, exact: true }).click()
    await expect(page).toHaveURL(new RegExp(`vendor=`))
    await expect(lateRow).toBeVisible()
    await expect(overdueRow).toHaveCount(0)
    await expect(page.getByRole('link', { name: `LINE 一次問${lateVendor}（1 項）` })).toBeVisible()
    await chips.getByRole('button', { name: `${lateVendor} 1`, exact: true }).click()
    await expect(overdueRow).toBeVisible()
    await expect(page.getByRole('link', { name: /^LINE 一次問/ })).toHaveCount(0)
  })

  await test.step('marking arrived keeps the row in place and undo restores it', async () => {
    await overdueRow.getByRole('button', { name: `已到貨：${overdueItem}`, exact: true }).click()
    await expect(overdueRow.getByText('今天到貨', { exact: true })).toBeVisible()
    await expect(overdueRow.getByRole('button', { name: `復原（改回未到）：${overdueItem}`, exact: true })).toBeVisible()
    await overdueRow.getByRole('button', { name: `復原（改回未到）：${overdueItem}`, exact: true }).click()
    await expect(overdueRow.getByRole('button', { name: `已到貨：${overdueItem}`, exact: true })).toBeVisible()
    await expect(overdueRow.getByText('今天到貨', { exact: true })).toHaveCount(0)
  })

  expect(failures).toEqual([])
})
