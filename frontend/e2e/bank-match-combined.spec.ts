import { randomInt } from 'node:crypto'
import { expect, test } from './fixtures.ts'
import { logIn, openInstallment, skipStudioGateIfShown } from './designer.ts'
import { apiCall, expectLinkText, expectNoSidewaysScroll, failedApiCalls, linkText, openClient, seedConfirmedQuote, taipeiDaysFromToday, taipeiToday, uniqueSuffix } from './journey.ts'

type Payments = { milestones: { id: number; shareToken: string }[] }
type Requested = { shareToken: string }

const items = [{ trade: '木作', name: '客廳造型天花板', unit: '坪', quantity: 10, unitPrice: 8000 }]

function twd(amount: number): string {
  return amount.toLocaleString('en-US')
}

function rocDate(isoDate: string): string {
  const [year, month, day] = isoDate.split('-')
  return `${Number(year) - 1911}/${month}/${day}`
}

async function seedRequestedInstallment(page: Parameters<typeof logIn>[0], caseName: string, amount: number) {
  const caseId = await seedConfirmedQuote(page, caseName, items)
  const payments = await apiCall<Payments>(page, 'PUT', `/cases/${caseId}/payments`, { milestones: [{ name: '簽約', amount }, { name: '尾款', amount: 5000 }] })
  const requested = await apiCall<Requested>(page, 'POST', `/payments/${payments.milestones[0].id}/request`)
  return { caseId, shareToken: requested.shareToken }
}

test('designer pastes a bank statement, sees three match states, confirms one and a re-paste no longer suggests it', async ({ page }) => {
  const suffix = uniqueSuffix()
  const names = { tail: `E2E 對帳末五碼 ${suffix}`, amountOnly: `E2E 對帳只有金額 ${suffix}` }
  const amounts = { tail: randomInt(200_000, 400_000), amountOnly: randomInt(400_001, 600_000), unmatched: randomInt(600_000_001, 800_000_000) }
  const designerFailures = failedApiCalls(page)
  await logIn(page)
  const withTail = await seedRequestedInstallment(page, names.tail, amounts.tail)
  await seedRequestedInstallment(page, names.amountOnly, amounts.amountOnly)
  await apiCall(page, 'POST', `/share/${encodeURIComponent(withTail.shareToken)}/transfer`, { amount: amounts.tail, transferredOn: taipeiToday(), accountLast5: '54321', note: '', photoIds: [] })
  const today = taipeiToday()
  const statement = [
    `${rocDate(today)}\t跨行轉入\t${twd(amounts.tail)}\t1,350,000\t822*****54321`,
    `${today.replaceAll('-', '/')}\tATM轉入\t${twd(amounts.amountOnly)}\t1,700,000\t`,
    `${today.replaceAll('-', '/')}\t匯入款\t${twd(amounts.unmatched)}\t2,000,000\t999*****11111`,
  ].join('\n')
  const lineOf = (amount: number) => page.getByRole('listitem').filter({ hasText: `NT$ ${twd(amount)}` })

  await test.step('the three deposits show three different match states', async () => {
    await page.goto('/money/reconcile')
    await page.getByLabel('貼上網銀入帳明細').fill(statement)
    await page.getByRole('button', { name: '開始對帳' }).click()
    await expect(page.getByRole('status')).toContainText('找到 3 筆存入')
    await expect(lineOf(amounts.tail)).toContainText('金額＋末五碼')
    await expect(lineOf(amounts.tail)).toContainText(names.tail)
    await expect(lineOf(amounts.amountOnly)).toContainText('只有金額')
    await expect(lineOf(amounts.amountOnly)).toContainText(names.amountOnly)
    await expect(lineOf(amounts.unmatched)).toContainText('找不到')
    await expect(lineOf(amounts.unmatched).getByRole('button', { name: /確認收款/ })).toHaveCount(0)
  })

  await test.step('confirming one records the payment and the card turns 已記錄', async () => {
    await lineOf(amounts.tail).getByRole('button', { name: `確認收款 NT$ ${twd(amounts.tail)}` }).click()
    await expect(lineOf(amounts.tail)).toContainText('✓ 已記收款')
    await expect(lineOf(amounts.tail).locator('.badge')).toHaveText('已記錄')
    await expect(lineOf(amounts.amountOnly).locator('.badge')).toHaveText('只有金額')
    await page.goto(`/cases/${withTail.caseId}?tab=payments`)
    const milestone = page.getByRole('listitem').filter({ hasText: '簽約' })
    await expect(milestone.getByText('已收款', { exact: true })).toBeVisible()
    await openInstallment(page, '工程款（簽約）')
    await expect(milestone.getByLabel('收款紀錄')).toContainText(`收 NT$ ${twd(amounts.tail)}`)
  })

  await test.step('pasting the same statement again no longer suggests the recorded deposit', async () => {
    await page.goto('/money/reconcile')
    await page.getByLabel('貼上網銀入帳明細').fill(statement)
    await page.getByRole('button', { name: '開始對帳' }).click()
    await expect(page.getByRole('status')).toContainText('已記錄 1')
    await expect(lineOf(amounts.tail).locator('.badge')).toHaveText('已記錄')
    await expect(lineOf(amounts.tail).getByRole('button', { name: /確認收款/ })).toHaveCount(0)
    await expect(lineOf(amounts.amountOnly).locator('.badge')).toHaveText('只有金額')
  })

  expect(designerFailures).toEqual([])
})

