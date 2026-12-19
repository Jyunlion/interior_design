import { randomInt } from 'node:crypto'
import { expect, test } from './fixtures.ts'
import { logIn } from './designer.ts'
import { apiCall, failedApiCalls, taipeiToday, uniqueSuffix } from './journey.ts'

type Payments = { milestones: { id: number }[] }

const quoteItems = [{ trade: '木作', name: '客廳電視牆', unit: '式', quantityMilli: 1000, unitPrice: 50000, brandModel: '', note: '' }]

function twd(amount: number): string {
  return amount.toLocaleString('en-US')
}

async function seedRequestedInstallment(page: Parameters<typeof logIn>[0], caseName: string, clientName: string, amount: number) {
  const created = await apiCall<{ id: number }>(page, 'POST', '/cases', { name: caseName, clientName, clientPhone: '0912-345-678', address: '', startOn: '' })
  const quote = await apiCall<{ id: number }>(page, 'POST', `/cases/${created.id}/quotes`)
  await apiCall(page, 'PUT', `/quotes/${quote.id}`, { items: quoteItems, terms: '', discount: 0 })
  const sent = await apiCall<{ shareToken: string }>(page, 'POST', `/quotes/${quote.id}/send`)
  await apiCall(page, 'POST', `/share/${encodeURIComponent(sent.shareToken)}/confirm`, { name: clientName })
  const payments = await apiCall<Payments>(page, 'PUT', `/cases/${created.id}/payments`, { milestones: [{ name: '簽約', amount }, { name: '尾款', amount: 5000 }] })
  await apiCall(page, 'POST', `/payments/${payments.milestones[0].id}/request`)
}

test('same-amount deposits need a chosen case, a client name in the memo ranks it first, and skipped lines can be restored', async ({ page }) => {
  const suffix = uniqueSuffix()
  const clients = { plain: [`甲${suffix}`, `乙${suffix}`], named: [`丙${suffix}`, `丁${suffix}`] }
  const cases = { plain: [`E2E 同額甲案 ${suffix}a`, `E2E 同額乙案 ${suffix}b`], named: [`E2E 同額丙案 ${suffix}c`, `E2E 同額丁案 ${suffix}d`] }
  const amounts = { plain: randomInt(200_000, 400_000), named: randomInt(400_001, 600_000), skipped: randomInt(600_001, 800_000) }
  const designerFailures = failedApiCalls(page)
  await logIn(page)
  for (const [i, name] of cases.plain.entries()) await seedRequestedInstallment(page, name, clients.plain[i], amounts.plain)
  for (const [i, name] of cases.named.entries()) await seedRequestedInstallment(page, name, clients.named[i], amounts.named)
  const day = taipeiToday().replaceAll('-', '/')
  const statement = [
    `${day}\tATM轉入\t${twd(amounts.plain)}\t1,000,000\t`,
    `${day}\t跨行轉入 ${clients.named[1]}\t${twd(amounts.named)}\t1,500,000\t`,
    `${day}\t利息\t${twd(amounts.skipped)}\t2,000,000\t`,
  ].join('\n')
  const lineOf = (amount: number) => page.getByRole('listitem').filter({ hasText: `NT$ ${twd(amount)}` })

  await page.goto('/money/reconcile')
  await page.getByLabel('貼上網銀入帳明細').fill(statement)
  await page.getByRole('button', { name: '開始對帳' }).click()
  await expect(page.getByRole('status')).toContainText('找到 3 筆存入')

  await test.step('two equal installments without a last-5 are 同金額多筆 and confirm waits for a choice', async () => {
    const line = lineOf(amounts.plain)
    await expect(line.locator('.badge')).toHaveText('同金額多筆')
    const confirm = line.getByRole('button', { name: `確認收款 NT$ ${twd(amounts.plain)}` })
    await expect(confirm).toBeDisabled()
    await line.getByRole('combobox').selectOption({ index: 1 })
    await expect(confirm).toBeEnabled()
  })

  await test.step('a memo with one client name ranks that case first as 姓名相符', async () => {
    const line = lineOf(amounts.named)
    await expect(line.locator('.badge').first()).toHaveText('只有金額')
    await expect(line).toContainText('姓名相符')
    await expect(line).toContainText(cases.named[1])
  })

  await test.step('skipping a line hides it and undo restores it', async () => {
    await lineOf(amounts.skipped).getByRole('button', { name: '略過（非工程款）' }).click()
    await expect(page.getByRole('region', { name: '已略過' })).toContainText(`NT$ ${twd(amounts.skipped)}`)
    await expect(page.getByRole('listitem').filter({ hasText: '略過（非工程款）' }).filter({ hasText: `NT$ ${twd(amounts.skipped)}` })).toHaveCount(0)
    await page.getByRole('region', { name: '已略過' }).getByRole('button', { name: '復原' }).click()
    await expect(lineOf(amounts.skipped).getByRole('button', { name: '略過（非工程款）' })).toBeVisible()
  })

  expect(designerFailures).toEqual([])
})
