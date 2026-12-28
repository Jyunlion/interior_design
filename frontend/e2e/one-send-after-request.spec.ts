import type { Page } from '@playwright/test'
import { expect, test } from './fixtures.ts'
import { homeTask, logIn, openHome, openInstallment } from './designer.ts'
import { apiCall, designAgreementInput, drawnSignature, expectNoSidewaysScroll, failedApiCalls, openInLine, seedConfirmedQuote, taipeiDaysFromToday, uniqueSuffix } from './journey.ts'

type Payments = { milestones: { id: number }[] }

const feeSend = '傳到 LINE：設計費（簽約） NT$ 50,000'

async function pretendBankAccount(page: Page, bankAccount: string) {
  let studio: Record<string, unknown> | null = null
  await page.route('**/api/studio', async (route) => {
    if (route.request().method() === 'PATCH') {
      studio = { ...studio, ...(route.request().postDataJSON() as Record<string, unknown>) }
    } else if (!studio) {
      studio = { ...((await (await route.fetch()).json()) as Record<string, unknown>), name: '林設計', phone: '02-2700-1234', bankAccount }
    }
    await route.fulfill({ json: studio })
  })
}

async function seedSignedCase(page: Page, caseName: string, firstPeriod = '木作完工'): Promise<{ caseId: number; signingId: number }> {
  const caseId = await seedConfirmedQuote(page, caseName, [{ trade: '木作', name: '全室木作', unit: '式', quantity: 1, unitPrice: 1586110 }])
  const { milestones } = await apiCall<Payments>(page, 'PUT', `/cases/${caseId}/payments`, {
    milestones: [{ name: firstPeriod, amount: 475833 }, { name: '油漆完工', amount: 634444 }, { name: '驗收', amount: 475833 }],
  })
  const agreement = await apiCall<{ id: number }>(page, 'POST', `/cases/${caseId}/design-agreements`)
  await apiCall(page, 'PUT', `/design-agreements/${agreement.id}`, { ...designAgreementInput, feeMode: 'lump', lumpSum: 100000, taxRate: 0, installments: [{ name: '簽約', percent: 50 }, { name: '施工圖交付', percent: 50 }] })
  const { shareToken } = await apiCall<{ shareToken: string }>(page, 'POST', `/design-agreements/${agreement.id}/send`)
  await apiCall(page, 'POST', `/share/${shareToken}/confirm`, { name: '林小姐', signature: await drawnSignature(page) })
  return { caseId, signingId: milestones[0].id }
}

async function expectOnlySend(page: Page, name: string) {
  await expect(page.getByRole('link', { name })).toBeInViewport()
  await expect(page.locator('a.button--line:visible')).toHaveCount(1)
  await expect(page.locator('a.button--line')).toHaveAccessibleName(name)
  await expectNoSidewaysScroll(page)
}

async function expectStoppedAt(page: Page, title: string) {
  const heading = page.locator('.timeline__step .group__title').filter({ hasText: title }).first()
  await expect(async () => {
    const top = (await heading.boundingBox())?.y ?? -1
    const header = await page.evaluate(() => Number.parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop))
    expect(top).toBeGreaterThan(header)
    expect(top).toBeLessThan(header + 144)
  }).toPass({ timeout: 5000 })
}

for (const size of [{ width: 390, height: 844 }, { width: 360, height: 640 }]) {
  test.describe(`at ${size.width}`, () => {
    test.use({ viewport: size })

    test('after skipping the bank account the design fee just requested is on screen and the only green send', async ({ page }) => {
      const failures = failedApiCalls(page)
      const caseName = `E2E 只傳一期 ${uniqueSuffix()}`
      await logIn(page)
      const { caseId, signingId } = await seedSignedCase(page, caseName)
      await apiCall(page, 'POST', `/payments/${signingId}/request`, { dueOn: taipeiDaysFromToday(7) })
      await pretendBankAccount(page, '')

      await openHome(page)
      await homeTask(page, caseName, /^可以請款 1 期/).click()
      await page.getByRole('button', { name: '請款：設計費（簽約） NT$ 50,000' }).click()
      await page.getByRole('button', { name: '先不填，照樣傳' }).click()

      await expectOnlySend(page, feeSend)
      await expectStoppedAt(page, '設計費（簽約）')
      await openInstallment(page, '工程款（木作完工）')
      await expect(page.getByRole('link', { name: '再傳一次：工程款（木作完工） NT$ 475,833' })).toHaveClass(/button--secondary/)

      await page.reload()
      await expect(page.getByRole('link', { name: feeSend })).toBeVisible()
      await expect(page.locator('a.button--line')).toHaveCount(1)
      await page.goto(`/cases/${caseId}?tab=payments`)
      await openInLine(page.getByRole('link', { name: feeSend }))
      expect(failures).toEqual([])
    })

    test('after filling the bank account the request ends on the same single send', async ({ page }) => {
      const caseName = `E2E 填帳號再請 ${uniqueSuffix()}`
      await logIn(page)
      const { caseId, signingId } = await seedSignedCase(page, caseName)
      await apiCall(page, 'POST', `/payments/${signingId}/request`, { dueOn: taipeiDaysFromToday(7) })
      await pretendBankAccount(page, '')

      await page.goto(`/cases/${caseId}`)
      await page.getByRole('link', { name: /^去請款 NT\$ 50,000：設計費（簽約）$/ }).click()
      const ask = page.getByRole('button', { name: '請款：設計費（簽約） NT$ 50,000' })
      await ask.click()
      await page.getByRole('link', { name: '填工作室資料' }).click()
      await page.getByLabel('帳號', { exact: true }).fill('123456789012')
      await page.getByRole('button', { name: '儲存並回到剛才的頁面' }).click()
      await expect(page.locator('.timeline__step--due').filter({ hasText: '設計費（簽約）' })).toBeInViewport()
      await ask.click()
      await expectOnlySend(page, feeSend)
      await expectStoppedAt(page, '設計費（簽約）')
    })

    test('two periods requested together leave one combined send', async ({ page }) => {
      await logIn(page)
      const { caseId } = await seedSignedCase(page, `E2E 兩期一起 ${uniqueSuffix()}`, '開工款')
      await pretendBankAccount(page, '004-123')
      await page.goto(`/cases/${caseId}`)
      await expect(page.getByRole('button', { name: '建立新版本報價（複製已確認版）' })).toHaveClass(/button--secondary/)
      await page.getByRole('link', { name: /^去請款 2 期 NT\$ 525,833：/ }).click()
      await page.getByRole('button', { name: /一起請款（2 期）NT\$ 525,833$/ }).click()
      await page.getByRole('button', { name: '確定請款 2 期' }).click()
      await expect(page.getByText('設計費（簽約）、工程款（開工款）')).toBeInViewport()
      await expectOnlySend(page, '傳到 LINE：2 期請款')
      await expect(page.getByRole('link', { name: '再傳一次：設計費（簽約） NT$ 50,000' })).toBeAttached()
    })
  })
}
