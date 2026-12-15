import { expect, test } from './fixtures.ts'
import { logIn } from './designer.ts'
import { apiCall, failedApiCalls, seedConfirmedQuote, uniqueSuffix } from './journey.ts'

test('typing a change order item name suggests the library item and fills its unit and price', async ({ page }) => {
  const suffix = uniqueSuffix()
  const itemName = `插座開關新增${suffix}`
  const failures = failedApiCalls(page)
  await logIn(page)
  const caseId = await seedConfirmedQuote(page, `E2E 建議項目 ${suffix}`, [{ trade: '木作', name: '客廳造型天花板', unit: '坪', quantity: 10, unitPrice: 8000 }])
  await apiCall(page, 'POST', '/catalog', { trade: '水電', name: itemName, unit: '處', unitPrice: 1500, brandModel: 'Panasonic 星光', unitCost: 800 })

  await page.goto(`/cases/${caseId}?tab=changes`)
  await page.getByRole('link', { name: '開變更單' }).click()
  const name = page.getByRole('combobox', { name: '項目名稱' })
  await name.fill(`開關新增${suffix}`)
  const suggestion = page.getByRole('listbox', { name: '項目庫建議' }).getByRole('option', { name: new RegExp(itemName) })
  await expect(suggestion).toBeVisible()
  await expect(name).toBeInViewport()
  await suggestion.click()

  await expect(page.getByRole('listbox', { name: '項目庫建議' })).toHaveCount(0)
  await expect(name).toHaveValue(itemName)
  await expect(page.getByRole('textbox', { name: '單位', exact: true })).toHaveValue('處')
  await expect(page.getByLabel('單價（元）')).toHaveValue('1500')
  await expect(page.getByRole('textbox', { name: '工種', exact: true })).toHaveValue('水電')
  await expect(page.getByLabel('品牌／型號／規格')).toHaveValue('Panasonic 星光')
  expect(failures).toEqual([])
})
