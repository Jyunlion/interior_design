import { expect, test } from './fixtures.ts'
import { logIn } from './designer.ts'
import { apiCall, failedApiCalls, openClient, seedConfirmedQuote, signOnPad, uniqueSuffix } from './journey.ts'

test('client leaves completion feedback after acceptance and the designer sees the consents', async ({ page, browser }) => {
  const suffix = uniqueSuffix()
  const caseName = `E2E 簡宅回饋 ${suffix}`
  const comment = `工班準時、收尾乾淨 ${suffix}`
  const designerFailures = failedApiCalls(page)
  await logIn(page)
  const caseId = await seedConfirmedQuote(page, caseName, [{ trade: '油漆', name: '全室粉刷', unit: '式', quantity: 1, unitPrice: 60000 }])
  const progress = await apiCall<{ token: string }>(page, 'POST', `/cases/${caseId}/progress-link`)
  const acceptance = await apiCall<{ token: string }>(page, 'POST', `/cases/${caseId}/acceptance-link`)
  const { client, clientPage, clientFailures } = await openClient(browser)

  await test.step('before acceptance the client sees no feedback card and the designer sees none', async () => {
    await clientPage.goto(`/s/${progress.token}`)
    await expect(clientPage.getByRole('heading', { name: caseName })).toBeVisible()
    await expect(clientPage.getByRole('heading', { name: '完工回饋' })).toHaveCount(0)
    await page.goto(`/cases/${caseId}?tab=punch`)
    await expect(page.getByRole('heading', { name: '前後對照' })).toBeVisible()
    await expect(page.getByRole('heading', { name: '業主回饋' })).toHaveCount(0)
  })

  await test.step('client signs the acceptance', async () => {
    await clientPage.goto(`/s/${acceptance.token}`)
    await clientPage.getByLabel('您的姓名').fill('簡美玲')
    await signOnPad(clientPage)
    await clientPage.getByRole('button', { name: '我確認驗收完成' }).click()
    await expect(clientPage.getByText(/簡美玲 已於 .+簽認驗收完成/)).toBeVisible()
    await clientPage.getByRole('link', { name: '看保固與報修' }).click()
    await expect(clientPage.getByRole('heading', { name: '保固卡' })).toBeInViewport()
    await expect(clientPage.getByRole('button', { name: '我要報修' })).toBeInViewport()
  })

  await test.step('the warranty dates stay on one line each on a narrow phone with large text', async () => {
    const viewport = clientPage.viewportSize() ?? { width: 390, height: 844 }
    await clientPage.setViewportSize({ width: 360, height: 844 })
    await clientPage.getByRole('button', { name: '字放大' }).click()
    const dates = clientPage.locator('.warranty-tape__dates :is(dt, dd)')
    await expect(dates).toHaveCount(6)
    expect(await dates.evaluateAll((cells) => cells.filter((cell) => cell.clientHeight > parseFloat(getComputedStyle(cell).fontSize) * 2).map((cell) => cell.textContent))).toEqual([])
    await clientPage.getByRole('button', { name: '我要報修' }).click()
    const sideways = () => clientPage.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
    expect(await sideways()).toBeLessThanOrEqual(0)
    await clientPage.getByRole('button', { name: '取消' }).click()
    await clientPage.getByRole('button', { name: '字放大' }).click()
    await clientPage.setViewportSize(viewport)
  })

  await test.step('the client reports a repair by photo, room and one sentence', async () => {
    await clientPage.getByRole('button', { name: '我要報修' }).click()
    await clientPage.getByLabel('拍照或選照片').setInputFiles({ name: 'leak.png', mimeType: 'image/png', buffer: await clientPage.screenshot() })
    await clientPage.getByRole('button', { name: '廚房', exact: true }).click()
    await clientPage.getByLabel('發生什麼狀況').fill('水槽下方漏水')
    await expect(clientPage.getByText('署名 簡美玲')).toBeVisible()
    await clientPage.getByRole('button', { name: '送出報修' }).click()
    const repairs = clientPage.locator('.group__item').filter({ hasText: '水槽下方漏水' })
    await expect(repairs.getByText('廚房')).toBeVisible()
    await expect(repairs.getByText('已收到')).toBeVisible()
    await expect(repairs.getByRole('img')).toBeVisible()
  })

  await test.step('progress link now offers feedback and the client gives 4 stars with only the photo consent', async () => {
    await clientPage.goto(`/s/${progress.token}`)
    const card = clientPage.getByRole('region', { name: '完工回饋' })
    await expect(card).toBeVisible()
    await expect(clientPage.getByText(/想請您(處理|決定)/)).toHaveCount(0)
    await card.getByRole('heading', { name: '完工回饋' }).click()
    const submit = card.getByRole('button', { name: '送出回饋' })
    await expect(submit).toBeDisabled()
    await card.getByRole('button', { name: '4 星' }).click()
    await expect(card.getByText(/4 星・/)).toBeVisible()
    await card.getByLabel('想對我們說的話（選填）').fill(comment)
    await card.getByLabel('引用時怎麼稱呼您（選填）').fill('簡小姐')
    await card.getByRole('checkbox', { name: /同意設計師公開完工照片/ }).check()
    await expect(card.getByRole('checkbox', { name: /同意引用我的回饋文字/ })).not.toBeChecked()
    await submit.click()
    await expect(card.getByText('謝謝您的回饋！')).toBeVisible()
    await expect(card.getByText(comment)).toBeVisible()
    await expect(card.getByText('稱呼：簡小姐')).toBeVisible()
    await expect(card.getByRole('button', { name: '修改回饋' })).toBeVisible()
  })

  await test.step('designer sees the feedback on the acceptance tab', async () => {
    await page.goto(`/cases/${caseId}?tab=punch`)
    const card = page.getByRole('region', { name: '業主回饋' })
    await expect(card.getByLabel('4 星')).toBeVisible()
    await expect(card.getByText(comment)).toBeVisible()
    await expect(card.getByText('稱呼：簡小姐')).toBeVisible()
    await expect(card.getByText('公開作品照片：同意')).toBeVisible()
    await expect(card.getByText('引用回饋文字：未同意')).toBeVisible()
  })

  await test.step('designer sees it on the 業主回饋 list', async () => {
    await page.goto('/feedback')
    const row = page.getByRole('listitem').filter({ hasText: caseName })
    await expect(row.getByLabel('4 星')).toBeVisible()
    await expect(row.getByText(comment)).toBeVisible()
    await expect(row.getByText('公開作品照片：同意')).toBeVisible()
    await expect(row.getByText('引用回饋文字：未同意')).toBeVisible()
  })

  await client.close()
  expect(designerFailures).toEqual([])
  expect(clientFailures).toEqual([])
})
