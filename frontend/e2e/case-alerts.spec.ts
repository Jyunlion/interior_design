import { expect, test } from './fixtures.ts'
import { logIn, openWholeCase } from './designer.ts'
import { accessibilityChecker } from './accessibility.ts'
import { apiCall, expectNoSidewaysScroll, failedApiCalls, seedConfirmedQuote, taipeiDaysFromToday, taipeiToday, uniqueSuffix } from './journey.ts'

test.use({ viewport: { width: 360, height: 640 } })

test('a case with many alerts keeps its tabs on the first screen, leads with what is most urgent, keeps tomorrow’s crew in sight and loses nothing', async ({ page }) => {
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
  await apiCall(page, 'PUT', `/cases/${caseId}/drawing-set/reminder`, { off: true })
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

  await test.step('the waiting crew comes first, then what stops the site by the day after tomorrow, then what is overdue, and the button says how much is folded', async () => {
    await page.goto(`/cases/${caseId}`)
    await expect(alerts.getByRole('button', { name: /^還有 6 件/ })).toBeVisible()
    await expect(titles).toHaveText(['師傅停下來等你回覆 1 件', 'PVC 管（2 支）', '待辦：問磁磚花色'])
    await page.waitForLoadState('networkidle')
    await expect.poll(() => page.getByRole('tablist').evaluate((tabs) => tabs.getBoundingClientRect().bottom + window.scrollY)).toBeLessThan(640)
    await expectNoSidewaysScroll(page)
    await page.setViewportSize({ width: 390, height: 844 })
    await expect.poll(() => page.getByRole('region', { name: '目前合約' }).locator('.money').first().evaluate((total) => total.getBoundingClientRect().bottom)).toBeLessThan(775)
    await page.setViewportSize({ width: 360, height: 640 })
  })

  await test.step('one tap shows the rest by date, and a row opens where it is handled', async () => {
    await alerts.getByRole('button', { name: /^還有 6 件/ }).click()
    await expect(titles).toHaveText([
      '師傅停下來等你回覆 1 件', 'PVC 管（2 支）', '待辦：問磁磚花色', '待辦：約管委會', '師傅請款 2 筆', '等業主簽變更單', '待辦：訂燈具', '矽利康（2 支）', '等業主付款 1 筆',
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

test('a new case shows the next design step in one row, skips what it does not need, and drops the row once the quote is confirmed', async ({ page }) => {
  const failures = failedApiCalls(page)
  await logIn(page)
  const { id: caseId } = await apiCall<{ id: number }>(page, 'POST', '/cases', { name: `E2E 設計階段 ${uniqueSuffix()}`, clientName: '林太太', clientPhone: '0912-000-111', address: '台北市大安區和平東路一段 1 號' })
  const block = page.getByRole('region', { name: '設計階段' })
  const progress = block.getByRole('img')
  const unneeded = page.getByRole('group', { name: '這案不用做的步驟' })

  await test.step('the row stays small and leads to booking the first meeting', async () => {
    await page.goto(`/cases/${caseId}`)
    await expect(progress).toHaveAccessibleName('設計階段 0/9')
    await expect(page.getByRole('tab', { name: '設計' })).toHaveAttribute('aria-selected', 'true')
    await page.waitForLoadState('networkidle')
    expect((await block.boundingBox())?.height).toBeLessThan(80)
    await expect.poll(() => page.getByRole('tablist').evaluate((tabs) => tabs.getBoundingClientRect().bottom + window.scrollY)).toBeLessThan(640)
    await block.getByRole('link', { name: /下一步：約見面/ }).click()
    await expect(page.getByRole('region', { name: '業主到場' }).getByRole('button', { name: '見面', exact: true })).toHaveAttribute('aria-pressed', 'true')
    await page.getByRole('button', { name: '取消', exact: true }).click()
  })

  await test.step('a booked meeting is confirmed in view, and the row goes on without a reload', async () => {
    const visits = page.getByRole('region', { name: '業主到場' })
    await visits.getByRole('button', { name: '＋ 新增' }).click()
    await visits.getByLabel('要業主到場做什麼').fill('第一次見面')
    await visits.getByRole('button', { name: '下週六', exact: true }).click()
    await visits.getByLabel('已經跟業主約好了').check()
    await visits.getByRole('button', { name: '加入行程' }).click()
    await expect(visits.getByRole('status').filter({ hasText: /^已加入 .+ 第一次見面$/ })).toBeInViewport()
    await expect(visits.getByRole('listitem').filter({ hasText: '第一次見面' })).toBeInViewport()
    await openWholeCase(page)
    await expect(block.getByRole('link', { name: /下一步：抓概算/ })).toHaveCount(1)
    await expect(block.getByRole('link', { name: /已約：.+ 見面/ })).toHaveCount(1)
  })

  await test.step('steps she does not need are passed over and can come back', async () => {
    await page.getByRole('tab', { name: '設計' }).click()
    await openWholeCase(page)
    await page.getByText('這案不用做的步驟').click()
    await unneeded.getByRole('button', { name: '見面', exact: true }).click()
    await expect(block.getByRole('link', { name: /下一步：抓概算/ })).toBeVisible()
    await expect(unneeded.getByRole('button', { name: '見面不需要' })).toHaveAttribute('aria-pressed', 'true')
    await accessibilityChecker(page).check('案件頁設計總覽')
    await expectNoSidewaysScroll(page)
  })

  await test.step('started trades keep the unsent quote in sight, a sent quote waits for the client, and a confirmed one ends the design stage', async () => {
    const quote = await apiCall<{ id: number }>(page, 'POST', `/cases/${caseId}/quotes`)
    await apiCall(page, 'PUT', `/quotes/${quote.id}`, { items: [{ trade: '水電', name: '配管', unit: '式', quantityMilli: 1000, unitPrice: 50000, unitCost: 0, brandModel: '', note: '' }], terms: '', discount: 0 })
    await page.reload()
    await expect(block.getByRole('link', { name: /下一步：把報價單傳給業主/ })).toHaveAttribute('href', new RegExp(`/quotes/${quote.id}`))
    const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Taipei' }).format(new Date())
    await apiCall(page, 'POST', `/cases/${caseId}/schedule`, { trade: '油漆', crewName: '阿明', crewPhone: '', startsOn: today, endsOn: today, note: '', agreedPay: null, dayRate: null, sundayWork: true })
    await page.reload()
    await expect(block.getByRole('link', { name: /報價還沒簽：把報價單傳給業主/ })).toBeVisible()
    await expect(page.getByRole('group', { name: '工程階段' })).toBeVisible()
    await page.getByText('這案不用做的步驟').click()
    await unneeded.getByRole('button', { name: '報價', exact: true }).click()
    await expect(block).toHaveCount(0)
    await unneeded.getByRole('button', { name: '報價不需要' }).click()
    await expect(block.getByRole('link', { name: /報價還沒簽：把報價單傳給業主/ })).toBeVisible()
    const { shareToken } = await apiCall<{ shareToken: string }>(page, 'POST', `/quotes/${quote.id}/send`)
    await page.reload()
    await expect(progress).toHaveAccessibleName('設計階段 1/9，跳過 7 步')
    await expect(block.getByText('報價還沒簽：等業主回覆')).toBeVisible()
    await apiCall(page, 'POST', `/share/${encodeURIComponent(shareToken)}/confirm`, { name: '林美華' })
    await page.reload()
    await expect(page.getByRole('img', { name: /^已收 / })).toBeVisible()
    await expect(block).toHaveCount(0)
  })
  expect(failures).toEqual([])
})