test('two installments requested together are paid with one transfer, reported once and confirmed once', async ({ page, browser }) => {
  const caseName = `E2E 一起請款 ${uniqueSuffix()}`
  const designerFailures = failedApiCalls(page)
  await logIn(page)
  const caseId = await seedConfirmedQuote(page, caseName, items)
  const payments = await apiCall<Payments>(page, 'PUT', `/cases/${caseId}/payments`, { milestones: [{ name: '簽約', amount: 24000 }, { name: '開工', amount: 16000 }] })
  await apiCall(page, 'POST', `/cases/${caseId}/schedule`, {
    trade: '木作',
    crewName: '阿福',
    crewPhone: `09${String(Date.now()).slice(-8)}`,
    startsOn: taipeiToday(),
    endsOn: taipeiDaysFromToday(5),
    note: '',
    sundayWork: true,
    agreedPay: null,
    dayRate: null,
  })
  await apiCall(page, 'PUT', `/payments/${payments.milestones[1].id}/trigger`, { kind: 'trade_start', trade: '木作' })

  await page.goto(`/cases/${caseId}?tab=payments`)
  await page.getByRole('button', { name: `${caseName}一起請款（2 期）NT$ 40,000` }).click()
  const confirmCard = page.getByRole('group', { name: `${caseName}一起請款` })
  await skipStudioGateIfShown(page, confirmCard)
  await expect(confirmCard).toContainText('合計')
  await expect(confirmCard).toContainText('NT$ 40,000')
  await confirmCard.getByRole('button', { name: '確定請款 2 期' }).click()

  await expect(page.getByText('已請款 2 期，共 NT$ 40,000，傳一則給業主')).toBeVisible()
  const message = page.getByRole('link', { name: '傳到 LINE：2 期請款' })
  await expectLinkText(message, `「${caseName}」以下 2 期一起請款，共 NT$ 40,000：`)
  const text = await linkText(message)
  expect(text).toContain('簽約')
  expect(text).toContain('開工')
  const links: string[] = text.match(/\/s\/[\w-]+/g) ?? []
  expect(links).toHaveLength(2)

  await page.reload()
  await expect(page.getByText('還沒傳給業主', { exact: true })).toHaveCount(2)
  await expect(page.getByRole('button', { name: /一起請款（\d+ 期）/ })).toHaveCount(0)

  const { client, clientPage, clientFailures } = await openClient(browser)
  await test.step('client reports the total once and sees how it is split', async () => {
    await clientPage.goto(links[0])
    await expect(clientPage.locator('.share-page__amount')).toHaveText('NT$ 40,000')
    await clientPage.getByRole('button', { name: '我已匯款' }).click()
    const form = clientPage.getByRole('form', { name: '回報匯款' })
    await expect(form.getByLabel('匯款金額')).toHaveValue('40000')
    await expect(form.getByRole('list', { name: '這筆匯款會算在' }).getByRole('listitem')).toHaveText([/簽約.*24,000/, /開工.*16,000/])
    await expectNoSidewaysScroll(clientPage)
    await form.getByLabel('您的帳號末五碼（選填）').fill('67890')
    await form.getByRole('button', { name: '送出匯款回報' }).click()
    await expect(clientPage.getByText('您已回報匯款 NT$ 24,000（等待設計師確認），和其他款項一次匯 NT$ 40,000')).toBeVisible()
    await expect(clientPage.getByRole('heading', { name: '這次要付' })).toHaveCount(0)
    await clientPage.goto(links[1])
    await expect(clientPage.getByText('您已回報匯款 NT$ 16,000（等待設計師確認），和其他款項一次匯 NT$ 40,000')).toBeVisible()
  })

  await test.step('designer confirms the one transfer and both installments are paid', async () => {
    await page.reload()
    const transfer = page.getByRole('group', { name: '一筆匯款付多期' })
    await expect(transfer).toContainText('回報已匯款 NT$ 40,000（末五碼 67890）')
    await transfer.getByRole('button', { name: '全部確認收款' }).click()
    await transfer.getByRole('button', { name: '確定全部收款' }).click()
    await expect(page.getByRole('group', { name: '合併收款確認' })).toContainText('已記 2 期收款')
    await expect(page.getByText('已收款', { exact: true })).toHaveCount(2)
    await clientPage.reload()
    await expect(clientPage.getByText('已收款', { exact: true })).toBeVisible()
  })

  await client.close()
  expect(clientFailures).toEqual([])
  expect(designerFailures).toEqual([])
})
