import { expect, test } from './fixtures.ts'
import { logIn, openCrewForm, openWholeCase } from './designer.ts'
import { apiCall, failedApiCalls, openClient, seedConfirmedQuote, taipeiDaysFromToday, uniqueSuffix } from './journey.ts'

const address = '台北市大安區和平東路二段 99 號 5 樓'
const priceTexts = ['NT$', '3,600', '3600', '2,400', '2400', '8,000', '8000']
const priceNumbers = new Set([3600, 2400, 8000, 10800, 80000, 93200])

function jsonKeysAndNumbers(value: unknown, keys: Set<string>, numbers: Set<number>) {
  if (typeof value === 'number') {
    numbers.add(value)
  } else if (Array.isArray(value)) {
    value.forEach((entry) => jsonKeysAndNumbers(entry, keys, numbers))
  } else if (value && typeof value === 'object') {
    for (const [key, entry] of Object.entries(value)) {
      keys.add(key)
      jsonKeysAndNumbers(entry, keys, numbers)
    }
  }
}

test('crew opens the link without prices, confirms, reports done with one unfinished item and asks for material', { tag: '@iphone' }, async ({ page, browser }) => {
  const caseName = `E2E 張宅水電 ${uniqueSuffix()}`
  const crewName = `阿明${uniqueSuffix()}`
  const designerFailures = failedApiCalls(page)
  await logIn(page)
  const caseId = await seedConfirmedQuote(
    page,
    caseName,
    [
      { trade: '水電', name: '廚房插座迴路', unit: '處', quantity: 3, unitPrice: 3600 },
      { trade: '水電', name: '浴室給水管更新', unit: '式', quantity: 1, unitPrice: 2400 },
      { trade: '木作', name: '客廳造型天花板', unit: '坪', quantity: 10, unitPrice: 8000 },
    ],
    address,
  )
  const assignment = page.getByRole('listitem').filter({ hasText: `水電・${crewName}` })

  const crewLink = await test.step('designer schedules the plumber and generates the crew link', async () => {
    await page.goto(`/cases/${caseId}?tab=schedule`)
    await expect(page.getByRole('heading', { name: '工班排程' })).toBeVisible()
    await openCrewForm(page)
    await page.getByLabel('工種', { exact: true }).fill('水電')
    await page.getByLabel('師傅', { exact: true }).fill(crewName)
    await page.getByLabel('進場日').fill(taipeiDaysFromToday(0))
    await page.getByLabel('備註（會一起傳給師傅）').fill('停車在後巷')
    await page.getByRole('button', { name: '加入排程' }).click()
    await expect(assignment).toBeVisible()
    await assignment.getByRole('button', { name: '傳給師傅' }).click()
    await expect(assignment.getByText('連結已產生，傳給師傅')).toBeVisible()
    const href = await assignment.getByRole('link', { name: '預覽師傅畫面' }).getAttribute('href')
    expect(href).toMatch(/\/s\/[\w-]+$/)
    return new URL(href ?? '', page.url()).pathname
  })

  const { client: crew, clientPage: crewPage, clientFailures: crewFailures } = await openClient(browser)
  const work = crewPage.getByRole('region', { name: '施工項目' })

  await test.step('crew sees the address and only plumbing items, with no prices anywhere', async () => {
    await crewPage.goto(crewLink)
    await expect(crewPage.getByRole('heading', { name: caseName, level: 1 })).toBeVisible()
    await expect(crewPage.getByText(address)).toBeVisible()
    await expect(crewPage.getByRole('link', { name: '用地圖導航到工地' })).toBeVisible()
    await expect(crewPage.getByText('請確認能否進場')).toBeVisible()
    await work.getByText('施工項目').click()
    await expect(work.getByText('廚房插座迴路')).toBeVisible()
    await expect(work.getByText('浴室給水管更新')).toBeVisible()
    await expect(crewPage.getByText('客廳造型天花板')).toHaveCount(0)
    const pageText = await crewPage.locator('body').innerText()
    for (const price of priceTexts) {
      expect(pageText, `crew page shows ${price}`).not.toContain(price)
    }
    const token = crewLink.split('/').pop() ?? ''
    const keys = new Set<string>()
    const numbers = new Set<number>()
    jsonKeysAndNumbers(await (await crewPage.request.get(`/api/share/${token}`)).json(), keys, numbers)
    expect([...keys].filter((key) => /price|amount|total|subtotal|discount/i.test(key))).toEqual([])
    expect([...numbers].filter((number) => priceNumbers.has(number))).toEqual([])
  })

  await test.step('crew confirms the visit', async () => {
    const confirmButton = crewPage.getByRole('button', { name: '可以進場，確認' })
    await crewPage.evaluate(() => window.scrollTo(0, 0))
    await expect(confirmButton).toBeInViewport({ ratio: 1 })
    const dates = crewPage.locator('.crew-hero__dates')
    await expect.poll(() => dates.evaluate((node) => node.getBoundingClientRect().height)).toBeLessThan(60)
    await dates.screenshot({ path: 'test-results/crew-hero-dates.png' })
    await crewPage.getByRole('button', { name: '可以進場，確認' }).click()
    await expect(crewPage.getByText('已確認進場')).toBeVisible()
    await expect(crewPage.getByText(new RegExp(`${crewName} 已於 .+ 確認可以進場`))).toBeVisible()
    await crewPage.setViewportSize({ width: 360, height: 640 })
    await crewPage.evaluate(() => window.scrollTo(0, 0))
    await expect(crewPage.getByRole('button', { name: '做完了，回報完工' })).toBeInViewport({ ratio: 1 })
    await expect(crewPage.locator('.crew-share .button--primary')).toHaveCount(1)
    await crewPage.setViewportSize({ width: 390, height: 844 })
  })

  await test.step('crew asks for material', async () => {
    const requests = crewPage.getByRole('region', { name: '叫料／要準備的東西' })
    await requests.getByText('叫料／要準備的東西').click()
    await requests.getByRole('button', { name: '回報缺料或要準備的東西' }).click()
    const form = crewPage.getByRole('form', { name: '回報缺料或要準備的東西' })
    await form.getByLabel('要什麼（品名、規格）').fill('4 分 PVC 管')
    await form.getByLabel('數量（選填）').fill('20 支')
    await form.getByRole('button', { name: '送給設計師' }).click()
    await expect(requests.getByText('4 分 PVC 管（20 支）')).toBeVisible()
    await expect(requests.getByText('等設計師處理')).toBeVisible()
  })

  await test.step('crew reports done and unchecks the unfinished item', async () => {
    await crewPage.getByRole('button', { name: '做完了，回報完工' }).click()
    const report = crewPage.getByRole('form', { name: '完工回報' })
    await expect(report.getByRole('checkbox', { name: '廚房插座迴路' })).toBeChecked()
    await report.getByRole('checkbox', { name: '浴室給水管更新' }).uncheck()
    await report.getByLabel('說明（選填）').fill('給水管等材料，下週補做')
    await report.getByRole('button', { name: '送出完工回報' }).click()
    await crewPage.getByRole('alertdialog', { name: '確認回報完工' }).getByRole('button', { name: '已經封起來了' }).click()
    await crewPage.getByRole('button', { name: '確定回報' }).click()
    await expect(crewPage.getByText(new RegExp(`${crewName} 已於 .+ 回報完工`))).toBeVisible()
    const unfinished = crewPage.getByRole('region', { name: '完工回報' })
    await expect(unfinished.getByText('完工回報：1 項未完成')).toBeVisible()
    await expect(unfinished.getByText('浴室給水管更新')).toBeVisible()
  })

  await test.step('designer sees the completion report with the unfinished item', async () => {
    await page.reload()
    await expect(assignment.getByText(new RegExp(`${crewName} .+ 回報完工`))).toBeVisible()
    const unfinished = assignment.getByRole('region', { name: '完工回報' })
    await expect(unfinished.getByText('完工回報：1 項未完成')).toBeVisible()
    await expect(unfinished.getByText('浴室給水管更新')).toBeVisible()
    await expect(unfinished.getByText('廚房插座迴路')).toHaveCount(0)
    await expect(assignment.getByText('給水管等材料，下週補做')).toBeVisible()
  })

  await test.step('designer handles the material request with a reply', async () => {
    await openWholeCase(page)
    await page.getByRole('button', { name: /^4 分 PVC 管（20 支）/ }).click()
    const requests = page.getByRole('region', { name: '師傅要的東西' })
    const request = requests.getByRole('listitem').filter({ hasText: '4 分 PVC 管（20 支）' })
    await expect(request.getByText('待處理')).toBeVisible()
    await request.getByRole('button', { name: '已處理', exact: true }).click()
    await request.getByLabel(/回覆師傅/).fill('明天早上 9 點送到工地')
    await request.getByRole('button', { name: '標記已處理' }).click()
    await expect(request.getByText('已標記處理，傳 LINE 告訴師傅')).toBeVisible()
  })

  await test.step('crew sees the reply', async () => {
    await crewPage.reload()
    const requests = crewPage.getByRole('region', { name: '叫料／要準備的東西' })
    await requests.getByText('叫料／要準備的東西').click()
    await expect(requests.getByText('設計師回覆：明天早上 9 點送到工地')).toBeVisible()
    await expect(requests.getByText('設計師已處理')).toBeVisible()
    const pageText = await crewPage.locator('body').innerText()
    expect(pageText).not.toContain('NT$')
  })

  await crew.close()
  expect(designerFailures).toEqual([])
  expect(crewFailures).toEqual([])
})

