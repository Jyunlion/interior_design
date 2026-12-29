import { expect, test } from './fixtures.ts'
import { accessibilityChecker } from './accessibility.ts'
import { homeTask, logIn, openHome } from './designer.ts'
import { apiCall, expectLinkText, failedApiCalls, openClient, openFold, seedConfirmedQuote, taipeiDaysFromToday, taipeiToday, uniqueSuffix } from './journey.ts'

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
  await expect(page.getByRole('link', { name: '預覽業主畫面' })).toBeInViewport({ ratio: 1 })
  await accessibilityChecker(page).check('設計時程')
  const href = await page.getByRole('link', { name: '預覽業主畫面' }).getAttribute('href')
  const { client, clientPage, clientFailures } = await openClient(browser)
  await clientPage.goto(new URL(href ?? '', page.url()).pathname)
  const card = clientPage.getByRole('region', { name: '設計進度' })
  await expect(card).toContainText('目前：依意見修圖')
  await expect(card).not.toContainText('原訂')
  await expect(clientPage.getByRole('region', { name: /待您處理/ }).getByRole('link', { name: /看設計提案、選方案/ })).toBeVisible()
  await expect(clientPage.getByText('尚無日誌。')).toBeHidden()

  await test.step('moving one step shifts the later ones and the client sees the change', async () => {
    await page.getByRole('button', { name: /^依意見修圖.*修改$/ }).click()
    await page.getByLabel('日期').fill(taipeiDaysFromToday(40))
    await page.getByRole('button', { name: '儲存，後面 2 步一起順延' }).click()
    await expect(page.getByRole('button', { name: /^報價與簽約.*原訂/ })).toBeVisible()
    await clientPage.reload()
    await openFold(clientPage, '設計進度')
    await expect(card.getByRole('listitem').filter({ hasText: '依意見修圖預計' })).toContainText('原訂')
    await accessibilityChecker(clientPage).check('業主設計進度')
  })

  await test.step('the client acknowledges the new dates and the designer sees it', async () => {
    await expect(page.getByText('業主還沒按「知道了」').first()).toBeVisible()
    await page.getByRole('button', { name: '傳設計時程給業主' }).click()
    const line = page.getByRole('link', { name: '傳到 LINE' })
    await expectLinkText(line, '設計日期有調整')
    await clientPage.getByRole('region', { name: '待您處理' }).scrollIntoViewIfNeeded()
    await clientPage.getByRole('region', { name: '日期有調整' }).getByRole('button', { name: '知道了' }).click()
    await expect(clientPage.getByText('已告訴設計師您知道了，謝謝。')).toBeVisible()
    await page.reload()
    await expect(page.getByRole('button', { name: /^依意見修圖.*業主知道了/ })).toBeVisible()
    await expect(page.getByText('業主還沒按「知道了」')).toHaveCount(0)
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
  await openHome(page)
  const card = homeTask(page, caseName, '設計步驟到期：平面配置')
  await expect(card).toBeVisible()
  await card.click()
  await expect(page.getByRole('checkbox', { name: '平面配置已完成' })).toBeVisible()
})

test('the client sees only unfinished design steps once the contract is signed, and construction progress once it started', async ({ page, browser }) => {
  const caseName = `E2E 吳宅開工 ${uniqueSuffix()}`
  await logIn(page)
  const caseId = await seedConfirmedQuote(page, caseName, [{ trade: '木作', name: '系統櫃', unit: '式', quantity: 1, unitPrice: 50000 }])
  await apiCall(page, 'POST', `/cases/${caseId}/design-steps/defaults`, { startOn: taipeiToday() })
  const { token } = await apiCall<{ token: string }>(page, 'POST', `/cases/${caseId}/progress-link`)
  const { client, clientPage } = await openClient(browser)
  await clientPage.goto(`/s/${token}`)
  const remaining = clientPage.getByRole('region', { name: '還在進行的設計' })
  await expect(remaining).toContainText('施工圖')
  await expect(clientPage.getByRole('region', { name: '工程階段' })).toHaveText('已簽約，準備開工')
  await expect(clientPage.getByRole('region', { name: '設計進度' })).toBeHidden()
  await apiCall(page, 'POST', `/cases/${caseId}/schedule`, { trade: '拆除', crewName: '阿明', crewPhone: '', startsOn: taipeiToday(), endsOn: taipeiToday(), note: '' })
  await clientPage.reload()
  await expect(clientPage).toHaveTitle(/^施工進度與付款紀錄/)
  await expect(clientPage.getByRole('region', { name: '設計進度' })).toBeHidden()
  await expect(remaining).toContainText('施工圖')
  await expect(remaining).not.toContainText('報價與簽約')
  await page.goto(`/cases/${caseId}?tab=design-steps`)
  await expect(page.getByText(/已經開工/)).toBeVisible()
  await page.getByRole('button', { name: /^施工圖.*修改$/ }).click()
  await page.getByRole('button', { name: '不需要' }).click()
  await expect(page.getByRole('button', { name: '恢復施工圖' })).toBeVisible()
  await clientPage.reload()
  await expect(clientPage.getByRole('region', { name: '施工排程' }).or(clientPage.getByRole('region', { name: '工程階段' })).first()).toBeVisible()
  await expect(remaining).toHaveCount(0)
  await client.close()
})
