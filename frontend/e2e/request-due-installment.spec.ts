import { expect, test } from './fixtures.ts'
import { homeTask, logIn, openHome, openInstallment, skipStudioGateIfShown } from './designer.ts'
import { apiCall, designAgreementInput, drawnSignature, expectNoSidewaysScroll, failedApiCalls, seedConfirmedQuote, taipeiToday, uniqueSuffix } from './journey.ts'

type Payments = { milestones: { id: number; status: string }[]; designFees: { name: string; status: string }[] }

for (const size of [{ width: 390, height: 844 }, { width: 360, height: 640 }]) {
  test(`the reminder leads to the due design fee, never to a construction period that has not started, at ${size.width}`, async ({ page }) => {
    await page.setViewportSize(size)
    const failures = failedApiCalls(page)
    const caseName = `E2E 請對期 ${uniqueSuffix()}`
    await logIn(page)
    const caseId = await seedConfirmedQuote(page, caseName, [{ trade: '油漆', name: '全室油漆', unit: '式', quantity: 1, unitPrice: 1000000 }])
    const { milestones: periods } = await apiCall<Payments>(page, 'PUT', `/cases/${caseId}/payments`, {
      milestones: [{ name: '簽約', amount: 300000 }, { name: '油漆完工', amount: 475833 }, { name: '驗收', amount: 224167 }],
    })
    await apiCall(page, 'POST', `/payments/${periods[0].id}/paid`, { paidAmount: 300000, paidOn: taipeiToday(), receiptNo: '', method: 'transfer', accountLast5: '' })
    const agreement = await apiCall<{ id: number }>(page, 'POST', `/cases/${caseId}/design-agreements`)
    await apiCall(page, 'PUT', `/design-agreements/${agreement.id}`, { ...designAgreementInput, feeMode: 'lump', lumpSum: 100000, taxRate: 0, installments: [{ name: '簽約', percent: 50 }, { name: '施工圖交付', percent: 50 }] })
    const { shareToken } = await apiCall<{ shareToken: string }>(page, 'POST', `/design-agreements/${agreement.id}/send`)
    await apiCall(page, 'POST', `/share/${shareToken}/confirm`, { name: '林小姐', signature: await drawnSignature(page) })
    const requested = async () => {
      const { milestones, designFees } = (await (await page.request.get(`/api/cases/${caseId}/payments`)).json()) as Payments
      return [...designFees, ...milestones].map(({ status }) => status)
    }

    const bar = page.locator('.action-bar__inner')
    const primary = page.getByRole('button', { name: '請款：設計費（簽約） NT$ 50,000' })

    await test.step('home and the case page both open the tab on what is due', async () => {
      await openHome(page)
      await homeTask(page, caseName, /^可以請款 1 期/).click()
      await expect(page).toHaveURL(new RegExp(`/cases/${caseId}\\?tab=payments#billing-due$`))
      await expect(page.locator('.timeline__step--due').filter({ hasText: '業主簽設計委託單' })).toBeInViewport()
      await expect(bar.getByRole('button')).toHaveCount(1)
      await expect(primary).toBeInViewport()
      await expect(page.locator('.timeline__step--due')).toHaveCount(1)
      await expect(page.locator('.timeline__step--due')).toContainText('設計費（簽約）')

      await page.goto(`/cases/${caseId}`)
      await page.getByRole('region', { name: '這個案件要處理的事' }).getByRole('link', { name: /^可以請款 1 期/ }).click()
      await expect(page.locator('.timeline__step--due').filter({ hasText: '設計費（簽約）' })).toBeInViewport()
      await expectNoSidewaysScroll(page)
    })

    await test.step('a period without a billing time asks first and can be left alone', async () => {
      await openInstallment(page, '工程款（油漆完工）')
      await page.getByRole('button', { name: '請款這期：工程款（油漆完工）' }).click()
      await expect(page.getByRole('alert')).toContainText('工程款（油漆完工） 沒有設定請款時機，請先確認「油漆完工」到了再請款。')
      await page.getByRole('button', { name: '先不請款' }).click()
      expect(await requested()).toEqual(['pending', 'pending', 'paid', 'pending', 'pending'])
    })

    await test.step('the bottom button requests the design fee, then offers no later period', async () => {
      await primary.click()
      await skipStudioGateIfShown(page, page.getByRole('link', { name: '傳到 LINE：設計費（簽約） NT$ 50,000' }))
      await expect.poll(requested).toEqual(['requested', 'pending', 'paid', 'pending', 'pending'])
      await page.reload()
      await expect(page.getByRole('button', { name: /^工程款（油漆完工）/, expanded: false })).toBeVisible()
      await expect(page.getByRole('button', { name: /^(請款|下一期)：/ })).toHaveCount(0)
      await expect(page.getByText('可以請款', { exact: true })).toHaveCount(0)
    })
    expect(failures).toEqual([])
  })
}
