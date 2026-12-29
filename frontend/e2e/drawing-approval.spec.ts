import { expect, test } from './fixtures.ts'
import { logIn, openDrawing } from './designer.ts'
import { failedApiCalls, openClient, seedConfirmedQuote, sendToLine, signOnPad, uniqueSuffix } from './journey.ts'

const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64')

test('client signs a drawing version, then the old link is superseded when the designer uploads v2', async ({ page, browser }) => {
  const suffix = uniqueSuffix()
  const caseName = `E2E 周宅圖面 ${suffix}`
  const drawingTitle = `水電配置圖${suffix}`
  const designerFailures = failedApiCalls(page)
  await logIn(page)
  const caseId = await seedConfirmedQuote(page, caseName, [{ trade: '水電', name: '全室配管', unit: '式', quantity: 1, unitPrice: 50000 }])

  const oldLink = await test.step('designer uploads v1 and asks the client to confirm it', async () => {
    await page.goto(`/cases/${caseId}?tab=documents`)
    await page.getByRole('button', { name: '上傳圖面或合約' }).click()
    await page.locator('input[type="file"]').setInputFiles({ name: `${drawingTitle}.png`, mimeType: 'image/png', buffer: png })
    await page.getByRole('button', { name: '上傳', exact: true }).click()
    await openDrawing(page, drawingTitle)
    await expect(page.getByText('尚未請業主確認')).toBeVisible()
    await page.getByRole('button', { name: '請業主確認這一版' }).click()
    await expect(page.getByText('還沒傳給業主')).toBeVisible()
    const preview = await page.getByRole('link', { name: '預覽業主畫面' }).getAttribute('href')
    await sendToLine(page.getByRole('link', { name: 'LINE 傳確認連結' }))
    await expect(page.getByText('等業主簽名')).toBeVisible()
    return preview ?? ''
  })

  expect(oldLink).toMatch(/\/s\/[\w-]+$/)
  const oldPath = new URL(oldLink, page.url()).pathname

  const { client, clientPage, clientFailures } = await openClient(browser)

  await test.step('client asks about the drawing in the page, the designer answers there, and the link shows it', async () => {
    await clientPage.goto(oldPath)
    await clientPage.getByRole('button', { name: '有疑問或要改，先問設計師' }).click()
    const form = clientPage.getByRole('form', { name: '簽名前想問的' })
    await form.getByLabel('想問什麼').fill('背牆可以多留插座嗎？')
    await form.getByLabel('您的姓名').fill('周先生')
    await form.getByRole('button', { name: '送給設計師' }).click()
    await expect(clientPage.getByText('設計師已收到，回覆會寫在這裡。')).toBeVisible()
    await page.goto(`/cases/${caseId}?tab=design`)
    await page.getByRole('button', { name: /^圖面.*業主有 1 則提問/ }).click()
    await expect(page.getByText(`圖面的問題：${drawingTitle}`)).toBeVisible()
    await page.getByRole('button', { name: '回覆業主' }).click()
    await page.getByLabel('回覆業主（會顯示在圖面連結）').fill('可以，照這版簽就好')
    await page.getByRole('button', { name: '送出回覆' }).click()
    await expect(page.getByText('已回覆：可以，照這版簽就好')).toBeVisible()
  })

  await test.step('client opens the link, types a name and signs', async () => {
    await clientPage.goto(oldPath)
    await expect(clientPage.getByRole('heading', { name: drawingTitle })).toBeVisible()
    await expect(clientPage.getByText('第 1 版').first()).toBeVisible()
    await expect(clientPage.getByText('設計師回覆：可以，照這版簽就好')).toBeVisible()
    await clientPage.getByLabel('您的姓名').fill('周先生')
    await clientPage.getByRole('button', { name: /放大看$/ }).click()
    await expect(clientPage.getByRole('dialog', { name: '看大圖' })).toBeVisible()
    await clientPage.goBack()
    await expect(clientPage.getByRole('dialog', { name: '看大圖' })).toHaveCount(0)
    await signOnPad(clientPage)
    await clientPage.getByRole('button', { name: '我確認這一版圖面' }).click()
    await expect(clientPage.getByText(/周先生 已於 .+確認這一版/)).toBeVisible()
  })

  await test.step('designer sees v1 confirmed', async () => {
    await page.goto(`/cases/${caseId}?tab=documents`)
    await expect(page.getByRole('link', { name: new RegExp(`^${drawingTitle} 第 1 版.*定案$`) })).toBeVisible()
    await openDrawing(page, drawingTitle)
    await expect(page.getByText(/業主已確認 v1/)).toBeVisible()
  })

  await test.step('designer uploads v2 and it is not yet requested', async () => {
    await page.getByRole('button', { name: '上傳新版本', exact: true }).click()
    await page.locator('input[type="file"]').setInputFiles({ name: 'v2.png', mimeType: 'image/png', buffer: png })
    await page.getByLabel('這版改了什麼').fill('插座移到右側')
    await page.getByRole('button', { name: '上傳', exact: true }).click()
    await expect(page.getByRole('button', { name: '第 2 版', exact: true })).toHaveAttribute('aria-pressed', 'true')
    await expect(page.getByText(/尚未請業主確認/)).toBeVisible()
    await expect(page.getByText(/業主已確認 v1/)).toBeVisible()
    await expect(page.getByRole('button', { name: '請業主確認這一版' })).toBeVisible()
  })

  await test.step('old link says it is superseded and offers no signing', async () => {
    await clientPage.goto(oldPath)
    await expect(clientPage.getByText(/這是舊版/)).toBeVisible()
    await expect(clientPage.getByText(/第 2 版/).first()).toBeVisible()
    await expect(clientPage.getByRole('button', { name: '我確認這一版圖面' })).toHaveCount(0)
    await expect(clientPage.getByText(/周先生 已於 .+確認這一版/)).toBeVisible()
  })

  await client.close()
  expect(designerFailures).toEqual([])
  expect(clientFailures).toEqual([])
})
