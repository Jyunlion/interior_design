import { expect, test } from './fixtures.ts'
import { logIn, openAcceptanceStep, openCrewForm } from './designer.ts'
import { apiCall, failedApiCalls, openClient, seedConfirmedQuote, signOnPad, taipeiDaysFromToday, taipeiToday, uniqueSuffix } from './journey.ts'

const items = [{ trade: '拆除', name: '室內拆除', unit: '式', quantity: 1, unitPrice: 30000 }]

function daysUntilNextSaturday(): number {
  const [year, month, day] = taipeiToday().split('-').map(Number)
  const weekday = new Date(Date.UTC(year, month - 1, day)).getUTCDay()
  return ((6 - weekday + 7) % 7) || 7
}

function monthDay(isoDate: string): string {
  const [, month, day] = isoDate.split('-').map(Number)
  return `${month}/${day}`
}

test('client ticks every handover item and signs, then the designer sees it signed and locked', async ({ page, browser }) => {
  const suffix = uniqueSuffix()
  const caseName = `E2E 交屋點交 ${suffix}`
  const designerFailures = failedApiCalls(page)
  await logIn(page)
  const caseId = await seedConfirmedQuote(page, caseName, items, '台北市中山區民生東路 20 號')
  const card = page.getByRole('region', { name: '交屋點交' })
  const { client, clientPage, clientFailures } = await openClient(browser)

  const handoverUrl = await test.step('designer adds a quick-add item and a custom item, then creates the link', async () => {
    await page.goto(`/cases/${caseId}?tab=punch`)
    await openAcceptanceStep(page, '交屋點交')
    await expect(card).toBeVisible()
    await expect(card.getByRole('list', { name: '點交三步驟' }).locator('[aria-current=step]')).toContainText('列品項')
    await card.getByRole('button', { name: '＋ 大門鑰匙' }).click()
    await expect(card.getByRole('listitem').filter({ hasText: '大門鑰匙 ×1' })).toBeVisible()
    await expect(card.getByRole('button', { name: '＋ 大門鑰匙' })).toHaveCount(0)
    await card.getByRole('button', { name: '自己填品項' }).click()
    await card.getByLabel('品項', { exact: true }).fill('陽台門遙控器')
    await card.getByLabel('數量').fill('2')
    await card.getByRole('button', { name: '加入點交清單' }).click()
    await expect(card.getByRole('listitem').filter({ hasText: '陽台門遙控器 ×2' })).toBeVisible()
    await card.getByRole('button', { name: '點交連結給業主' }).click()
    const href = await card.getByRole('link', { name: '預覽業主畫面' }).getAttribute('href')
    expect(href).toMatch(/\/s\/[\w-]+$/)
    return new URL(href ?? '', page.url()).pathname
  })

  await test.step('client cannot sign before ticking everything', async () => {
    await clientPage.goto(handoverUrl)
    await expect(clientPage.getByText('共 2 項，已確認收到 0 項')).toBeVisible()
    await expect(clientPage.getByRole('button', { name: '我確認都收到了' })).toHaveCount(0)
    await clientPage.getByRole('checkbox', { name: '大門鑰匙 ×1' }).click()
    await expect(clientPage.getByText('共 2 項，已確認收到 1 項')).toBeVisible()
    await expect(clientPage.getByRole('button', { name: '我確認都收到了' })).toHaveCount(0)
  })

  await test.step('client ticks the rest and signs', async () => {
    await clientPage.getByRole('checkbox', { name: '陽台門遙控器 ×2' }).click()
    await expect(clientPage.getByText('共 2 項，已確認收到 2 項')).toBeVisible()
    await clientPage.getByLabel('您的姓名').fill('林美華')
    await signOnPad(clientPage)
    await clientPage.getByRole('button', { name: '我確認都收到了' }).click()
    await expect(clientPage.getByText(/林美華 已於 .+簽收以上 2 項/)).toBeVisible()
    await expect(clientPage.getByRole('img', { name: '林美華 的簽名' })).toBeVisible()
    await expect(clientPage.getByRole('checkbox', { name: '大門鑰匙 ×1' })).toBeDisabled()
  })

  await test.step('designer sees it signed and the list locked', async () => {
    await page.reload()
    await openAcceptanceStep(page, '交屋點交')
    await expect(card.getByText(/林美華 已於 .+簽收 2 項，清單已鎖定/)).toBeVisible()
    await expect(card.getByRole('img', { name: '林美華 的簽名' })).toBeVisible()
    await expect(card.getByRole('button', { name: '加入點交清單' })).toHaveCount(0)
    await expect(card.getByRole('button', { name: /^更多：/ })).toHaveCount(0)
    await expect(card.getByText('業主已收到')).toHaveCount(2)
  })

  await client.close()
  expect(designerFailures).toEqual([])
  expect(clientFailures).toEqual([])
})

