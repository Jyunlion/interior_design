import { expect, test } from './fixtures.ts'
import { logIn, skipStudioGateIfShown } from './designer.ts'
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
  await expect(page.getByRole('button', { name: '單位：處' })).toBeVisible()
  await expect(page.getByLabel('單價（元）')).toHaveValue('1500')
  await expect(page.getByRole('button', { name: '工種：水電' })).toBeVisible()
  await expect(page.getByRole('button', { name: /^更多（規格/ })).toContainText('規格：Panasonic 星光・成本 NT$ 800')
  expect(failures).toEqual([])
})

test('sending a change order with an item left on 式 offers the library unit and price', async ({ page }) => {
  const suffix = uniqueSuffix()
  const itemName = `插座新增${suffix}`
  const failures = failedApiCalls(page)
  await logIn(page)
  const caseId = await seedConfirmedQuote(page, `E2E 預設單位 ${suffix}`, [{ trade: '木作', name: '客廳造型天花板', unit: '坪', quantity: 10, unitPrice: 8000 }])
  await apiCall(page, 'POST', '/catalog', { trade: '水電', name: itemName, unit: '處', unitPrice: 1500, brandModel: '', unitCost: 800 })

  await page.goto(`/cases/${caseId}?tab=changes`)
  await page.getByRole('link', { name: '開變更單' }).click()
  await page.getByLabel('為什麼要改').fill('主臥增加插座')
  await page.getByRole('combobox', { name: '項目名稱' }).fill(itemName)
  await page.getByLabel('數量').fill('4')
  await page.getByLabel('單價（元）').fill('6000')
  await page.getByRole('button', { name: '完成這一項' }).click()

  await page.getByRole('button', { name: '送給業主簽認' }).click()
  await page.getByRole('group', { name: `${itemName}的工種` }).getByRole('button', { name: '水電', exact: true }).click()
  await page.getByRole('button', { name: '送出', exact: true }).click()
  const reminder = page.getByRole('alert').filter({ hasText: '還是預設單位「式」' })
  const shareCard = page.getByRole('region', { name: '業主連結' })
  await skipStudioGateIfShown(page, reminder)
  await expect(reminder).toBeInViewport()
  await reminder.getByRole('button', { name: `${itemName} 套用項目庫` }).click()
  await expect(page.getByText('4 處 × NT$ 1,500')).toBeVisible()
  await page.getByRole('button', { name: '送出', exact: true }).click()
  await expect(shareCard).toBeVisible()
  await expect(page.getByText('淨額NT$ 6,000')).toBeVisible()
  expect(failures).toEqual([])
})
