import { expect, test } from './fixtures.ts'
import { homeTask, logIn, openHome } from './designer.ts'
import { apiCall, expectNoSidewaysScroll, failedApiCalls, openClient, sendToLine, taipeiDaysFromToday, uniqueSuffix, worksEveryDay } from './journey.ts'

test('the next trade looks at what the previous one left, and the designer can tell later who took over', async ({ page, browser }) => {
  const suffix = uniqueSuffix()
  const painter = `阿彩${suffix}`
  const carpenter = `老林${suffix}`
  const crack = `客廳板縫裂開 ${suffix}`
  const failures = failedApiCalls(page)
  await logIn(page)
  const { id: caseId } = await apiCall<{ id: number }>(page, 'POST', '/cases', { ...worksEveryDay, name: `E2E 接手宅 ${suffix}`, clientName: '簡小姐' })
  const visit = (trade: string, crewName: string, from: number, to: number) =>
    apiCall<{ id: number }>(page, 'POST', `/cases/${caseId}/schedule`, { trade, crewName, crewPhone: '', startsOn: taipeiDaysFromToday(from), endsOn: taipeiDaysFromToday(to), note: '', sundayWork: true })
  await visit('木作', carpenter, -5, -1)
  const { id: painting } = await visit('油漆', painter, 0, 3)
  const { token } = await apiCall<{ token: string }>(page, 'POST', `/schedule/${painting}/link`)
  const { client, clientPage: crewPage, clientFailures } = await openClient(browser)
  const check = crewPage.getByRole('region', { name: '開工前先看一眼' })

  await test.step('the painter confirms, looks around and says it is fine with one tap', async () => {
    await crewPage.goto(`/s/${token}`)
    await crewPage.getByRole('button', { name: '可以進場，確認' }).click()
    await expect(check.getByRole('listitem').first()).toHaveText('板子接縫有留縫，沒有翹起來')
    await expect(crewPage.getByText(carpenter)).toHaveCount(0)
    await expect(crewPage.getByRole('button', { name: '做完了，回報完工' })).toBeEnabled()
    await check.getByRole('button', { name: '都沒問題' }).click()
    await expect(crewPage.getByText(`${painter}看過木作做好的地方，都沒問題`)).toBeInViewport()
    await expect(crewPage.getByRole('region', { name: '進場資訊' })).toContainText('到工地')
  })

  await test.step('it was a wrong tap: there is a crack to report', async () => {
    await crewPage.getByRole('button', { name: '按錯了，有問題' }).click()
    await crewPage.getByLabel('發生什麼事').fill(crack)
    await crewPage.getByRole('button', { name: '送給設計師' }).click()
    await expect(crewPage.getByText('有問題，已告訴設計師')).toBeVisible()
  })

  await test.step('the designer reads it on the schedule, among the site issues and in the history', async () => {
    await page.goto(`/cases/${caseId}?tab=schedule`)
    const today = page.getByRole('listitem').filter({ hasText: '第 1 天，共 4 天' })
    for (const viewport of [{ width: 360, height: 640 }, { width: 390, height: 844 }]) {
      await page.setViewportSize(viewport)
      await expect(today).toBeVisible()
      await expectNoSidewaysScroll(page, `${viewport.width}`)
      expect((await today.getByText('～').first().boundingBox())?.height).toBeLessThan(30)
    }
    await expect(page.getByRole('region', { name: '師傅回報的現場問題' })).toContainText(crack)
    await expect(page.getByRole('region', { name: '師傅回報的現場問題' })).toContainText('接手木作時回報')
    const line = page.getByText(/接手木作，先按沒問題，後來回報有問題/)
    await line.click()
    await expect(page.getByText(`${painter}看過：`)).toBeVisible()
    await page.goto(`/cases/${caseId}/history?show=all`)
    const taken = page.getByRole('link', { name: /接手木作，看過都沒問題/ })
    await expect(taken).toBeVisible()
    await expect(taken).toContainText('師傅後來回報有問題')
  })

  await test.step('the designer finds the list in the studio settings', async () => {
    await page.goto('/studio')
    await page.getByText(/^還沒用到的 \d+ 項/).click()
    await page.getByRole('link', { name: /^接手前要看的地方/ }).click()
    await page.getByRole('button', { name: /^油漆 .*5 項/ }).click()
    await expect(page.getByRole('textbox', { name: '第 2 項' })).toHaveValue('釘頭沒有凸出來')
  })

  expect(clientFailures).toEqual([])
  expect(failures).toEqual([])
  await client.close()
})

