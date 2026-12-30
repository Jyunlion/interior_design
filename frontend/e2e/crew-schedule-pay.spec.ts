import { accessibilityChecker } from './accessibility.ts'
import { expect, test } from './fixtures.ts'
import { logIn, openCrewForm } from './designer.ts'
import { apiCall, expectLinkText, failedApiCalls, monthDay, openClient, seedConfirmedQuote, taipeiDaysFromToday, taipeiToday, uniqueSuffix } from './journey.ts'

const demolition = { trade: '拆除', name: '室內拆除', unit: '式', quantity: 1, unitPrice: 30000 }

function assignmentInput(trade: string, crewName: string, pay: { agreedPay: number | null; dayRate: number | null }) {
  return { trade, crewName, crewPhone: '', startsOn: taipeiToday(), endsOn: taipeiDaysFromToday(3), note: '', sundayWork: true, ...pay }
}

test('day-rate crew reports today from my-schedule and the designer pays the labor amount as an expense', async ({ page, browser }) => {
  const suffix = uniqueSuffix()
  const caseName = `E2E 周宅點工行程 ${suffix}`
  const crewName = `阿川${suffix}`
  const nextTrade = `弱電${suffix}`
  const nextCrew = `阿弱${suffix}`
  const designerFailures = failedApiCalls(page)
  await logIn(page)
  const caseId = await seedConfirmedQuote(page, caseName, [demolition, { ...demolition, trade: nextTrade, name: '網路配線' }], '台北市大安區和平東路 80 號')
  await apiCall(page, 'POST', `/cases/${caseId}/schedule`, assignmentInput('拆除', crewName, { agreedPay: null, dayRate: 2800 }))
  const contact = await apiCall<{ id: number }>(page, 'POST', '/crew-contacts', { name: crewName, trades: ['拆除'], phone: '', lineId: '', note: '', aliases: [] })
  await apiCall(page, 'POST', '/crew-contacts', { name: nextCrew, trades: [nextTrade], phone: '0912-345-678', lineId: '', note: '', aliases: [] })
  const { token } = await apiCall<{ token: string }>(page, 'POST', `/crew-contacts/${contact.id}/schedule-link`)
  const assignment = page.getByRole('listitem').filter({ hasText: `拆除・${crewName}` })

  const { client: crew, clientPage: crewPage, clientFailures: crewFailures } = await openClient(browser)

  await test.step('crew opens my-schedule and reports two workers today', async () => {
    await crewPage.goto(`/s/${token}`)
    await expect(crewPage.getByRole('heading', { name: crewName, level: 1 })).toBeVisible()
    const visit = crewPage.getByRole('listitem', { name: `${caseName} 拆除` })
    const today = visit.getByRole('group', { name: '今天出工' })
    await expect(today.getByText('今天出工幾人？')).toBeVisible()
    await today.getByRole('button', { name: '多一人' }).click()
    await today.getByRole('button', { name: '回報今天出工 2 人' }).click()
    await expect(today.getByText('今天已回報 2 人')).toBeVisible()
    await crewPage.reload()
    await expect(visit.getByRole('group', { name: '今天出工' }).getByText('今天已回報 2 人')).toBeVisible()
  })

  await test.step('designer sees worker-days and amount payable update', async () => {
    await page.goto(`/cases/${caseId}?tab=schedule`)
    await expect(assignment.getByText(/出工 1 天・共 2 工・應付 NT\$ 5,600/)).toBeVisible()
  })

  await test.step('the next trade of the quote is scheduled by tapping: trade, crew, first and last day', async () => {
    await openCrewForm(page)
    const form = page.getByRole('group', { name: '排工班', exact: true })
    await form.getByRole('button', { name: nextTrade }).click()
    await form.getByRole('button', { name: new RegExp(`^${nextCrew}`) }).click()
    await expect(form.getByRole('group', { name: `師傅：${nextCrew}` })).toContainText('0912-345-678')
    const tomorrow = monthDay(taipeiDaysFromToday(1))
    await expect(form.getByRole('button', { name: new RegExp(`^${tomorrow}（.*拆除在場`) })).toBeVisible()
    await accessibilityChecker(page).check('排工班')
    await form.getByRole('button', { name: new RegExp(`^${monthDay(taipeiDaysFromToday(8))}（`) }).click()
    await form.getByRole('button', { name: new RegExp(`^${monthDay(taipeiDaysFromToday(10))}（`) }).click()
    await form.getByRole('button', { name: '加入排程' }).click()
    await expect(page.getByRole('listitem').filter({ hasText: `${nextTrade}・${nextCrew}` })).toBeVisible()
    const saved: { trade: string; crewPhone: string; startsOn: string; endsOn: string }[] = await (await page.request.get(`/api/cases/${caseId}/schedule`)).json()
    expect(saved.find((visit) => visit.trade === nextTrade)).toMatchObject({ crewPhone: '0912-345-678', startsOn: taipeiDaysFromToday(8), endsOn: taipeiDaysFromToday(10) })
  })

  await test.step('designer records the labor pay and sees it as an expense', async () => {
    await assignment.getByRole('link', { name: '記工資' }).click()
    await expect(page.getByLabel('付給誰')).toHaveValue(crewName)
    await expect(page.getByLabel('金額（NT$）')).toHaveValue('5600')
    await expect(page.getByLabel('備註（選填）')).toHaveValue('點工 2 工 × 每工 NT$ 2,800')
    await page.getByRole('button', { name: '記下支出' }).click()
    const expense = page.getByRole('listitem').filter({ hasText: crewName })
    await expect(expense.getByText(/5,600/)).toBeVisible()
    await expect(expense.getByText('點工 2 工 × 每工 NT$ 2,800')).toBeVisible()
  })

  await crew.close()
  expect(designerFailures).toEqual([])
  expect(crewFailures).toEqual([])
})

