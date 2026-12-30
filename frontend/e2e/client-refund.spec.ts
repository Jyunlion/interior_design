import { expect, test } from './fixtures.ts'
import { logIn } from './designer.ts'
import { apiCall, failedApiCalls, openClient, openFold, seedConfirmedQuote, taipeiToday, uniqueSuffix } from './journey.ts'

type Milestones = { milestones: { id: number }[] }
type Order = { id: number; shareToken: string }

test('designer refunds an overpayment in two steps, both share views follow, and deleting one refund restores it', async ({ page, browser }) => {
  const caseName = `E2E 退款 ${uniqueSuffix()}`
  const designerFailures = failedApiCalls(page)
  await logIn(page)
  const caseId = await seedConfirmedQuote(page, caseName, [{ trade: '木作', name: '客廳天花板', unit: '式', quantity: 1, unitPrice: 100000 }])
  const payments = await apiCall<Milestones>(page, 'PUT', `/cases/${caseId}/payments`, { milestones: [{ name: '全額', amount: 100000 }] })
  await apiCall(page, 'POST', `/payments/${payments.milestones[0].id}/paid`, { paidAmount: 100000, paidOn: taipeiToday(), receiptNo: '', method: 'transfer', accountLast5: '' })
  const order = await apiCall<Order>(page, 'POST', `/cases/${caseId}/change-orders`, {
    title: '取消壁紙',
    items: [{ trade: '木作', name: '取消壁紙', unit: '式', quantityMilli: -1000, unitPrice: 10000, brandModel: '', note: '' }],
  })
  const sent = await apiCall<Order>(page, 'POST', `/change-orders/${order.id}/send`)
  await apiCall(page, 'POST', `/share/${encodeURIComponent(sent.shareToken)}/confirm`, { name: '林美華' })
  const settlement = await apiCall<{ shareToken: string }>(page, 'POST', `/cases/${caseId}/settlement`)
  const progress = await apiCall<{ token: string }>(page, 'POST', `/cases/${caseId}/progress-link`)

  const card = page.getByRole('region', { name: '退款給業主' })
  const designerRows = page.locator('.statement__row')
  const { client, clientPage, clientFailures } = await openClient(browser)
  const clientRows = clientPage.locator('.statement__row')
  const progressPage = await client.newPage()
  const money = progressPage.getByRole('region', { name: '款項', exact: true })
  const paidTotal = money.getByRole('region', { name: '工程款' }).locator('dl > div').filter({ hasText: '已付' })

  await test.step('overpayment shows before any refund', async () => {
    await page.goto(`/cases/${caseId}/settlement`)
    await expect(card.getByText('溢收還有 NT$ 10,000 沒退')).toBeVisible()
    await clientPage.goto(`/s/${settlement.shareToken}`)
    await expect(clientRows.filter({ hasText: '溢收金額' })).toContainText('NT$ 10,000')
  })

  await test.step('case page flags the overpayment and links to the refund card', async () => {
    await page.goto(`/cases/${caseId}`)
    const owed = page.getByRole('link', { name: /^溢收 NT\$ 10,000 待退/ })
    await expect(owed).toBeVisible()
    await owed.click()
    await expect(page).toHaveURL(new RegExp(`/cases/${caseId}/settlement#client-refunds$`))
    await expect(card.getByText('溢收還有 NT$ 10,000 沒退')).toBeVisible()
  })

  await test.step('record a partial refund', async () => {
    await card.getByRole('button', { name: '＋ 記錄退款' }).click()
    const form = card.getByRole('form', { name: '記錄退款' })
    await form.getByLabel('退款金額').fill('4000')
    await form.getByRole('button', { name: '記錄退款', exact: true }).click()
    await expect(card.getByText('溢收還有 NT$ 6,000 沒退')).toBeVisible()
    await expect(card.getByRole('list', { name: '已退款' }).getByRole('listitem')).toHaveCount(1)
    await expect(designerRows.filter({ hasText: '已退款' })).toContainText('NT$ 4,000')
    await expect(designerRows.filter({ hasText: '尚未退還' })).toContainText('NT$ 6,000')
    await clientPage.reload()
    await expect(clientRows.filter({ hasText: '已退款' })).toContainText('NT$ 4,000')
    await expect(clientRows.filter({ hasText: '尚未退還' })).toContainText('NT$ 6,000')
  })

  await test.step('progress link shows paid net of the first refund', async () => {
    await progressPage.goto(`/s/${progress.token}`)
    await openFold(progressPage, '款項')
    await expect(paidTotal).toContainText('NT$ 96,000')
    await expect(money.getByText(/^已退還 NT\$\s4,000（/)).toHaveCount(1)
    await expect(money.getByText('已付已扣掉退還給您的金額。', { exact: true })).toBeVisible()
  })

  await test.step('refund the rest', async () => {
    await card.getByRole('button', { name: '＋ 記錄退款' }).click()
    const form = card.getByRole('form', { name: '記錄退款' })
    await expect(form.getByLabel('退款金額')).toHaveValue('6000')
    await form.getByRole('button', { name: '記錄退款', exact: true }).click()
    await expect(card.getByText('溢收已全數退還')).toBeVisible()
    await expect(page.locator('.settlement-summary__result')).toContainText('溢收已全數退還')
    await expect(designerRows.filter({ hasText: '尚未退還' })).toHaveCount(0)
    await clientPage.reload()
    await expect(clientRows.filter({ hasText: '已退款' })).toHaveCount(2)
    await expect(clientPage.locator('.settlement-summary__result')).toContainText('溢收已全數退還')
    await expect(clientRows.filter({ hasText: '尚未退還' })).toHaveCount(0)
    await page.goto(`/cases/${caseId}`)
    await expect(page.locator('.case-status .tape__legend')).toContainText('已收 NT$ 90,000')
    await expect(page.getByText('已收已扣掉退給業主的 NT$ 10,000', { exact: true })).toBeVisible()
    await expect(page.getByRole('region', { name: '這個案件要處理的事' }).filter({ hasText: '待退' })).toHaveCount(0)
    await page.goto(`/cases/${caseId}/settlement`)
  })

  await test.step('progress link lists both refunds and a lower paid total', async () => {
    await progressPage.goto(`/s/${progress.token}`)
    await openFold(progressPage, '款項')
    await expect(paidTotal).toContainText('NT$ 90,000')
    await expect(money.getByText(/^已退還 NT\$\s4,000（/)).toHaveCount(1)
    await expect(money.getByText(/^已退還 NT\$\s6,000（/)).toHaveCount(1)
  })

  await test.step('delete one refund with confirmation and the overpayment returns', async () => {
    const refunds = card.getByRole('list', { name: '已退款' }).getByRole('listitem')
    await refunds.filter({ hasText: 'NT$ 6,000' }).getByRole('button', { name: '刪除', exact: true }).click()
    const confirm = card.getByRole('form', { name: '刪除這筆退款' })
    await confirm.getByLabel('刪除原因').fill('金額打錯')
    await confirm.getByRole('button', { name: '確認刪除' }).click()
    await expect(card.getByText('溢收還有 NT$ 6,000 沒退')).toBeVisible()
    await expect(card.getByText('已刪除的退款 1 筆')).toBeVisible()
    await expect(designerRows.filter({ hasText: '已退款' })).toHaveCount(1)
    await expect(designerRows.filter({ hasText: '尚未退還' })).toContainText('NT$ 6,000')
    await clientPage.reload()
    await expect(clientRows.filter({ hasText: '尚未退還' })).toContainText('NT$ 6,000')
    await expect(clientRows.filter({ hasText: '溢收已全數退還' })).toHaveCount(0)
    await progressPage.goto(`/s/${progress.token}`)
    await openFold(progressPage, '款項')
    await expect(paidTotal).toContainText('NT$ 96,000')
    await expect(money.getByText(/^已退還 NT\$\s6,000（/)).toHaveCount(0)
    await expect(money.getByText(/^已退還 NT\$\s4,000（/)).toHaveCount(1)
  })

  await client.close()
  expect(designerFailures).toEqual([])
  expect(clientFailures).toEqual([])
})
