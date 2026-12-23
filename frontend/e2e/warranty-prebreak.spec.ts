import type { Locator, Page } from '@playwright/test'
import { expect, test } from './fixtures.ts'
import { logIn, openHome } from './designer.ts'
import { apiCall, failedApiCalls, openClient, seedConfirmedQuote, taipeiDaysFromToday, uniqueSuffix } from './journey.ts'

const items = [{ trade: '拆除', name: '室內拆除', unit: '式', quantity: 1, unitPrice: 30000 }]
const warrantyMonths = 12

function monthDay(isoDate: string): string {
  const [, month, day] = isoDate.split('-').map(Number)
  return `${month}/${day}`
}

function warrantyEndingIn(days: number): { start: string; end: string } {
  const [year, month, day] = taipeiDaysFromToday(days).split('-').map(Number)
  const start = new Date(Date.UTC(year - 1, month - 1, day))
  const end = new Date(Date.UTC(start.getUTCFullYear() + 1, start.getUTCMonth(), start.getUTCDate()))
  return { start: start.toISOString().slice(0, 10), end: end.toISOString().slice(0, 10) }
}

function daysUntil(isoDate: string): number {
  return Math.round((Date.parse(isoDate) - Date.parse(taipeiDaysFromToday(0))) / 86400000)
}

async function copiedText(page: Page, row: Locator, button: string): Promise<string> {
  await row.getByRole('button', { name: button }).click()
  await row.getByRole('button', { name: '複製文字' }).click()
  await expect(row.getByRole('button', { name: '已複製' })).toBeVisible()
  return page.evaluate(() => navigator.clipboard.readText())
}

async function applyNotice(page: Page, title: string, startsOn: string, endsOn: string, caseNames: string[]) {
  await page.goto('/studio/stop-notices')
  await page.getByRole('button', { name: '新增停工公告' }).click()
  const form = page.getByRole('form', { name: '新增停工公告' })
  await form.getByLabel('標題').fill(title)
  await form.getByLabel('停工開始').fill(startsOn)
  await form.getByLabel('停工結束（含）').fill(endsOn)
  for (const box of await form.getByRole('group', { name: '套用案件' }).getByRole('checkbox').all()) {
    await box.uncheck()
  }
  for (const name of caseNames) {
    await form.getByRole('checkbox', { name }).check()
  }
  await form.getByRole('button', { name: '儲存公告' }).click()
  await expect(page.getByRole('article', { name: title })).toBeVisible()
}

test('warranty ending within 30 days shows on home until the LINE invite is sent, then the client sees the end date and report prompt', async ({ page, browser }) => {
  const caseName = `E2E 保固邀回報 ${uniqueSuffix()}`
  const { start, end } = warrantyEndingIn(20)
  const daysLeft = daysUntil(end)
  const designerFailures = failedApiCalls(page)
  await logIn(page)
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write'])
  const created = await apiCall<{ id: number }>(page, 'POST', '/cases', { name: caseName, clientName: '林小姐', clientPhone: '0912-345-678', address: '', startOn: '', warrantyStart: start, warrantyMonths })
  const { client, clientPage, clientFailures } = await openClient(browser)
  const warrantyTask = page.getByRole('link', { name: new RegExp(`保固 ${daysLeft} 天後到期：${caseName}`) })

  await test.step('home lists the case whose warranty ends soon', async () => {
    await openHome(page)
    await expect(warrantyTask).toBeVisible()
  })

  await test.step('designer prepares the link and sends the LINE invite from the case page', async () => {
    await warrantyTask.click()
    await expect(page).toHaveURL(new RegExp(`/cases/${created.id}`))
    await page.getByRole('button', { name: '準備進度連結' }).click()
    const invite = page.getByRole('link', { name: '傳 LINE 邀業主檢查並報修' })
    await expect(invite).toBeVisible()
    await page.context().route(/line\.me/, (route) => route.fulfill({ status: 200, contentType: 'text/html', body: 'ok' }))
    await invite.click()
    await expect(page.getByText(/已在 .+ 傳 LINE 邀業主檢查並報修/)).toBeVisible()
  })

  await test.step('the home item is gone', async () => {
    await openHome(page)
    await expect(page.getByRole('heading', { name: '案件', level: 1, exact: true })).toBeVisible()
    await expect(page.getByText(caseName).first()).toBeVisible()
    await expect(warrantyTask).toHaveCount(0)
  })

  await test.step('client progress link shows the warranty end date and the report prompt', async () => {
    const { progressToken } = await (await page.request.get(`/api/cases/${created.id}/warranty-checkin`)).json()
    await clientPage.goto(`/s/${progressToken}`)
    const card = clientPage.getByRole('region', { name: '保固卡' })
    await expect(card).toBeVisible()
    await expect(card).toContainText(`保固到期日${end.replaceAll('-', '/')}`)
    await expect(card).toContainText(`保固剩 ${daysLeft} 天到期`)
    await expect(card.getByRole('button', { name: '我要報修' })).toBeVisible()
  })

  await client.close()
  expect(designerFailures).toEqual([])
  expect(clientFailures).toEqual([])
})

