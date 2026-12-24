import { expect, test } from './fixtures.ts'
import { logIn } from './designer.ts'
import { apiCall, failedApiCalls, openClient, openFold, seedConfirmedQuote, taipeiDaysFromToday, uniqueSuffix, worksEveryDay } from './journey.ts'

type Milestone = { id: number }

function roughMonth(isoDate: string): string {
  const [, month, day] = isoDate.split('-').map(Number)
  return `${month} 月${day <= 10 ? '上旬' : day <= 20 ? '中旬' : '下旬'}`
}

test('the client sees roughly when the next period is billed until the designer hides it', async ({ page, browser }) => {
  const failures = failedApiCalls(page)
  await logIn(page)
  const caseId = await seedConfirmedQuote(page, `E2E 下一期 ${uniqueSuffix()}`, [{ trade: '木作', name: '系統櫃', unit: '式', quantity: 1, unitPrice: 1000000 }], '', worksEveryDay)
  const { milestones } = await apiCall<{ milestones: Milestone[] }>(page, 'PUT', `/cases/${caseId}/payments`, {
    milestones: [
      { name: '簽約', amount: 300000 },
      { name: '木作完工', amount: 400000 },
      { name: '驗收', amount: 250000 },
      { name: '保固金', amount: 50000 },
    ],
  })
  const finishesOn = taipeiDaysFromToday(40)
  const crew = { trade: '木作', crewName: '', crewPhone: '', note: '' }
  const { id: carpentry } = await apiCall<{ id: number }>(page, 'POST', `/cases/${caseId}/schedule`, { ...crew, startsOn: taipeiDaysFromToday(20), endsOn: finishesOn })
  await apiCall(page, 'PUT', `/payments/${milestones[1].id}/trigger`, { kind: 'trade_done', trade: '木作' })
  await apiCall(page, 'PUT', `/payments/${milestones[2].id}/trigger`, { kind: 'accepted', trade: '' })
  await apiCall(page, 'PUT', `/payments/${milestones[3].id}/retention`, { retentionMonths: 12 })
  await apiCall(page, 'POST', `/payments/${milestones[0].id}/request`)
  const { token } = await apiCall<{ token: string }>(page, 'POST', `/cases/${caseId}/progress-link`)

  const { client, clientPage, clientFailures } = await openClient(browser)
  const construction = clientPage.getByRole('region', { name: '工程款' })
  const next = construction.getByRole('listitem').filter({ hasText: '下一期' })
  const openMoney = async () => {
    await clientPage.goto(`/s/${token}`)
    await openFold(clientPage, '款項')
  }
  await openMoney()
  await expect(next).toHaveCount(1)
  await expect(next).toContainText(`木作完工後請款，大約 ${roughMonth(finishesOn)}`)
  await expect(next).toContainText('NT$ 400,000')
  await expect(construction.getByText('驗收後請款', { exact: true })).toBeVisible()
  await expect(clientPage.getByText(/依目前進度估計，實際以設計師請款為準/)).toHaveCount(1)

  const movedTo = taipeiDaysFromToday(75)
  await apiCall(page, 'PUT', `/schedule/${carpentry}`, { ...crew, startsOn: taipeiDaysFromToday(55), endsOn: movedTo })
  await openMoney()
  await expect(next).toContainText(`大約 ${roughMonth(movedTo)}`)

  await page.goto(`/cases/${caseId}?tab=payments`)
  await expect(page.getByRole('listitem').filter({ hasText: '工程款（木作完工）' })).toContainText(`大約 ${roughMonth(movedTo)}`)
  await page.getByText('請款說明與設定').click()
  const toggle = page.getByRole('checkbox', { name: '讓業主看到「大約什麼時候請款」' })
  await toggle.click()
  await expect(toggle).not.toBeChecked()
  await openMoney()
  await expect(next).toContainText('木作完工後請款')
  await expect(clientPage.getByText(/大約/)).toHaveCount(0)
  await client.close()
  expect(failures).toEqual([])
  expect(clientFailures).toEqual([])
})
