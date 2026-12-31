import { expect, test } from './fixtures.ts'
import { accessibilityChecker } from './accessibility.ts'
import { homeTask, logIn, openHome } from './designer.ts'
import { apiCall, failedApiCalls, seedConfirmedQuote, taipeiToday, uniqueSuffix } from './journey.ts'

const items = [{ trade: '拆除', name: '室內拆除', unit: '式', quantity: 1, unitPrice: 30000 }]

test('an archived case still shows what it owes and what its client does next', async ({ page }) => {
  const caseName = `E2E 封存後 ${uniqueSuffix()}`
  const failures = failedApiCalls(page)
  await logIn(page)
  const id = await seedConfirmedQuote(page, caseName, items, '台北市大安區和平東路 3 號')
  const { milestones } = await apiCall<{ milestones: { id: number }[] }>(page, 'PUT', `/cases/${id}/payments`, { milestones: [{ name: '簽約', amount: 12000 }, { name: '尾款', amount: 18000 }] })
  const { shareToken } = await apiCall<{ shareToken: string }>(page, 'POST', `/payments/${milestones[0].id}/request`)

  await test.step('archiving says how much is unpaid first', async () => {
    await page.goto(`/cases/${id}/edit#case-lifecycle`)
    await page.getByRole('button', { name: '封存案件' }).click()
    const warning = page.getByRole('group', { name: '還沒收的錢' })
    await expect(warning).toContainText('這案還有 NT$ 30,000 沒收')
    await accessibilityChecker(page).check('封存前還沒收的錢')
    await warning.getByRole('button', { name: '仍要封存' }).click()
    await expect(page.getByRole('button', { name: '還原案件' })).toBeVisible()
  })

  await test.step('the money page still lists it, marked as archived', async () => {
    await page.goto('/money')
    await expect(page.getByRole('region', { name: '該收的錢' }).getByText(`${caseName}（已封存）`)).toBeVisible()
  })

  await test.step('a transfer the client reports reaches home and opens the installment', async () => {
    await apiCall(page, 'POST', `/share/${encodeURIComponent(shareToken)}/transfer`, { amount: 12000, transferredOn: taipeiToday(), accountLast5: '', note: '', photoIds: [] })
    await openHome(page)
    await homeTask(page, `${caseName}（已封存）`, /業主回報匯款 1 筆/).click()
    await expect(page).toHaveURL(new RegExp(`/cases/${id}\\?tab=payments#payment-${milestones[0].id}`))
    await expect(page.getByText(/回報已匯款 NT\$ 12,000/).first()).toBeVisible()
  })

  await test.step('once the transfer is recorded, home lets go of the archived case', async () => {
    const milestone = page.locator(`#payment-${milestones[0].id}`)
    const report = milestone.getByLabel('業主匯款回報')
    await report.getByRole('button', { name: '確認收款' }).click()
    await milestone.getByRole('button', { name: '確認收款' }).click()
    await expect(report).toHaveCount(0)
    const answered = page.waitForResponse('**/api/archived-replies')
    await openHome(page)
    expect(await (await answered).json()).not.toContainEqual(expect.objectContaining({ caseId: id }))
  })

  expect(failures).toEqual([])
})