test('notice starting soon lists the installment billable now, requests it with the payment text and attaches it to the client notice', async ({ page }) => {
  const suffix = uniqueSuffix()
  const title = `春節停工公告 ${suffix}`
  const names = { requested: `E2E 停工前請款 ${suffix}`, attached: `E2E 停工附請款 ${suffix}` }
  const startsOn = taipeiDaysFromToday(7)
  const endsOn = taipeiDaysFromToday(11)
  const designerFailures = failedApiCalls(page)
  await logIn(page)
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write'])
  const requestedId = await seedConfirmedQuote(page, names.requested, items, '台北市大安區和平東路 1 號')
  const attachedId = await seedConfirmedQuote(page, names.attached, items, '台北市大安區和平東路 2 號')
  await apiCall(page, 'PUT', `/cases/${requestedId}/payments`, { milestones: [{ name: '簽約', amount: 12000 }, { name: '尾款', amount: 18000 }] })
  await apiCall(page, 'PUT', `/cases/${attachedId}/payments`, { milestones: [{ name: '簽約', amount: 9000 }, { name: '尾款', amount: 21000 }] })
  const card = page.getByRole('article', { name: title })
  const billing = card.getByRole('region', { name: '停工前可以請的款' })

  await test.step('notice page lists each billable installment with the total', async () => {
    await applyNotice(page, title, startsOn, endsOn, [names.requested, names.attached])
    await expect(card).toContainText('7 天後開始')
    await expect(billing).toContainText(`${names.requested}・第 1 期 工程款（簽約）`)
    await expect(billing).toContainText(`${names.attached}・第 1 期 工程款（簽約）`)
    await expect(billing).not.toContainText('尾款')
    await expect(billing.getByText('現在就可以請款')).toHaveCount(2)
    await expect(billing.getByText('停工前可請合計').locator('..')).toContainText('NT$ 21,000')
  })

  await test.step('requesting one produces the payment LINE text', async () => {
    await billing.getByRole('button', { name: `：${names.requested}第 1 期` }).click()
    const skip = page.getByRole('button', { name: '先不填，照樣傳' })
    await expect(skip.or(billing.getByText('已請款')).first()).toBeVisible()
    if (await skip.isVisible()) {
      await skip.click()
    }
    await expect(billing.getByText('已請款')).toBeVisible()
    await billing.getByRole('button', { name: '複製文字' }).click()
    await expect(billing.getByRole('button', { name: '已複製' })).toBeVisible()
    const text = await page.evaluate(() => navigator.clipboard.readText())
    expect(text).toContain('簽約')
    expect(text).toContain('12,000')
    expect(text).toMatch(/\/s\/[\w-]+/)
  })

  await test.step('the client notice adds the pre-break billing line only when ticked', async () => {
    await card.getByRole('button', { name: '傳給業主與師傅' }).click()
    const row = card.getByRole('listitem').filter({ hasText: names.attached })
    const plain = await copiedText(page, row, `${names.attached}業主訊息`)
    expect(plain).toContain(title)
    expect(plain).not.toContain('停工前請款')
    await card.getByRole('checkbox', { name: /附上.*停工前請款/ }).check()
    const withBilling = await copiedText(page, card.getByRole('listitem').filter({ hasText: names.attached }), `${names.attached}業主訊息`)
    expect(withBilling).toContain('停工前請款：第 1 期 NT$ 9,000')
    expect(withBilling).toContain(monthDay(startsOn))
  })

  expect(designerFailures).toEqual([])
})

