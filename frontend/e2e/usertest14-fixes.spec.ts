import { execFileSync } from 'node:child_process'
import { expect, test } from './fixtures.ts'
import { logIn } from './designer.ts'
import { apiCall, failedApiCalls, openClient, openFold, seedConfirmedQuote, taipeiDaysFromToday, uniqueSuffix } from './journey.ts'

type Milestone = { id: number; name: string }

test('crew reports done before the start day with an open defect, then is offered a claim prefilled with the remainder', async ({ page, browser }) => {
  const suffix = uniqueSuffix()
  const caseName = `E2E 陳宅水電 ${suffix}`
  const crewName = `阿福${suffix}`
  const designerFailures = failedApiCalls(page)
  await logIn(page)
  const caseId = await seedConfirmedQuote(page, caseName, [{ trade: '水電', name: '全室配管配線', unit: '式', quantity: 1, unitPrice: 80000 }], '台北市大安區和平東路一段 8 號')
  const assignment = await apiCall<{ id: number }>(page, 'POST', `/cases/${caseId}/schedule`, {
    trade: '水電',
    crewName,
    crewPhone: '',
    startsOn: taipeiDaysFromToday(1),
    endsOn: taipeiDaysFromToday(2),
    note: '',
    agreedPay: 50000,
    dayRate: null,
    sundayWork: false,
  })
  await apiCall(page, 'POST', `/cases/${caseId}/punch-items`, { location: '廚房', description: '插座蓋板歪斜', trade: '水電', photoIds: [] })
  const link = await apiCall<{ token: string }>(page, 'POST', `/schedule/${assignment.id}/link`)

  const { client: crew, clientPage: crewPage, clientFailures: crewFailures } = await openClient(browser)
  const form = crewPage.getByRole('form', { name: '完工回報' })
  const confirm = crewPage.getByRole('alertdialog', { name: '確認回報完工' })

  await test.step('crew is warned about the start day and the open defect, and backs out', async () => {
    await crewPage.goto(`/s/${link.token}`)
    await expect(crewPage.getByRole('heading', { name: caseName, level: 1 })).toBeVisible()
    await crewPage.getByRole('button', { name: /回報完工/ }).first().click()
    await form.getByRole('button', { name: '送出完工回報' }).click()
    await expect(confirm.getByText('還沒到進場日，還有 1 項缺失待改善，確定要回報完工嗎？')).toBeVisible()
    await confirm.getByRole('button', { name: '先不要' }).click()
    await expect(confirm).toHaveCount(0)
    await expect(crewPage.getByText(/已於 .+ 回報完工/)).toHaveCount(0)
  })

  await test.step('crew confirms and is offered a claim prefilled with the remainder', async () => {
    await form.getByRole('button', { name: '送出完工回報' }).click()
    await confirm.getByRole('button', { name: '確定回報' }).click()
    await expect(crewPage.getByText(/已於 .+ 回報完工/)).toBeVisible()
    const offer = crewPage.getByRole('region', { name: '完工順便請款' })
    await expect(offer.getByText('要一起請款嗎？還可請 NT$ 50,000')).toBeVisible()
    await offer.getByRole('button', { name: '一起請款' }).click()
    const claim = crewPage.getByRole('form', { name: '回報請款' })
    await expect(claim.getByLabel('這次要請多少（NT$）')).toHaveValue('50000')
  })

  await crew.close()
  expect(designerFailures).toEqual([])
  expect(crewFailures).toEqual([])
})

