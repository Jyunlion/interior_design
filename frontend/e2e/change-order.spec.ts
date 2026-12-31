import type { Page } from '@playwright/test'
import { expect, test } from './fixtures.ts'
import { addBlankItem, logIn, openWholeCase, skipStudioGateIfShown } from './designer.ts'
import { failedApiCalls, openClient, seedConfirmedQuote, signOnPad, uniqueSuffix } from './journey.ts'

async function fillOpenItem(page: Page, name: string, unitPrice: string) {
  await page.getByLabel('項目名稱').fill(name)
  await page.getByLabel('單價（元）').fill(unitPrice)
}

test('designer sends an add-and-deduct change order, client signs, contract total follows', async ({ page, browser }) => {
  const caseName = `E2E 陳宅變更 ${uniqueSuffix()}`
  const designerFailures = failedApiCalls(page)
  await logIn(page)
  const caseId = await seedConfirmedQuote(page, caseName, [{ trade: '木作', name: '客廳造型天花板', unit: '坪', quantity: 10, unitPrice: 8000 }])

  const signLink = await test.step('build and send a change order with one add and one deduction', async () => {
    await page.goto(`/cases/${caseId}?tab=changes`)
    await page.getByRole('link', { name: '開變更單' }).click()
    await expect(page.getByRole('heading', { name: '新增變更單' })).toBeVisible()
    await page.getByLabel('為什麼要改').fill('拆除後發現給水管老舊')
    await page.getByRole('button', { name: '＋ 補充說明' }).click()
    await page.getByLabel('補充說明').fill('更換給水管，主臥線板取消')
    await fillOpenItem(page, '更換老舊給水管', '12000')
    await page.getByRole('button', { name: '單位：式' }).click()
    await page.getByRole('group', { name: '選單位' }).getByRole('button', { name: '組', exact: true }).click()
    await expect(page.getByRole('button', { name: '單位：組' })).toBeVisible()
    await page.getByRole('button', { name: '完成這一項' }).click()
    await addBlankItem(page)
    await fillOpenItem(page, '取消主臥線板', '3000')
    await page.getByRole('button', { name: '減項', exact: true }).click()
    await page.getByRole('button', { name: '完成這一項' }).click()
    await expect(page.getByText('淨額NT$ 9,000')).toBeVisible()

    await page.getByRole('button', { name: '送給業主簽認' }).click()
    const untraded = page.getByRole('alert').filter({ hasText: '工種' })
    await expect(untraded).toContainText('2 項還沒選工種')
    await expect(untraded).toBeInViewport()
    await untraded.getByRole('group', { name: '更換老舊給水管的工種' }).getByRole('button', { name: '水電', exact: true }).click()
    await untraded.getByRole('group', { name: '取消主臥線板的工種' }).getByRole('button', { name: '木作', exact: true }).click()
    await page.getByRole('button', { name: '送出', exact: true }).click()
    const shareCard = page.getByRole('region', { name: '業主連結' })
    await skipStudioGateIfShown(page, shareCard)
    const href = await shareCard.getByRole('link', { name: '預覽業主畫面' }).getAttribute('href')
    expect(href).toMatch(/\/s\/[\w-]+$/)
    return new URL(href ?? '', page.url()).pathname
  })

  await test.step('the list shows it waiting for the client', async () => {
    await page.goto(`/cases/${caseId}?tab=changes`)
    const waiting = page.getByRole('region', { name: '等業主簽' })
    await expect(waiting).toContainText('還沒傳給業主')
    await waiting.getByRole('link', { name: '#1 拆除後發現給水管老舊', exact: true }).click()
  })

  const { client, clientPage, clientFailures } = await openClient(browser)

  await test.step('client reviews the impact and signs', async () => {
    await clientPage.goto(signLink)
    await expect(clientPage.getByRole('heading', { name: /拆除後發現給水管老舊/ })).toBeVisible()
    const impact = clientPage.getByRole('definition').filter({ hasText: 'NT$ 89,000' })
    await expect(impact).toBeVisible()
    await clientPage.getByLabel('您的姓名').fill('林美華')
    await signOnPad(clientPage)
    await clientPage.getByRole('button', { name: '我同意這份變更' }).click()
    await expect(clientPage.getByText(/林美華 已於 .+同意/)).toBeVisible()
    await expect(clientPage.getByText('目前合約金額')).toBeVisible()
  })

  await test.step('designer sees the signature and the new contract total', async () => {
    await page.reload()
    await expect(page.getByText(/林美華 於 .+同意/)).toBeVisible()
    await page.getByRole('button', { name: '看大圖：林美華 的簽名' }).click()
    await expect(page.getByRole('dialog').getByRole('img', { name: '林美華 的簽名' })).toBeVisible()
    await page.keyboard.press('Escape')
    await page.getByRole('link', { name: '返回' }).click()
    await expect(page.getByRole('heading', { name: caseName, level: 1 })).toBeVisible()
    await expect(page.getByRole('region', { name: '目前合約' })).toContainText(/NT\$ 89,000.*原報價 NT\$ 80,000.*已簽變更 \+NT\$ 9,000/)
    await page.getByText('業主已簽', { exact: true }).click()
    await expect(page.getByRole('link', { name: '#1 拆除後發現給水管老舊' })).toBeVisible()
    await openWholeCase(page)
    await expect(page.getByRole('img', { name: /合約 NT\$ 89,000/ })).toBeVisible()
    await page.getByRole('region', { name: '進度與收款' }).locator('summary').click()
    await expect(page.getByText(/^追加減 NT\$ 9,000/)).toBeVisible()
  })

  await client.close()
  expect(designerFailures).toEqual([])
  expect(clientFailures).toEqual([])
})

