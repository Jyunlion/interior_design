import { expect, test } from './fixtures.ts'
import { homeTask, logIn, openHome } from './designer.ts'
import { apiCall, failedApiCalls, taipeiDaysFromToday, taipeiToday, uniqueSuffix, worksEveryDay } from './journey.ts'

test('designer records a material order that arrives after the crew, sees it on home, then marks it arrived', async ({ page }) => {
  const suffix = uniqueSuffix()
  const caseName = `E2E 簡宅叫料 ${suffix}`
  const item = `霧面灰地磚${suffix}`
  const failures = failedApiCalls(page)
  await logIn(page)
  const created = await apiCall<{ id: number }>(page, 'POST', '/cases', { ...worksEveryDay, name: caseName })
  await apiCall(page, 'POST', `/cases/${created.id}/schedule`, { trade: '泥作', startsOn: taipeiDaysFromToday(2), endsOn: taipeiDaysFromToday(4) })
  const section = page.getByRole('region', { name: /材料下訂/ })

  await test.step('designer adds an order expected after the tiler starts', async () => {
    await page.goto(`/cases/${created.id}?tab=selections`)
    await section.getByRole('button', { name: '＋ 新增下訂' }).click()
    await section.getByLabel('品項').fill(item)
    await section.getByLabel('廠商（選填）').fill('大同建材')
    await section.getByRole('button', { name: '泥作' }).click()
    await section.getByLabel('預計到貨日（選填）').fill(taipeiDaysFromToday(3))
    await section.getByRole('button', { name: '儲存' }).click()
    const row = section.getByRole('listitem').filter({ hasText: item })
    await expect(row.getByText('已下訂', { exact: true })).toBeVisible()
    await expect(row.getByText(/到貨晚於進場：泥作/)).toBeVisible()
    await expect(row.getByRole('link', { name: 'LINE 問廠商' })).toHaveAttribute('href', /line\.me/)
  })

  await test.step('home gathers the order with what the tiler still lacks', async () => {
    await openHome(page)
    await expect(homeTask(page, caseName, /進場前還缺東西.*還缺 .*1 項材料/)).toBeVisible()
    await expect(homeTask(page, caseName, '材料到貨要追')).toHaveCount(0)
  })

  await test.step('designer marks it arrived and the warning clears', async () => {
    await page.goto(`/cases/${created.id}?tab=selections`)
    const row = section.getByRole('listitem').filter({ hasText: item })
    await row.getByRole('button', { name: `已到貨：${item}` }).click()
    await expect(row.getByText('已到貨', { exact: true })).toBeVisible()
    await expect(section.getByText(/到貨晚於進場/)).toHaveCount(0)
    await row.getByRole('button', { name: `改回未到：${item}` }).click()
    await expect(row.getByText('已下訂', { exact: true })).toBeVisible()
  })

  expect(failures).toEqual([])
})

test('designer records an arrived order as an expense, sees it on both sides, and deleting the expense brings the button back', async ({ page }) => {
  const suffix = uniqueSuffix()
  const caseName = `E2E 到貨記帳 ${suffix}`
  const item = `系統櫃板材${suffix}`
  const failures = failedApiCalls(page)
  await logIn(page)
  const created = await apiCall<{ id: number }>(page, 'POST', '/cases', { ...worksEveryDay, name: caseName })
  const section = page.getByRole('region', { name: /材料下訂/ })
  const row = section.getByRole('listitem').filter({ hasText: item })
  const expenseRows = page.getByRole('list', { name: '支出明細' }).getByRole('listitem')

  await test.step('add an order and mark it arrived', async () => {
    await page.goto(`/cases/${created.id}?tab=selections`)
    await section.getByRole('button', { name: '＋ 新增下訂' }).click()
    await section.getByLabel('品項').fill(item)
    await section.getByLabel('廠商（選填）').fill('大同建材')
    await section.getByRole('button', { name: '儲存' }).click()
    await expect(row.getByRole('button', { name: `記成支出：${item}`, exact: true })).toHaveCount(0)
    await row.getByRole('button', { name: `已到貨：${item}` }).click()
    await expect(row.getByText('已到貨', { exact: true })).toBeVisible()
  })

  await test.step('the expense form is prefilled with the vendor and arrival date, then saved with an amount', async () => {
    await row.getByRole('button', { name: `記成支出：${item}`, exact: true }).click()
    const form = section.getByRole('group', { name: `記成支出：${item}` })
    await expect(form.getByLabel('付給誰')).toHaveValue('大同建材')
    await expect(form.getByLabel('日期')).toHaveValue(taipeiToday())
    await form.getByLabel('金額（NT$）').fill('12000')
    await form.getByRole('button', { name: '記成支出', exact: true }).click()
    await expect(row.getByText('已記支出 NT$ 12,000', { exact: true })).toBeVisible()
    await expect(row.getByRole('button', { name: `記成支出：${item}`, exact: true })).toHaveCount(0)
  })

  await test.step('the expense shows in the case expenses', async () => {
    await page.goto(`/cases/${created.id}?tab=expenses`)
    await expect(expenseRows).toHaveCount(1)
    await expect(expenseRows.first()).toContainText('大同建材')
    await expect(expenseRows.first()).toContainText('NT$ 12,000')
    await expect(expenseRows.first()).toContainText(item)
  })

  await test.step('deleting the expense returns the button on the order', async () => {
    await expenseRows.first().getByRole('button', { name: '刪除', exact: true }).click()
    await expenseRows.first().getByRole('button', { name: '確定刪除' }).click()
    await expect(expenseRows).toHaveCount(0)
    await page.goto(`/cases/${created.id}?tab=selections`)
    await expect(row.getByText('已記支出', { exact: false })).toHaveCount(0)
    await expect(row.getByRole('button', { name: `記成支出：${item}`, exact: true })).toBeVisible()
  })

  expect(failures).toEqual([])
})
