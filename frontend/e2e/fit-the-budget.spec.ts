import { expect, test } from './fixtures.ts'
import { logIn, skipStudioGateIfShown } from './designer.ts'
import { apiCall, failedApiCalls, openClient, seedSentQuote, signOnPad, uniqueSuffix } from './journey.ts'

test('a sent quote is tried against the budget, sent as version 2, and a postponed item comes back as a change order', async ({ page, browser }) => {
  const designerFailures = failedApiCalls(page)
  await logIn(page)
  const { caseId, shareToken } = await seedSentQuote(page, `E2E 預算 ${uniqueSuffix()}`, [
    { trade: '木作', name: '主臥衣櫃', unit: '尺', quantity: 10, unitPrice: 9200, unitCost: 6400 },
    { trade: '木作', name: '客廳天花板', unit: '坪', quantity: 10, unitPrice: 8000 },
    { trade: '油漆', name: '全室油漆', unit: '坪', quantity: 60, unitPrice: 1000 },
  ])
  await apiCall(page, 'PUT', `/cases/${caseId}/payments`, { milestones: [{ name: '簽約', amount: 69600 }, { name: '木作完成', amount: 92800 }, { name: '完工驗收', amount: 69600 }] })
  const gap = page.getByRole('region', { name: '離業主的預算還差多少' })
  const { client, clientPage, clientFailures } = await openClient(browser)

  await test.step('designer tries it across the table without touching the quote', async () => {
    await page.goto(`/cases/${caseId}?tab=quotes`)
    await page.getByRole('link', { name: '看第 1 版報價' }).click()
    await page.getByRole('link', { name: /試算到預算內/ }).click()
    await page.getByLabel('業主說最多多少？').fill('15')
    await page.getByRole('button', { name: '開始試算' }).click()
    await expect(gap).toContainText('超出 NT$ 82,000')
    await page.evaluate(() => localStorage.clear())
    await page.reload()
    await expect(gap).toContainText('超出 NT$ 82,000')
    await page.getByRole('button', { name: '業主在旁邊' }).click()
    await page.getByRole('button', { name: /^主臥衣櫃/ }).click()
    await page.getByRole('button', { name: /^之後再做/ }).click()
    await expect(gap).toContainText('放得下，還剩 NT$ 10,000')
    await expect(page.getByText('毛利')).toHaveCount(0)
    await page.reload()
    await expect(gap).toContainText('放得下，還剩 NT$ 10,000')
    await clientPage.goto(`/s/${shareToken}`)
    await expect(clientPage.getByText('NT$ 232,000').first()).toBeVisible()
  })

  await test.step('one tap makes version 2 with the same total', async () => {
    await page.getByRole('button', { name: '改成第 2 版' }).click()
    await expect(page.getByRole('heading', { name: '第 2 版報價' })).toBeVisible()
    await expect(page.getByText(/已照試算改好，少 NT\$ 92,000/)).toBeVisible()
    const costs = page.getByText(/成本|毛利/).filter({ visible: true })
    await expect(costs).not.toHaveCount(0)
    await page.emulateMedia({ media: 'print' })
    await expect(costs).toHaveCount(0)
    await page.emulateMedia({ media: null })
    await page.getByRole('button', { name: '送給業主確認' }).click()
    const card = page.getByRole('region', { name: '業主連結' })
    const anyway = page.getByRole('button', { name: '照樣傳' })
    await skipStudioGateIfShown(page, anyway)
    await expect(page.getByRole('alert')).toContainText('主臥衣櫃（之後再做）')
    await anyway.click()
    await expect(card).toBeVisible()
  })

  await test.step('the client signs version 2 with installments that add up to it', async () => {
    await clientPage.goto(`/s/${shareToken}`)
    await clientPage.getByRole('link', { name: '看第 2 版' }).click()
    await expect(clientPage.getByText('比上一版少 NT$ 92,000').first()).toBeVisible()
    await expect(clientPage.getByRole('heading', { name: '之後再做 1 項' }).locator('..').getByRole('listitem')).toContainText('主臥衣櫃')
    await expect(clientPage.getByRole('heading', { name: '不含的項目' }).locator('..').getByRole('listitem')).toHaveText(['這版不含主臥衣櫃（之後再做）'])
    await clientPage.emulateMedia({ media: 'print' })
    await expect(clientPage.getByRole('region', { name: '不含這些' })).toContainText('主臥衣櫃（之後再做）')
    await clientPage.emulateMedia({ media: null })
    await expect(clientPage.getByRole('region', { name: '付款分期' }).getByText('共 3 期，合計 NT$ 140,000')).toBeVisible()
    await clientPage.getByLabel('您的姓名').last().fill('林小姐')
    await signOnPad(clientPage)
    await clientPage.getByRole('button', { name: '我確認這份報價' }).click()
    await expect(clientPage.getByText(/林小姐 已於 .* 確認/)).toBeVisible()
  })

  await test.step('the postponed item waits on the case and goes into a change order', async () => {
    await page.goto(`/cases/${caseId}?tab=quotes`)
    await page.getByRole('heading', { name: '之後再做' }).click()
    await page.getByRole('link', { name: '開變更單加進來' }).click()
    await page.getByRole('checkbox', { name: /主臥衣櫃/ }).check()
    await page.getByRole('button', { name: '加入 1 項' }).click()
    await page.getByRole('button', { name: '完成（1）' }).click()
    await page.getByRole('button', { name: '儲存', exact: true }).click()
    await expect(page.getByRole('heading', { name: '變更單 #1' })).toBeVisible()
    await page.goto(`/cases/${caseId}?tab=quotes`)
    await page.getByRole('heading', { name: '之後再做' }).click()
    await expect(page.getByRole('link', { name: '已放進變更單 #1' })).toBeVisible()
  })

  await client.close()
  expect(clientFailures).toEqual([])
  expect(designerFailures).toEqual([])
})
