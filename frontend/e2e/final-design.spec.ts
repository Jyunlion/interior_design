import type { Page } from '@playwright/test'

import { accessibilityChecker } from './accessibility.ts'
import { expect, test } from './fixtures.ts'
import { logIn } from './designer.ts'
import { answerSelections, apiCall, drawnSignature, expectLinkText, failedApiCalls, openClient, seedConfirmedQuote, sendToLine, taipeiDaysFromToday, uniqueSuffix } from './journey.ts'
import { brokenNumbers, collidingText } from './unbroken.ts'

async function uploadDrawing(page: Page, caseId: number, title: string): Promise<number> {
  const response = await page.request.post(`/api/cases/${caseId}/documents`, {
    multipart: { title, category: 'drawing', clientVisible: 'true', trades: '水電', file: { name: 'plan.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4') } },
  })
  expect(response.ok(), await response.text()).toBe(true)
  return ((await response.json()) as { id: number }).id
}

async function expectFits(page: Page, name: string) {
  expect.soft(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), name).toBeLessThanOrEqual(0)
  expect.soft(await brokenNumbers(page), name).toEqual([])
  expect.soft(await collidingText(page), name).toEqual([])
}

test('the final design overview empties as the client confirms, and the client keeps what was agreed by room', async ({ page, browser }) => {
  test.slow()
  const failures = failedApiCalls(page)
  await page.setViewportSize({ width: 360, height: 640 })
  await logIn(page)
  const caseId = await seedConfirmedQuote(page, `E2E 定案宅 ${uniqueSuffix()}`, [{ trade: '水電', name: '全室配管', unit: '式', quantity: 1, unitPrice: 50000 }])
  await apiCall(page, 'POST', `/cases/${caseId}/schedule`, { trade: '水電', crewName: '阿明', startsOn: taipeiDaysFromToday(3), endsOn: taipeiDaysFromToday(5) })
  await apiCall(page, 'POST', `/cases/${caseId}/schedule`, { trade: '泥作', crewName: '阿土', startsOn: taipeiDaysFromToday(9), endsOn: taipeiDaysFromToday(12) })
  await apiCall(page, 'POST', `/cases/${caseId}/outlets`, { outlets: [{ space: '主浴', kind: '單插', quantity: 1, heightCm: 110, purpose: '免治馬桶與電動牙刷充電', note: '' }] })
  await apiCall(page, 'POST', `/cases/${caseId}/cabinets`, { cabinets: [{ space: '主浴', name: '浴櫃', kind: '系統櫃', form: '矮櫃', widthCm: 80, depthCm: 50, heightCm: 60, toCeiling: false, door: '霧面白', board: '發泡板', hardware: '', interior: '', note: '' }] })
  const tiles: number[] = []
  for (const spec of ['灰色 60×60', '米白 30×60']) {
    const { id } = await apiCall<{ id: number }>(page, 'POST', `/cases/${caseId}/selections`, { location: '主浴', item: '壁磚', spec, note: '', trade: '泥作', photoIds: [], priceDelta: 0 })
    tiles.push(id)
  }
  const drawingId = await uploadDrawing(page, caseId, '水電圖')
  await uploadDrawing(page, caseId, '平面圖')
  const { token: approvalToken } = await apiCall<{ token: string }>(page, 'POST', `/documents/${drawingId}/approval`)
  const { token: selectionsToken } = await apiCall<{ token: string }>(page, 'POST', `/cases/${caseId}/selections-link`)
  const { token: progressToken } = await apiCall<{ token: string }>(page, 'POST', `/cases/${caseId}/progress-link`)
  const designer = page.getByRole('region', { name: /^換你 \d+ 件$/ })
  const client = page.getByRole('region', { name: /^等業主 \d+ 件$/ })
  const electrician = designer.getByRole('region', { name: /^水電 .*進場$/ })
  const headline = (text: string) => page.getByRole('heading', { name: text, level: 2 })

  await test.step('one row on the case page opens what is still open, by the crew that needs it first', async () => {
    await page.goto(`/cases/${caseId}?tab=design`)
    await expect(page.getByRole('link', { name: /^開關插座表.*還沒傳給業主/ })).toBeVisible()
    await page.getByRole('link', { name: /^定案總覽.*還有 4 件沒定/ }).click()
    await expect(headline('還有 4 件沒定')).toBeVisible()
    await expect(page.getByRole('region', { name: /進場$|進場日還沒排/ })).toHaveCount(3)
    await expect(page.getByRole('region', { name: /進場$/ }).first()).toContainText('開關插座表')
    await expect(electrician).toContainText('還沒傳給業主確認')
    await expect(page.getByRole('region', { name: '沒請業主簽名的圖面' })).toContainText('平面圖')
    await expectFits(page, 'overview at 360')
    await accessibilityChecker(page).check('定案總覽')
  })

  await test.step('the list opens from its row and comes back here', async () => {
    await electrician.getByRole('link', { name: /開關插座表/ }).click()
    await expect(page.getByRole('heading', { name: '開關插座表', level: 1 })).toBeVisible()
    await page.getByRole('link', { name: '返回' }).click()
    await expect(headline('還有 4 件沒定')).toBeVisible()
  })

  await test.step('the outlet list is sent to LINE from the overview', async () => {
    await electrician.getByRole('button', { name: /^LINE 傳給業主：開關插座表/ }).click()
    await sendToLine(electrician.getByRole('link', { name: '傳到 LINE' }))
    await expect(client).toContainText('開關插座表')
    await expect(client).toContainText('今天傳的')
    await expect(client.getByRole('link', { name: 'LINE 提醒業主：開關插座表' })).toBeVisible()
    await expect(page.getByRole('button', { name: /^LINE 一次提醒/ })).toHaveCount(0)
  })

  await test.step('what the client confirms moves to settled', async () => {
    const signature = await drawnSignature(page)
    const outlets = await apiCall<{ shareToken: string }>(page, 'POST', `/cases/${caseId}/outlets/share`)
    const shared = (await (await page.request.get(`/api/share/${outlets.shareToken}`)).json()) as { outlets: { seen: string } }
    await apiCall(page, 'POST', `/share/${outlets.shareToken}/outlets-confirm`, { name: '林美華', seen: shared.outlets.seen, notes: [], added: [] })
    await apiCall(page, 'POST', `/share/${approvalToken}/confirm`, { name: '林美華', signature })
    await answerSelections(page, selectionsToken, '林美華', [tiles[1]])
    await page.reload()
    await expect(headline('還有 1 件沒定')).toBeVisible()
    await expect(page.getByRole('region', { name: '已定案' })).toContainText(/開關插座表 第 1 版\s*林美華 確認\s*\d+\/\d+/)
  })

  await test.step('the designer sends the client page', async () => {
    await page.getByRole('button', { name: '把定案內容傳給業主' }).click()
    await expectLinkText(page.getByRole('link', { name: '傳到 LINE' }), `/s/${progressToken}/final`)
    await expect(page.getByRole('link', { name: '預覽業主畫面' })).toHaveAttribute('href', new RegExp(`/s/${progressToken}/final$`))
  })

  const { client: clientContext, clientPage, clientFailures } = await openClient(browser)
  await test.step('the client reads the room, keeps large text and prints it', async () => {
    await clientPage.setViewportSize({ width: 360, height: 640 })
    await clientPage.goto(`/s/${progressToken}`)
    await clientPage.getByRole('link', { name: /^定案內容/ }).click()
    await expect(clientPage.getByRole('region', { name: '已經定案的' })).not.toContainText('還沒')
    const bathroom = clientPage.getByRole('region', { name: '主浴' })
    await expect(bathroom).toContainText('壁磚')
    await expect(bathroom).toContainText('免治馬桶與電動牙刷充電')
    await expect(clientPage.getByText('浴櫃')).toHaveCount(0)
    await expect(clientPage.getByText(/平面圖|NT\$|水電 |泥作/)).toHaveCount(0)
    await expectFits(clientPage, 'client page at 360')
    await accessibilityChecker(clientPage).check('定案內容')
    await clientPage.getByRole('button', { name: '字放大' }).click()
    await expectFits(clientPage, 'client page with large text at 360')
    await clientPage.emulateMedia({ media: 'print' })
    await expect(clientPage.getByRole('button', { name: '列印或存成 PDF' })).toBeHidden()
    await expect(clientPage.getByText(/^列印日期/)).toBeVisible()
    await expect(bathroom).toBeVisible()
  })

  await clientContext.close()
  expect(failures).toEqual([])
  expect(clientFailures).toEqual([])
})
