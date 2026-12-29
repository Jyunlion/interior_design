import { expect, test } from './fixtures.ts'
import { homeTask, logIn, openDrawing, openHome } from './designer.ts'
import { apiCall, failedApiCalls, openClient, taipeiDaysFromToday, uniqueSuffix } from './journey.ts'

const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64')

test('a crew working from the old drawing is told what changed and leaves a record of seeing it', async ({ page, browser }) => {
  const caseName = `E2E 圖面改版 ${uniqueSuffix()}`
  const failures = failedApiCalls(page)
  await logIn(page)
  const created = await apiCall<{ id: number }>(page, 'POST', '/cases', { name: caseName, clientName: '簡小姐' })
  const electrician = await apiCall<{ id: number }>(page, 'POST', `/cases/${created.id}/schedule`, { trade: '水電', crewName: '阿明', startsOn: taipeiDaysFromToday(2), endsOn: taipeiDaysFromToday(4) })
  const { token } = await apiCall<{ token: string }>(page, 'POST', `/schedule/${electrician.id}/link`)
  const { client, clientPage: crewPage, clientFailures } = await openClient(browser)
  const notice = crewPage.getByRole('region', { name: '圖面更新了：配電圖' })

  await test.step('the crew opens the link while version 1 is the only drawing', async () => {
    await page.goto(`/cases/${created.id}?tab=documents`)
    await page.getByRole('button', { name: '上傳圖面或合約' }).click()
    await page.locator('input[type="file"]').setInputFiles({ name: '配電圖.png', mimeType: 'image/png', buffer: png })
    await expect(page.getByRole('button', { name: '水電', exact: true })).toHaveAttribute('aria-pressed', 'true')
    await page.getByRole('button', { name: '上傳', exact: true }).click()
    await openDrawing(page, '配電圖')
    await page.waitForTimeout(1100)
    await crewPage.goto(`/s/${token}`)
    await expect(crewPage.getByText('你要看的施工圖')).toBeVisible()
    await expect(notice).toHaveCount(0)
    await page.waitForTimeout(1100)
  })

  await test.step('the designer uploads version 2, says what changed and gets the LINE text', async () => {
    await page.getByRole('button', { name: '上傳新版本', exact: true }).click()
    await expect(page.getByRole('button', { name: '水電', exact: true })).toHaveAttribute('aria-pressed', 'true')
    await page.locator('input[type="file"]').setInputFiles({ name: 'v2.png', mimeType: 'image/png', buffer: png })
    await page.getByRole('button', { name: '位置', exact: true }).click()
    await page.getByLabel('這版改了什麼').fill('廚房插座右移')
    await page.getByRole('button', { name: '上傳', exact: true }).click()
    await expect(page.getByText('還有 1 組師傅沒看過新版')).toBeVisible()
    await page.getByRole('button', { name: 'LINE 傳給師傅：水電 阿明' }).click()
    await expect(page.getByRole('link', { name: '傳到 LINE' })).toHaveAttribute('href', new RegExp(encodeURIComponent('這版改了：位置：廚房插座右移')))
  })

  await test.step('home and the schedule each say it once', async () => {
    await openHome(page)
    await expect(homeTask(page, caseName, '圖面更新，師傅還沒看過 1 組')).toHaveCount(1)
    await page.goto(`/cases/${created.id}?tab=schedule`)
    await expect(page.getByText('圖面更新，師傅還沒按「我看過新版」：配電圖 第 2 版').first()).toBeVisible()
  })

  await test.step('the crew sees the change, can open both versions and confirms', async () => {
    await crewPage.reload()
    await expect(notice.getByText('位置：廚房插座右移')).toBeVisible()
    for (const name of [/新版・第 2 版/, /舊版・第 1 版/]) {
      const response = await crewPage.request.get((await notice.getByRole('link', { name }).getAttribute('href')) ?? '')
      expect(response.status()).toBe(200)
    }
    await notice.getByRole('button', { name: '我看過新版' }).click()
    await expect(notice).toHaveCount(0)
    await expect(crewPage.getByText(/✓ 阿明 .+ 看過這版/)).toBeVisible()
  })

  await test.step('the designer has the record and nothing left to chase', async () => {
    await page.goto(`/cases/${created.id}?tab=documents`)
    await expect(page.getByText('師傅還沒看')).toHaveCount(0)
    await openDrawing(page, '配電圖')
    await expect(page.getByText('師傅都看過第 2 版')).toBeVisible()
    await page.getByText('師傅看過的紀錄（1）').click()
    await expect(page.getByText('第 2 版・水電 阿明')).toBeVisible()
    await expect(page.getByText(/^圖面更新，師傅還沒看過/)).toHaveCount(0)
  })

  await client.close()
  expect(failures).toEqual([])
  expect(clientFailures).toEqual([])
})
