import { expect, test } from './fixtures.ts'
import { logIn } from './designer.ts'
import { apiCall, failedApiCalls, openClient, seedConfirmedQuote, taipeiDaysFromToday, uniqueSuffix } from './journey.ts'

test('designer confirms a reworked job despite an open defect of the same trade after cancelling once', async ({ page, browser }) => {
  const suffix = uniqueSuffix()
  const caseName = `E2E 吳宅油漆 ${suffix}`
  const crewName = `阿漆${suffix}`
  const request = '客廳牆面補土不平，麻煩重刮'
  const designerFailures = failedApiCalls(page)
  await logIn(page)
  const caseId = await seedConfirmedQuote(page, caseName, [{ trade: '油漆', name: '全室乳膠漆', unit: '式', quantity: 1, unitPrice: 60000 }], '台北市中山區南京東路 5 號')
  const assignment = await apiCall<{ id: number }>(page, 'POST', `/cases/${caseId}/schedule`, {
    trade: '油漆',
    crewName,
    crewPhone: '',
    startsOn: taipeiDaysFromToday(-3),
    endsOn: taipeiDaysFromToday(-1),
    note: '',
    agreedPay: 40000,
    dayRate: null,
    sundayWork: false,
  })
  await apiCall(page, 'POST', `/cases/${caseId}/punch-items`, { location: '客廳', description: '牆角補土未磨平', trade: '油漆', photoIds: [] })
  const link = await apiCall<{ token: string }>(page, 'POST', `/schedule/${assignment.id}/link`)
  const row = page.getByRole('listitem').filter({ hasText: `油漆・${crewName}` })
  const review = row.getByRole('region', { name: '完工確認' })

  const { client: crew, clientPage: crewPage, clientFailures: crewFailures } = await openClient(browser)

  await test.step('crew reports done and the designer asks for rework', async () => {
    await crewPage.goto(`/s/${link.token}`)
    await crewPage.getByRole('button', { name: /回報完工/ }).first().click()
    await crewPage.getByRole('form', { name: '完工回報' }).getByRole('button', { name: '送出完工回報' }).click()
    await crewPage.getByRole('alertdialog', { name: '確認回報完工' }).getByRole('button', { name: '確定回報' }).click()
    await expect(crewPage.getByText(/已於 .+ 回報完工$/)).toBeVisible()
    await page.goto(`/cases/${caseId}?tab=schedule`)
    await review.getByRole('button', { name: '請師傅補做' }).click()
    await review.getByRole('textbox', { name: '要補做的地方' }).fill(request)
    await review.getByRole('button', { name: '送出補做要求' }).click()
    await expect(review.getByText(/^已請師傅補做・/)).toBeVisible()
  })

  await test.step('crew reports the rework done and the past request stays collapsed', async () => {
    await crewPage.reload()
    const box = crewPage.getByRole('region', { name: '設計師請您補做' })
    await box.getByRole('button', { name: '補好了，回報補做完成' }).click()
    await box.getByRole('button', { name: '送出補做完成' }).click()
    await expect(crewPage.getByText(/回報補做完成，等設計師確認$/)).toBeVisible()
    const past = crewPage.locator('details').filter({ hasText: `設計師當時要求：${request}` })
    await expect(past).toBeVisible()
    await expect(past).not.toHaveAttribute('open', /.*/)
    await past.getByText(`設計師當時要求：${request}`).click()
    await expect(past).toHaveAttribute('open', /.*/)
  })

  await test.step('designer is warned about the open defect, cancels, then confirms anyway', async () => {
    await page.reload()
    await review.getByRole('button', { name: '確認完工' }).click()
    const warning = review.getByRole('alertdialog', { name: '還有缺失未改善' })
    await expect(warning.getByText('仍有 1 項缺失未改善，仍要確認完工？')).toBeVisible()
    await warning.getByRole('button', { name: '先不確認' }).click()
    await expect(warning).toHaveCount(0)
    await expect(review.getByText(/^✓ 已確認完工・/)).toHaveCount(0)
    await review.getByRole('button', { name: '確認完工' }).click()
    await warning.getByRole('button', { name: '仍要確認完工' }).click()
    await expect(review.getByText(/^✓ 已確認完工・/)).toBeVisible()
  })

  await crew.close()
  expect(designerFailures).toEqual([])
  expect(crewFailures).toEqual([])
})
