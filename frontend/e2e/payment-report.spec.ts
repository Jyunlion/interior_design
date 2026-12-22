import { expect, test } from './fixtures.ts'
import { logIn, skipStudioGateIfShown } from './designer.ts'
import { failedApiCalls, openClient, seedConfirmedQuote, uniqueSuffix } from './journey.ts'

test('client reports a transfer, designer records it as received, client sees paid', async ({ page, browser }) => {
  const caseName = `E2E 王宅收款 ${uniqueSuffix()}`
  const designerFailures = failedApiCalls(page)
  await logIn(page)
  const caseId = await seedConfirmedQuote(page, caseName, [{ trade: '木作', name: '客廳造型天花板', unit: '坪', quantity: 10, unitPrice: 8000 }])
  const milestone = page.getByRole('listitem').filter({ hasText: '簽約' })

  const paymentLink = await test.step('designer requests the first payment', async () => {
    await page.goto(`/cases/${caseId}?tab=payments`)
    await page.getByRole('button', { name: '3 期 30/40/30' }).click()
    await page.getByRole('button', { name: '儲存節點' }).click()
    await page.getByRole('button', { name: '請款：工程款（簽約） NT$ 24,000' }).click()
    const requested = milestone.filter({ hasText: '已請款' })
    await skipStudioGateIfShown(page, requested)
    const href = await requested.getByRole('link', { name: '預覽業主畫面' }).getAttribute('href')
    expect(href).toMatch(/\/s\/[\w-]+$/)
    await expect(page.getByRole('link', { name: '傳到 LINE：工程款（簽約）請款' })).toBeVisible()
    await expect(page.getByRole('button', { name: '下一期：工程款（木作進場）' })).toBeVisible()
    await expect(page.getByRole('button', { name: /^請款：工程款（木作進場）/ })).toHaveCount(0)
    return new URL(href ?? '', page.url()).pathname
  })

  const { client, clientPage, clientFailures } = await openClient(browser)

  await test.step('client taps 我已匯款 with the last five digits', async () => {
    await clientPage.goto(paymentLink)
    await expect(clientPage.getByText('待付款', { exact: true }).first()).toBeVisible()
    await clientPage.getByRole('button', { name: '我已匯款' }).click()
    const form = clientPage.getByRole('form', { name: '回報匯款' })
    await expect(form.getByLabel('匯款金額')).toHaveValue('24000')
    await form.getByLabel('您的帳號末五碼（選填）').fill('54321')
    await form.getByRole('button', { name: '送出匯款回報' }).click()
    await expect(clientPage.getByText('您已回報匯款 NT$ 24,000（等待設計師確認）')).toBeVisible()
  })

  await test.step('designer sees the report and records it as received', async () => {
    await page.reload()
    const report = milestone.getByLabel('業主匯款回報')
    await expect(report.getByText(/林小姐 .+ 回報已匯款 NT\$ 24,000（末五碼 54321）/)).toBeVisible()
    await expect(milestone.getByRole('button', { name: '記錄收款' })).toHaveCount(0)
    await expect(milestone.getByRole('button', { name: '其他金額或方式' })).toBeVisible()
    await report.getByRole('button', { name: '確認收款' }).click()
    await expect(page.getByText('依業主回報填入，請對過存摺或網銀再確認。')).toBeVisible()
    await expect(milestone.getByLabel('金額', { exact: true })).toHaveValue('24000')
    await milestone.getByRole('button', { name: '確認收款' }).click()
    await expect(milestone.getByText('已收款', { exact: true })).toBeVisible()
    await expect(milestone.getByLabel('收款紀錄')).toContainText('收 NT$ 24,000・匯款')
  })

  await test.step('client link now shows paid', async () => {
    await clientPage.reload()
    await expect(clientPage.getByText('已收款', { exact: true })).toBeVisible()
    await expect(clientPage.getByText(/已於 .+ 收款，謝謝您。/)).toBeVisible()
    await expect(clientPage.getByRole('button', { name: '我已匯款' })).toHaveCount(0)
  })

  await client.close()
  expect(designerFailures).toEqual([])
  expect(clientFailures).toEqual([])
})
