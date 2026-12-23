import type { Locator, Page } from '@playwright/test'
import { expect, test } from './fixtures.ts'
import { logIn, skipStudioGateIfShown } from './designer.ts'
import { apiCall, seedConfirmedQuote, taipeiToday, uniqueSuffix } from './journey.ts'

type Milestones = { milestones: { id: number }[] }

const narrow = { width: 360, height: 640 }
const longNames = ['第 1 期 簽約', '第 2 期 木作進場', '第 3 期 完工驗收']

test.use({ viewport: narrow })

async function expectInside(locator: Locator, width: number) {
  const box = await locator.boundingBox()
  expect(box).not.toBeNull()
  expect(box?.x).toBeGreaterThanOrEqual(0)
  expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThanOrEqual(width)
}

async function expectNoSidewaysScroll(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(narrow.width)
}

const label = (name: string) => `工程款（${name}）`

test('on a 360px phone the LINE button fits after billing and a part payment keeps the bar on the same installment', async ({ page }) => {
  await logIn(page)
  const caseId = await seedConfirmedQuote(page, `E2E 部分收款 ${uniqueSuffix()}`, [{ trade: '木作', name: '天花板', unit: '式', quantity: 1, unitPrice: 100000 }])
  const { milestones } = await apiCall<Milestones>(page, 'PUT', `/cases/${caseId}/payments`, {
    milestones: longNames.map((name, i) => ({ name, amount: [30000, 40000, 30000][i] })),
  })
  await apiCall(page, 'POST', `/cases/${caseId}/schedule`, { trade: '木作', crewName: '', crewPhone: '', startsOn: taipeiToday(), endsOn: '', note: '', sundayWork: true, agreedPay: null, dayRate: null })
  await apiCall(page, 'PUT', `/payments/${milestones[1].id}/trigger`, { kind: 'trade_start', trade: '木作' })
  const line = page.getByRole('link', { name: `傳到 LINE：${label(longNames[0])} NT$ 30,000` })

  await test.step('LINE button is fully visible after billing', async () => {
    await page.goto(`/cases/${caseId}?tab=payments`)
    await page.getByRole('button', { name: `請款這期：${label(longNames[0])}` }).click()
    await skipStudioGateIfShown(page, line)
    await expectInside(line, narrow.width)
    await expectInside(page.getByRole('button', { name: `下一期：${label(longNames[1])}` }), narrow.width)
    await expectNoSidewaysScroll(page)
  })

  await test.step('waiting list says billed, not sent', async () => {
    await page.goto(`/cases/${caseId}`)
    await expect(page.getByText('今天請款・業主還沒開連結')).toBeVisible()
  })

  await test.step('part payment keeps the bar on installment 1', async () => {
    await apiCall(page, 'POST', `/payments/${milestones[0].id}/paid`, { paidAmount: 20000, paidOn: taipeiToday(), receiptNo: '', method: 'transfer', accountLast5: '' })
    await page.goto(`/cases/${caseId}?tab=payments`)
    const more = page.getByRole('button', { name: `記錄後續收款：${label(longNames[0])}` })
    await expectInside(more, narrow.width)
    await expect(page.getByRole('button', { name: '記錄收款', exact: true })).toHaveCount(0)
    await more.click()
    const form = page.getByRole('group', { name: `${label(longNames[0])}收款` })
    await expect(form.getByLabel('金額')).toHaveValue('10000')
    await form.getByLabel('金額').fill('10500')
    await form.getByRole('button', { name: '確認收款' }).click()
    await expect(page.getByText(`多收的 NT$ 500 可抵下一期「${label(longNames[1])}」`)).toBeVisible()
    await expect(page.getByRole('button', { name: `請款：${label(longNames[1])} NT$ 40,000` })).toBeVisible()
  })
})

test('the edit button beside a reached billing time stays inside its card on a 360px phone', async ({ page }) => {
  await logIn(page)
  const caseId = await seedConfirmedQuote(page, `E2E 請款時機 ${uniqueSuffix()}`, [{ trade: '木作', name: '天花板', unit: '式', quantity: 1, unitPrice: 100000 }])
  const { milestones } = await apiCall<Milestones>(page, 'PUT', `/cases/${caseId}/payments`, { milestones: [{ name: '第 1 期 簽約', amount: 100000 }] })
  await apiCall(page, 'POST', `/cases/${caseId}/schedule`, { trade: '系統櫃與廚具安裝', crewName: '', crewPhone: '', startsOn: taipeiToday(), endsOn: '', note: '', sundayWork: true, agreedPay: null, dayRate: null })
  await apiCall(page, 'PUT', `/payments/${milestones[0].id}/trigger`, { kind: 'trade_start', trade: '系統櫃與廚具安裝' })
  await page.goto(`/cases/${caseId}?tab=payments`)
  const setting = page.getByText(/^請款時機：系統櫃與廚具安裝進場，.+ 已達成$/)
  await expect(setting).toBeVisible()
  const card = await page.getByRole('listitem').filter({ has: setting }).last().boundingBox()
  const cardEnd = (card?.x ?? 0) + (card?.width ?? 0)
  expect(cardEnd).toBeLessThanOrEqual(narrow.width)
  await expectInside(setting, cardEnd)
  await expectInside(setting.locator('..').getByRole('button', { name: '修改' }), cardEnd)
  await expectNoSidewaysScroll(page)
})

test('tax period totals of eight and nine digits never overlap on a 360px phone', async ({ page }) => {
  const totals = { count: 12, amount: 246913578, net: 235155788, tax: 11757790 }
  const none = { count: 0, amount: 0, net: 0, tax: 0 }
  await page.route('**/api/reports/tax-period?*', (route) =>
    route.fulfill({
      json: {
        period: '2026-11', from: '2026-11-01', to: '2026-12-31', issuesInvoices: true, totals, outputTotals: totals, refundTotals: none, inputTotals: none, estimatedTax: 11757790,
        invoiced: [{ paymentId: 1, caseId: 1, caseName: '大安區住宅', kind: 'milestone', name: '全額', paidOn: '2026-12-22', receiptNo: 'AB-12345678', amount: 246913578, net: 235155788, tax: 11757790 }],
        refunds: [], inputs: [], uninvoicedCount: 0, uninvoicedTotal: 0,
      },
    }),
  )
  await logIn(page)
  await page.goto('/money/tax?period=2026-11')
  const summary = page.getByLabel('本期合計')
  await expect(summary.getByText('NT$ 246,913,578')).toBeVisible()
  const overlaps = await summary.evaluate((list) => {
    const boxes = [...list.querySelectorAll('dd')].map((dd) => {
      const range = document.createRange()
      range.selectNodeContents(dd)
      return range.getBoundingClientRect()
    })
    return boxes.some((a, i) => boxes.slice(i + 1).some((b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom))
  })
  expect(overlaps).toBe(false)
  await expectNoSidewaysScroll(page)
})
