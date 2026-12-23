import { expect, test } from './fixtures.ts'
import { logIn } from './designer.ts'
import { apiCall, failedApiCalls, uniqueSuffix } from './journey.ts'

test('a draft quote points out work it implies but leaves out, and never guesses the quantity', async ({ page }) => {
  const failures = failedApiCalls(page)
  await logIn(page)
  const { id: caseId } = await apiCall<{ id: number }>(page, 'POST', '/cases', { name: `漏項 ${uniqueSuffix()}`, clientName: '林小姐' })
  const quote = await apiCall<{ id: number }>(page, 'POST', `/cases/${caseId}/quotes`)
  const line = (trade: string, name: string, unitPrice: number) => ({ trade, name, unit: '式', quantityMilli: 1000, unitPrice, brandModel: '', note: '' })
  await apiCall(page, 'PUT', `/quotes/${quote.id}`, { items: [line('拆除', '舊櫥櫃拆除', 8000), line('泥作', '浴室地壁磁磚', 50000)], terms: '', discount: 0, taxRate: 0 })
  const missing = page.locator('.missing-items')
  const row = (text: string) => missing.locator('.missing-items__list > li').filter({ hasText: text })
  const mention = page.getByRole('button', { name: /可能漏了 \d+ 項/ })

  await test.step('the bar mentions it once and opens the list', async () => {
    await page.goto(`/quotes/${quote.id}`)
    await mention.click()
    await expect(row('有拆除，沒有清運')).toBeInViewport()
    await expect(row('浴室有貼磚，沒有防水')).toBeVisible()
    await expect(mention).toHaveCount(0)
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
  })

  await test.step('what this case does not need is remembered and can come back', async () => {
    const saved = page.waitForResponse((response) => response.url().endsWith('/unneeded-items'))
    await row('浴室有貼磚').getByRole('button', { name: /^這案不需要/ }).click()
    expect((await saved).ok()).toBe(true)
    await page.reload()
    await expect(missing.getByText('這案不需要的 1 項')).toBeAttached()
    await mention.click()
    await missing.getByText('這案不需要的 1 項').click()
    await missing.getByRole('button', { name: /^放回清單/ }).click()
    await expect(row('浴室有貼磚，沒有防水')).toBeVisible()
  })

  await test.step('one tap adds the line and leaves the quantity to the designer', async () => {
    await row('有拆除，沒有清運').getByRole('button', { name: /^加入報價/ }).click()
    await expect(row('有拆除，沒有清運')).toHaveCount(0)
    await expect(page.locator('.action-bar__total')).toContainText('58,000')
    await page.getByRole('button', { name: '去填數量' }).click()
    await expect(page.getByLabel('數量', { exact: true })).toBeFocused()
    await page.getByLabel('數量', { exact: true }).fill('2')
    await page.getByLabel('單價（元）').fill('6000')
    await expect(page.locator('.action-bar__total')).toContainText('70,000')
    await page.getByRole('button', { name: '儲存', exact: true }).click()
    await expect(page.getByText(/^已儲存/)).toBeVisible()
  })
  expect(failures).toEqual([])
})
