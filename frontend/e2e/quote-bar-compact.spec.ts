import { expect, test } from './fixtures.ts'
import { logIn } from './designer.ts'
import { apiCall, failedApiCalls, uniqueSuffix } from './journey.ts'

test('the draft quote bar stays slim and a split can be chosen before every quantity is filled', async ({ page }) => {
  const failures = failedApiCalls(page)
  await logIn(page)
  const { id: caseId } = await apiCall<{ id: number }>(page, 'POST', '/cases', { name: `E2E 底部列 ${uniqueSuffix()}`, clientName: '林小姐' })
  const quote = await apiCall<{ id: number }>(page, 'POST', `/cases/${caseId}/quotes`)
  const line = (trade: string, name: string, unitPrice: number) => ({ trade, name, unit: '式', quantityMilli: 1000, unitPrice, brandModel: '', note: '' })
  await apiCall(page, 'PUT', `/quotes/${quote.id}`, { items: [line('水電', '全室配線', 60000), line('木作', '天花板', 40001)], terms: '', discount: 0, taxRate: 0 })
  const bar = page.locator('.action-bar')
  const barHeight = async () => (await bar.boundingBox())?.height ?? 0

  await page.goto(`/quotes/${quote.id}`)
  await page.getByRole('button', { name: /天花板/ }).click()
  await page.getByLabel('數量', { exact: true }).fill('')
  await page.getByRole('button', { name: '完成這一項' }).click()
  await expect(bar.getByRole('button', { name: /還有 1 項未填數量/ })).toBeVisible()
  await expect.poll(barHeight).toBeLessThanOrEqual(844 * 0.16)
  const add = page.getByRole('button', { name: '＋ 加項目' })
  await expect(add).toBeInViewport({ ratio: 1 })
  const addBottom = async () => {
    const [button, below] = [await add.boundingBox(), await bar.boundingBox()]
    return (below?.y ?? 0) - (button?.y ?? 0) - (button?.height ?? 0)
  }
  expect(await addBottom()).toBeGreaterThanOrEqual(0)

  await page.getByRole('button', { name: '3 期 30/40/30' }).click()
  await expect(page.getByText('第 2 期 木作進場')).toBeInViewport()
  await expect(bar.getByText(/^已排好付款分期（3 期 30\/40\/30）。還有 1 項沒填數量，報價還沒儲存/)).toBeVisible()
  await expect.poll(barHeight).toBeLessThanOrEqual(844 * 0.16)

  await bar.getByRole('button', { name: /^尚未儲存/ }).click()
  await expect(bar.getByText(/有變更尚未儲存（已自動暫存在這台裝置/)).toBeVisible()
  await bar.getByRole('button', { name: /還有 1 項未填數量/ }).click()
  await page.getByLabel('數量', { exact: true }).fill('1')
  await bar.getByRole('button', { name: '儲存', exact: true }).click()
  await expect(bar.getByRole('button', { name: /^已儲存 \d\d:\d\d/ })).toBeVisible()
  const plan = page.getByRole('region', { name: '付款分期' })
  await expect(plan).toContainText('NT$ 30,000')
  await expect(plan).toContainText('NT$ 40,000')
  await expect(plan).toContainText('NT$ 30,001')
  expect(failures).toEqual([])
})
