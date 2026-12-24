import type { Page } from '@playwright/test'
import { expect, test } from './fixtures.ts'
import { logIn, openCrewForm } from './designer.ts'
import { apiCall, failedApiCalls, openClient, seedConfirmedQuote, taipeiDaysFromToday, uniqueSuffix } from './journey.ts'

const items = [{ trade: '拆除', name: '室內拆除', unit: '式', quantity: 1, unitPrice: 30000 }]

function monthDay(isoDate: string): string {
  const [, month, day] = isoDate.split('-').map(Number)
  return `${month}/${day}`
}

function pathOfShareLink(text: string): string {
  const match = text.match(/\/s\/[\w-]+/)
  expect(match, `no share link in: ${text}`).not.toBeNull()
  return match?.[0] ?? ''
}

async function copiedText(page: Page): Promise<string> {
  await page.getByRole('button', { name: '複製文字' }).click()
  await expect(page.getByRole('button', { name: '已複製' })).toBeVisible()
  return page.evaluate(() => navigator.clipboard.readText())
}

test('stop-work notice applies to two cases, shows on client, crew and my-schedule links, marks days off and disappears on delete', async ({ page, browser }) => {
  const suffix = uniqueSuffix()
  const title = `春節停工公告 ${suffix}`
  const message = `停工期間不施工 ${suffix}`
  const crewName = `阿福${suffix}`
  const crewPhone = `09${String(Date.now()).slice(-8)}`
  const startsOn = taipeiDaysFromToday(4)
  const endsOn = taipeiDaysFromToday(8)
  const designerFailures = failedApiCalls(page)
  await logIn(page)
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write'])
  const names = { applied: `E2E 停工套用 ${suffix}`, second: `E2E 停工另一案 ${suffix}`, skipped: `E2E 停工未勾 ${suffix}` }
  const appliedId = await seedConfirmedQuote(page, names.applied, items, '台北市大安區和平東路 1 號')
  await seedConfirmedQuote(page, names.second, items, '台北市大安區和平東路 2 號')
  const skippedId = await seedConfirmedQuote(page, names.skipped, items, '台北市大安區和平東路 3 號')
  const skippedLink = `/s/${(await apiCall<{ token: string }>(page, 'POST', `/cases/${skippedId}/progress-link`)).token}`
  await apiCall(page, 'POST', `/cases/${appliedId}/schedule`, {
    trade: '拆除',
    crewName,
    crewPhone,
    startsOn: taipeiDaysFromToday(1),
    endsOn: taipeiDaysFromToday(10),
    note: '',
    sundayWork: true,
    agreedPay: null,
    dayRate: null,
  })
  const contact = await apiCall<{ id: number }>(page, 'POST', '/crew-contacts', { name: crewName, trades: ['拆除'], phone: crewPhone, lineId: '', note: '', aliases: [] })
  const { token: mySchedulePath } = await apiCall<{ token: string }>(page, 'POST', `/crew-contacts/${contact.id}/schedule-link`)
  const card = page.getByRole('article', { name: title })
  const banner = (target: Page) => target.getByRole('status').filter({ hasText: title })
  const { client: clientContext, clientPage, clientFailures } = await openClient(browser)
  const { client: crewContext, clientPage: crewPage, clientFailures: crewFailures } = await openClient(browser)
  const { client: otherContext, clientPage: skippedPage, clientFailures: skippedFailures } = await openClient(browser)
  const links: { client: string; crew: string } = { client: '', crew: '' }

  await test.step('designer creates the notice for two of three cases', async () => {
    await page.goto('/studio/stop-notices')
    await page.getByRole('button', { name: '新增停工公告' }).click()
    const form = page.getByRole('form', { name: '新增停工公告' })
    await form.getByLabel('標題').fill(title)
    await form.getByLabel('停工開始').fill(startsOn)
    await form.getByLabel('停工結束（含）').fill(endsOn)
    await form.getByLabel(/公告內容/).fill(message)
    const boxes = form.getByRole('group', { name: '套用案件' }).getByRole('checkbox')
    for (const box of await boxes.all()) {
      await box.uncheck()
    }
    await form.getByRole('checkbox', { name: names.applied }).check()
    await form.getByRole('checkbox', { name: names.second }).check()
    await expect(form.getByRole('checkbox', { name: names.skipped })).not.toBeChecked()
    await form.getByRole('button', { name: '儲存公告' }).click()
    await expect(card).toBeVisible()
    await expect(card).toContainText('套用 2 案')
    await expect(card).toContainText('4 天後開始')
    await expect(card).toContainText(`${monthDay(startsOn)}`)
  })

  await test.step('designer copies the client and crew LINE texts for the applied case', async () => {
    await card.getByRole('button', { name: '傳給業主與師傅' }).click()
    const row = card.getByRole('listitem').filter({ hasText: names.applied })
    await expect(card.getByRole('listitem').filter({ hasText: names.skipped })).toHaveCount(0)
    await row.getByRole('button', { name: `${names.applied}業主訊息` }).click()
    const clientText = await copiedText(page)
    expect(clientText).toContain(title)
    expect(clientText).toContain(monthDay(startsOn))
    expect(clientText).toContain(monthDay(endsOn))
    expect(clientText).toContain(message)
    links.client = pathOfShareLink(clientText)
    await row.getByRole('button', { name: `${names.applied}拆除師傅訊息` }).click()
    const crewText = await copiedText(page)
    expect(crewText).toContain(title)
    expect(crewText).toContain(monthDay(startsOn))
    expect(crewText).toContain(monthDay(endsOn))
    expect(crewText).toContain('請不要進場')
    links.crew = pathOfShareLink(crewText)
  })

  await test.step('client link of the applied case shows the banner, the unticked case does not', async () => {
    await clientPage.goto(links.client)
    await expect(banner(clientPage)).toBeVisible()
    await expect(banner(clientPage)).toContainText(`${monthDay(startsOn)}`)
    await expect(banner(clientPage)).toContainText(message)
    await expect(banner(clientPage).getByRole('link', { name: '用 LINE 轉傳' })).toBeVisible()
    await skippedPage.goto(skippedLink)
    await expect(skippedPage.getByRole('heading', { level: 1 })).toBeVisible()
    await expect(banner(skippedPage)).toHaveCount(0)
  })

  await test.step('crew link and my-schedule show the banner', async () => {
    await crewPage.goto(links.crew)
    await expect(banner(crewPage)).toBeVisible()
    await expect(banner(crewPage)).toContainText(message)
    await crewPage.goto(`/s/${mySchedulePath}`)
    await expect(banner(crewPage)).toBeVisible()
    await expect(banner(crewPage)).toContainText(`影響案件：${names.applied}`)
  })

  await test.step('a schedule spanning the notice marks those days as non-working', async () => {
    await page.goto(`/cases/${appliedId}?tab=schedule`)
    await expect(page.getByRole('heading', { name: '工班排程' })).toBeVisible()
    await openCrewForm(page)
    await page.getByLabel('工種', { exact: true }).fill('水電')
    await page.getByLabel('師傅', { exact: true }).fill(`阿水${suffix}`)
    await page.getByLabel('進場日').fill(taipeiDaysFromToday(2))
    await page.getByLabel('完成日（選填）').fill(taipeiDaysFromToday(10))
    await expect(page.getByText(/共 \d+ 個可施工日/)).toBeVisible()
    const warning = page.getByRole('status').filter({ hasText: '這段期間有不能施工的日子' })
    await expect(warning).toContainText(`${monthDay(startsOn)}（`)
    await expect(warning).toContainText(title)
  })

  await test.step('deleting the notice removes the banner and the non-working days', async () => {
    await page.goto('/studio/stop-notices')
    await card.getByText('刪除這則公告').click()
    await card.getByRole('button', { name: '確定刪除' }).click()
    await expect(card).toHaveCount(0)
    await clientPage.reload()
    await expect(clientPage.getByRole('heading', { level: 1 })).toBeVisible()
    await expect(banner(clientPage)).toHaveCount(0)
    await crewPage.goto(`/s/${mySchedulePath}`)
    await expect(crewPage.getByRole('heading', { level: 1 })).toBeVisible()
    await expect(banner(crewPage)).toHaveCount(0)
    await page.goto(`/cases/${appliedId}?tab=schedule`)
    await expect(page.getByRole('heading', { name: '工班排程' })).toBeVisible()
    await openCrewForm(page)
    await page.getByLabel('工種', { exact: true }).fill('水電')
    await page.getByLabel('進場日').fill(taipeiDaysFromToday(2))
    await page.getByLabel('完成日（選填）').fill(taipeiDaysFromToday(10))
    await expect(page.getByText(/共 \d+ 個可施工日/)).toBeVisible()
    await expect(page.getByText(title)).toHaveCount(0)
  })

  await clientContext.close()
  await crewContext.close()
  await otherContext.close()
  expect(designerFailures).toEqual([])
  expect(clientFailures).toEqual([])
  expect(crewFailures).toEqual([])
  expect(skippedFailures).toEqual([])
})