test('the crew that did the previous work is asked back to fix it, and the crew that found it follows along', async ({ page, browser }) => {
  const suffix = uniqueSuffix()
  const caseName = `E2E 回來改宅 ${suffix}`
  const electrician = `老陳${suffix}`
  const carpenter = `老林${suffix}`
  const crooked = `客廳出線盒歪了 ${suffix}`
  const failures = failedApiCalls(page)
  await logIn(page)
  const { id: caseId } = await apiCall<{ id: number }>(page, 'POST', '/cases', { ...worksEveryDay, name: caseName, clientName: '簡小姐' })
  const visit = (trade: string, crewName: string, from: number, to: number) =>
    apiCall<{ id: number }>(page, 'POST', `/cases/${caseId}/schedule`, { trade, crewName, crewPhone: '0912-000-111', startsOn: taipeiDaysFromToday(from), endsOn: taipeiDaysFromToday(to), note: '', sundayWork: true })
  const { id: wiring } = await visit('水電', electrician, -5, -1)
  const { id: carpentry } = await visit('木作', carpenter, 0, 3)
  const { token } = await apiCall<{ token: string }>(page, 'POST', `/schedule/${carpentry}/link`)
  const { client, clientPage: carpenterPage, clientFailures } = await openClient(browser)
  const issues = page.getByRole('region', { name: '師傅回報的現場問題' })
  const holds = carpenterPage.getByRole('region', { name: '先不要做' })

  await test.step('the carpenter finds the crooked box and reports it', async () => {
    await carpenterPage.goto(`/s/${token}`)
    await carpenterPage.getByRole('button', { name: '可以進場，確認' }).click()
    await expect(carpenterPage.getByRole('region', { name: '進場資訊' })).toContainText('已確認進場')
    await carpenterPage.getByRole('button', { name: '有問題，拍照回報' }).click()
    await carpenterPage.getByLabel('發生什麼事').fill(crooked)
    await carpenterPage.getByRole('button', { name: '送給設計師' }).click()
    await expect(carpenterPage.getByText('有問題，已告訴設計師')).toBeVisible()
  })

  await test.step('one tap asks the electrician back, the next sends it on LINE', async () => {
    await page.goto(`/cases/${caseId}?tab=schedule#crew-issues`)
    await issues.getByRole('button', { name: `請水電 ${electrician}回來改` }).click()
    await sendToLine(issues.getByRole('link', { name: /^LINE 傳給.+師傅$/ }))
    await expect(issues.getByText('（1 件等師傅回來改）')).toBeVisible()
    await openHome(page)
    await expect(homeTask(page, caseName, `等水電 ${electrician}回來改`)).toBeVisible()
  })

  await test.step('the carpenter sees who was asked, by trade only', async () => {
    await carpenterPage.reload()
    await expect(holds).toContainText('已請水電師傅回來改')
    await expect(carpenterPage.getByText(electrician)).toHaveCount(0)
  })

  await test.step('the electrician reads what to fix on the own link and reports it done', async () => {
    const link = await apiCall<{ token: string }>(page, 'POST', `/schedule/${wiring}/link`)
    const other = await openClient(browser)
    await other.clientPage.goto(`/s/${link.token}`)
    await expect(other.clientPage.getByText(`木作進場時看到：${crooked}`)).toBeVisible()
    await expect(other.clientPage.getByText(carpenter)).toHaveCount(0)
    await other.clientPage.getByRole('button', { name: '補好了，回報補做完成' }).click()
    await other.clientPage.getByRole('button', { name: '送出補做完成' }).click()
    await expect(other.clientPage.getByText(/回報補做完成，等設計師確認/)).toBeVisible()
    expect(other.clientFailures).toEqual([])
    await other.client.close()
    await carpenterPage.reload()
    await expect(holds).toContainText('水電師傅說改好了，等設計師看過')
  })

  await test.step('it is only over once the designer has seen it', async () => {
    await openHome(page)
    await homeTask(page, caseName, `水電 ${electrician}說改好了，等你看過`).click()
    await issues.getByRole('button', { name: '看過了，改好了' }).click()
    await sendToLine(issues.getByRole('link', { name: /^LINE 傳給.+師傅$/ }))
    await carpenterPage.reload()
    await expect(holds).toHaveCount(0)
    await carpenterPage.getByRole('heading', { name: '現場問題' }).click()
    await expect(carpenterPage.getByText('水電師傅改好了')).toBeVisible()
    await openHome(page)
    await expect(homeTask(page, caseName, '改好了')).toHaveCount(0)
  })

  expect(clientFailures).toEqual([])
  expect(failures).toEqual([])
  await client.close()
})
