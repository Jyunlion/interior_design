import { expect, test } from './fixtures.ts'
import { logIn, skipStudioGateIfShown } from './designer.ts'
import { apiCall, failedApiCalls, openClient, openFold, signOnPad, taipeiToday, uniqueSuffix } from './journey.ts'

test('5% business tax flows from quote through milestones and change order into the settlement', async ({ page, browser }) => {
  const caseName = `E2E 吳宅含稅 ${uniqueSuffix()}`
  const designerFailures = failedApiCalls(page)
  await logIn(page)
  const created = await apiCall<{ id: number }>(page, 'POST', '/cases', { name: caseName, clientName: '吳小姐', clientPhone: '0912-345-678', address: '', startOn: '' })
  const caseId = created.id

  const quoteLink = await test.step('designer adds 5% tax to a draft quote, sets 3 periods and sends', async () => {
    await page.goto(`/cases/${caseId}`)
    await page.getByRole('button', { name: '建立報價' }).click()
    await expect(page.getByRole('heading', { name: '第 1 版報價' })).toBeVisible()
    await page.getByRole('button', { name: '從空白開始' }).click()
    await page.getByLabel('項目名稱').fill('客廳造型天花板')
    await page.getByLabel('數量').fill('10')
    await page.getByRole('textbox', { name: '單位', exact: true }).fill('坪')
    await page.getByLabel('單價（元）').fill('8000')
    await page.getByRole('button', { name: '完成這一項' }).click()
    await expect(page.getByText('總計NT$ 80,000')).toBeVisible()
    await page.getByRole('checkbox', { name: /加 5% 營業稅（開發票）/ }).check()
    await expect(page.getByText('總計（含稅）NT$ 84,000')).toBeVisible()
    await expect(page.getByText(/營業稅 NT\$ 4,000，請款分期/)).toBeVisible()
    await expect(page.getByRole('region', { name: '付款分期' })).toBeVisible()

    await page.getByRole('button', { name: '送給業主確認' }).click()
    await skipStudioGateIfShown(page, page.getByText('還沒設付款分期，業主看不到分幾期'))
    await page.getByRole('button', { name: '先設分期' }).click()
    const milestones = page.getByRole('region', { name: '付款分期' })
    await milestones.getByRole('button', { name: '3 期 30/40/30' }).click()
    await expect(milestones.getByText('第 1 期 簽約')).toBeVisible()
    await expect(milestones.getByText('NT$ 25,200').first()).toBeVisible()
    await expect(milestones.getByText('NT$ 33,600')).toBeVisible()
    await page.getByRole('button', { name: '送給業主確認' }).click()
    await expect(page.getByRole('region', { name: '業主連結' })).toBeVisible()
    const href = await page.getByRole('link', { name: '預覽業主畫面' }).getAttribute('href')
    expect(href).toMatch(/\/s\/[\w-]+$/)
    return new URL(href ?? '', page.url()).pathname
  })

  const { client, clientPage, clientFailures } = await openClient(browser)
  const installments = clientPage.getByRole('region', { name: '付款分期' })

  await test.step('client sees the tax-included quote and confirms it', async () => {
    await clientPage.goto(quoteLink)
    await expect(clientPage.getByRole('heading', { name: caseName })).toBeVisible()
    await expect(clientPage.getByRole('row', { name: /^小計 NT\$ 80,000$/ })).toBeVisible()
    await expect(clientPage.getByRole('row', { name: /^營業稅 5% \+?NT\$ 4,000$/ })).toBeVisible()
    await expect(clientPage.getByRole('row', { name: /^合計（含稅） NT\$ 84,000$/ })).toBeVisible()
    await expect(installments.getByText('共 3 期，合計 NT$ 84,000')).toBeVisible()
    await clientPage.getByLabel('您的姓名').fill('吳美玲')
    await signOnPad(clientPage)
    await clientPage.getByRole('button', { name: '我確認這份報價' }).click()
    await expect(clientPage.getByText(/吳美玲 已於 .+確認/)).toBeVisible()
    await expect(clientPage.getByRole('region', { name: '接下來' })).toContainText('工程款（簽約） NT$ 25,200')
  })

  const changeLink = await test.step('designer sends a taxed change order', async () => {
    await page.goto(`/cases/${caseId}?tab=changes`)
    await page.getByRole('link', { name: '開變更單' }).click()
    await expect(page.getByRole('heading', { name: '新增變更單' })).toBeVisible()
    await page.getByLabel('為什麼要改').fill('加做玄關收納櫃')
    await page.getByLabel('項目名稱').fill('玄關收納櫃')
    await page.getByLabel('單價（元）').fill('12000')
    await page.getByRole('button', { name: '完成這一項' }).click()
    await expect(page.getByText(/營業稅 NT\$ 600/)).toBeVisible()
    await expect(page.getByText('淨額（含稅）NT$ 12,600')).toBeVisible()
    await page.getByRole('button', { name: '送給業主簽認' }).click()
    await page.getByRole('group', { name: '玄關收納櫃的工種' }).getByRole('button', { name: '系統櫃', exact: true }).click()
    await page.getByRole('button', { name: '送出', exact: true }).click()
    const shareCard = page.getByRole('region', { name: '業主連結' })
    await skipStudioGateIfShown(page, shareCard)
    const href = await shareCard.getByRole('link', { name: '預覽業主畫面' }).getAttribute('href')
    expect(href).toMatch(/\/s\/[\w-]+$/)
    return new URL(href ?? '', page.url()).pathname
  })

  await test.step('client sees the taxed impact and signs', async () => {
    await clientPage.goto(changeLink)
    await expect(clientPage.getByRole('heading', { name: /加做玄關收納櫃/ })).toBeVisible()
    await expect(clientPage.getByRole('row', { name: /^營業稅 5% \+?NT\$ 600$/ })).toBeVisible()
    await expect(clientPage.getByRole('definition').filter({ hasText: 'NT$ 96,600' })).toBeVisible()
    await expect(clientPage.getByText('同意後這筆追加會併入工程款第 1 期（簽約）請款')).toBeVisible()
    await signOnPad(clientPage)
    await clientPage.getByRole('button', { name: '我同意這份變更' }).click()
    await expect(clientPage.getByText(/吳美玲 已於 .+同意/)).toBeVisible()
  })

  const paymentLink = await test.step('designer bills period 1 including the taxed addition', async () => {
    await page.goto(`/cases/${caseId}?tab=payments`)
    const first = page.getByRole('listitem').filter({ hasText: '簽約' })
    const sum = first.getByRole('list', { name: '金額怎麼來的' })
    await expect(sum).toContainText('原本 30% NT$ 25,200')
    await expect(sum).toContainText('+NT$ 12,600')
    await page.getByRole('button', { name: '請款：工程款（簽約） NT$ 37,800' }).click()
    const requested = first.filter({ hasText: /(還沒|已)傳給業主/ })
    await skipStudioGateIfShown(page, requested)
    const href = await requested.getByRole('link', { name: '預覽業主畫面' }).getAttribute('href')
    expect(href).toMatch(/\/s\/[\w-]+$/)
    return new URL(href ?? '', page.url()).pathname
  })

  await test.step('client payment link shows the tax-included amount due', async () => {
    await clientPage.goto(paymentLink)
    await expect(clientPage.getByText('請款通知')).toBeVisible()
    await openFold(clientPage, '工程款分期')
    const rows = clientPage.getByRole('region', { name: '工程款分期' }).getByRole('listitem')
    await expect(rows.nth(0)).toContainText('NT$ 37,800')
    await expect(rows.nth(0).getByText('30%：NT$ 25,200＋追加 NT$ 12,600')).toBeVisible()
    await expect(rows.nth(1)).toContainText('NT$ 33,600')
  })

  await test.step('designer expenses tab keeps profit on the untaxed amount', async () => {
    await page.goto(`/cases/${caseId}?tab=expenses`)
    const figures = page.getByLabel('收支')
    await expect(figures).toContainText('合約金額（含稅）')
    await expect(figures).toContainText('NT$ 96,600')
    await expect(figures).toContainText('毛利以未稅 NT$ 92,000 計算')
    await expect(page.locator('#profit')).toContainText('合計NT$ 92,000')
  })

  const settlementLink = await test.step('designer issues the settlement with tax-included totals', async () => {
    await page.goto(`/cases/${caseId}/settlement`)
    const statement = page.locator('.statement')
    await expect(statement.locator('.statement__row', { hasText: '報價第 1 版小計' })).toContainText('NT$ 80,000')
    await expect(statement.locator('.statement__row', { hasText: '營業稅 5%' })).toContainText('NT$ 4,000')
    await expect(statement.locator('.statement__row', { hasText: '合約金額（含稅）' })).toContainText('NT$ 84,000')
    await expect(statement.locator('.statement__row', { hasText: '變更單 #1' })).toContainText('NT$ 12,600')
    await expect(statement.locator('.statement__row', { hasText: '結算工程總價' }).first()).toContainText('NT$ 96,600')
    await page.getByRole('button', { name: '產生結算單連結' }).click()
    const href = await page.getByRole('link', { name: '預覽業主畫面' }).getAttribute('href')
    expect(href).toMatch(/\/s\/[\w-]+$/)
    return new URL(href ?? '', page.url()).pathname
  })

  await test.step('client sees the same tax-included settlement', async () => {
    await clientPage.goto(settlementLink)
    const statement = clientPage.locator('.statement')
    await expect(statement.locator('.statement__row', { hasText: '營業稅 5%' })).toContainText('NT$ 4,000')
    await expect(statement.locator('.statement__row', { hasText: '合約金額（含稅）' })).toContainText('NT$ 84,000')
    await expect(statement.locator('.statement__row', { hasText: '變更單 #1' })).toContainText('NT$ 12,600')
    await expect(statement.locator('.statement__row', { hasText: '結算工程總價' }).first()).toContainText('NT$ 96,600')
    await expect(statement.locator('.statement__row', { hasText: '本次應付尾款' })).toContainText('NT$ 96,600')
  })

  await test.step('the client questions the amount, and the designer answers on the settlement page', async () => {
    await clientPage.getByRole('button', { name: '金額有疑問，先問設計師' }).click()
    const form = clientPage.getByRole('form', { name: '簽名前想問的' })
    await form.getByLabel('想問什麼').fill('變更單的稅是不是算了兩次？')
    await form.getByRole('button', { name: '送給設計師' }).click()
    await expect(clientPage.getByText('設計師已收到，回覆會寫在這裡。')).toBeVisible()
    await page.reload()
    const questions = page.getByRole('region', { name: '業主簽名前的提問' })
    await expect(questions).toContainText('變更單的稅是不是算了兩次？')
    await questions.getByRole('button', { name: '回覆業主' }).click()
    await questions.getByLabel('回覆業主（會顯示在結算單連結）').fill('沒有，稅只算一次，明細在下面')
    await questions.getByRole('button', { name: '送出回覆' }).click()
    await expect(questions).toContainText('已回覆：沒有，稅只算一次，明細在下面')
    await clientPage.reload()
    await expect(clientPage.getByText('設計師回覆：沒有，稅只算一次，明細在下面')).toBeVisible()
  })

  await test.step('paying what the client signed for says paid without another signature', async () => {
    await clientPage.getByLabel('您的姓名').fill('吳小姐')
    await signOnPad(clientPage)
    await clientPage.getByRole('button', { name: '我確認結算金額' }).click()
    await expect(clientPage.getByText(/吳小姐 已於 .* 確認這份結算單/)).toBeVisible()
    const { milestones } = (await (await page.request.get(`/api/cases/${caseId}/payments`)).json()) as { milestones: { id: number; amount: number }[] }
    for (const milestone of milestones) {
      await apiCall(page, 'POST', `/payments/${milestone.id}/paid`, { paidAmount: milestone.amount, paidOn: taipeiToday(), receiptNo: '', method: 'transfer', accountLast5: '' })
    }
    await clientPage.reload()
    await expect(clientPage.getByRole('region', { name: '已付清' })).toContainText('NT$ 96,600')
    await expect(clientPage.getByRole('region', { name: '匯款帳號' })).toHaveCount(0)
    await expect(clientPage.locator('.statement')).toBeHidden()
    await page.reload()
    await expect(page.locator('.settlement-summary__result')).toHaveText('業主已付清，一共付了NT$ 96,600')
    await expect(page.getByRole('button', { name: /產生第/ })).toHaveCount(0)
  })

  await client.close()
  expect(designerFailures).toEqual([])
  expect(clientFailures).toEqual([])
})
