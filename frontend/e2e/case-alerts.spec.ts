import { expect, test } from './fixtures.ts'
import { logIn } from './designer.ts'
import { accessibilityChecker } from './accessibility.ts'
import { apiCall, failedApiCalls, seedConfirmedQuote, taipeiDaysFromToday, taipeiToday, uniqueSuffix } from './journey.ts'

test.use({ viewport: { width: 360, height: 640 } })

test('a case with many alerts keeps its tabs within about one screen, leads with what is most urgent, keeps tomorrow’s crew in sight and loses nothing', async ({ page }) => {
  const suffix = uniqueSuffix()
  const caseName = `E2E 提醒很多 ${suffix}`
  const crewName = `阿忙${suffix}`
  const failures = failedApiCalls(page)
  await logIn(page)
  const caseId = await seedConfirmedQuote(page, caseName, [{ trade: '水電', name: '全室配管', unit: '式', quantity: 1, unitPrice: 200000 }], '台北市大安區和平東路一段 1 號')
  const { milestones } = await apiCall<{ milestones: { id: number }[] }>(page, 'PUT', `/cases/${caseId}/payments`, { milestones: [{ name: '簽約', amount: 80000 }, { name: '尾款', amount: 120000 }] })
  await apiCall(page, 'POST', `/payments/${milestones[0].id}/request`)
  const order = await apiCall<{ id: number }>(page, 'POST', `/cases/${caseId}/change-orders`, {
    title: '加插座', reason: '', items: [{ trade: '水電', name: '插座', unit: '處', quantityMilli: 1000, unitPrice: 3000, brandModel: '', note: '' }], photoIds: [], extraDays: 0, replyDays: 3,
  })
  await apiCall(page, 'POST', `/change-orders/${order.id}/send`)
  const assignment = await apiCall<{ id: number }>(page, 'POST', `/cases/${caseId}/schedule`, { trade: '水電', crewName, crewPhone: '', startsOn: taipeiToday(), endsOn: taipeiDaysFromToday(3), note: '' })
  const { token } = await apiCall<{ token: string }>(page, 'POST', `/schedule/${assignment.id}/link`)
  await apiCall(page, 'POST', `/share/${token}/crew-issues`, { name: crewName, description: '牆內漏水', waiting: true, photoIds: [] })
  for (const [item, days] of [['矽利康', 5], ['PVC 管', 1]] as const) {
    await apiCall(page, 'POST', `/share/${token}/crew-requests`, { name: crewName, item, quantity: '2 支', neededOn: taipeiDaysFromToday(days), photoIds: [] })
  }
  for (const amount of [6000, 4000]) {
    await apiCall(page, 'POST', `/share/${token}/crew-claims`, { name: crewName, amount, description: `材料 ${amount}`, photoIds: [], resubmittedFrom: null })
  }
  for (const [title, days] of [['問磁磚花色', -3], ['約管委會', 0], ['訂燈具', 4]] as const) {
    await apiCall(page, 'POST', `/cases/${caseId}/todos`, { title, dueOn: taipeiDaysFromToday(days), forClient: false })
  }

  const alerts = page.getByRole('region', { name: '這個案件要處理的事' })
  const titles = alerts.locator('.case-alert__title')

  await test.step('the waiting crew comes first, then what is overdue or due by tomorrow, and the button says how much is folded', async () => {
    await page.goto(`/cases/${caseId}`)
    await expect(alerts.getByRole('button', { name: /^還有 4 件/ })).toBeVisible()
    await expect(titles).toHaveText(['師傅停下來等你回覆 1 件', '待辦：問磁磚花色', '待辦：約管委會', 'PVC 管（2 支）', '師傅請款 2 筆'])
    await page.waitForLoadState('networkidle')
    const top = await page.getByRole('tablist').evaluate((tabs) => tabs.getBoundingClientRect().top + window.scrollY)
    expect(top).toBeLessThan(700)
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(360)
  })

  await test.step('one tap shows the rest by date, and a row opens where it is handled', async () => {
    await alerts.getByRole('button', { name: /^還有 4 件/ }).click()
    await expect(titles).toHaveText([
      '師傅停下來等你回覆 1 件', '待辦：問磁磚花色', '待辦：約管委會', 'PVC 管（2 支）', '師傅請款 2 筆', '等業主簽變更單', '待辦：訂燈具', '矽利康（2 支）', '等業主付款 1 筆',
    ])
    await alerts.getByRole('button', { name: /^PVC 管/ }).click()
    const requests = page.getByRole('region', { name: '師傅要的東西' })
    await expect(requests).toBeInViewport()
    await expect(requests.getByRole('button', { name: '已處理', exact: true })).toHaveCount(2)
    await accessibilityChecker(page).check('案件頁提醒展開')
    await page.getByRole('button', { name: '收起師傅要的東西' }).click()
    await expect(requests).toHaveCount(0)
  })

  await test.step('a link to the claims opens them right away', async () => {
    await page.goto(`/cases/${caseId}#crew-claims`)
    await expect(page.getByRole('region', { name: '師傅請款' }).getByRole('button', { name: '記成支出' })).toHaveCount(2)
  })
  expect(failures).toEqual([])
})
