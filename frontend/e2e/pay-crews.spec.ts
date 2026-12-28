import { expect, test } from './fixtures.ts'
import { accessibilityChecker } from './accessibility.ts'
import { logIn } from './designer.ts'
import { apiCall, failedApiCalls, seedConfirmedQuote, taipeiDaysFromToday, uniqueSuffix } from './journey.ts'

test.use({ permissions: ['clipboard-read', 'clipboard-write'], contextOptions: { reducedMotion: 'reduce' } })

test('the designer pays a crew for two cases in one transfer, leaves for the bank app and comes back to the next one', async ({ page, context }) => {
  const suffix = uniqueSuffix()
  const [ming, chen] = [`阿明${suffix}`, `陳師傅${suffix}`]
  const failures = failedApiCalls(page)
  const screenReader = accessibilityChecker(page)
  await context.route('https://line.me/**', (route) => route.abort())
  await logIn(page)
  const quote = [{ trade: '水電', name: '全室配線', unit: '式', quantity: 1, unitPrice: 200000 }]
  const owe = async (caseId: number, payee: string, amount: number) =>
    apiCall(page, 'POST', `/cases/${caseId}/expenses`, {
      spentOn: taipeiDaysFromToday(-3), payee, trade: '水電', amount, note: '', paid: false, paidOn: '', photoIds: [], reimbursable: false, expectedPayOn: taipeiDaysFromToday(-1), invoiceNo: '',
    })
  const first = await seedConfirmedQuote(page, `E2E 王宅 ${suffix}`, quote)
  const second = await seedConfirmedQuote(page, `E2E 林宅 ${suffix}`, quote)
  await owe(first, ming, 30000)
  await owe(second, ming, 12000)
  await owe(first, chen, 5000)
  const contact = await apiCall<{ id: number }>(page, 'POST', '/crew-contacts', { name: ming, trades: ['水電'], phone: '', lineId: '', note: '', aliases: [] })
  await apiCall(page, 'PUT', `/crew-contacts/${contact.id}/bank-account`, { bankCode: '822', bankName: '中國信託', accountNo: '9015-4012-3456', holder: '' })
  const copied = () => page.evaluate(() => navigator.clipboard.readText())
  const progress = (text: string) => expect(page.getByRole('region', { name: '轉帳進度' })).toContainText(text)

  await test.step('picks who to pay from the money page', async () => {
    await page.goto('/money#payables')
    await page.getByRole('link', { name: /這次要付誰|接著付/ }).click()
    await expect(page.getByRole('heading', { name: '這次要付誰' })).toBeVisible()
    await screenReader.check('這次要付誰')
    await page.getByRole('button', { name: '全部不選' }).click()
    await page.getByRole('checkbox', { name: `${ming} NT$ 42,000` }).check()
    await page.getByRole('checkbox', { name: `${chen} NT$ 5,000` }).check()
    await page.getByRole('button', { name: '開始付這 2 位' }).click()
  })

  await test.step('copies what the bank app asks for and records the first person', async () => {
    await progress('第 1 位，共 2 位')
    await expect(page.getByText(/付款前先問記帳士/)).toBeVisible()
    await screenReader.check('一位一位轉')
    await page.getByRole('button', { name: /^帳號 9015/ }).click()
    await expect.poll(copied).toBe('901540123456')
    await page.getByRole('button', { name: /^金額/ }).click()
    await expect.poll(copied).toBe('42000')
    await page.getByRole('button', { name: `轉好了：${ming} NT$ 42,000` }).click()
    await progress('第 2 位，共 2 位')
  })

  await test.step('comes back later, adds the missing account and pays the second person', async () => {
    await page.reload()
    await progress('第 2 位，共 2 位')
    const form = page.getByRole('form', { name: `${chen}的匯款帳號` })
    await screenReader.check('補帳號')
    await form.getByRole('button', { name: '700 郵局' }).click()
    await form.getByLabel('帳號', { exact: true }).fill('0001234 5678901')
    await form.getByRole('button', { name: '存帳號' }).click()
    await expect(page.getByRole('button', { name: /^帳號 0001 2345 6789 01/ })).toBeVisible()
    await page.getByRole('button', { name: `轉好了：${chen} NT$ 5,000` }).click()
  })

  await test.step('tells each of them and ends the round', async () => {
    await expect(page.getByText('✓ 2 位付好了，共')).toBeVisible()
    await screenReader.check('通知師傅')
    for (const name of [ming, chen]) {
      const line = page.getByRole('link', { name: new RegExp(`^傳給${name}`) })
      const [popup] = await Promise.all([context.waitForEvent('page'), line.click()])
      await popup.close()
    }
    await page.getByRole('button', { name: '完成' }).click()
    await expect(page).toHaveURL(/\/money#paid$/)
    const recent = page.getByRole('region', { name: '最近已付' })
    await expect(recent).toContainText(ming)
    await expect(recent).toContainText(chen)
    await expect(page.getByRole('region', { name: '該付的錢' }).getByText(ming)).toHaveCount(0)
  })

  await test.step('makes one labor receipt for both cases, prints it and marks it as signed', async () => {
    await page.evaluate(() => {
      window.print = () => document.body.setAttribute('data-printed', '')
    })
    const recent = page.getByRole('region', { name: '最近已付' })
    await recent.getByRole('link', { name: `開勞務報酬單：${ming}` }).click()
    await expect(page.getByRole('article', { name: '勞務報酬單' })).toContainText('新臺幣肆萬貳仟元整')
    await screenReader.check('開勞務報酬單')
    await page.getByRole('button', { name: '開單並列印 NT$ 42,000' }).click()
    await expect(page.locator('body[data-printed]')).toBeVisible()
    await page.getByRole('button', { name: '簽回了' }).click()
    await expect(page.getByRole('button', { name: '復原簽回' })).toBeVisible()
    await screenReader.check('簽回的勞務報酬單')
    await page.getByRole('link', { name: '返回' }).click()
    await expect(recent.getByRole('link', { name: `勞務報酬單已簽回：${ming}` })).toBeVisible()
  })

  expect(failures).toEqual([])
})
