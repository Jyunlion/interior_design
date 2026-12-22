import type { Page } from '@playwright/test'
import { expect, test } from './fixtures.ts'
import { homeTask, logIn, openHome } from './designer.ts'
import { accessibilityChecker } from './accessibility.ts'
import { apiCall, designAgreementInput, failedApiCalls, seedConfirmedQuote, seedSentQuote, taipeiDaysFromToday, taipeiToday, uniqueSuffix } from './journey.ts'

test.use({ viewport: { width: 360, height: 640 } })

function drawnSignature(page: Page): Promise<string> {
  return page.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 300
    canvas.height = 120
    const pen = canvas.getContext('2d')
    pen?.moveTo(10, 100)
    pen?.lineTo(150, 10)
    pen?.lineTo(290, 100)
    pen?.stroke()
    return canvas.toDataURL('image/png')
  })
}

test('the case page lists what home counts, with what can be billed and repeated to-dos in one row each', async ({ page }) => {
  const failures = failedApiCalls(page)
  await logIn(page)
  const caseId = await seedConfirmedQuote(page, `E2E 提醒完整 ${uniqueSuffix()}`, [{ trade: '泥作', name: '貼磚', unit: '式', quantity: 1, unitPrice: 200000 }], '台北市大安區和平東路一段 1 號')
  await apiCall(page, 'PUT', `/cases/${caseId}/payments`, { milestones: [{ name: '簽約', amount: 80000 }, { name: '尾款', amount: 120000 }] })
  const agreement = await apiCall<{ id: number }>(page, 'POST', `/cases/${caseId}/design-agreements`)
  await apiCall(page, 'PUT', `/design-agreements/${agreement.id}`, designAgreementInput)
  const { shareToken } = await apiCall<{ shareToken: string }>(page, 'POST', `/design-agreements/${agreement.id}/send`)
  await apiCall(page, 'POST', `/share/${shareToken}/confirm`, { name: '林小姐', signature: await drawnSignature(page) })
  await apiCall(page, 'POST', `/cases/${caseId}/selections`, { trade: '泥作', location: '客浴', item: '地磚', spec: '霧面灰' })
  await apiCall(page, 'POST', `/cases/${caseId}/schedule`, { trade: '泥作', crewName: '阿土', crewPhone: '', startsOn: taipeiDaysFromToday(1), endsOn: taipeiDaysFromToday(3), note: '' })
  await apiCall(page, 'POST', `/cases/${caseId}/expenses`, { spentOn: taipeiToday(), payee: '建材行', trade: '', amount: 9000, note: '水泥', paid: false, paidOn: '', photoIds: [], reimbursable: false, expectedPayOn: taipeiToday(), invoiceNo: '' })
  for (let i = 0; i < 10; i++) {
    await apiCall(page, 'POST', `/cases/${caseId}/todos`, { title: '矽利康', dueOn: taipeiDaysFromToday(3), forClient: false })
  }

  const alerts = page.getByRole('region', { name: '這個案件要處理的事' })
  await page.goto(`/cases/${caseId}`)
  await expect(alerts.locator('.case-alert__title')).toHaveText(['進場前還缺東西', '該付款 1 筆', '可以請款 2 期', '待辦：矽利康 10 件'])
  await page.waitForLoadState('networkidle')
  const top = await page.getByRole('tablist').evaluate((tabs) => tabs.getBoundingClientRect().top + window.scrollY)
  expect(top).toBeLessThan(640)
  await accessibilityChecker(page).check('案件頁完整提醒')

  await alerts.getByRole('button', { name: /^可以請款 2 期/ }).click()
  await expect(page.getByText(/^可以請款：設計費（設計簽約）（業主簽設計委託單/)).toBeInViewport()
  await expect(page.getByText(/^可以請款：工程款（簽約）（業主確認報價/)).toBeVisible()

  await alerts.getByRole('button', { name: /^待辦：矽利康 10 件/ }).click()
  await expect(page.getByRole('region', { name: '待辦' }).getByRole('checkbox', { name: /矽利康/ })).toHaveCount(10)

  await alerts.getByRole('link', { name: /^進場前還缺東西/ }).click()
  await expect(page.locator('[id^="schedule-"]').filter({ hasText: '阿土' })).toBeInViewport()
  expect(failures).toEqual([])
})

test('cases sharing a reminder open in place on home, and home, card and case page count the same', async ({ page }) => {
  const suffix = uniqueSuffix()
  await logIn(page)
  const cases: { caseId: number; name: string }[] = []
  for (const label of ['甲', '乙']) {
    const name = `E2E 同一件事${label} ${suffix}`
    const { caseId, shareToken } = await seedSentQuote(page, name, [{ trade: '木作', name: '天花板', unit: '式', quantity: 1, unitPrice: 50000 }])
    await apiCall(page, 'POST', `/share/${shareToken}/requests`, { name: '林小姐', location: '', description: '有含燈具嗎', photoIds: [] })
    cases.push({ caseId, name })
  }
  for (const width of [390, 360]) {
    await page.setViewportSize({ width, height: 844 })
    await openHome(page)
    for (const { name } of cases) {
      await expect(homeTask(page, name, '業主回覆待看 1 件')).toHaveCount(1)
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
  }
  const [{ caseId, name }] = cases
  await expect(page.locator('.case-card').filter({ hasText: name }).getByText('等業主 1 件', { exact: true })).toBeVisible()
  await homeTask(page, name, '業主回覆待看 1 件').click()
  await expect(page).toHaveURL(new RegExp(`/cases/${caseId}\\?tab=quotes`))
  await page.goto(`/cases/${caseId}#waiting-client`)
  await expect(page.getByRole('heading', { name: '等業主處理 1', exact: true })).toBeVisible()
})