test('lump-sum crew pay is prefilled with the agreed amount minus what the crew already claimed', async ({ page }) => {
  const suffix = uniqueSuffix()
  const caseName = `E2E 吳宅包工記工資 ${suffix}`
  const crewName = `阿山${suffix}`
  const designerFailures = failedApiCalls(page)
  await logIn(page)
  const caseId = await seedConfirmedQuote(page, caseName, [demolition], '台北市士林區中山北路六段 12 號')
  const created = await apiCall<{ id: number }>(page, 'POST', `/cases/${caseId}/schedule`, assignmentInput('拆除', crewName, { agreedPay: 65000, dayRate: null }))
  const { token } = await apiCall<{ token: string }>(page, 'POST', `/schedule/${created.id}/link`)
  await apiCall(page, 'POST', `/share/${encodeURIComponent(token)}/crew-claims`, { name: crewName, amount: 20000, description: '拆除第一期', photoIds: [], resubmittedFrom: null })
  const assignment = page.getByRole('listitem').filter({ hasText: `拆除・${crewName}` })

  await test.step('one button sends the visit with the pay still to confirm, and the panel closes', async () => {
    await page.goto(`/cases/${caseId}?tab=schedule`)
    const send = assignment.getByRole('button', { name: '傳給師傅' })
    await expect(send).toHaveCount(1)
    await send.click()
    const message = assignment.getByRole('link', { name: '傳到 LINE' })
    await expectLinkText(message, '工錢：NT$ 65,000，沒問題請在連結按「工錢我同意」')
    await expectLinkText(message, `/s/${token}`)
    await expect(send).toHaveCount(0)
    await assignment.getByRole('button', { name: '關閉' }).click()
    await expect(send).toHaveCount(1)
  })

  await test.step('record pay prefilled with agreed minus claimed', async () => {
    await page.goto(`/cases/${caseId}?tab=schedule`)
    await assignment.getByRole('button', { name: /^更多/ }).click()
    await assignment.getByRole('menuitem', { name: '記工資' }).click()
    await expect(page.getByLabel('付給誰')).toHaveValue(crewName)
    await expect(page.getByLabel('金額（NT$）')).toHaveValue('45000')
    await expect(page.getByLabel('備註（選填）')).toHaveValue('包工 議定 NT$ 65,000，已扣師傅請款 NT$ 20,000')
    await page.getByRole('button', { name: '記下支出' }).click()
    const expense = page.getByRole('listitem').filter({ hasText: crewName })
    await expect(expense.getByText(/45,000/)).toBeVisible()
  })

  expect(designerFailures).toEqual([])
})
