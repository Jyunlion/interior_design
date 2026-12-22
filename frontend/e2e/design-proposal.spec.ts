import { expect, test } from './fixtures.ts'
import { logIn } from './designer.ts'
import { apiCall, failedApiCalls, openClient, uniqueSuffix } from './journey.ts'

const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64')

test('designer sends a design proposal, the client picks an option, and that version is locked', async ({ page, browser }) => {
  const caseName = `E2E 何宅提案 ${uniqueSuffix()}`
  const designerFailures = failedApiCalls(page)
  await logIn(page)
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
    await page.goto('/')
    await expect(page.getByRole('link').filter({ hasText: caseName }).filter({ hasText: '設計提案' }).first()).toBeVisible()
    await page.goto(`/cases/${caseId}?tab=proposals`)
    await page.getByRole('link', { name: /設計提案（第 1 版）/ }).click()
    await expect(page.getByText('業主留言：窗簾想要亞麻')).toBeVisible()
    await expect(page.getByText(/喜歡 1 張、不要 1 張/)).toBeVisible()
    await expect(page.getByLabel('提案名稱')).toHaveCount(0)
  })

  await test.step('a new draft leaves the old link alone until it is sent', async () => {
    await page.getByRole('button', { name: '改成第 2 版' }).click()
    await expect(page.getByRole('heading', { name: '設計提案（第 2 版）' })).toBeVisible()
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
