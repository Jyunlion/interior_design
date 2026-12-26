import { expect, test } from './fixtures.ts'
import { addBlankItem, logIn } from './designer.ts'
import { failedApiCalls, uniqueSuffix } from './journey.ts'

test('an empty quote starts without a row, adding a blank item reuses the untouched one, and a restored draft opens no row until saving stops at the unnamed one', async ({ page }) => {
  const designerFailures = failedApiCalls(page)
  await logIn(page)
  const created = await (await page.request.post('/api/cases', { data: { name: `E2E 還原報價 ${uniqueSuffix()}`, clientName: '林小姐', clientPhone: '0912-345-678', address: '' } })).json()
  const quote = await (await page.request.post(`/api/cases/${created.id}/quotes`)).json()

  await page.goto(`/quotes/${quote.id}`)
  await expect(page.getByRole('heading', { name: '這份報價從哪裡開始？' })).toBeVisible()
  await expect(page.locator('.item-row')).toHaveCount(0)
  await page.getByRole('button', { name: '從空白開始' }).click()
  await expect(page.getByLabel('項目名稱')).toBeVisible()
  await page.getByLabel(/備註與條款/).fill('付款三期')
  await addBlankItem(page)
  await expect(page.locator('.item-row')).toHaveCount(1)
  await expect(page.getByLabel('項目名稱')).toBeFocused()
  await page.getByLabel('單價（元）').fill('800')
  await page.getByRole('button', { name: /收起/ }).click()
  await expect(page.getByRole('button', { name: /第 1 項（未命名）.*點開編輯/ })).toHaveAttribute('aria-expanded', 'false')
  await addBlankItem(page)
  await expect(page.locator('.item-row')).toHaveCount(2)
  await page.getByLabel('項目名稱').fill('客廳造型天花板')
  await page.getByLabel('單價（元）').fill('6500')
  await page.getByRole('button', { name: '完成這一項' }).click()

  await page.reload()
  await expect(page.getByText(/還沒儲存的修改/)).toBeVisible()
  await expect(page.locator('.item-row__summary[aria-expanded="true"]')).toHaveCount(0)
  await page.getByRole('button', { name: '儲存', exact: true }).click()
  await expect(page.getByText('第 1 項缺名稱', { exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: /第 1 項（未命名）/ })).toHaveAttribute('aria-expanded', 'true')
  await expect(page.getByLabel('項目名稱')).toBeFocused()

  await page.getByRole('button', { name: '第 1 項其他動作' }).click()
  await page.getByRole('menuitem', { name: '刪除' }).click()
  await page.getByRole('button', { name: '儲存', exact: true }).click()
  await expect(page.getByText(/已儲存 \d\d:\d\d/)).toBeVisible()
  await expect(page.getByRole('button', { name: /未命名/ })).toHaveCount(0)
  await expect(page.getByRole('button', { name: /客廳造型天花板/ })).toBeVisible()
  expect(designerFailures).toEqual([])
})