test('a declined change order becomes a new draft with its reason in view and goes out again on its own link', async ({ page, browser }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await logIn(page)
  const caseId = await seedConfirmedQuote(page, `E2E 退回再傳 ${uniqueSuffix()}`, [{ trade: '木作', name: '天花板', unit: '坪', quantity: 10, unitPrice: 8000 }])
  const line = (name: string, unitPrice: number) => ({ trade: '木作', name, unit: '式', quantityMilli: 1000, unitPrice, brandModel: '', note: '' })
  const created = await page.request.post(`/api/cases/${caseId}/change-orders`, { data: { title: '加做書櫃', reason: '客廳收納不夠', items: [line('書櫃', 40000), line('層板', 5000), line('燈條', 3000)], photoIds: [], extraDays: 2, replyDays: 0 } })
  const { id } = await created.json()
  const { shareToken } = await (await page.request.post(`/api/change-orders/${id}/send`)).json()
  const { client, clientPage } = await openClient(browser)
  await clientPage.request.post(`/api/share/${shareToken}/reject`, { data: { name: '林美華', reason: '書櫃太貴，三萬內可以做' } })

  await page.goto(`/change-orders/${id}`)
  await page.getByRole('button', { name: '修改再傳' }).click()
  await expect(page.getByRole('heading', { name: '變更單 #2' })).toBeVisible()
  const reason = page.getByRole('region', { name: '業主為什麼退回' })
  await expect(reason).toContainText('改自業主退回的 #1：書櫃太貴，三萬內可以做')
  await page.getByRole('button', { name: /書櫃/ }).first().click()
  await page.getByLabel('單價（元）').fill('30000')
  await expect(reason).toBeInViewport({ ratio: 1 })
  const price = await page.getByLabel('單價（元）').boundingBox()
  const card = await reason.boundingBox()
  expect(price && card && price.y >= card.y + card.height).toBe(true)
  await expect(page.getByText('淨額NT$ 38,000')).toBeVisible()
  await page.reload()
  await expect(page.getByText(/^已還原 .+ 還沒儲存的修改。$/)).toBeVisible()
  await expect(page.getByText('淨額NT$ 38,000')).toBeVisible()
  await page.getByRole('button', { name: '送給業主簽認' }).click()
  const shareCard = page.getByRole('region', { name: '業主連結' })
  await skipStudioGateIfShown(page, shareCard)
  const href = await shareCard.getByRole('link', { name: '預覽業主畫面' }).getAttribute('href')
  expect(href).not.toContain(shareToken)
  await clientPage.goto(new URL(href ?? '', page.url()).pathname)
  await expect(clientPage.getByText('NT$ 118,000').first()).toBeVisible()
  await expect(clientPage.getByText('太貴')).toHaveCount(0)

  await reason.getByRole('link', { name: '看 #1' }).click()
  await expect(page.getByText('已改成 #2（等業主簽）')).toBeVisible()
  await expect(page.getByRole('button', { name: '修改再傳' })).toHaveCount(0)
  await client.close()
})
