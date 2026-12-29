import { expect, test } from './fixtures.ts'
import { logInOnScreen, openAddItems, openWholeCase, skipStudioGateIfShown } from './designer.ts'
import { failedApiCalls, signOnPad, uniqueSuffix } from './journey.ts'

const sitePhoto = (name: string) => ({ name, mimeType: 'image/png', buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64') })

test('designer quotes, client confirms, designer bills, client sees amount due', { tag: '@iphone' }, async ({ page, browser }) => {
  const runId = uniqueSuffix()
  const caseName = `E2E 林宅 ${runId}`
  const catalogName = `E2E 插座迴路 ${runId}`
  const designerFailures = failedApiCalls(page)
  await logInOnScreen(page)

  await test.step('add a catalog item', async () => {
    await page.getByRole('link', { name: '素材庫' }).click()
    await page.getByRole('button', { name: '＋ 新增項目' }).click()
    await page.getByLabel('工種').fill('水電')
    await page.getByLabel('單位').fill('處')
    await page.getByLabel('項目名稱').fill(catalogName)
    await page.getByLabel('單價（NT$）').fill('1800')
    await page.getByRole('button', { name: '加入項目庫' }).click()
    await expect(page.getByText(catalogName)).toBeVisible()
  })

  await test.step('create the case', async () => {
    await page.getByRole('button', { name: '快速新增' }).click()
    await page.getByRole('dialog', { name: '快速新增' }).getByRole('link', { name: '新增案件' }).click()
    await page.getByLabel('案件名稱').fill(caseName)
    await page.getByLabel('業主姓名').fill('林小姐')
    await page.getByLabel('業主電話').fill('0912-345-678')
    await page.getByRole('button', { name: '建立案件' }).click()
    await expect(page.getByRole('heading', { name: caseName, level: 1 })).toBeVisible()
  })

  const quoteLink = await test.step('build and send a two-item quote', async () => {
    await page.getByRole('button', { name: '建立報價' }).click()
    await expect(page.getByRole('heading', { name: '第 1 版報價' })).toBeVisible()
    await page.getByRole('button', { name: '從空白開始' }).click()
    await page.getByLabel('項目名稱').fill('客廳造型天花板')
    await page.getByLabel('數量').fill('3')
    await page.getByRole('textbox', { name: '單位', exact: true }).fill('坪')
    await page.getByLabel('單價（元）').fill('6500')
    await page.getByRole('button', { name: '完成這一項' }).click()

    const picker = await openAddItems(page)
    await picker.getByRole('searchbox', { name: '搜尋項目庫' }).fill(catalogName)
    await picker.getByRole('button', { name: new RegExp(catalogName) }).click()
    await picker.getByRole('button', { name: '完成（1）' }).click()
    await expect(page.getByText('總計NT$ 21,300')).toBeVisible()

    await page.getByRole('button', { name: '送給業主確認' }).click()
    await skipStudioGateIfShown(page, page.getByText('還沒設付款分期，業主看不到分幾期'))
    await page.getByRole('button', { name: '先設分期' }).click()
    const milestones = page.getByRole('region', { name: '付款分期' })
    await milestones.getByRole('button', { name: '3 期 30/40/30' }).click()
    await expect(milestones.getByText('第 1 期 簽約')).toBeVisible()
    await expect(milestones.getByText('NT$ 8,520')).toBeVisible()
    await page.getByRole('button', { name: '送給業主確認' }).click()
    await expect(page.getByRole('region', { name: '業主連結' })).toBeVisible()
    await expect(page.getByText('還沒傳給業主')).toBeVisible()
    const href = await page.getByRole('link', { name: '預覽業主畫面' }).getAttribute('href')
    expect(href).toMatch(/\/s\/[\w-]+$/)
    return href ?? ''
  })

  const client = await browser.newContext({ viewport: { width: 390, height: 844 } })
  const clientPage = await client.newPage()
  const clientFailures = failedApiCalls(clientPage)

  await test.step('client confirms the quote with a signature', async () => {
    await clientPage.goto(quoteLink)
    await expect(clientPage.getByRole('heading', { name: caseName })).toBeVisible()
    await expect(clientPage.getByRole('row', { name: /客廳造型天花板 3 坪 × NT\$ 6,500 NT\$ 19,500/ })).toBeVisible()
    await expect(clientPage.getByRole('row', { name: new RegExp(`${catalogName} 1 處 × NT\\$ 1,800`) })).toBeVisible()
    await clientPage.getByLabel('您的姓名').fill('林美華')
    await signOnPad(clientPage)
    await clientPage.getByRole('button', { name: '我確認這份報價' }).click()
    await expect(clientPage.getByText('您已確認')).toBeVisible()
  })

  await test.step('designer sees the confirmation', async () => {
    await page.reload()
    await expect(page.getByText(/林美華 於 .+ 確認/)).toBeVisible()
  })

  const paymentLink = await test.step('request the first payment from the milestones set on the quote page', async () => {
    await page.getByRole('link', { name: '返回' }).click()
    await page.getByRole('tab', { name: '帳務' }).click()
    await page.getByRole('button', { name: '請款：工程款（簽約） NT$ 6,390' }).click()
    const milestone = page.getByRole('listitem').filter({ hasText: '簽約' }).filter({ hasText: /(還沒|已)傳給業主/ })
    await skipStudioGateIfShown(page, milestone)
    const href = await milestone.getByRole('link', { name: '預覽業主畫面' }).getAttribute('href')
    expect(href).toMatch(/\/s\/[\w-]+$/)
    return href ?? ''
  })

  await test.step('client payment link shows the amount due', async () => {
    await clientPage.goto(paymentLink)
    await expect(clientPage.getByText('請款通知')).toBeVisible()
    await expect(clientPage.getByText('待付款', { exact: true }).first()).toBeVisible()
    await expect(clientPage.getByText('NT$ 6,390', { exact: true }).first()).toBeVisible()
  })

  await test.step('designer edits the case', async () => {
    await openWholeCase(page)
    await page.getByRole('link', { name: '編輯' }).click()
    await expect(page.getByRole('heading', { name: '編輯案件' })).toBeVisible()
    await page.getByLabel('地址').fill('台北市大安區和平東路一段 1 號')
    await page.getByLabel('坪數').fill('28.5')
    await page.locator('summary').filter({ hasText: '日期' }).click()
    await page.getByLabel('預計開工').fill('2027-01-04')
    await page.getByLabel('預計完工').fill('2027-03-31')
    const saved = page.waitForResponse((response) => response.request().method() === 'PUT' && /\/api\/cases\/\d+$/.test(response.url()))
    await page.getByRole('button', { name: '儲存', exact: true }).click()
    expect((await saved).status()).toBe(200)
    await expect(page.getByRole('heading', { name: caseName, level: 1 })).toBeVisible()
    await expect(page.getByText('台北市大安區和平東路一段 1 號')).toBeVisible()
  })

  await test.step('designer photographs the site twice from the home page and gets one log', async () => {
    const plus = page.getByRole('button', { name: '快速新增' })
    const sheet = page.getByRole('dialog')
    await page.goto('/')
    await plus.click()
    await expect(sheet).toBeVisible()
    await page.goBack()
    await expect(sheet).toBeHidden()
    await expect(page.getByRole('heading', { name: '案件', level: 1, exact: true })).toBeVisible()

    await plus.click()
    await sheet.getByRole('button', { name: /換案件$/ }).click()
    await sheet.getByRole('list', { name: '選案件' }).getByRole('button', { name: caseName }).click()
    await sheet.getByLabel('拍照記日誌').setInputFiles(sitePhoto('living-room.png'))
    await sheet.getByLabel('今日施工內容').fill('木作進場放樣')
    await sheet.getByRole('button', { name: `存到 ${caseName}` }).click()
    await expect(sheet.getByText(`✓ 已存到 ${caseName}`)).toBeVisible()

    await sheet.getByRole('button', { name: '再記一筆' }).click()
    await sheet.getByLabel('拍照記日誌').setInputFiles(sitePhoto('kitchen.png'))
    await expect(sheet.getByText('會加進今天已有的日誌：「木作進場放樣」')).toBeVisible()
    await sheet.getByRole('button', { name: `存到 ${caseName}` }).click()
    await sheet.getByRole('link', { name: '看這筆' }).click()
    await expect(page.getByRole('heading', { name: caseName, level: 1 })).toBeVisible()
    await expect(page.getByText('木作進場放樣')).toHaveCount(1)
    await expect(page.getByAltText(/施工照片$/)).toHaveCount(2)
    await page.getByRole('link', { name: /^編輯 .* 日誌$/ }).click()
    await page.getByRole('button', { name: '照片 2 往前移' }).click()
    await page.getByLabel('照片 1 的說明').fill('廚房')
    await page.getByRole('button', { name: '儲存日誌' }).click()
    await expect(page.getByText('廚房', { exact: true })).toBeVisible()
  })

  await client.close()
  expect(designerFailures).toEqual([])
  expect(clientFailures).toEqual([])
})
