import { expect, test } from './fixtures.ts'
import { logIn } from './designer.ts'
import { apiCall, failedApiCalls, openClient, taipeiDaysFromToday, uniqueSuffix } from './journey.ts'

test('the next trade looks at what the previous one left, and the designer can tell later who took over', async ({ page, browser }) => {
  const suffix = uniqueSuffix()
  const painter = `阿彩${suffix}`
  const carpenter = `老林${suffix}`
  const crack = `客廳板縫裂開 ${suffix}`
  const failures = failedApiCalls(page)
  await logIn(page)
  const { id: caseId } = await apiCall<{ id: number }>(page, 'POST', '/cases', { name: `E2E 接手宅 ${suffix}`, clientName: '簡小姐' })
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
  })

  await test.step('it was a wrong tap: there is a crack to report', async () => {
    await crewPage.getByRole('button', { name: '按錯了，有問題' }).click()
    await crewPage.getByLabel('發生什麼事').fill(crack)
    await crewPage.getByRole('button', { name: '送給設計師' }).click()
    await expect(crewPage.getByText('有問題，已告訴設計師')).toBeVisible()
  })

  await test.step('the designer reads it on the schedule, among the site issues and in the history', async () => {
    await page.goto(`/cases/${caseId}?tab=schedule`)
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
    await page.getByRole('link', { name: /^接手前要看的地方/ }).click()
    await page.getByRole('button', { name: /^油漆 .*5 項/ }).click()
    await expect(page.getByRole('textbox', { name: '第 2 項' })).toHaveValue('釘頭沒有凸出來')
  })

  expect(clientFailures).toEqual([])
  expect(failures).toEqual([])
  await client.close()
})
