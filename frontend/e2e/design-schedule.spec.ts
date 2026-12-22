import { expect, test } from './fixtures.ts'
import { accessibilityChecker } from './accessibility.ts'
import { logIn } from './designer.ts'
import { apiCall, failedApiCalls, openClient, seedConfirmedQuote, taipeiDaysFromToday, taipeiToday, uniqueSuffix } from './journey.ts'

test('designer plans the design steps, the client follows them until construction starts', async ({ page, browser }) => {
  const caseName = `E2E 林宅時程 ${uniqueSuffix()}`
  const designerFailures = failedApiCalls(page)
  await logIn(page)
  const { id: caseId } = await apiCall<{ id: number }>(page, 'POST', '/cases', { name: caseName, clientName: '林太太', clientPhone: '', address: '', startOn: '' })

  await test.step('one tap fills the default steps', async () => {
    await page.goto(`/cases/${caseId}`)
    await page.getByRole('button', { name: '設計時程' }).click()
    await expect(page.getByLabel('開始日期（丈量日）')).toHaveValue(taipeiToday())
    await page.getByRole('button', { name: '排好設計時程' }).click()
    await expect(page.getByRole('checkbox')).toHaveCount(6)
  })

  await test.step('a sent proposal is only suggested as done', async () => {
    const proposal = await apiCall<{ id: number }>(page, 'POST', `/cases/${caseId}/proposals`, {
      title: '客廳風格',
      designerNote: '',
      options: [{ name: '木質', description: '溫暖木質', sections: [{ name: '客廳', description: '木質調', colors: [{ name: '米白', hex: '#f5efe0' }], items: [] }] }],
    })
    await apiCall(page, 'POST', `/proposals/${proposal.id}/send`)
    await page.reload()
    const suggestion = page.getByRole('region', { name: '可能已完成的步驟' })
    await expect(suggestion).toContainText('提案已傳給業主')
    await expect(page.getByRole('checkbox', { name: '提案與風格已完成' })).not.toBeChecked()
    await suggestion.getByRole('button', { name: '標為完成' }).click()
    await expect(page.getByRole('checkbox', { name: '提案與風格已完成' })).toBeChecked()
    await page.getByRole('checkbox', { name: '丈量已完成' }).click()
    await expect(page.getByRole('checkbox', { name: '丈量已完成' })).toBeChecked()
  })

  await page.getByRole('button', { name: '傳設計時程給業主' }).click()
  await expect(page.getByRole('link', { name: '傳到 LINE' })).toHaveAttribute('href', /line\.me/)
  await accessibilityChecker(page).check('設計時程')
  const href = await page.getByRole('link', { name: '預覽業主畫面' }).getAttribute('href')
  const { client, clientPage, clientFailures } = await openClient(browser)
  await clientPage.goto(new URL(href ?? '', page.url()).pathname)
  const card = clientPage.getByRole('region', { name: '設計進度' })
  await expect(card).toContainText('目前：平面配置')
  await expect(card).not.toContainText('原訂')
  await expect(card.getByRole('link', { name: '需要您：看設計提案、選方案' })).toBeVisible()
  await expect(clientPage.getByText('尚無日誌。')).toBeHidden()

  await test.step('moving one step shifts the later ones and the client sees the change', async () => {
    await page.getByRole('button', { name: /^平面配置.*修改$/ }).click()
    await page.getByLabel('日期').fill(taipeiDaysFromToday(12))
    await page.getByRole('button', { name: '儲存，後面 3 步一起順延' }).click()
    await expect(page.getByRole('button', { name: /^報價與簽約.*原訂/ })).toBeVisible()
    await clientPage.reload()
    await expect(card.getByRole('listitem').filter({ hasText: '平面配置' })).toContainText('原訂')
    await accessibilityChecker(clientPage).check('業主設計進度')
  })
  expect(designerFailures).toEqual([])
  expect(clientFailures).toEqual([])
  await client.close()
})

test('home lists a design step that is due and opens the schedule', async ({ page }) => {
  const caseName = `E2E 陳宅時程 ${uniqueSuffix()}`
  await logIn(page)
  const { id: caseId } = await apiCall<{ id: number }>(page, 'POST', '/cases', { name: caseName, clientName: '', clientPhone: '', address: '', startOn: '' })
  await apiCall(page, 'POST', `/cases/${caseId}/design-steps`, { name: '平面配置', dueOn: taipeiToday(), kind: 'layout', done: false })
  await page.goto('/')
  await expect(page.getByText(/設計步驟到期/).first()).toBeVisible()
  const card = page.getByRole('link').filter({ hasText: caseName }).filter({ hasText: '設計：平面配置' }).first()
  await expect(card).toBeVisible()
  await card.click()
  await expect(page.getByRole('checkbox', { name: '平面配置已完成' })).toBeVisible()
})

test('the client sees construction progress instead once a signed case has started', async ({ page, browser }) => {
  const caseName = `E2E 吳宅開工 ${uniqueSuffix()}`
  await logIn(page)
  const caseId = await seedConfirmedQuote(page, caseName, [{ trade: '木作', name: '系統櫃', unit: '式', quantity: 1, unitPrice: 50000 }])
  await apiCall(page, 'POST', `/cases/${caseId}/design-steps/defaults`, { startOn: taipeiToday() })
  const { token } = await apiCall<{ token: string }>(page, 'POST', `/cases/${caseId}/progress-link`)
  const { client, clientPage } = await openClient(browser)
  await clientPage.goto(`/s/${token}`)
  await expect(clientPage.getByRole('region', { name: '設計進度' })).toBeVisible()
  await apiCall(page, 'POST', `/cases/${caseId}/schedule`, { trade: '拆除', crewName: '阿明', crewPhone: '', startsOn: taipeiToday(), endsOn: taipeiToday(), note: '' })
  await clientPage.reload()
  await expect(clientPage.getByText('施工進度與付款紀錄')).toBeVisible()
  await expect(clientPage.getByRole('region', { name: '設計進度' })).toBeHidden()
  await page.goto(`/cases/${caseId}?tab=design-steps`)
  await expect(page.getByText(/已經開工/)).toBeVisible()
  await client.close()
})
