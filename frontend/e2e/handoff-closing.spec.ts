import { expect, test } from './fixtures.ts'
import { logIn } from './designer.ts'
import { apiCall, failedApiCalls, openClient, seedConfirmedQuote, signOnPad, taipeiDaysFromToday, uniqueSuffix } from './journey.ts'

const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64')

type Assignment = { id: number }

async function scheduleCrew(page: Parameters<typeof apiCall>[0], caseId: number, trade: string, crewName: string, startsOn: string, endsOn: string) {
  const assignment = await apiCall<Assignment>(page, 'POST', `/cases/${caseId}/schedule`, { trade, crewName, crewPhone: '', startsOn, endsOn, note: '' })
  const link = await apiCall<{ token: string }>(page, 'POST', `/schedule/${assignment.id}/link`)
  return { id: assignment.id, path: `/s/${link.token}` }
}

test('plumber leaves a handoff note for the carpenter on the same case only, and hiding it removes it', async ({ page, browser }) => {
  const suffix = uniqueSuffix()
  const caseName = `E2E 交接宅 ${suffix}`
  const otherCaseName = `E2E 交接別案 ${suffix}`
  const plumberName = `阿水${suffix}`
  const carpenterName = `阿木${suffix}`
  const otherCarpenterName = `阿林${suffix}`
  const noteText = `浴室牆面離地 30 公分有冷熱水管 ${suffix}`
  const items = [
    { trade: '水電', name: '浴室配管', unit: '式', quantity: 1, unitPrice: 20000 },
    { trade: '木作', name: '浴室門框', unit: '式', quantity: 1, unitPrice: 8000 },
  ]
  const designerFailures = failedApiCalls(page)
  await logIn(page)
  const caseId = await seedConfirmedQuote(page, caseName, items)
  const otherCaseId = await seedConfirmedQuote(page, otherCaseName, items)
  const plumber = await scheduleCrew(page, caseId, '水電', plumberName, taipeiDaysFromToday(-3), taipeiDaysFromToday(-2))
  const carpenter = await scheduleCrew(page, caseId, '木作', carpenterName, taipeiDaysFromToday(1), taipeiDaysFromToday(3))
  const otherCarpenter = await scheduleCrew(page, otherCaseId, '木作', otherCarpenterName, taipeiDaysFromToday(1), taipeiDaysFromToday(3))
  const { client: crew, clientPage: crewPage, clientFailures: crewFailures } = await openClient(browser)
  const handoffCard = crewPage.getByRole('region', { name: /^上一個工種留言：水電/ })

  await test.step('plumber reports done with a handoff note and a photo', async () => {
    await crewPage.goto(plumber.path)
    await expect(crewPage.getByRole('heading', { name: caseName, level: 1 })).toBeVisible()
    await crewPage.getByRole('button', { name: /回報完工/ }).click()
    const report = crewPage.getByRole('form', { name: '完工回報' })
    await report.getByLabel('給下一個工種的話', { exact: true }).fill(noteText)
    await report.getByRole('group', { name: /給下一個工種的話/ }).locator('input[type="file"]').setInputFiles({ name: 'pipes.png', mimeType: 'image/png', buffer: png })
    await expect(report.getByRole('img', { name: '交接照片' })).toHaveCount(1)
    await report.getByRole('button', { name: '送出完工回報' }).click()
    const alert = crewPage.getByRole('alertdialog', { name: '確認回報完工' })
    if (await alert.isVisible().catch(() => false)) {
      await alert.getByRole('button', { name: '確定回報' }).click()
    }
    await expect(crewPage.getByText(/回報完工/).first()).toBeVisible()
    await crewPage.getByText('我回報的內容').click()
    await expect(crewPage.getByText(noteText)).toBeVisible()
  })

  await test.step('carpenter on the same case sees the note and photo', async () => {
    await crewPage.goto(carpenter.path)
    await expect(crewPage.getByRole('heading', { name: caseName, level: 1 })).toBeVisible()
    await expect(handoffCard).toBeVisible()
    await expect(handoffCard.getByText(noteText)).toBeVisible()
    await expect(handoffCard.getByRole('heading', { name: new RegExp(plumberName) })).toBeVisible()
    await expect(handoffCard.getByRole('img', { name: '交接照片' })).toHaveCount(1)
  })

  await test.step('a carpenter on another case sees nothing', async () => {
    await crewPage.goto(otherCarpenter.path)
    await expect(crewPage.getByRole('heading', { name: otherCaseName, level: 1 })).toBeVisible()
    await expect(crewPage.getByText(/上一個工種留言/)).toHaveCount(0)
    await expect(crewPage.getByText(noteText)).toHaveCount(0)
  })

  await test.step('designer sees the note and hides it', async () => {
    await page.goto(`/cases/${caseId}?tab=schedule`)
    const review = page.getByLabel('給下一個工種的話', { exact: true })
    await expect(review.getByText(noteText)).toBeVisible()
    await review.getByRole('button', { name: '隱藏（資訊有誤）' }).click()
    await expect(review.getByText('已隱藏，師傅看不到')).toBeVisible()
    await expect(review.getByRole('button', { name: '重新給下一個工種看' })).toBeVisible()
  })

  await test.step('carpenter no longer sees the hidden note', async () => {
    await crewPage.goto(carpenter.path)
    await expect(crewPage.getByRole('heading', { name: caseName, level: 1 })).toBeVisible()
    await expect(crewPage.getByText(noteText)).toHaveCount(0)
    await expect(crewPage.getByText(/上一個工種留言/)).toHaveCount(0)
  })

  await crew.close()
  expect(designerFailures).toEqual([])
  expect(crewFailures).toEqual([])
})

