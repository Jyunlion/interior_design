import type { Page } from '@playwright/test'
import { logIn } from './designer.ts'
import { expect, test } from './fixtures.ts'
import { answerSelections, apiCall, expectNoSidewaysScroll, markSent, openClient, taipeiDaysFromToday, uniqueSuffix } from './journey.ts'

type Created = { id: number }

async function seedBusyClient(page: Page) {
  const { id: caseId } = await apiCall<Created>(page, 'POST', '/cases', { name: `E2E 下一件 ${uniqueSuffix()}`, clientName: '林小姐' })
  const select = (location: string, item: string, trade = '') =>
    apiCall<Created>(page, 'POST', `/cases/${caseId}/selections`, { location, item, spec: `${item}款式`, note: '', trade, photoIds: [], priceDelta: null })
  const earlier: number[] = []
  for (const room of ['主臥', '次臥', '客房', '書房', '餐廳']) {
    earlier.push((await select(room, '地板')).id)
  }
  const { token: selections } = await apiCall<{ token: string }>(page, 'POST', `/cases/${caseId}/selections-link`)
  await answerSelections(page, selections, '林小姐', earlier)
  await select('客廳', '牆面漆色', '油漆')
  await select('廚房', '檯面')
  await apiCall(page, 'POST', `/cases/${caseId}/schedule`, { trade: '油漆', crewName: '阿明', crewPhone: '', startsOn: taipeiDaysFromToday(-1), endsOn: taipeiDaysFromToday(2), note: '', sundayWork: true })
  await apiCall(page, 'POST', `/cases/${caseId}/needs`, { needs: [{ space: '客廳', text: '三人沙發', priority: 'must', sourceKey: '' }] })
  const { shareToken: needs } = await apiCall<{ shareToken: string }>(page, 'POST', `/cases/${caseId}/needs/share`)
  await markSent(page, needs)
  await apiCall(page, 'POST', `/cases/${caseId}/outlets`, { outlets: [{ space: '客廳', kind: '雙插', quantity: 2, heightCm: 30, purpose: '電視', note: '' }] })
  const { shareToken: outlets } = await apiCall<{ shareToken: string }>(page, 'POST', `/cases/${caseId}/outlets/share`)
  await markSent(page, outlets)
  for (const title of ['選門把', '量冰箱', '挑燈具', '給鑰匙']) {
    await apiCall(page, 'POST', `/cases/${caseId}/todos`, { title, dueOn: '', forClient: true })
  }
  const { token: progress } = await apiCall<{ token: string }>(page, 'POST', `/cases/${caseId}/progress-link`)
  return { progress, selections }
}