test('work calendar with Saturday off warns on a crew schedule that spans it and shows work hours to the crew', async ({ page, browser }) => {
  const suffix = uniqueSuffix()
  const caseName = `E2E 可施工日 ${suffix}`
  const crewName = `阿誠${suffix}`
  const designerFailures = failedApiCalls(page)
  await logIn(page)
  const caseId = await seedConfirmedQuote(page, caseName, items, '新北市板橋區文化路一段 1 號', {})
  const saturday = taipeiDaysFromToday(daysUntilNextSaturday())
  const friday = taipeiDaysFromToday(daysUntilNextSaturday() - 1)
  const sunday = taipeiDaysFromToday(daysUntilNextSaturday() + 1)
  const assignment = page.getByRole('listitem').filter({ hasText: `拆除・${crewName}` })
  const { client: crew, clientPage: crewPage, clientFailures: crewFailures } = await openClient(browser)

  await test.step('designer sets Saturday off, holidays workable, and the work hours', async () => {
    await page.goto(`/cases/${caseId}/edit`)
    await page.locator('summary').filter({ hasText: '工地與可施工日' }).click()
    const calendar = page.getByRole('group', { name: '可施工日' })
    await expect(calendar.getByRole('button', { name: '週日不施工' })).toHaveAttribute('aria-pressed', 'true')
    await calendar.getByRole('button', { name: '週六不施工' }).click()
    await expect(calendar.getByRole('button', { name: '週六不施工' })).toHaveAttribute('aria-pressed', 'true')
    await calendar.getByRole('checkbox', { name: /國定假日不施工/ }).uncheck()
    await calendar.getByLabel('可施工時間（選填）').fill('平日 08:30–17:30')
    await page.getByRole('button', { name: '儲存', exact: true }).click()
    await expect(page.getByRole('heading', { name: caseName, level: 1 })).toBeVisible()
  })

  await test.step('scheduling across Saturday and Sunday warns but still saves', async () => {
    await page.goto(`/cases/${caseId}?tab=schedule`)
    await expect(page.getByRole('heading', { name: '工班排程' })).toBeVisible()
    await openCrewForm(page)
    await page.getByLabel('工種', { exact: true }).fill('拆除')
    await page.getByLabel('師傅', { exact: true }).fill(crewName)
    await page.getByLabel('進場日').fill(friday)
    await page.getByLabel('完成日（選填）').fill(sunday)
    await expect(page.getByText('共 1 個可施工日')).toBeVisible()
    const warning = page.getByRole('status').filter({ hasText: '這段期間有不能施工的日子' })
    await expect(warning).toContainText(`${monthDay(saturday)}（六）`)
    await expect(warning).toContainText(`${monthDay(sunday)}（日）`)
    await expect(warning).toContainText('仍可儲存')
    await page.getByRole('button', { name: '加入排程' }).click()
    await expect(assignment).toBeVisible()
  })

  await test.step('crew link shows the work hours', async () => {
    await assignment.getByRole('button', { name: '傳給師傅' }).click()
    const href = await assignment.getByRole('link', { name: '預覽師傅畫面' }).getAttribute('href')
    expect(href).toMatch(/\/s\/[\w-]+$/)
    await crewPage.goto(new URL(href ?? '', page.url()).pathname)
    const rules = crewPage.getByRole('region', { name: '工地須知' })
    await expect(rules.getByText('可施工時間：')).toBeVisible()
    await expect(rules).toContainText('平日 08:30–17:30')
    await expect(rules).toContainText('這段期間不能施工：')
  })

  await crew.close()
  expect(designerFailures).toEqual([])
  expect(crewFailures).toEqual([])
})