test('closing pack appears only after acceptance and shows acceptance, warranty, handover and payments', async ({ page, browser }) => {
  const suffix = uniqueSuffix()
  const caseName = `E2E 結案宅 ${suffix}`
  const handoverItem = `大門鑰匙${suffix}`
  const designerFailures = failedApiCalls(page)
  await logIn(page)
  const caseId = await seedConfirmedQuote(page, caseName, [{ trade: '油漆', name: '全室粉刷', unit: '式', quantity: 1, unitPrice: 60000 }])
  const progress = await apiCall<{ token: string }>(page, 'POST', `/cases/${caseId}/progress-link`)
  const acceptance = await apiCall<{ token: string }>(page, 'POST', `/cases/${caseId}/acceptance-link`)
  await apiCall(page, 'POST', `/cases/${caseId}/handover-items`, { name: handoverItem, quantity: 1, note: '', photoId: null })
  const handover = await apiCall<{ token: string }>(page, 'POST', `/cases/${caseId}/handover-link`)
  const { client, clientPage, clientFailures } = await openClient(browser)
  const closingButton = clientPage.getByRole('link', { name: /結案資料/ })

  await test.step('before acceptance the progress link has no closing pack entry', async () => {
    await clientPage.goto(`/s/${progress.token}`)
    await expect(clientPage.getByRole('heading', { name: caseName })).toBeVisible()
    await expect(closingButton).toHaveCount(0)
    const response = await clientPage.request.get(`/api/share/${progress.token}/closing`)
    expect(response.status()).toBe(404)
  })

  await test.step('client signs the acceptance', async () => {
    await clientPage.goto(`/s/${acceptance.token}`)
    await clientPage.getByLabel('您的姓名').fill('簡美玲')
    await signOnPad(clientPage)
    await clientPage.getByRole('button', { name: '我確認驗收完成' }).click()
    await expect(clientPage.getByText(/簡美玲 已於 .+簽認驗收完成/)).toBeVisible()
  })

  await test.step('closing page shows acceptance and warranty but no handover record yet', async () => {
    await clientPage.goto(`/s/${progress.token}`)
    await expect(closingButton).toBeVisible()
    await closingButton.click()
    await expect(clientPage.getByRole('heading', { name: caseName, level: 1 })).toBeVisible()
    await expect(clientPage.getByText(/驗收日期 .+簡美玲 簽收驗收/)).toBeVisible()
    await expect(clientPage.getByRole('heading', { name: '保固卡' })).toBeVisible()
    await expect(clientPage.getByText(/保固到期日|保固期 \d+ 個月/).first()).toBeVisible()
    await expect(clientPage.getByRole('heading', { name: '交屋點交' })).toHaveCount(0)
    await expect(clientPage.getByText(handoverItem)).toHaveCount(0)
  })

  await test.step('client signs the handover', async () => {
    await clientPage.goto(`/s/${handover.token}`)
    await clientPage.getByRole('checkbox', { name: `${handoverItem} ×1` }).click()
    await clientPage.getByLabel('您的姓名').fill('簡美玲')
    await signOnPad(clientPage)
    await clientPage.getByRole('button', { name: '我確認都收到了' }).click()
    await expect(clientPage.getByText(/簡美玲 已於 .+簽收以上 1 項/)).toBeVisible()
  })

  await test.step('closing page now lists the handover and the payment summary', async () => {
    await clientPage.goto(`/s/${progress.token}/closing`)
    const handoverSection = clientPage.getByRole('region', { name: '交屋點交' })
    await expect(handoverSection.getByText(/簡美玲 於 .+簽收交屋/)).toBeVisible()
    await expect(handoverSection.getByText(`${handoverItem} ×1`)).toBeVisible()
    const payments = clientPage.getByRole('region', { name: '付款紀錄' })
    await expect(payments.getByText('合約總額（含變更單）')).toBeVisible()
    await expect(payments.getByText('已付合計')).toBeVisible()
    await expect(payments.getByText('尚未付合計')).toBeVisible()
    await expect(clientPage.getByRole('button', { name: '列印或存成 PDF' })).toBeVisible()
  })

  await client.close()
  expect(designerFailures).toEqual([])
  expect(clientFailures).toEqual([])
})
