import { expect, test, type Page, type Response } from '@playwright/test'
import { logIn, skipStudioGateIfShown } from './designer.ts'

const runId = Date.now().toString(36)
const caseName = `E2E 林宅 ${runId}`
const catalogName = `E2E 插座迴路 ${runId}`

function failedApiCalls(page: Page): string[] {
  const failures: string[] = []
  page.on('response', (response: Response) => {
    if (response.url().includes('/api/') && response.status() >= 400) {
      failures.push(`${response.status()} ${response.request().method()} ${response.url()}`)
    }
  })
  return failures
}

async function signOnPad(page: Page) {
  const pad = page.getByRole('img', { name: '簽名區' })
  await pad.scrollIntoViewIfNeeded()
  const box = await pad.boundingBox()
  if (!box) {
    throw new Error('signature pad is not visible')
  }
  await page.mouse.move(box.x + 20, box.y + box.height / 2)
  await page.mouse.down()
  await page.mouse.move(box.x + box.width / 2, box.y + 15, { steps: 8 })
  await page.mouse.move(box.x + box.width - 20, box.y + box.height - 15, { steps: 8 })
  await page.mouse.up()
}

test('designer quotes, client confirms, designer bills, client sees amount due', async ({ page, browser }) => {
  const designerFailures = failedApiCalls(page)
  await logIn(page)

  await test.step('add a catalog item', async () => {
    await page.getByRole('link', { name: '項目庫' }).click()
    await page.getByRole('button', { name: '＋ 新增項目' }).click()
    await page.getByLabel('工種').fill('水電')
    await page.getByLabel('單位').fill('處')
    await page.getByLabel('項目名稱').fill(catalogName)
    await page.getByLabel('單價（NT$）').fill('1800')
    await page.getByRole('button', { name: '加入項目庫' }).click()
    await expect(page.getByText(catalogName)).toBeVisible()
  })

  await test.step('create the case', async () => {
    await page.getByRole('link', { name: '新增案件' }).click()
    await page.getByLabel('案件名稱').fill(caseName)
    await page.getByLabel('業主姓名').fill('林小姐')
    await page.getByLabel('業主電話').fill('0912-345-678')
    await page.getByRole('button', { name: '建立案件' }).click()
    await expect(page.getByRole('heading', { name: caseName, level: 1 })).toBeVisible()
  })

  const quoteLink = await test.step('build and send a two-item quote', async () => {
    await page.getByRole('button', { name: '建立報價' }).click()
    await expect(page.getByRole('heading', { name: '第 1 版報價' })).toBeVisible()
    await page.getByLabel('項目名稱').fill('客廳造型天花板')
    await page.getByLabel('數量').fill('3')
    await page.getByRole('textbox', { name: '單位', exact: true }).fill('坪')
    await page.getByLabel('單價（元）').fill('6500')
    await page.getByRole('button', { name: '完成這一項' }).click()

    await page.getByRole('button', { name: '從項目庫加入' }).click()
    const picker = page.getByRole('dialog', { name: '從項目庫加入' })
    await picker.getByRole('searchbox', { name: '搜尋項目庫' }).fill(catalogName)
    await picker.getByRole('button', { name: new RegExp(catalogName) }).click()
    await picker.getByRole('button', { name: '完成（1）' }).click()
    await expect(page.getByText('總計NT$ 21,300')).toBeVisible()

    await page.getByRole('button', { name: '送給業主確認' }).click()
    await skipStudioGateIfShown(page, page.getByRole('region', { name: '業主連結' }))
    await expect(page.getByText('等待業主確認')).toBeVisible()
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
    await expect(clientPage.getByText('業主已確認')).toBeVisible()
  })

  await test.step('designer sees the confirmation', async () => {
    await page.reload()
    await expect(page.getByText(/林美華 於 .+ 確認/)).toBeVisible()
  })

  const paymentLink = await test.step('set milestones and request the first payment', async () => {
    await page.getByRole('link', { name: '返回' }).click()
    await page.getByRole('tab', { name: '帳務' }).click()
    await page.getByRole('button', { name: '3 期 30/40/30' }).click()
    await page.getByRole('button', { name: '儲存節點' }).click()
    await page.getByRole('button', { name: '請款：簽約 NT$ 6,390' }).click()
    const milestone = page.getByRole('listitem').filter({ hasText: '簽約' }).filter({ hasText: '已請款' })
    await skipStudioGateIfShown(page, milestone)
    const href = await milestone.getByRole('link', { name: '預覽業主畫面' }).getAttribute('href')
    expect(href).toMatch(/\/s\/[\w-]+$/)
    return href ?? ''
  })

  await test.step('client payment link shows the amount due', async () => {
    await clientPage.goto(paymentLink)
    await expect(clientPage.getByText('請款通知')).toBeVisible()
    await expect(clientPage.getByText('待付款')).toBeVisible()
    await expect(clientPage.getByText('NT$ 6,390')).toBeVisible()
  })

  await test.step('designer edits the case', async () => {
    await page.getByRole('link', { name: '編輯' }).click()
    await expect(page.getByRole('heading', { name: '編輯案件' })).toBeVisible()
    await page.getByLabel('地址').fill('台北市大安區和平東路一段 1 號')
    await page.getByLabel('坪數').fill('28.5')
    await page.getByLabel('預計開工').fill('2027-01-04')
    await page.getByLabel('預計完工').fill('2027-03-31')
    await page.getByRole('button', { name: '儲存', exact: true }).click()
    await expect(page.getByRole('heading', { name: caseName, level: 1 })).toBeVisible()
    await expect(page.getByText('台北市大安區和平東路一段 1 號')).toBeVisible()
  })

  await client.close()
  expect(designerFailures).toEqual([])
  expect(clientFailures).toEqual([])
})