test('crew fills insurance from my-schedule, the designer sees it, an expired date warns and the roster copies', async ({ page, browser }) => {
  const suffix = uniqueSuffix()
  const caseName = `E2E 意外險 ${suffix}`
  const crewName = `阿財${suffix}`
  const crewPhone = `09${String(Date.now()).slice(-8)}`
  const designerFailures = failedApiCalls(page)
  await logIn(page)
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write'])
  const caseId = await seedConfirmedQuote(page, caseName, items, '台北市信義區松仁路 100 號 5 樓')
  await apiCall(page, 'POST', `/cases/${caseId}/schedule`, {
    trade: '拆除',
    crewName,
    crewPhone,
    startsOn: taipeiDaysFromToday(1),
    endsOn: taipeiDaysFromToday(3),
    note: '',
    sundayWork: true,
    agreedPay: null,
    dayRate: null,
  })
  const contact = await apiCall<{ id: number }>(page, 'POST', '/crew-contacts', { name: crewName, trades: ['拆除'], phone: crewPhone, lineId: '', note: '', aliases: [] })
  const { token } = await apiCall<{ token: string }>(page, 'POST', `/crew-contacts/${contact.id}/schedule-link`)
  const insurance = page.getByRole('region', { name: '意外險' })
  const { client: crew, clientPage: crewPage, clientFailures: crewFailures } = await openClient(browser)

  await test.step('designer sees the missing insurance hint on the schedule', async () => {
    await page.goto(`/cases/${caseId}?tab=schedule`)
    const visit = page.getByRole('listitem').filter({ hasText: `拆除・${crewName}` })
    await visit.getByText(/^還要準備 \d+ 件$/).click()
    await expect(visit.getByText('還沒記意外險到期日')).toBeVisible()
  })

  await test.step('crew fills a valid expiry from my-schedule', async () => {
    await crewPage.goto(`/s/${token}`)
    const section = crewPage.getByRole('region', { name: '意外險' })
    await section.getByLabel('意外險到期日').fill('2099-12-31')
    await section.getByLabel('保險公司或保單號碼（選填）').fill('富邦產險')
    await section.getByRole('button', { name: '儲存意外險' }).click()
    await expect(section.getByText('已更新，謝謝')).toBeVisible()
  })

  await test.step('designer sees it on the crew page', async () => {
    await page.goto(`/crews/${contact.id}`)
    await expect(insurance.getByText(/2099\/12\/31 到期/)).toBeVisible()
    await expect(insurance.getByText('富邦產險')).toBeVisible()
    await expect(insurance.getByText(/師傅自己填的/)).toBeVisible()
  })

  await test.step('an expired date shows the schedule warning', async () => {
    await crewPage.reload()
    const section = crewPage.getByRole('region', { name: '意外險' })
    await section.getByLabel('意外險到期日').fill('2020-06-30')
    await section.getByRole('button', { name: '儲存意外險' }).click()
    await expect(section.getByText('已更新，謝謝')).toBeVisible()
    await page.goto(`/cases/${caseId}?tab=schedule`)
    const row = page.getByRole('listitem').filter({ hasText: `拆除・${crewName}` })
    await expect(row.getByText('意外險已於 6/30（二）到期')).toBeVisible()
    await expect(page.getByText('1 位意外險會過期')).toBeVisible()
  })

  await test.step('the roster copy contains the crew', async () => {
    await page.getByRole('button', { name: '複製施工人員名冊' }).click()
    await expect(page.getByRole('button', { name: '已複製名冊' })).toBeVisible()
    const text = await page.evaluate(() => navigator.clipboard.readText())
    expect(text).toContain('施工人員名冊')
    expect(text).toContain('施工期間：')
    expect(text).toContain('製表日期：')
    expect(text).toContain('案場：台北市信義區松仁路 100 號 5 樓')
    expect(text).toContain(`${crewName}（拆除）`)
    expect(text).toContain(`電話：${crewPhone}`)
    expect(text).toContain('意外險到期：2020/6/30')
  })

  await crew.close()
  expect(designerFailures).toEqual([])
  expect(crewFailures).toEqual([])
})
