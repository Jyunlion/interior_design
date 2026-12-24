import { expect, test } from './fixtures.ts'
import { logIn, openHomeFold, skipStudioGateIfShown } from './designer.ts'
import { apiCall, designAgreementInput, failedApiCalls, openClient, openFold, signOnPad, taipeiDaysFromToday, uniqueSuffix } from './journey.ts'

const installments = [
  { name: '設計簽約', percent: 30 },
  { name: '平面圖定案', percent: 40 },
  { name: '施工圖交付', percent: 30 },
]

test('client signs the design agreement, installments become design fees once, and a new version replaces them', async ({ page, browser }) => {
  const caseName = `E2E 何宅委託 ${uniqueSuffix()}`
  const designerFailures = failedApiCalls(page)
  await logIn(page)
  const { id: caseId } = await apiCall<{ id: number }>(page, 'POST', '/cases', { name: caseName, clientName: '何小姐', clientPhone: '', address: '', startOn: '', areaPing: 28.5 })
  await apiCall(page, 'POST', `/cases/${caseId}/design-fees`, { name: '丈量費', amount: 3000 })
  const { token: progressToken } = await apiCall<{ token: string }>(page, 'POST', `/cases/${caseId}/progress-link`)

  await test.step('designer fills in the fee and sends the link', async () => {
    await page.goto(`/cases/${caseId}`)
    await page.getByRole('button', { name: '設計委託' }).click()
    await page.getByRole('button', { name: '新增設計委託單' }).click()
    await expect(page.getByRole('heading', { name: '設計委託單（第 1 版）' })).toBeVisible()
    const agreementId = new URL(page.url()).pathname.split('/').at(-1)
    await apiCall(page, 'PUT', `/design-agreements/${agreementId}`, { ...designAgreementInput, unitPrice: 0, installments })
    await page.reload()
    await expect(page.getByText(/帳務已有手動加的：丈量費 NT\$ 3,000/)).toBeVisible()
    await page.getByLabel('每坪單價').fill('3500')
    await page.getByLabel('加 5% 營業稅').uncheck()
    await expect(page.getByRole('listitem').filter({ hasText: 'NT$ 39,900' })).toHaveCount(1)
    await page.getByRole('button', { name: '設為 30 天' }).click()
    await expect(page.getByLabel('有效至（可不填）')).toHaveValue(taipeiDaysFromToday(30))
    await page.getByRole('button', { name: '傳給業主' }).click()
    await skipStudioGateIfShown(page, page.getByRole('region', { name: '業主連結' }))
  })

  const href = (await page.getByRole('link', { name: '預覽業主畫面' }).getAttribute('href')) ?? ''
  const oldPath = new URL(href, page.url()).pathname
  const { client, clientPage, clientFailures } = await openClient(browser)

  await test.step('unsigned agreement waits on the case page and the progress link', async () => {
    await page.goto(`/cases/${caseId}`)
    await page.getByRole('button', { name: /^等業主簽設計委託單/ }).click()
    await expect(page.getByRole('region', { name: /等業主處理/ }).getByRole('link', { name: /簽設計委託單/ })).toBeVisible()
    await clientPage.goto(`/s/${progressToken}`)
    await clientPage.getByRole('link', { name: /簽設計委託單/ }).click()
    await expect(clientPage).toHaveURL(new RegExp(`${oldPath}$`))
  })

  await test.step('client reads it and signs by hand', async () => {
    await expect(clientPage.getByText('NT$ 99,750').first()).toBeVisible()
    await expect(clientPage.getByText(`委託單有效至 ${taipeiDaysFromToday(30).replaceAll('-', '/')}`)).toBeVisible()
    await expect(clientPage.getByText('丈量費')).toHaveCount(0)
    await clientPage.getByLabel('您的姓名').fill('何小姐')
    await signOnPad(clientPage)
    await clientPage.getByRole('button', { name: '我同意並委託設計' }).click()
    await expect(clientPage.getByText(/何小姐 已於 .+ 簽名/)).toBeInViewport()
    await clientPage.reload()
    await expect(clientPage.getByRole('img', { name: '何小姐 的簽名' })).toBeVisible()
    await expect(clientPage.getByRole('button', { name: '我同意並委託設計' })).toHaveCount(0)
    await clientPage.goto(`/s/${progressToken}`)
    await openFold(clientPage, '設計、報價與變更紀錄')
    await expect(clientPage.getByRole('link', { name: /設計委託單（第 1 版）/ })).toBeVisible()
  })

  const fees = async () => {
    const response = await page.request.get(`/api/cases/${caseId}/payments`)
    const { designFees } = (await response.json()) as { designFees: { id: number; name: string; amount: number }[] }
    return designFees
  }

  await test.step('installments join the manual fee and can be billed', async () => {
    expect((await fees()).map((fee) => [fee.name, fee.amount])).toEqual([['丈量費', 3000], ['設計簽約', 29925], ['平面圖定案', 39900], ['施工圖交付', 29925]])
    await openHomeFold(page, '業主與師傅最近的回覆')
    await expect(page.getByRole('link').filter({ hasText: caseName }).filter({ hasText: '設計委託單第 1 版' })).toBeVisible()
    await page.goto(`/cases/${caseId}?tab=design-agreement`)
    await page.getByRole('link', { name: /第 1 版/ }).click()
    await page.getByRole('link', { name: '去帳務請款' }).click()
    await expect(page.getByRole('button', { name: /^設計費（設計簽約）/, expanded: true })).toBeVisible()
    await expect(page.getByRole('button', { name: /^更多：設計費（設計簽約）/ })).toHaveCount(0)
    const first = (await fees()).find((fee) => fee.name === '設計簽約')
    await apiCall(page, 'POST', `/payments/${first?.id}/request`)
  })

  await test.step('an extra revision is billed at the agreed price in one tap and can be taken back', async () => {
    await page.goto(`/cases/${caseId}?tab=payments`)
    await page.getByRole('button', { name: '＋ 加收一次修改 NT$ 3,000' }).click()
    await expect(page.getByText('已加「超過次數的修改費（第 1 次）」')).toBeVisible()
    const extra = page.getByRole('button', { name: /^設計費（超過次數的修改費/ })
    await extra.click()
    await page.getByRole('button', { name: /^更多：設計費（超過次數的修改費/ }).click()
    await page.getByRole('menuitem', { name: '刪除' }).click()
    await page.getByRole('button', { name: /^確定刪除/ }).click()
    await expect(extra).toHaveCount(0)
    await expect.poll(fees).toHaveLength(4)
  })

  await test.step('site search finds the agreement', async () => {
    await page.goto(`/search?q=${encodeURIComponent(`${caseName} 委託單`)}`)
    await page.getByRole('region', { name: '設計委託單' }).getByRole('link', { name: /第 1 版/ }).click()
    await expect(page.getByRole('heading', { name: '設計委託單（第 1 版）' })).toBeVisible()
  })

  await test.step('a signed new version deducts what was billed', async () => {
    await page.goto(`/cases/${caseId}?tab=design-agreement`)
    await page.getByRole('link', { name: /第 1 版/ }).click()
    await page.getByRole('button', { name: '改成第 2 版' }).click()
    await expect(page.getByText(/前一版已請款 NT\$ 29,925/)).toBeVisible()
    await page.getByRole('button', { name: '總價' }).click()
    await page.getByLabel('設計費總價').fill('120000')
    await page.getByRole('button', { name: '傳給業主' }).click()
    await expect(page.getByRole('region', { name: '業主連結' })).toBeVisible()
    await clientPage.goto(oldPath)
    await expect(clientPage.getByText(/簽名前仍以這一版為準/)).toBeVisible()
    await clientPage.getByRole('link', { name: '看第 2 版' }).click()
    await clientPage.getByLabel('您的姓名').fill('何小姐')
    await signOnPad(clientPage)
    await clientPage.getByRole('button', { name: '我同意並委託設計' }).click()
    await expect(clientPage.getByText(/何小姐 已於 .+ 簽名/)).toBeVisible()
    await clientPage.goto(oldPath)
    await expect(clientPage.getByText('這是舊版，設計委託已改用第 2 版。')).toBeVisible()
    const after = await fees()
    expect(after.map((fee) => [fee.name, fee.amount])).toEqual([['丈量費', 3000], ['設計簽約', 29925], ['設計簽約（差額）', 6075], ['平面圖定案', 48000], ['施工圖交付', 36000]])
    expect(after.slice(1).reduce((sum, fee) => sum + fee.amount, 0)).toBe(120000)
  })

  await client.close()
  expect(designerFailures).toEqual([])
  expect(clientFailures).toEqual([])
})
