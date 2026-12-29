import { randomInt } from 'node:crypto'
import { expect, test } from './fixtures.ts'
import { logIn, openHome } from './designer.ts'
import { apiCall, failedApiCalls, openClient, seedConfirmedQuote, taipeiDaysFromToday, taipeiToday, uniqueSuffix } from './journey.ts'

type Payments = { milestones: { id: number; shareToken: string }[] }
type CaseRow = { id: number; name: string }

const items = [{ trade: '木作', name: '玄關鞋櫃', unit: '式', quantity: 1, unitPrice: 30000 }]

function twd(amount: number): string {
  return amount.toLocaleString('en-US')
}

function planDay(isoDate: string): string {
  const [year, month, day] = isoDate.split('-').map(Number)
  return `${year}/${month}/${day}`
}

async function setFinishDate(page: Parameters<typeof logIn>[0], caseId: number, finishOn: string, reason?: string) {
  await page.goto(`/cases/${caseId}/edit#case-dates`)
  await expect(page.getByRole('heading', { name: '編輯案件' })).toBeVisible()
  await page.getByLabel('預計完工').fill(finishOn)
  if (reason) {
    await page.getByLabel('為什麼調整完工日').fill(reason)
  }
  const saved = page.waitForResponse((response) => response.request().method() === 'PUT' && /\/api\/cases\/\d+$/.test(response.url()))
  await page.getByRole('button', { name: '儲存', exact: true }).click()
  expect((await saved).status()).toBe(200)
  await expect(page).toHaveURL(new RegExp(`/cases/${caseId}$`))
}

async function archiveOldDelayCases(page: Parameters<typeof logIn>[0]) {
  const cases = await (await page.request.fetch('/api/cases')).json() as CaseRow[]
  for (const old of cases.filter((c) => c.name.startsWith('E2E 延誤風險 '))) {
    await apiCall(page, 'POST', `/cases/${old.id}/archive`)
  }
}

test('a case finishing soon with an unfinished crew shows on home as possibly delayed and lands on the schedule block', async ({ page }) => {
  const caseName = `E2E 延誤風險 ${uniqueSuffix()}`
  const designerFailures = failedApiCalls(page)
  await logIn(page)
  await archiveOldDelayCases(page)
  const caseId = await seedConfirmedQuote(page, caseName, items)
  await apiCall(page, 'POST', `/cases/${caseId}/schedule`, {
    trade: '木作',
    crewName: '阿延',
    crewPhone: '',
    startsOn: taipeiToday(),
    endsOn: taipeiDaysFromToday(2),
    note: '',
    sundayWork: true,
    agreedPay: null,
    dayRate: null,
  })
  await setFinishDate(page, caseId, taipeiDaysFromToday(3))

  await openHome(page)
  const task = page.getByRole('link', { name: new RegExp(`${caseName}・可能延誤`) })
  await expect(task).toBeVisible()
  await expect(task).toContainText('還有 1 組工班沒完工')
  await task.click()

  await expect(page).toHaveURL(new RegExp(`/cases/${caseId}\\?tab=schedule#delay-risk`))
  const block = page.getByRole('region', { name: '可能延誤' })
  await expect(block).toBeVisible()
  await expect(block).toContainText('還有 1 組工班沒完工')
  await expect(block).toBeInViewport()
  await block.getByRole('button', { name: '調整完工日' }).click()
  await expect(block.getByLabel(/^新的完工日/)).toHaveValue(taipeiDaysFromToday(3))
  await block.getByLabel(/^新的完工日/).fill(taipeiDaysFromToday(20))
  await block.getByLabel(/^調整原因（必填）/).fill('木作追加書櫃')
  await block.getByRole('button', { name: '儲存完工日' }).click()
  await expect(block.getByRole('button', { name: '傳延期說明給業主' })).toBeVisible()
  await apiCall(page, 'POST', `/cases/${caseId}/archive`)
  expect(designerFailures).toEqual([])
})

test('a deposit smaller than the installment with a matching last-5 is suggested as a partial payment and confirming records it', async ({ page }) => {
  const caseName = `E2E 部分入帳 ${uniqueSuffix()}`
  const deposit = randomInt(210_000, 290_000)
  const shortfall = randomInt(10_000, 60_000)
  const last5 = String(randomInt(10_000, 99_999))
  const designerFailures = failedApiCalls(page)
  await logIn(page)
  const caseId = await seedConfirmedQuote(page, caseName, items)
  const payments = await apiCall<Payments>(page, 'PUT', `/cases/${caseId}/payments`, { milestones: [{ name: '簽約', amount: deposit + shortfall }, { name: '尾款', amount: 5000 }] })
  await apiCall(page, 'POST', `/payments/${payments.milestones[0].id}/request`)
  await apiCall(page, 'POST', `/payments/${payments.milestones[1].id}/paid`, { paidAmount: 5000, paidOn: taipeiToday(), receiptNo: '', method: 'transfer', accountLast5: last5 })
  const statement = `${taipeiToday().replaceAll('-', '/')}\t跨行轉入\t${twd(deposit)}\t1,500,000\t822*****${last5}`
  const line = page.getByRole('listitem').filter({ hasText: `NT$ ${twd(deposit)}` })

  await page.goto('/money/reconcile')
  await page.getByLabel('貼上網銀入帳明細').fill(statement)
  await page.getByRole('button', { name: '開始對帳' }).click()
  await expect(line.locator('.badge')).toHaveText('部分收款')
  await expect(line).toContainText(caseName)
  await expect(line).toContainText(`記 NT$ ${twd(deposit)}，尚欠 NT$ ${twd(shortfall)}`)
  await line.getByRole('button', { name: `確認部分收款 NT$ ${twd(deposit)}` }).click()
  await expect(line.locator('.badge')).toHaveText('已記錄')

  await page.goto(`/cases/${caseId}?tab=payments`)
  const milestone = page.getByRole('listitem').filter({ hasText: '簽約' })
  await expect(milestone.getByText('部分收款', { exact: true })).toBeVisible()
  await expect(milestone.getByLabel('收款紀錄')).toContainText(`收 NT$ ${twd(deposit)}`)
  expect(designerFailures).toEqual([])
})

test('the client progress link shows the changed finish date with its reason', async ({ page, browser }) => {
  const caseName = `E2E 改完工日 ${uniqueSuffix()}`
  const reason = `業主追加書櫃 ${uniqueSuffix()}`
  const designerFailures = failedApiCalls(page)
  await logIn(page)
  const caseId = await seedConfirmedQuote(page, caseName, items)
  const firstFinish = taipeiDaysFromToday(30)
  const newFinish = taipeiDaysFromToday(45)
  await setFinishDate(page, caseId, firstFinish)
  await setFinishDate(page, caseId, newFinish, reason)
  const link = await apiCall<{ token: string }>(page, 'POST', `/cases/${caseId}/progress-link`)

  const { client, clientPage, clientFailures } = await openClient(browser)
  await clientPage.goto(`/s/${link.token}`)
  const summary = clientPage.getByText(`預計完工 ${planDay(newFinish)}（改過 1 次）`)
  await expect(summary).toBeVisible()
  await summary.click()
  await expect(clientPage.getByText(`${planDay(firstFinish)} → ${planDay(newFinish)}`)).toBeVisible()
  await expect(clientPage.getByText(reason)).toBeVisible()
  await client.close()
  expect(designerFailures).toEqual([])
  expect(clientFailures).toEqual([])
})
