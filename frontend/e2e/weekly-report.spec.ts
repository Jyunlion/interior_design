import { accessibilityChecker } from './accessibility.ts'
import { logIn } from './designer.ts'
import { expect, test } from './fixtures.ts'
import { apiCall, drawnPhotos, expectNoSidewaysScroll, failedApiCalls, linkText, openClient, taipeiDaysFromToday, uniqueSuffix, worksEveryDay } from './journey.ts'

test('the designer sends the week of the home in one press and the client reads and looks back on it', { tag: '@iphone' }, async ({ page, browser }) => {
  const failures = failedApiCalls(page)
  const accessibility = accessibilityChecker(page)
  await logIn(page)
  const { id: caseId } = await apiCall<{ id: number }>(page, 'POST', '/cases', { ...worksEveryDay, name: `週報宅 ${uniqueSuffix()}`, clientName: '林小姐' })
  const photoIds: number[] = []
  for (const photo of await drawnPhotos(page, 3)) {
    const uploaded = await page.request.post(`/api/cases/${caseId}/photos`, { multipart: { photo } })
    photoIds.push(((await uploaded.json()) as { id: number }).id)
  }
  const log = (days: number, summary: string, photos: number[]) => apiCall(page, 'POST', `/cases/${caseId}/site-logs`, { logDate: taipeiDaysFromToday(days), summary, concealedWork: false, photoIds: photos })
  await log(-1, '客廳貼好壁紙。櫃門刮傷要請師傅換', photoIds.slice(0, 1))
  await log(0, '主臥放好衣櫃', photoIds.slice(1))
  await apiCall(page, 'POST', `/cases/${caseId}/todos`, { title: '選門把', dueOn: '', forClient: true })

  await test.step('the week is written already and is sent after one change', async () => {
    await page.goto(`/cases/${caseId}?tab=logs`)
    await page.getByRole('link', { name: '準備本週進度' }).click()
    await expect(page.getByRole('textbox', { name: '這週' })).toHaveValue('客廳貼好壁紙\n主臥放好衣櫃')
    await expect(page.getByRole('textbox', { name: '請您幫忙' })).toHaveValue('選門把')
    await expect(page.getByRole('button', { name: /^看大圖/ })).toHaveCount(2)
    await accessibility.check('寫本週進度')
    await expectNoSidewaysScroll(page)
    await page.getByLabel('給業主的一句話').fill('主臥開始像家了')
    await page.getByRole('button', { name: '傳給業主' }).click()
    await expect(page.getByText(/放上進度頁了/)).toBeVisible()
    await accessibility.check('本週進度傳出去了')
  })

  const text = await linkText(page.getByRole('link', { name: '傳到 LINE' }))
  expect(text).toContain('主臥開始像家了')
  const [progressPath] = /\/s\/[\w-]+/.exec(text)!
  const { client, clientPage, clientFailures } = await openClient(browser)
  const story = clientPage.getByRole('region', { name: /主臥開始像家了/ })

  await test.step('the client reads the story with whole photos, and a changed log does not change it', async () => {
    await log(0, '後來又補寫的事', [])
    await clientPage.goto(progressPath)
    await expect(story).toContainText('選門把')
    await expect(story).not.toContainText('後來又補寫的事')
    const photo = story.getByRole('button', { name: /^看大圖/ }).first()
    expect((await photo.boundingBox())!.width).toBeGreaterThan(clientPage.viewportSize()!.width * 0.8)
    await accessibilityChecker(clientPage).check('業主看本週的家')
    await expectNoSidewaysScroll(clientPage)
    await photo.click()
    await expect(clientPage.getByRole('dialog', { name: '看大圖' })).toBeVisible()
    await clientPage.getByRole('button', { name: '關閉大圖' }).click()
  })

  await test.step('the designer sees that it was opened and can take it back', async () => {
    await page.goto(`/cases/${caseId}/weekly`)
    await expect(page.getByText(/^業主 .+看過$/)).toBeVisible()
    await page.getByRole('button', { name: '收回來改' }).click()
    await page.getByRole('button', { name: '確定收回' }).click()
    await expect(page.getByLabel('給業主的一句話')).toHaveValue('主臥開始像家了')
    await clientPage.reload()
    await expect(clientPage.getByRole('heading', { name: '施工日誌' })).toBeVisible()
    await expect(story).toHaveCount(0)
  })

  expect([...failures, ...clientFailures]).toEqual([])
  await client.close()
})