test('with six things on hold the main button stays on the first screen and the rest is one tap away', async ({ page, browser }) => {
  await logIn(page)
  const { id: caseId } = await apiCall<{ id: number }>(page, 'POST', '/cases', { name: `E2E 很多先不要做 ${uniqueSuffix()}`, clientName: '簡小姐', address })
  const day = taipeiDaysFromToday(0)
  const crew = await apiCall<{ id: number }>(page, 'POST', `/cases/${caseId}/schedule`, { trade: '水電', crewName: '阿明', crewPhone: '', startsOn: day, endsOn: day, note: '' })
  const { token } = await apiCall<{ token: string }>(page, 'POST', `/schedule/${crew.id}/link`)
  for (const place of ['主浴牆內漏水', '廚房插座位置', '客廳燈具迴路', '陽台排水孔', '次臥冷氣排水', '玄關開關高度']) {
    await apiCall(page, 'POST', `/share/${token}/crew-issues`, { name: '阿明', description: `${place}跟圖面不一樣`, waiting: true, photoIds: [] })
  }
  const { client, clientPage: crewPage, clientFailures } = await openClient(browser)
  await crewPage.goto(`/s/${token}`)
  const holds = crewPage.getByRole('region', { name: '先不要做', exact: true })
  const screens = [{ width: 390, height: 844 }, { width: 360, height: 640 }]
  const expectOnFirstScreen = async (name: string) => {
    for (const size of screens) {
      await crewPage.setViewportSize(size)
      await crewPage.evaluate(() => window.scrollTo(0, 0))
      await expect(holds.getByRole('heading', { name: '先不要做（6 項）' })).toBeInViewport({ ratio: 1 })
      await expect(crewPage.getByRole('button', { name })).toBeInViewport({ ratio: 1 })
    }
  }
  await expectOnFirstScreen('可以進場，確認')
  await crewPage.getByRole('button', { name: '可以進場，確認' }).click()
  await expect(crewPage.getByText('已確認進場')).toBeVisible()
  await expectOnFirstScreen('做完了，回報完工')
  await expect(holds.getByRole('listitem')).toHaveCount(2)
  await holds.getByRole('button', { name: '還有 4 項先不要做，按這裡看' }).click()
  await expect(holds.getByRole('listitem')).toHaveCount(6)
  expect(clientFailures).toEqual([])
  await client.close()
})
