import { expect, test } from './fixtures.ts'
import { logIn } from './designer.ts'
import { apiCall, failedApiCalls, uniqueSuffix, worksEveryDay } from './journey.ts'

test.use({ viewport: { width: 1280, height: 800 }, permissions: ['clipboard-read', 'clipboard-write'] })

test('the designer fills a quote with the keyboard and pastes the rest from Excel', async ({ page }) => {
  const suffix = uniqueSuffix()
  const outlet = `插座新增${suffix}`
  const failures = failedApiCalls(page)
  await logIn(page)
  await apiCall(page, 'POST', '/catalog', { trade: '水電', name: outlet, unit: '處', unitPrice: 1500, brandModel: '', unitCost: 800 })
  const created = await apiCall<{ id: number }>(page, 'POST', '/cases', { ...worksEveryDay, name: `E2E 桌機報價 ${suffix}`, clientName: '林小姐', clientPhone: '', address: '' })
  const quote = await apiCall<{ id: number }>(page, 'POST', `/cases/${created.id}/quotes`)
  await page.goto(`/quotes/${quote.id}`)

  const cell = (position: number, column: string) => page.getByLabel(`第 ${position} 項${column}`, { exact: true })
  await cell(1, '項目').click()
  await page.keyboard.type(outlet)
  await expect(page.getByRole('option', { name: new RegExp(outlet) })).toBeVisible()
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Enter')
  await expect(cell(1, '數量')).toBeFocused()
  await page.keyboard.type('8')
  await page.keyboard.press('Tab')
  await expect(cell(1, '單位')).toHaveValue('處')
  await page.keyboard.press('Tab')
  await expect(cell(1, '單價')).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(cell(2, '項目')).toBeFocused()

  const block = ['項次\t項目\t數量\t單位\t單價\t小計', '一\t木作工程\t\t\t\t', '1\t平釘天花板\t１２.5\t坪\tNT$3,800\t47,500', '2\t窗簾盒\t約20\t尺\t350\t7,000', '\t小計\t\t\t\t54,500'].join('\n')
  await page.evaluate((text) => navigator.clipboard.writeText(text), block)
  await page.keyboard.press('ControlOrMeta+V')
  const sheet = page.getByRole('dialog', { name: '確認貼上的表格' })
  await expect(sheet.getByText('合計列')).toBeVisible()
  await sheet.getByRole('button', { name: '加入 2 項' }).click()

  await expect(page.getByRole('status').filter({ hasText: '1 格看不懂' })).toBeVisible()
  await expect(cell(3, '數量')).toHaveAttribute('aria-invalid', 'true')
  await cell(3, '數量').click()
  await page.keyboard.press('ControlOrMeta+A')
  await page.keyboard.type('20')
  await expect(page.locator('.action-bar__total')).toContainText('NT$ 66,500')
  await page.getByRole('button', { name: '儲存', exact: true }).click()
  await expect(page.getByRole('button', { name: /^已儲存/ })).toBeVisible()

  await page.reload()
  await expect(cell(2, '項目')).toHaveValue('平釘天花板')
  await expect(cell(2, '單價')).toHaveValue('3,800')
  await expect(cell(3, '數量')).toHaveValue('20')
  await page.setViewportSize({ width: 390, height: 844 })
  await expect(page.getByRole('table', { name: '項目表' })).toHaveCount(0)
  await expect(page.getByRole('button', { name: /平釘天花板/ })).toBeVisible()
  expect(failures).toEqual([])
})
