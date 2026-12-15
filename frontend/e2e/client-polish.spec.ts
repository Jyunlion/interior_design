import { expect, test } from './fixtures.ts'
import { logIn } from './designer.ts'
import { failedApiCalls, openClient, seedSentQuote, signOnPad, taipeiDaysFromToday, uniqueSuffix } from './journey.ts'

test('intake accepts 28坪 and 120萬 as typed and the designer gets them as numbers', async ({ page, browser }) => {
  const suffix = uniqueSuffix()
  const label = `黃先生${suffix}`
  const designerFailures = failedApiCalls(page)
  await logIn(page)

  const intakeLink = await test.step('designer creates an intake link', async () => {
    await page.goto('/intakes')
    const form = page.getByRole('form', { name: '產生需求調查連結' })
    await form.getByLabel('稱呼（選填，會出現在對方畫面）').fill(label)
    await form.getByRole('button', { name: '產生需求調查連結' }).click()
    const item = page.getByRole('listitem').filter({ hasText: label })
    const href = await item.getByRole('link', { name: '預覽對方畫面' }).getAttribute('href')
    expect(href).toMatch(/\/s\/[\w-]+$/)
    return new URL(href ?? '', page.url()).pathname
  })

  const { client: prospect, clientPage: prospectPage, clientFailures: prospectFailures } = await openClient(browser)

  await test.step('prospect types units the way people talk', async () => {
    await prospectPage.goto(intakeLink)
    await expect(prospectPage.getByRole('heading', { name: `${label}您好`, level: 1 })).toBeVisible()
    await prospectPage.getByLabel('怎麼稱呼您').fill(label)
    await prospectPage.getByLabel('室內坪數').fill('28坪')
    await prospectPage.getByLabel('裝修預算（萬元）').fill('120萬')
    await expect(prospectPage.getByText('約 NT$ 1,200,000', { exact: true })).toBeVisible()
    await prospectPage.getByRole('button', { name: '送給設計師' }).click()
    await expect(prospectPage.getByText(/已送給設計師/)).toBeVisible()
    const answers = prospectPage.getByRole('region', { name: '您填寫的需求' })
    await expect(answers).toContainText('28 坪')
    await expect(answers).toContainText('NT$ 1,200,000（120 萬）')
  })

  await test.step('designer gets the area and budget prefilled on the new case', async () => {
    await page.goto('/intakes')
    const item = page.getByRole('listitem').filter({ hasText: label })
    await item.getByRole('link', { name: '建立案件' }).click()
    await expect(page.getByRole('textbox', { name: '坪數', exact: true })).toHaveValue('28')
    await expect(page.getByRole('textbox', { name: '備註', exact: true })).toHaveValue(/預算：約 NT\$ 1,200,000（120 萬）/)
  })

  await prospect.close()
  expect(designerFailures).toEqual([])
  expect(prospectFailures).toEqual([])
})

test('after confirming the quote the client sees 接下來 with the start date and first payment', async ({ page, browser }) => {
  const caseName = `E2E 吳宅接下來 ${uniqueSuffix()}`
  const startOn = taipeiDaysFromToday(14)
  const [year, month, day] = startOn.split('-').map(Number)
  const designerFailures = failedApiCalls(page)
  await logIn(page)
  const { caseId, shareToken } = await seedSentQuote(page, caseName, [{ trade: '油漆', name: '全室批土油漆', unit: '坪', quantity: 20, unitPrice: 3000 }], { startOn })

  await test.step('designer sets the split', async () => {
    await page.goto(`/cases/${caseId}?tab=payments`)
    await page.getByRole('button', { name: '3 期 30/40/30' }).click()
    await page.getByRole('button', { name: '儲存節點' }).click()
    await expect(page.getByRole('listitem').filter({ hasText: '簽約' }).filter({ hasText: 'NT$ 18,000' })).toBeVisible()
  })

  const { client, clientPage, clientFailures } = await openClient(browser)

  await test.step('client confirms and sees the next steps', async () => {
    await clientPage.goto(`/s/${shareToken}`)
    await expect(clientPage.getByRole('region', { name: '接下來' })).toHaveCount(0)
    await clientPage.getByLabel('您的姓名').fill('吳淑芬')
    await signOnPad(clientPage)
    await clientPage.getByRole('button', { name: '我確認這份報價' }).click()
    const next = clientPage.getByRole('region', { name: '接下來' })
    await expect(next).toBeVisible()
    await expect(next).toContainText(`預計 ${year}/${month}/${day} 開工`)
    await expect(next).toContainText('簽約 NT$ 18,000')
    await expect(next).toContainText('設計師都會用 LINE 傳連結給您')
  })

  await test.step('the next steps stay after reload', async () => {
    await clientPage.reload()
    await expect(clientPage.getByRole('region', { name: '接下來' })).toContainText(`預計 ${year}/${month}/${day} 開工`)
  })

  await client.close()
  expect(designerFailures).toEqual([])
  expect(clientFailures).toEqual([])
})
