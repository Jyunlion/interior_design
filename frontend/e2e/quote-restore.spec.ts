import { expect, test } from './fixtures.ts'
import { logIn } from './designer.ts'
import { failedApiCalls, uniqueSuffix } from './journey.ts'

test('a restored quote draft saves past the blank row it started with and opens an unnamed row at its name', async ({ page }) => {
  const designerFailures = failedApiCalls(page)
  await logIn(page)
  const created = await (await page.request.post('/api/cases', { data: { name: `E2E 還原報價 ${uniqueSuffix()}`, clientName: '林小姐', clientPhone: '0912-345-678', address: '' } })).json()
  const quote = await (await page.request.post(`/api/cases/${created.id}/quotes`)).json()

  await page.goto(`/quotes/${quote.id}`)
  await expect(page.getByLabel('項目名稱')).toBeVisible()
  await page.getByLabel(/備註與條款/).fill('付款三期')
  await page.getByRole('button', { name: '新增空白項目' }).click()
  await page.getByLabel('單價（元）').fill('800')
  await page.getByRole('button', { name: '完成這一項' }).click()
  await page.getByRole('button', { name: '新增空白項目' }).click()
  await page.getByLabel('項目名稱').fill('客廳造型天花板')
  await page.getByLabel('單價（元）').fill('6500')
  await page.getByRole('button', { name: '完成這一項' }).click()

  await page.reload()
  await expect(page.getByText(/還沒儲存的修改/)).toBeVisible()
  await page.getByRole('button', { name: '儲存' }).click()
  await expect(page.getByText('第 2 項缺名稱', { exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: /第 2 項（未命名）/ })).toHaveAttribute('aria-expanded', 'true')
  await expect(page.getByLabel('項目名稱')).toBeFocused()

  await page.getByRole('button', { name: '第 2 項其他動作' }).click()
  await page.getByRole('menuitem', { name: '刪除' }).click()
  await page.getByRole('button', { name: '儲存' }).click()
  await expect(page.getByText('已儲存')).toBeVisible()
  await expect(page.getByRole('button', { name: /未命名/ })).toHaveCount(0)
  await expect(page.getByRole('button', { name: /客廳造型天花板/ })).toBeVisible()
  expect(designerFailures).toEqual([])
})
