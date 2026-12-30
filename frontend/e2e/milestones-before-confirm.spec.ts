import { expect, test } from './fixtures.ts'
import { logIn, skipStudioGateIfShown } from './designer.ts'
import { failedApiCalls, openClient, openFold, seedSentQuote, signOnPad, taipeiDaysFromToday, uniqueSuffix } from './journey.ts'

test('designer splits a sent quote into 3 periods, client sees them before signing, a change order lands in period 1', async ({ page, browser }) => {
  const caseName = `E2E 張宅分期 ${uniqueSuffix()}`
  const designerFailures = failedApiCalls(page)
  await logIn(page)
  const { caseId, shareToken } = await seedSentQuote(page, caseName, [{ trade: '木作', name: '客廳造型天花板', unit: '坪', quantity: 10, unitPrice: 8000, unitCost: 6000 }], { startOn: taipeiDaysFromToday(30) })
  const quoteLink = `/s/${shareToken}`

  await test.step('designer sets a 3-period split before the client signs', async () => {
    await page.goto(`/cases/${caseId}?tab=payments`)
    await expect(page.getByText(/報價還沒確認：金額改了/)).toBeVisible()
    await expect(page.getByText(/依報價 NT\$ 80,000 計算/)).toBeVisible()
    await page.getByRole('button', { name: '3 期 30/40/30' }).click()
    await page.getByRole('button', { name: '儲存節點' }).click()
    await expect(page.getByRole('listitem').filter({ hasText: '簽約' }).filter({ hasText: 'NT$ 24,000' })).toBeVisible()
    await expect(page.getByRole('listitem').filter({ hasText: '完工驗收' }).filter({ hasText: 'NT$ 24,000' })).toBeVisible()
    await expect(page.getByRole('button', { name: /^請款：/ })).toHaveCount(0)
  })

  await test.step('designer sees the money to advance, moves part of an installment earlier and takes it back', async () => {
    await page.getByRole('button', { name: '這份分期會不會要我先墊錢？' }).click()
    const gap = page.getByRole('region', { name: '會不會要先墊錢' })
    await expect(gap.getByText(/最多要先墊 NT\$\s36,000，在第 2 期/)).toBeVisible()
    await gap.getByRole('button', { name: /^套用：第 1 期/ }).first().click()
    await expect(gap.getByText(/最多要先墊 NT\$\s36,000/)).toHaveCount(0)
    await gap.getByRole('button', { name: /^復原/ }).click()
    await expect(gap.getByText(/最多要先墊 NT\$\s36,000，在第 2 期/)).toBeVisible()
  })

  const { client, clientPage, clientFailures } = await openClient(browser)
  const installments = clientPage.getByRole('region', { name: '付款分期' })

  await test.step('client quote link shows the installment table before signing', async () => {
    await clientPage.goto(quoteLink)
    await expect(clientPage.getByRole('heading', { name: caseName })).toBeVisible()
    await expect(installments).toBeVisible()
    await expect(installments.getByText('共 3 期，合計 NT$ 80,000')).toBeVisible()
    await expect(installments.getByText('金額會隨報價調整，以確認後為準。')).toBeVisible()
    const rows = installments.getByRole('listitem')
    await expect(rows).toHaveCount(3)
    await expect(rows.nth(0)).toContainText('第 1 期')
    await expect(rows.nth(0)).toContainText('簽約')
    await expect(rows.nth(0)).toContainText('NT$ 24,000')
    await expect(rows.nth(0)).toContainText('30%')
    await expect(rows.nth(1)).toContainText('NT$ 32,000')
    await expect(rows.nth(1)).toContainText('40%')
    await expect(rows.nth(2)).toContainText('30%')
    await expect(clientPage.getByRole('button', { name: '我確認這份報價' })).toBeVisible()
  })

  await test.step('client signs and sees what comes next', async () => {
    await clientPage.getByLabel('您的姓名').fill('張美玲')
    await signOnPad(clientPage)
    await clientPage.getByRole('button', { name: '我確認這份報價' }).click()
    await expect(clientPage.getByText(/張美玲 已於 .+確認/)).toBeVisible()
    const next = clientPage.getByRole('region', { name: '接下來' })
    await expect(next).toBeVisible()
    await expect(next).toContainText('工程款（簽約） NT$ 24,000')
  })

  const changeLink = await test.step('designer sends a change order adding an item', async () => {
    await page.goto(`/cases/${caseId}?tab=changes`)
    await page.getByRole('link', { name: '開變更單' }).click()
    await expect(page.getByRole('heading', { name: '新增變更單' })).toBeVisible()
    await page.getByLabel('為什麼要改').fill('加做玄關收納櫃')
    await page.getByLabel('項目名稱').fill('玄關收納櫃')
    await page.getByLabel('單價（元）').fill('12000')
    await page.getByRole('button', { name: '完成這一項' }).click()
    await expect(page.getByText('同意後這筆追加會併入工程款第 1 期（簽約）請款')).toBeVisible()
    await page.getByRole('button', { name: '送給業主簽認' }).click()
    await page.getByRole('group', { name: '玄關收納櫃的工種' }).getByRole('button', { name: '系統櫃', exact: true }).click()
    await page.getByRole('button', { name: '送出', exact: true }).click()
    const shareCard = page.getByRole('region', { name: '業主連結' })
    await skipStudioGateIfShown(page, shareCard)
    await expect(page.getByText('同意後這筆追加會併入工程款第 1 期（簽約）請款')).toBeVisible()
    const href = await shareCard.getByRole('link', { name: '預覽業主畫面' }).getAttribute('href')
    expect(href).toMatch(/\/s\/[\w-]+$/)
    return new URL(href ?? '', page.url()).pathname
  })

  await test.step('client sees which period the addition joins and signs', async () => {
    await clientPage.goto(changeLink)
    await expect(clientPage.getByRole('heading', { name: /加做玄關收納櫃/ })).toBeVisible()
    await expect(clientPage.getByText('同意後這筆追加會併入工程款第 1 期（簽約）請款')).toBeVisible()
    await expect(clientPage.getByLabel('您的姓名')).toHaveValue('張美玲')
    await signOnPad(clientPage)
    await clientPage.getByRole('button', { name: '我同意這份變更' }).click()
    await expect(clientPage.getByText(/張美玲 已於 .+同意/)).toBeVisible()
    await expect(clientPage.getByText('這筆追加已併入工程款第 1 期（簽約）請款')).toBeVisible()
  })

  const paymentLink = await test.step('designer requests period 1 with the addition merged', async () => {
    await page.goto(`/cases/${caseId}?tab=payments`)
    const first = page.getByRole('listitem').filter({ hasText: '簽約' })
    const sum = first.getByRole('list', { name: '金額怎麼來的' })
    await expect(sum).toContainText('原本 30% NT$ 24,000')
    await expect(sum).toContainText('+NT$ 12,000')
    await page.getByRole('button', { name: '請款：工程款（簽約） NT$ 36,000' }).click()
    const requested = first.filter({ hasText: /(還沒|已)傳給業主/ })
    await skipStudioGateIfShown(page, requested)
    const href = await requested.getByRole('link', { name: '預覽業主畫面' }).getAttribute('href')
    expect(href).toMatch(/\/s\/[\w-]+$/)
    return new URL(href ?? '', page.url()).pathname
  })

  await test.step('client payment link keeps 30% and marks the addition', async () => {
    await clientPage.goto(paymentLink)
    await expect(clientPage.getByText('請款通知')).toBeVisible()
    await openFold(clientPage, '工程款分期')
    const billed = clientPage.getByRole('region', { name: '工程款分期' })
    const rows = billed.getByRole('listitem')
    await expect(rows).toHaveCount(3)
    await expect(rows.nth(0)).toContainText('NT$ 36,000')
    await expect(rows.nth(0).getByText('30%：NT$ 24,000＋追加 NT$ 12,000')).toBeVisible()
    await expect(rows.nth(1)).toContainText('40%')
    await expect(billed.getByText('45%', { exact: true })).toHaveCount(0)
  })

  await client.close()
  expect(designerFailures).toEqual([])
  expect(clientFailures).toEqual([])
})
