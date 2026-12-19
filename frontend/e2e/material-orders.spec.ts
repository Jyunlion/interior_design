import { expect, test } from './fixtures.ts'
import { logIn } from './designer.ts'
import { apiCall, failedApiCalls, taipeiDaysFromToday, uniqueSuffix } from './journey.ts'

test('designer records a material order that arrives after the crew, sees it on home, then marks it arrived', async ({ page }) => {
  const suffix = uniqueSuffix()
  const caseName = `E2E 簡宅叫料 ${suffix}`
  const item = `霧面灰地磚${suffix}`
  const failures = failedApiCalls(page)
  await logIn(page)
  const created = await apiCall<{ id: number }>(page, 'POST', '/cases', { name: caseName })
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

  await test.step('home lists the order under today’s tasks and the case card flags it', async () => {
    await page.goto('/')
    const today = page.getByRole('region', { name: '今天要做的事' })
    await expect(today.getByText(/材料到貨要追 \d+ 項/)).toBeVisible()
    await expect(page.getByRole('listitem').filter({ hasText: caseName }).getByText('材料到貨晚於進場 1 項')).toBeVisible()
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
