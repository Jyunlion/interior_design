import { expect, test } from './fixtures.ts'
import { logIn, openHome } from './designer.ts'
import { apiCall, failedApiCalls, openOrder, showAllMaterials, taipeiDaysFromToday, uniqueSuffix } from './journey.ts'

test('designer reviews unarrived materials across two cases, asks a vendor, filters by stage and marks one arrived then undoes it', async ({ page }) => {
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
    await apiCall(page, 'POST', `/cases/${second.id}/schedule`, { trade: '泥作', startsOn: taipeiDaysFromToday(20), endsOn: taipeiDaysFromToday(22), sundayWork: true })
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
    await expect(page.getByRole('heading', { name: '還沒到場的料', level: 1 })).toBeVisible()
    await showAllMaterials(page)
  })

  await test.step('both orders are listed as holding up a crew, and asking a vendor is remembered until undone', async () => {
    const holdsUp = page.getByRole('region', { name: '會拖到師傅' })
    await expect(holdsUp.getByRole('listitem').filter({ hasText: overdueItem })).toBeVisible()
    await expect(holdsUp.getByRole('listitem').filter({ hasText: lateItem })).toBeVisible()
    await expect(lateRow.getByText(/^泥作 .*進場，晚 1 天到$/)).toBeVisible()
    await expect(lateRow.getByRole('link', { name: `LINE 問廠商：${lateItem}` })).toHaveAttribute('href', /line\.me/)
    await page.context().route(/line\.me/, (route) => route.fulfill({ body: '' }))
    const opened = page.waitForEvent('popup')
    await lateRow.getByRole('link', { name: `LINE 問廠商：${lateItem}` }).click()
    await (await opened).close()
    await expect(lateRow.getByText(/^\d+\/\d+ 問過$/)).toBeVisible()
    await page.reload()
    await showAllMaterials(page)
    await expect(lateRow.getByText(/^\d+\/\d+ 問過$/)).toBeVisible()
    await openOrder(lateRow, lateItem)
    await lateRow.getByRole('button', { name: `更多：${lateItem}` }).click()
    await lateRow.getByRole('menuitem', { name: /^取消「.*問過」$/ }).click()
    await expect(lateRow.getByRole('link', { name: `LINE 問廠商：${lateItem}` })).toHaveText('問廠商')
  })

  await test.step('a day the vendor answered is saved in place, leads to the crew entry and can be undone', async () => {
    await lateRow.getByRole('button', { name: `改到貨日：${lateItem}` }).click()
    await lateRow.getByLabel('預計到貨日').fill(taipeiDaysFromToday(23))
    await expect(lateRow.getByRole('alert').filter({ hasText: /^泥作 .*進場，晚 3 天到/ })).toBeVisible()
    await expect(lateRow.getByRole('link', { name: '改泥作進場日' })).toHaveAttribute('href', /tab=schedule#schedule-\d+$/)
    await lateRow.getByRole('button', { name: `復原到貨日：${lateItem}` }).click()
    await expect(lateRow.getByText(/^✓ 已改回/)).toBeVisible()
    await expect(lateRow.getByText(/^泥作 .*進場，晚 1 天到/)).toBeVisible()
  })

  await test.step('the stage chip keeps the list to ordered materials and a second tap clears it', async () => {
    const other = await apiCall<{ id: number }>(page, 'POST', '/cases', { name: `E2E 自備宅 ${suffix}` })
    const lamp = `嵌燈${suffix}`
    await apiCall(page, 'POST', `/cases/${other.id}/client-items`, { name: lamp, quantity: 1, specNote: '', neededBy: taipeiDaysFromToday(1), trade: '', status: 'pending', needsSize: false })
    await page.reload()
    await showAllMaterials(page)
    const chips = page.getByRole('group', { name: '依進度篩選' })
    await expect(page.getByText(lamp)).toBeVisible()
    await chips.getByRole('button', { name: /^沒到 \d+$/ }).click()
    await expect(page).toHaveURL(/stage=arrive/)
    await expect(lateRow).toBeVisible()
    await expect(page.getByText(lamp)).toHaveCount(0)
    await chips.getByRole('button', { name: /^沒到 \d+$/ }).click()
    await expect(page.getByText(lamp)).toBeVisible()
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