test('home reminds about unsent stop-work notices until every applied case has its client and crew texts copied', async ({ page }) => {
  const suffix = uniqueSuffix()
  const title = `春節停工公告 ${suffix}`
  const names = { crewed: `E2E 停工通知有師傅 ${suffix}`, plain: `E2E 停工通知無師傅 ${suffix}` }
  const crewName = `阿福${suffix}`
  const startsOn = taipeiDaysFromToday(5)
  const endsOn = taipeiDaysFromToday(9)
  const designerFailures = failedApiCalls(page)
  await logIn(page)
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write'])
  const crewedId = await seedConfirmedQuote(page, names.crewed, items, '台北市大安區和平東路 1 號')
  await seedConfirmedQuote(page, names.plain, items, '台北市大安區和平東路 2 號')
  await apiCall(page, 'POST', `/cases/${crewedId}/schedule`, {
    trade: '拆除',
    crewName,
    crewPhone: `09${String(Date.now()).slice(-8)}`,
    startsOn: taipeiDaysFromToday(1),
    endsOn: taipeiDaysFromToday(12),
    note: '',
    sundayWork: true,
    agreedPay: null,
    dayRate: null,
  })
  const card = page.getByRole('article', { name: title })
  const noticeTask = (count: number) => page.getByRole('link', { name: new RegExp(`${title}：還有 ${count} 案沒通知`) })
  const row = (name: string) => card.getByRole('listitem').filter({ hasText: name })

  await test.step('home shows both cases as not yet notified', async () => {
    await applyNotice(page, title, startsOn, endsOn, [names.crewed, names.plain])
    await openHome(page)
    await expect(noticeTask(2)).toBeVisible()
    await page.goto('/studio/stop-notices')
    await expect(card).toContainText('還有 2 案沒通知完')
    await card.getByRole('button', { name: '傳給業主與師傅' }).click()
    await expect(row(names.crewed).getByText('業主未傳')).toBeVisible()
    await expect(row(names.crewed).getByText(`${crewName}未傳`)).toBeVisible()
  })

  await test.step('a case with a crew stays unnotified until both texts are copied', async () => {
    await copiedText(page, row(names.crewed), `${names.crewed}業主訊息`)
    await expect(row(names.crewed).getByText('業主已傳')).toBeVisible()
    await openHome(page)
    await expect(noticeTask(2)).toBeVisible()
    await page.goto('/studio/stop-notices')
    await card.getByRole('button', { name: '傳給業主與師傅' }).click()
    await expect(row(names.crewed).getByText('業主已傳')).toBeVisible()
    await copiedText(page, row(names.crewed), `${names.crewed}拆除師傅訊息`)
    await expect(row(names.crewed).getByText(`${crewName}已傳`)).toBeVisible()
    await openHome(page)
    await expect(noticeTask(1)).toBeVisible()
  })

  await test.step('copying the last client text clears the home reminder', async () => {
    await page.goto('/studio/stop-notices')
    await card.getByRole('button', { name: '傳給業主與師傅' }).click()
    await expect(row(names.plain).getByText('業主未傳')).toBeVisible()
    await copiedText(page, row(names.plain), `${names.plain}業主訊息`)
    await expect(row(names.plain).getByText('業主已傳')).toBeVisible()
    await expect(card).not.toContainText('沒通知完')
    await openHome(page)
    await expect(page.getByRole('heading', { name: '案件', level: 1, exact: true })).toBeVisible()
    await expect(page.getByRole('link', { name: new RegExp(`${title}：還有`) })).toHaveCount(0)
  })

  expect(designerFailures).toEqual([])
})
