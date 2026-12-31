import { expect, test } from './fixtures.ts'
import { logIn } from './designer.ts'
import { apiCall, designAgreementInput, drawnSignature, uniqueSuffix } from './journey.ts'

const lineItem = (unitPrice: number) => ({ trade: '木作', name: '全室木作', unit: '式', quantityMilli: 1000, unitPrice, brandModel: '', note: '' })

const sizes = [
  { width: 360, amount: 1_234_567 },
  { width: 360, amount: 12_345_678 },
  { width: 390, amount: 12_345_678 },
]

test('page titles stay whole beside the header buttons at 360', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 640 })
  await logIn(page)
  const { id: caseId } = await apiCall<{ id: number }>(page, 'POST', '/cases', { name: '新店區住宅翻修 4', clientName: '林小姐', clientPhone: '0912345678', address: '新北市新店區北新路一段 1 號' })
  for (const path of [`/cases/${caseId}`, `/cases/${caseId}?tab=payments`, '/schedule', '/money/payees', '/money/year']) {
    await page.goto(path)
    const title = page.locator('.page-header h1')
    await expect(title, path).toBeVisible()
    await expect(page.locator('.page-header .report-button'), path).toBeVisible()
    expect(await title.evaluate(({ scrollWidth, clientWidth }) => scrollWidth - clientWidth), path).toBeLessThanOrEqual(1)
  }
})

for (const { width, amount } of sizes) {
  test(`bottom bars keep every button whole at ${width} with ${String(amount).length}-digit amounts`, async ({ page }) => {
    await page.setViewportSize({ width, height: 640 })
    await logIn(page)
    const { id: caseId } = await apiCall<{ id: number }>(page, 'POST', '/cases', { name: `E2E 底部列 ${uniqueSuffix()}`, clientName: '林小姐' })
    const quote = await apiCall<{ id: number }>(page, 'POST', `/cases/${caseId}/quotes`)
    await apiCall(page, 'PUT', `/quotes/${quote.id}`, { items: [lineItem(amount)], terms: '', discount: 0, taxRate: 5 })

    const checkBar = async (name: string, button: string) => {
      const bar = page.locator('.action-bar__inner')
      await expect(bar.getByRole('button', { name: button }).or(bar.getByRole('link', { name: button })).first()).toBeVisible()
      const problems = await bar.evaluate((element) => {
        const linesOf = (child: Element) => {
          const { lineHeight, paddingTop, paddingBottom, borderTopWidth, borderBottomWidth } = getComputedStyle(child)
          const range = document.createRange()
          range.selectNodeContents(child)
          const height = Math.min(range.getBoundingClientRect().height, child.getBoundingClientRect().height - [paddingTop, paddingBottom, borderTopWidth, borderBottomWidth].reduce((sum, size) => sum + parseFloat(size), 0))
          return height / parseFloat(lineHeight)
        }
        const bounds = element.getBoundingClientRect()
        return [...element.children]
          .filter((child) => {
            const box = child.getBoundingClientRect()
            return box.left < bounds.left - 1 || box.right > bounds.right + 1 || child.scrollWidth > child.clientWidth + 1 || child.scrollHeight > child.clientHeight + 1 || (child.matches('.button') && linesOf(child) > 2.2)
          })
          .map((child) => child.textContent)
      })
      expect(problems, name).toEqual([])
      await page.screenshot({ path: test.info().outputPath(`${name}-${width}-${amount}.png`) })
    }

    await page.goto(`/quotes/${quote.id}?case=${caseId}`)
    await checkBar('quote', '送給業主確認')

    const sent = await apiCall<{ shareToken: string }>(page, 'POST', `/quotes/${quote.id}/send`)
    await apiCall(page, 'POST', `/share/${encodeURIComponent(sent.shareToken)}/confirm`, { name: '林美華' })
    const total = Math.round(amount * 1.05)
    await apiCall(page, 'PUT', `/cases/${caseId}/payments`, { milestones: [{ name: '木作完成並經業主確認後付款', amount }, { name: '完工驗收', amount: total - amount }] })
    const order = await apiCall<{ id: number }>(page, 'POST', `/cases/${caseId}/change-orders`, { title: '追加木作', reason: '', items: [lineItem(amount)], photoIds: [] })
    await page.goto(`/change-orders/${order.id}`)
    await checkBar('change-order', '送給業主簽認')

    await page.goto(`/cases/${caseId}?tab=payments`)
    await checkBar('payments', '請款：')

    const agreement = await apiCall<{ id: number }>(page, 'POST', `/cases/${caseId}/design-agreements`)
    await apiCall(page, 'PUT', `/design-agreements/${agreement.id}`, { ...designAgreementInput, feeMode: 'lump', lumpSum: amount, taxRate: 0, installments: [{ name: '簽約', percent: 100 }] })
    const { shareToken } = await apiCall<{ shareToken: string }>(page, 'POST', `/design-agreements/${agreement.id}/send`)
    await apiCall(page, 'POST', `/share/${shareToken}/confirm`, { name: '林美華', signature: await drawnSignature(page) })
    await page.goto(`/cases/${caseId}?tab=quotes`)
    await checkBar('case-quotes', '去請款')
    await page.goto(`/cases/${caseId}?tab=payments`)
    await checkBar('case-design-fee', '請款')

    await page.goto(`/cases/${caseId}/settlement`)
    await checkBar('settlement', '結算單')
  })
}
