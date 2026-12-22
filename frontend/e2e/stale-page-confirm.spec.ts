import { expect, test } from './fixtures.ts'
import { logIn } from './designer.ts'
import { apiCall, failedApiCalls, openClient, signOnPad, taipeiDaysFromToday, uniqueSuffix } from './journey.ts'

type Created = { id: number }
type Link = { token: string }

const changedNotice = '內容剛更新過，剛才沒有送出'

test('nobody agrees to content that changed after their page was opened', async ({ page, browser }) => {
  const failures = failedApiCalls(page)
  await logIn(page)
  const suffix = uniqueSuffix()
  const { id: caseId } = await apiCall<Created>(page, 'POST', '/cases', { name: `E2E 開著的頁面 ${suffix}`, address: '台北市大安區和平東路 12 號' })
  const { client, clientPage, clientFailures } = await openClient(browser)
  await clientPage.setViewportSize({ width: 360, height: 640 })
  const notice = clientPage.getByRole('alert').filter({ hasText: changedNotice })
  const fitsScreen = async () => expect(await clientPage.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0)

  await test.step('the client signs the handover list only after seeing the new note', async () => {
    const key = { name: '大門鑰匙', quantity: 3, photoId: null }
    const { id: keyId } = await apiCall<Created>(page, 'POST', `/cases/${caseId}/handover-items`, { ...key, note: '' })
    const { token } = await apiCall<Link>(page, 'POST', `/cases/${caseId}/handover-link`)
    await clientPage.goto(`/s/${token}`)
    await clientPage.getByRole('checkbox', { name: '大門鑰匙 ×3' }).check()
    await clientPage.getByLabel('您的姓名').fill('林小姐')
    await signOnPad(clientPage)
    await apiCall(page, 'PUT', `/handover-items/${keyId}`, { ...key, note: '其中一支之後補' })
    await clientPage.getByRole('button', { name: '我確認都收到了' }).click()
    await expect(notice).toBeInViewport()
    await expect(clientPage.getByText('其中一支之後補')).toBeVisible()
    await expect(clientPage.getByLabel('您的姓名')).toHaveValue('林小姐')
    await fitsScreen()
    await clientPage.getByRole('button', { name: '我確認都收到了' }).click()
    await expect(clientPage.getByRole('img', { name: '林小姐 的簽名' })).toBeVisible()
    await expect(notice).toHaveCount(0)
  })

  await test.step('the crew sees the new dates before confirming the visit', async () => {
    const visit = { trade: '水電', crewName: `阿川${suffix}`, crewPhone: '', note: '', sundayWork: true, agreedPay: null, dayRate: null }
    const dates = (days: number) => ({ startsOn: taipeiDaysFromToday(days), endsOn: taipeiDaysFromToday(days + 1) })
    const { id: visitId } = await apiCall<Created>(page, 'POST', `/cases/${caseId}/schedule`, { ...visit, ...dates(5) })
    const { token } = await apiCall<Link>(page, 'POST', `/schedule/${visitId}/link`)
    await clientPage.goto(`/s/${token}`)
    const confirm = clientPage.getByRole('button', { name: '可以進場，確認' })
    await expect(confirm).toBeVisible()
    await apiCall(page, 'PUT', `/schedule/${visitId}`, { ...visit, ...dates(12) })
    await confirm.click()
    await expect(notice).toBeInViewport()
    await expect(clientPage.getByText(`${Number(dates(12).startsOn.slice(5, 7))}/${Number(dates(12).startsOn.slice(8))}`).first()).toBeVisible()
    await fitsScreen()
    await confirm.click()
    await expect(notice).toHaveCount(0)
    await expect(confirm).toHaveCount(0)
  })

  await test.step('an edited meeting note leaves the old page with a dead link that says so', async () => {
    const note = { heldOn: taipeiDaysFromToday(0), title: '平面配置', body: '主臥改兩房' }
    const { id: noteId } = await apiCall<Created>(page, 'POST', `/cases/${caseId}/meetings`, note)
    const { shareToken } = await apiCall<{ shareToken: string }>(page, 'POST', `/meetings/${noteId}/send`)
    await clientPage.goto(`/s/${shareToken}`)
    await clientPage.getByLabel('您的姓名').fill('林小姐')
    await apiCall(page, 'PUT', `/meetings/${noteId}`, { ...note, body: '主臥維持一房' })
    await apiCall(page, 'POST', `/meetings/${noteId}/send`)
    await clientPage.locator('form').getByRole('button', { name: /確認/ }).click()
    await expect(clientPage.getByText('這是舊的會議紀錄連結，設計師已更新並重新傳送')).toBeInViewport()
    await expect(clientPage.getByLabel('您的姓名')).toHaveValue('林小姐')
  })

  expect(failures).toEqual([])
  expect(clientFailures.map((failure) => failure.slice(0, 3))).toEqual(['409', '409', '404'])
  await client.close()
})
