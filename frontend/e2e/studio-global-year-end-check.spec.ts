import { expect, test } from './fixtures.ts'
import { logIn } from './designer.ts'
import { apiCall, failedApiCalls, seedConfirmedQuote, taipeiToday, uniqueSuffix } from './journey.ts'

const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64')

type Milestones = { milestones: { id: number }[] }

test('year-end check lists an un-invoiced payment, an unpaid billing and an expense missing receipt and invoice no, and each disappears once fixed', async ({ page }) => {
  const suffix = uniqueSuffix()
  const caseName = `E2E 年底結帳 ${suffix}`
  const payee = `年底供應商${suffix}`
  const today = taipeiToday()
  const year = today.slice(0, 4)
  const designerFailures = failedApiCalls(page)
  await logIn(page)
  const originalStudio = await (await page.request.get('/api/studio')).json()

  try {
    await apiCall(page, 'PUT', '/studio', { ...originalStudio, issuesInvoices: true })
    const caseId = await seedConfirmedQuote(page, caseName, [{ trade: '木作', name: '客廳天花板', unit: '式', quantity: 1, unitPrice: 80000 }])
    const payments = await apiCall<Milestones>(page, 'PUT', `/cases/${caseId}/payments`, {
      milestones: [
        { name: '簽約款', amount: 30000 },
        { name: '中期款', amount: 20000 },
      ],
    })
    const [unpaid, paid] = payments.milestones
    await apiCall(page, 'POST', `/payments/${unpaid.id}/request`)
    await apiCall(page, 'POST', `/payments/${paid.id}/paid`, { paidAmount: 20000, paidOn: today, receiptNo: '', method: 'transfer', accountLast5: '' })
    const expense = await apiCall<{ id: number }>(page, 'POST', `/cases/${caseId}/expenses`, {
      spentOn: today,
      payee,
      trade: '木作',
      amount: 8000,
      note: '',
      paid: false,
      paidOn: '',
      photoIds: [],
      reimbursable: false,
      expectedPayOn: '',
      invoiceNo: '',
    })

    const section = (name: string) => page.getByRole('region', { name, exact: true })
    const rowIn = (name: string, text: string) => section(name).getByRole('link').filter({ hasText: text })
    const openCheck = async () => {
      await page.goto(`/money/year-end?year=${year}`)
      await expect(page.getByRole('heading', { name: `${year} 年底結帳檢查`, level: 1 })).toBeVisible()
      for (const fold of await page.locator('.check-list summary').all()) {
        await fold.click()
      }
      const more = page.getByRole('button', { name: /^顯示全部 \d+ 筆$/ })
      while ((await more.count()) > 0) {
        await more.first().click()
      }
    }

    await test.step('the money page offers the check in a closing month and opens it', async () => {
      await page.clock.setFixedTime(new Date(`${year}-12-15T12:00:00+08:00`))
      await page.goto('/money')
      await page.getByRole('link', { name: `年底結帳檢查（${year}）`, exact: true }).click()
      await expect(page).toHaveURL(new RegExp(`/money/year-end\\?year=${year}$`))
      await expect(page.getByRole('heading', { name: `${year} 年底結帳檢查`, level: 1 })).toBeVisible()
    })

    await test.step('the three gaps are listed with the case name', async () => {
      await openCheck()
      await expect(rowIn('收款未開發票', caseName)).toHaveCount(1)
      await expect(rowIn('已請款未收', caseName)).toHaveCount(1)
      await expect(rowIn('支出沒附收據照片', caseName)).toHaveCount(1)
      await expect(rowIn('支出沒填進項發票號碼', caseName)).toHaveCount(1)
    })

    await test.step('filling the invoice number on the money page clears the un-invoiced payment', async () => {
      await page.goto('/money')
      await page.getByRole('heading', { name: '還沒開發票' }).click()
      const input = page.getByRole('textbox', { name: `${caseName}・工程款（中期款） 發票號碼`, exact: true })
      await input.fill('AB-12345678')
      await input.locator('xpath=ancestor::form').getByRole('button', { name: '儲存', exact: true }).click()
      await expect(input).toHaveCount(0)
      await openCheck()
      await expect(rowIn('收款未開發票', caseName)).toHaveCount(0)
      await expect(rowIn('已請款未收', caseName)).toHaveCount(1)
    })

    await test.step('recording the payment clears the unpaid billing', async () => {
      await apiCall(page, 'POST', `/payments/${unpaid.id}/paid`, { paidAmount: 30000, paidOn: today, receiptNo: 'AB-12345679', method: 'transfer', accountLast5: '' })
      await openCheck()
      await expect(rowIn('已請款未收', caseName)).toHaveCount(0)
    })

    await test.step('attaching a receipt photo and the input invoice number clears the expense', async () => {
      const upload = await page.request.post(`/api/cases/${caseId}/photos`, { multipart: { photo: { name: 'receipt.png', mimeType: 'image/png', buffer: png } } })
      expect(upload.ok()).toBe(true)
      const photoId = ((await upload.json()) as { id: number }).id
      await apiCall(page, 'PUT', `/expenses/${expense.id}`, {
        spentOn: today,
        payee,
        trade: '木作',
        amount: 8000,
        note: '',
        paid: false,
        paidOn: '',
        photoIds: [photoId],
        reimbursable: false,
        expectedPayOn: '',
        invoiceNo: '',
      })
      await openCheck()
      await expect(rowIn('支出沒附收據照片', caseName)).toHaveCount(0)
      await expect(rowIn('支出沒填進項發票號碼', caseName)).toHaveCount(1)
      await apiCall(page, 'PUT', `/expenses/${expense.id}`, {
        spentOn: today,
        payee,
        trade: '木作',
        amount: 8000,
        note: '',
        paid: false,
        paidOn: '',
        photoIds: [photoId],
        reimbursable: false,
        expectedPayOn: '',
        invoiceNo: 'CD-87654321',
      })
      await openCheck()
      await expect(rowIn('支出沒填進項發票號碼', caseName)).toHaveCount(0)
    })
  } finally {
    await apiCall(page, 'PUT', '/studio', originalStudio)
  }
  expect(designerFailures).toEqual([])
})