for (const width of [360, 390]) {
  test(`one answer leads to the next and back to a fresh list at ${width}`, async ({ page, browser }) => {
    await logIn(page)
    const { progress, selections } = await seedBusyClient(page)
    const { client, clientPage, clientFailures } = await openClient(browser)
    await clientPage.setViewportSize({ width, height: width === 360 ? 640 : 844 })
    const requested: string[] = []
    clientPage.on('request', (request) => requested.push(`${request.url()} ${request.headers().referer ?? ''}`))
    const todos = clientPage.getByRole('region', { name: '待您處理' })
    const after = clientPage.getByRole('region', { name: '下一件事' })
    const fitsScreen = () => expectNoSidewaysScroll(clientPage)

    await test.step('the list starts with a few, and the typed name travels along', async () => {
      await clientPage.goto(`/s/${progress}`)
      await clientPage.getByRole('button', { name: '字放大' }).click()
      await todos.getByRole('heading', { name: '有 7 件想請您處理' }).click()
      await fitsScreen()
      await expect(clientPage.getByLabel('您的姓名')).toHaveCount(0)
      const lamp = todos.getByRole('listitem').filter({ hasText: '挑燈具' })
      await lamp.getByRole('button', { name: '我完成了' }).click()
      await lamp.getByLabel('您的姓名').fill('林美華')
      await todos.getByRole('link', { name: /確認選材/ }).click()
      await expect(clientPage.getByLabel('您的姓名')).toHaveValue('林美華')
      await expect(clientPage.getByRole('heading', { level: 1 })).toBeFocused()
      await expect(clientPage).toHaveTitle(/選材確認單/)
      await expect(clientPage).toHaveURL(`/s/${selections}`)
      expect(clientPage.url()).not.toContain(progress)
    })

    await test.step('the submit button follows the open items', async () => {
      const choices = clientPage.getByRole('radio', { name: /就用這個/ })
      await expect(choices).toHaveCount(2)
      await choices.nth(0).check()
      await choices.nth(1).check()
      const last = await clientPage.getByRole('radio', { name: '不喜歡，請設計師再找' }).last().boundingBox()
      const submit = await clientPage.getByRole('button', { name: '確認這 2 項選材' }).boundingBox()
      expect((submit?.y ?? 0) - (last?.y ?? 0)).toBeLessThan(clientPage.viewportSize()!.height * 1.5)
      await expect(clientPage.getByRole('list', { name: '已確認的選材' })).toBeHidden()
      await clientPage.getByRole('button', { name: '確認這 2 項選材' }).click()
      const sent = clientPage.getByRole('status').filter({ hasText: '已送出' })
      await expect(sent).toContainText(/其中 1 項 \d+\/\d+ \d\d:\d\d 前可以收回。/)
      await expect(sent).toContainText('「客廳・牆面漆色」：設計師已經照這個選擇往下安排了。想換也可以，請直接跟設計師說')
      await fitsScreen()
    })

    await test.step('reloading keeps the way on, and the next thing opens', async () => {
      await expect(after.getByRole('link', { name: '回進度頁' })).toBeVisible()
      await clientPage.reload()
      await after.getByRole('link', { name: '下一件：確認需求清單' }).click()
      await expect(clientPage.getByLabel('您的姓名')).toHaveValue('林美華')
      await expect.poll(() => clientPage.evaluate(() => window.scrollY)).toBe(0)
      await clientPage.getByRole('button', { name: /^確認這份需求清單/ }).click()
      await expect(after.getByRole('link', { name: '下一件：確認開關插座表' })).toBeVisible()
      await fitsScreen()
    })

    await test.step('back lands on the updated list', async () => {
      await after.getByRole('link', { name: '回進度頁' }).click()
      const heading = todos.getByRole('heading', { name: '有 5 件想請您處理' })
      await expect(heading).toBeFocused()
      await expect(heading).toBeInViewport()
      await expect(todos.getByRole('link', { name: /確認選材|確認需求清單/ })).toHaveCount(0)
      await expect(clientPage).toHaveTitle(/施工進度/)
    })

    await test.step('the browser back button returns to the row she left', async () => {
      await todos.getByRole('heading', { name: '有 5 件想請您處理' }).click()
      await todos.getByRole('link', { name: /確認開關插座表/ }).click()
      await expect(clientPage.getByRole('button', { name: /^確認這份開關插座表/ })).toBeVisible()
      await clientPage.reload()
      await expect(clientPage.getByRole('link', { name: '‹ 回進度頁' })).toBeVisible()
      await clientPage.goBack()
      await expect(todos.getByRole('link', { name: /確認開關插座表/ })).toBeFocused()
      await expect(todos.getByRole('link', { name: /確認開關插座表/ })).toBeInViewport()
    })

    await test.step('the progress link stays out of other addresses, and out of documents opened directly', async () => {
      expect(requested.filter((request) => request.includes(progress) && !request.includes(`/s/${progress}`) && !request.includes(`/api/share/${progress}`))).toEqual([])
      const direct = await client.newPage()
      await direct.goto(`/s/${selections}`)
      await expect(direct.getByText('有加減金額的項目').or(direct.getByRole('heading', { name: '已回覆的選材' }))).toBeVisible()
      await expect(direct.getByRole('link', { name: /回進度頁/ })).toHaveCount(0)
      expect(await direct.content()).not.toContain(progress)
    })

    expect(clientFailures).toEqual([])
    await client.close()
  })
}
