import { expect, test } from './fixtures.ts'
import { logIn, openAcceptanceStep } from './designer.ts'
import { apiCall, expectLinkText, failedApiCalls, openClient, seedConfirmedQuote, signOnPad, taipeiDaysFromToday, uniqueSuffix } from './journey.ts'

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
    await expect(crewPage.getByText(/已於 .+ 回報完工$/)).toBeVisible()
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
  await apiCall(page, 'POST', `/cases/${caseId}/schedule`, { trade: '油漆', crewName: `阿漆${suffix}`, crewPhone: '', startsOn: taipeiDaysFromToday(-3), endsOn: taipeiDaysFromToday(-1), note: '' })
  await apiCall(page, 'POST', `/cases/${caseId}/handover-items`, { name: handoverItem, quantity: 1, note: '', photoId: null })
  const handover = await apiCall<{ token: string }>(page, 'POST', `/cases/${caseId}/handover-link`)
  const { client, clientPage, clientFailures } = await openClient(browser)
  const closingButton = clientPage.getByRole('link', { name: /結案資料/ })
  const signButton = clientPage.getByRole('button', { name: '我確認驗收完成' })
  const acceptancePath = async (title: string) => {
    await expect(page.getByText(title, { exact: true })).toBeVisible()
    return (await page.getByRole('link', { name: '預覽業主畫面' }).first().getAttribute('href')) ?? ''
  }
  const signAcceptance = async () => {
    await clientPage.getByLabel('您的姓名').fill('簡美玲')
    await signOnPad(clientPage)
    await signButton.click()
    await expect(clientPage.getByText(/簡美玲 已於 .+簽認驗收完成/)).toBeVisible()
  }
  let firstAcceptancePath = ''

  await test.step('before acceptance the progress link has no closing pack entry', async () => {
    await clientPage.goto(`/s/${progress.token}`)
    await expect(clientPage.getByRole('heading', { name: caseName })).toBeVisible()
    await expect(closingButton).toHaveCount(0)
    const response = await clientPage.request.get(`/api/share/${progress.token}/closing`)
    expect(response.status()).toBe(404)
  })

  await test.step('the designer is warned while a crew has not finished, and the client sees progress only', async () => {
    await page.goto(`/cases/${caseId}?tab=punch`)
    await openAcceptanceStep(page, '業主驗收')
    await page.getByRole('button', { name: '驗收連結給業主' }).click()
    const warning = page.getByRole('group', { name: '還沒做完就傳驗收連結' })
    await expect(warning).toContainText(`油漆 阿漆${suffix}`)
    await warning.getByRole('button', { name: '先只給業主看改善進度' }).click()
    firstAcceptancePath = await acceptancePath('傳改善進度，業主還不能簽')
    await clientPage.goto(firstAcceptancePath)
    await expect(clientPage.getByText('工程還在進行，全部完成後可以在這裡簽認驗收。')).toBeVisible()
    await expect(signButton).toHaveCount(0)
  })

  await test.step('the client circles two spots, the designer takes one and answers the other', async () => {
    const photo = { name: 'wall.png', mimeType: 'image/png', buffer: await clientPage.screenshot() }
    const report = clientPage.getByRole('form', { name: '加一處要修的' })
    await clientPage.getByRole('button', { name: '拍照圈給設計師' }).click()
    await report.locator('input[type="file"]').setInputFiles(photo)
    await report.getByRole('button', { name: '點照片，圈出要修的地方' }).click({ position: { x: 60, y: 60 } })
    await report.getByRole('button', { name: '主臥' }).click()
    await report.getByLabel('哪裡要修').fill('牆面油漆不平')
    await report.getByLabel('您的姓名').fill('簡美玲')
    await report.getByRole('button', { name: '送給設計師' }).click()
    await expect(report.getByText('✓ 已送出 1 處，可以接著加下一處')).toBeVisible()
    await report.getByLabel('哪裡要修').fill('木紋顏色不一樣')
    await report.getByRole('button', { name: '送給設計師' }).click()
    await expect(clientPage.getByRole('heading', { name: '您圈的地方 2 處' })).toBeVisible()

    await page.goto(`/cases/${caseId}?tab=punch`)
    const wall = page.getByRole('listitem', { name: '主臥：牆面油漆不平' })
    await expect(wall.getByRole('button', { name: '改工種和說明：牆面油漆不平' })).toContainText('油漆')
    await wall.getByRole('button', { name: '收進缺失：牆面油漆不平' }).click()
    await expect(page.getByText('✓ 已收進缺失 1 項')).toBeVisible()
    await page.getByRole('button', { name: '不收：木紋顏色不一樣' }).click()
    await page.getByRole('button', { name: '材料本來的紋路或色差' }).click()
    await page.getByRole('button', { name: '回覆業主' }).click()
    await expect(page.getByText('業主圈的，沒收 1 處')).toBeVisible()
    await page.getByRole('button', { name: /牆面油漆不平/ }).click()
    const defect = page.getByRole('dialog', { name: '缺失 牆面油漆不平' })
    await defect.getByRole('button', { name: '已改善' }).click()
    await defect.getByRole('button', { name: '關閉' }).click()

    await clientPage.reload()
    await expect(clientPage.getByText('材料本來的紋路或色差')).toBeVisible()
    await expect(clientPage.getByRole('region', { name: '共 1 項' })).toContainText('已改善1 項')
  })

  await test.step('a crew that will never come is called off from the acceptance step and sees it on their page', async () => {
    const carpenterName = `阿木${suffix}`
    const carpenter = await scheduleCrew(page, caseId, '木作', carpenterName, taipeiDaysFromToday(5), taipeiDaysFromToday(6))
    const { client: crew, clientPage: crewPage, clientFailures: crewFailures } = await openClient(browser)
    await crewPage.goto(carpenter.path)
    await crewPage.getByRole('button', { name: '可以進場，確認' }).click()
    await expect(crewPage.getByRole('region', { name: '進場資訊' }).getByText('已確認進場')).toBeVisible()

    await page.reload()
    await openAcceptanceStep(page, '業主驗收')
    await page.getByRole('button', { name: '驗收連結給業主' }).click()
    await expect(page.getByRole('button', { name: '都做完了，讓業主簽' })).toHaveCount(0)
    await expect(page.getByRole('link', { name: '看工地排程' })).toHaveClass(/button--primary/)
    await page.getByText('有人不用再進場？').click()
    const picker = page.getByRole('group', { name: '哪些不用再進場？' })
    await expect(picker.getByRole('button', { name: '先選不用再進場的' })).toBeDisabled()
    await picker.getByRole('checkbox', { name: new RegExp(carpenterName) }).check()
    await picker.getByRole('button', { name: '這 1 次不用再進場' }).click()
    const calledOff = page.getByRole('region', { name: '不用再進場的師傅' })
    await expect(calledOff).toContainText('還有 1 位沒通知')
    await expectLinkText(calledOff.getByRole('link', { name: `傳 LINE告訴木作・${carpenterName}不用來了` }), '的進場取消')
    await crewPage.reload()
    await expect(crewPage.getByText('不用進場了').first()).toBeVisible()
    await expect(crewPage.getByRole('button', { name: /回報完工/ })).toHaveCount(0)
    await crew.close()
    expect(crewFailures).toEqual([])
  })

  await test.step('client signs once the designer says all work is done', async () => {
    await page.reload()
    await openAcceptanceStep(page, '業主驗收')
    await page.getByRole('button', { name: '驗收連結給業主' }).click()
    await page.getByRole('button', { name: '都做完了，讓業主簽' }).click()
    expect(await acceptancePath('驗收連結')).toBe(firstAcceptancePath)
    await clientPage.reload()
    await signAcceptance()
  })

  await test.step('the designer cancels the acceptance and the client signs the new link', async () => {
    await page.reload()
    await openAcceptanceStep(page, '業主驗收')
    await page.getByRole('button', { name: '取消驗收', exact: true }).click()
    const form = page.getByRole('alertdialog', { name: '取消驗收' })
    await form.getByRole('button', { name: '還沒做完就簽了' }).click()
    await form.getByRole('button', { name: '確定取消驗收' }).click()
    await expect(page.getByText('取消過的驗收（1）')).toBeVisible()
    await openAcceptanceStep(page, '業主驗收')
    await page.getByRole('button', { name: '驗收連結給業主' }).click()
    const newPath = await acceptancePath('驗收連結')
    expect(newPath).not.toBe(firstAcceptancePath)
    await clientPage.goto(newPath)
    await expect(clientPage.getByText(/您先前的驗收簽名已在 .+ 取消/)).toBeVisible()
    await signAcceptance()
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
    await clientPage.setViewportSize({ width: 360, height: 640 })
    await clientPage.evaluate(() => document.documentElement.classList.add('share-large'))
    const oneLine = await payments.getByText('尚未付合計').evaluate((label) => label.getBoundingClientRect().height < 2 * Number.parseFloat(getComputedStyle(label).fontSize))
    expect(oneLine).toBe(true)
  })

  await client.close()
  expect(designerFailures).toEqual([])
  expect(clientFailures).toEqual([])
})
