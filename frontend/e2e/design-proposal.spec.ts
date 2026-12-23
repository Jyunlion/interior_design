import { expect, test } from './fixtures.ts'
import { logIn, openHomeFold } from './designer.ts'
import { apiCall, failedApiCalls, openClient, uniqueSuffix } from './journey.ts'

const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64')

test('designer sends a design proposal, the client picks an option, and that version is locked', async ({ page, browser }) => {
  const caseName = `E2E 何宅提案 ${uniqueSuffix()}`
  const floor = `超耐磨 ${uniqueSuffix()}`
  const designerFailures = failedApiCalls(page)
  await logIn(page)
  const uploaded = await page.request.post('/api/material-photos', { multipart: { photo: { name: 'floor.png', mimeType: 'image/png', buffer: png } } })
  const { id: floorPhoto } = (await uploaded.json()) as { id: number }
  await apiCall(page, 'POST', '/materials', { trade: '木作', name: '木地板', spec: floor, vendor: '大同建材', vendorContact: '', price: 5200, unit: '坪', note: '', photoIds: [floorPhoto] })
  const { id: caseId } = await apiCall<{ id: number }>(page, 'POST', '/cases', { name: caseName, clientName: '何小姐', clientPhone: '', address: '', startOn: '' })

  await test.step('designer builds two options from the quote tab', async () => {
    await page.goto(`/cases/${caseId}`)
    await page.getByRole('button', { name: '設計提案' }).click()
    await page.getByRole('button', { name: '新增設計提案' }).click()
    await expect(page.getByRole('heading', { name: '設計提案（第 1 版）' })).toBeVisible()
    await page.locator('input[type="file"]').setInputFiles([
      { name: 'a.png', mimeType: 'image/png', buffer: png },
      { name: 'b.png', mimeType: 'image/png', buffer: png },
    ])
    await page.getByRole('button', { name: '整體風格照片 2' }).click()
    await page.getByLabel('品名（選填）').fill('布沙發')
    await page.getByRole('button', { name: '從材料庫加入' }).click()
    const library = page.getByRole('dialog', { name: '從材料庫帶入' })
    await library.getByLabel('搜尋材料庫').fill(floor)
    await library.getByRole('button', { name: new RegExp(floor) }).click()
    await expect(page.getByRole('button', { name: '整體風格照片 3：木地板' })).toBeVisible()
    await page.getByText('加配色').click()
    await page.getByRole('button', { name: '橡木' }).click()
    await page.getByLabel('內部備註（業主看不到）').fill('預算抓緊一點')
    await page.getByRole('button', { name: '複製成新方案' }).click()
    await page.getByLabel('方案名稱').filter({ visible: true }).fill('方案 B 深色')
    await expect(page.getByText(/已自動儲存/)).toBeVisible()
    await page.getByRole('button', { name: '傳給業主' }).click()
    await expect(page.getByRole('region', { name: '業主連結' })).toBeVisible()
  })

  const link = (await page.getByRole('link', { name: '預覽業主畫面' }).getAttribute('href')) ?? ''
  const oldPath = new URL(link, page.url()).pathname
  const { client, clientPage, clientFailures } = await openClient(browser)

  await test.step('client marks photos, picks an option and submits', async () => {
    await clientPage.goto(oldPath)
    await expect(clientPage.getByRole('heading', { name: '方案 B 深色' })).toBeVisible()
    await expect(clientPage.getByText('預算抓緊一點')).toHaveCount(0)
    await expect(clientPage.getByText(floor)).toHaveCount(2)
    await expect(clientPage.getByText(/大同建材|5,200/)).toHaveCount(0)
    const second = clientPage.getByRole('region', { name: '方案 B 深色' })
    await second.getByRole('group', { name: '布沙發' }).getByRole('button', { name: '喜歡' }).click()
    await second.getByRole('button', { name: '不要' }).first().click()
    await clientPage.getByRole('radio', { name: '方案 B 深色' }).check()
    await clientPage.getByLabel('想跟設計師說的話（選填）').fill('窗簾想要亞麻')
    await clientPage.getByLabel('您的姓名').fill('何小姐')
    await clientPage.getByRole('button', { name: '送出我的選擇' }).click()
    await expect(clientPage.getByText(/何小姐 已於 .+選了「方案 B 深色」/)).toBeInViewport()
    await clientPage.reload()
    await expect(clientPage.getByRole('button', { name: '送出我的選擇' })).toHaveCount(0)
  })

  await test.step('designer sees the reply at home and the version is locked', async () => {
    await openHomeFold(page, '業主與師傅最近的回覆')
    await expect(page.getByRole('link').filter({ hasText: caseName }).filter({ hasText: '設計提案' }).first()).toBeVisible()
    await page.goto(`/cases/${caseId}?tab=proposals`)
    await page.getByRole('link', { name: /設計提案（第 1 版）/ }).click()
    await expect(page.getByText('業主留言：窗簾想要亞麻')).toBeVisible()
    await expect(page.getByText(/喜歡 1 張、不要 1 張/)).toBeVisible()
    await expect(page.getByLabel('提案名稱')).toHaveCount(0)
  })

  await test.step('designer turns what the client liked into selections once', async () => {
    const picks = page.getByRole('region', { name: '轉成選材' })
    await expect(picks.getByRole('checkbox', { name: /布沙發/ })).toBeChecked()
    await expect(picks.getByRole('checkbox', { name: new RegExp(floor) })).not.toBeChecked()
    await picks.getByText('業主不要或沒寫品名的 1 張').click()
    await expect(picks.getByRole('checkbox', { name: /業主不要/ })).not.toBeChecked()
    await picks.getByRole('checkbox', { name: new RegExp(floor) }).check()
    await picks.getByRole('button', { name: '建立 2 項選材' }).click()
    await expect(picks.getByText('已轉選材')).toHaveCount(2)
    await picks.getByRole('button', { name: '存到材料庫：整體風格・木地板' }).click()
    await expect(picks.getByText('材料庫已經有這項')).toBeVisible()
    await page.reload()
    await expect(picks.getByText('已轉選材')).toHaveCount(2)
    await picks.getByRole('link', { name: '到選材傳給業主' }).click()
    await expect(page.getByRole('img', { name: '整體風格・木地板 樣品照片' })).toBeVisible()
    await expect(page.getByText('目前有 2 項待業主確認')).toBeVisible()
    await page.goBack()
  })

  await test.step('a new draft leaves the old link alone until it is sent', async () => {
    await page.getByRole('button', { name: '改成第 2 版' }).click()
    await expect(page.getByRole('heading', { name: '設計提案（第 2 版）' })).toBeVisible()
    await expect(page.getByText('留言：窗簾想要亞麻')).toBeVisible()
    await expect(page.getByRole('list', { name: '不要' }).getByRole('img')).toHaveCount(1)
    await expect(page.getByRole('list', { name: '喜歡' }).getByRole('img', { name: '布沙發' })).toBeVisible()
    await clientPage.goto(oldPath)
    await expect(clientPage.getByText(/選了「方案 B 深色」/)).toBeVisible()
    await expect(clientPage.getByText(/這是舊版/)).toHaveCount(0)
    await page.getByRole('button', { name: '傳給業主' }).click()
    await expect(page.getByRole('region', { name: '業主連結' })).toBeVisible()
    await clientPage.reload()
    await expect(clientPage.getByText(/這是舊版/)).toBeVisible()
    await clientPage.getByRole('link', { name: '看第 2 版' }).click()
    await expect(clientPage.getByRole('button', { name: '送出我的選擇' })).toBeVisible()
  })

  await client.close()
  expect(designerFailures).toEqual([])
  expect(clientFailures).toEqual([])
})