test('crew reports done before the start day without defects and the confirmation names only the start day', async ({ page, browser }) => {
  const suffix = uniqueSuffix()
  const caseName = `E2E 周宅泥作 ${suffix}`
  const designerFailures = failedApiCalls(page)
  await logIn(page)
  const caseId = await seedConfirmedQuote(page, caseName, [{ trade: '泥作', name: '浴室地壁磚', unit: '坪', quantity: 4, unitPrice: 9000 }], '新北市板橋區文化路一段 10 號')
  const assignment = await apiCall<{ id: number }>(page, 'POST', `/cases/${caseId}/schedule`, {
    trade: '泥作',
    crewName: `阿強${suffix}`,
    crewPhone: '',
    startsOn: taipeiDaysFromToday(1),
    endsOn: taipeiDaysFromToday(2),
    note: '',
    agreedPay: null,
    dayRate: null,
    sundayWork: false,
  })
  const link = await apiCall<{ token: string }>(page, 'POST', `/schedule/${assignment.id}/link`)

  const { client: crew, clientPage: crewPage, clientFailures: crewFailures } = await openClient(browser)
  const form = crewPage.getByRole('form', { name: '完工回報' })
  const confirm = crewPage.getByRole('alertdialog', { name: '確認回報完工' })

  await crewPage.goto(`/s/${link.token}`)
  await expect(crewPage.getByRole('heading', { name: caseName, level: 1 })).toBeVisible()
  await crewPage.getByRole('button', { name: /回報完工/ }).first().click()
  await form.getByRole('button', { name: '送出完工回報' }).click()
  await expect(confirm.getByText('還沒到進場日，確定要回報完工嗎？')).toBeVisible()
  await confirm.getByRole('button', { name: '確定回報' }).click()
  await expect(crewPage.getByText(/已於 .+ 回報完工/)).toBeVisible()
  await expect(crewPage.getByRole('region', { name: '完工順便請款' })).toHaveCount(0)

  await crew.close()
  expect(designerFailures).toEqual([])
  expect(crewFailures).toEqual([])
})

test('client progress link lists two requested installments with their own amount and deadline, sorted by deadline', async ({ page, browser }) => {
  const caseName = `E2E 吳宅分期 ${uniqueSuffix()}`
  const designerFailures = failedApiCalls(page)
  await logIn(page)
  const caseId = await seedConfirmedQuote(page, caseName, [{ trade: '木作', name: '客廳造型天花板', unit: '坪', quantity: 10, unitPrice: 8000 }])
  const saved = await apiCall<{ milestones: Milestone[] }>(page, 'PUT', `/cases/${caseId}/payments`, {
    milestones: [
      { name: '開工款', amount: 30000 },
      { name: '中期款', amount: 20000 },
      { name: '尾款', amount: 34000 },
    ],
  })
  const [first, second] = saved.milestones
  await apiCall(page, 'POST', `/payments/${first.id}/request`)
  await apiCall(page, 'POST', `/payments/${second.id}/request`)
  execFileSync('psql', [process.env.E2E_DATABASE_URL ?? '', '-c', `UPDATE payment_milestones SET requested_at = to_char((requested_at::timestamptz - interval '3 days') AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') WHERE id = ${second.id}`])
  const progress = await apiCall<{ token: string }>(page, 'POST', `/cases/${caseId}/progress-link`)

  const { client, clientPage, clientFailures } = await openClient(browser)
  await clientPage.goto(`/s/${progress.token}`)
  await openFold(clientPage, '款項')
  const due = clientPage.getByRole('region', { name: '這次要付' })
  await expect(due.getByText('共 2 筆，合計')).toBeVisible()
  await expect(due.getByText('NT$ 50,000').first()).toBeVisible()
  const rows = due.getByRole('listitem')
  await expect(rows).toHaveCount(2)
  await expect(rows.nth(0)).toContainText('中期款')
  await expect(rows.nth(0)).toContainText('NT$ 20,000')
  await expect(rows.nth(1)).toContainText('開工款')
  await expect(rows.nth(1)).toContainText('NT$ 30,000')
  const earlierDeadline = taipeiDaysFromToday(4).split('-').map(Number)
  const laterDeadline = taipeiDaysFromToday(7).split('-').map(Number)
  await expect(rows.nth(0)).toContainText(`${earlierDeadline[1]}/${earlierDeadline[2]}`)
  await expect(rows.nth(1)).toContainText(`${laterDeadline[1]}/${laterDeadline[2]}`)
  await expect(rows.nth(0).getByRole('link')).toHaveAttribute('href', /\/s\/[\w-]+$/)
  await expect(rows.nth(1).getByRole('link')).toHaveAttribute('href', /\/s\/[\w-]+$/)

  await client.close()
  expect(designerFailures).toEqual([])
  expect(clientFailures).toEqual([])
})
