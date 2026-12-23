import { expect, test } from './fixtures.ts'
import { logIn } from './designer.ts'
import { apiCall, failedApiCalls, openClient, seedConfirmedQuote, taipeiDaysFromToday, uniqueSuffix } from './journey.ts'

test('client reports a supplied item as bought then delivered and the designer sees it', async ({ page, browser }) => {
  const suffix = uniqueSuffix()
  const caseName = `E2E 蔡宅自備品 ${suffix}`
  const itemName = `嵌燈${suffix}`
  const designerFailures = failedApiCalls(page)
  await logIn(page)
  const caseId = await seedConfirmedQuote(page, caseName, [{ trade: '水電', name: '全室配管', unit: '式', quantity: 1, unitPrice: 50000 }])
  const section = page.getByRole('region', { name: /業主自備品/ })

  await test.step('designer adds an item due in 2 days', async () => {
    await page.goto(`/cases/${caseId}?tab=selections`)
    await section.getByRole('button', { name: '＋ 新增自備品' }).click()
    await section.getByLabel('品名').fill(itemName)
    await section.getByLabel('數量').fill('6')
    await section.getByLabel('需送到工地日期（選填）').fill(taipeiDaysFromToday(2))
    await section.getByRole('button', { name: '儲存' }).click()
    const row = section.getByRole('listitem').filter({ hasText: itemName })
    await expect(row.getByText('未買', { exact: true })).toBeVisible()
    await expect(section.getByText(/1 項自備品 3 天內要送到工地/)).toBeVisible()
  })

  const progress = await apiCall<{ token: string }>(page, 'POST', `/cases/${caseId}/progress-link`)
  const { client, clientPage, clientFailures } = await openClient(browser)

  await test.step('client sees the item under 待您處理 and reports bought then delivered', async () => {
    await clientPage.goto(`/s/${progress.token}`)
    const todos = clientPage.getByRole('region', { name: /待您處理/ })
    await expect(todos.getByText(itemName)).toBeVisible()
    await expect(todos.getByText('自備品送到工地')).toBeVisible()
    const items = clientPage.getByRole('region', { name: /您自備的物品/ })
    const row = items.getByRole('listitem').filter({ hasText: itemName })
    await expect(row).toBeHidden()
    await todos.getByRole('link', { name: /自備品送到工地/ }).click()
    await row.getByRole('button', { name: '我買好了' }).click()
    await expect(row.locator('.badge')).toHaveText('已買')
    await row.getByRole('button', { name: '已送到工地' }).click()
    await expect(row.locator('.badge')).toHaveText('✓ 已送到')
    await expect(row.getByRole('button')).toHaveCount(0)
  })

  await test.step('designer sees the client reported delivery', async () => {
    await page.reload()
    const row = section.getByRole('listitem').filter({ hasText: itemName })
    await expect(row.getByText(/業主 .+ 回報已送到/)).toBeVisible()
    await expect(section.getByText(/3 天內要送到工地/)).toHaveCount(0)
  })

  await client.close()
  expect(designerFailures).toEqual([])
  expect(clientFailures).toEqual([])
})
