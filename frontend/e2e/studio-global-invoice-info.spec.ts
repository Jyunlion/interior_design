import { expect, test } from './fixtures.ts'
import { logIn, openInstallment, skipStudioGateIfShown } from './designer.ts'
import { apiCall, failedApiCalls, openClient, seedConfirmedQuote, uniqueSuffix } from './journey.ts'

const validTaxId = '22099131'
const invalidTaxId = '22099132'

test('client fills invoice info on the payment link and the designer copies the invoicing data', async ({ page, browser, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  const suffix = uniqueSuffix()
  const caseName = `E2E 鄭宅發票 ${suffix}`
  const company = `木與光股份有限公司${suffix}`
  const designerFailures = failedApiCalls(page)
  await logIn(page)
  const originalStudio = await (await page.request.get('/api/studio')).json()
  const caseId = await seedConfirmedQuote(page, caseName, [{ trade: '木作', name: '客廳造型天花板', unit: '坪', quantity: 10, unitPrice: 8000 }])

  try {
    await test.step('studio turns on 我會開立發票', async () => {
      await page.goto('/studio/quote')
      const toggle = page.getByRole('checkbox', { name: '我會開立發票' })
      await expect(toggle).toBeVisible()
      await toggle.check()
      await page.getByRole('button', { name: '儲存', exact: true }).click()
      await expect(page.getByText(/已儲存/)).toBeVisible()
    })

    const paymentLink = await test.step('designer bills the first milestone', async () => {
      await page.goto(`/cases/${caseId}?tab=payments`)
      await page.getByRole('button', { name: '3 期 30/40/30' }).click()
      await page.getByRole('button', { name: '儲存節點' }).click()
      await page.getByRole('button', { name: '請款：工程款（簽約） NT$ 24,000' }).click()
      const milestone = page.getByRole('listitem').filter({ hasText: '簽約' })
      const requested = milestone.filter({ hasText: /(還沒|已)傳給業主/ })
      await skipStudioGateIfShown(page, requested)
      const href = await requested.getByRole('link', { name: '預覽業主畫面' }).getAttribute('href')
      expect(href).toMatch(/\/s\/[\w-]+$/)
      return new URL(href ?? '', page.url()).pathname
    })

    const { client, clientPage, clientFailures } = await openClient(browser)

    await test.step('client fills invoice info as a company; a bad 統編 is rejected first', async () => {
      await clientPage.goto(paymentLink)
      const form = clientPage.getByRole('form', { name: '發票資訊' })
      await clientPage.getByRole('heading', { name: '發票資訊' }).click()
      await expect(form).toBeVisible()
      await form.getByRole('button', { name: '公司' }).click()
      await form.getByLabel('發票抬頭').fill(company)
      await form.getByLabel('統一編號').fill(invalidTaxId)
      await form.getByRole('button', { name: '送出發票資訊' }).click()
      await expect(form.getByText('已收到發票資訊')).toHaveCount(0)
      await expect(form.getByRole('alert')).toBeVisible()
      await form.getByLabel('統一編號').fill(validTaxId)
      await form.getByRole('button', { name: '送出發票資訊' }).click()
      await expect(form.getByText('已收到發票資訊，謝謝您。')).toBeVisible()
      await clientPage.reload()
      await expect(clientPage.getByText(`公司・${company}・統編 ${validTaxId}`)).toBeVisible()
    })

    await test.step('designer records the payment as received', async () => {
      await page.goto(`/cases/${caseId}?tab=payments`)
      const milestone = page.getByRole('listitem').filter({ hasText: '簽約' })
      await milestone.getByRole('button', { name: '記錄收款' }).click()
      await milestone.getByRole('button', { name: '確認收款' }).click()
      await expect(milestone.getByText('已收款', { exact: true })).toBeVisible()
    })

    await test.step('uninvoiced list shows the client-filled buyer and copies the invoicing data', async () => {
      await page.goto('/money')
      await page.getByRole('heading', { name: '還沒開發票' }).click()
      const row = page.getByRole('listitem').filter({ hasText: caseName })
      await expect(row.getByText(`公司・${company}・統編 ${validTaxId}（業主填寫）`)).toBeVisible()
      await row.getByRole('button', { name: `複製開票資料：${caseName}・工程款（簽約）` }).click()
      await expect(row.getByRole('button', { name: `已複製：${caseName}・工程款（簽約）` })).toHaveText('已複製')
      const copied = await page.evaluate(() => navigator.clipboard.readText())
      expect(copied.split('\n')).toEqual([
        `買受人：${company}`,
        `統一編號：${validTaxId}`,
        '品名：室內裝修工程款（簽約）',
        '金額（含稅）：NT$ 24,000',
        '銷售額：22,857',
        '稅額：1,143',
      ])
    })

    await test.step('the case payments tab offers the same copy button', async () => {
      await page.goto(`/cases/${caseId}?tab=payments`)
      await expect(page.getByRole('button', { name: /^工程款（簽約）.*沒填發票/ })).toBeVisible()
      await openInstallment(page, '工程款（簽約）')
      await expect(page.getByRole('button', { name: /^複製開票資料：/ })).toBeVisible()
    })

    await client.close()
    expect(clientFailures).toEqual([])
  } finally {
    await apiCall(page, 'PUT', '/studio', originalStudio)
  }
  expect(designerFailures).toEqual([])
})
