import { expect, test } from './fixtures.ts'
import { logIn } from './designer.ts'
import { apiCall, expectNoSidewaysScroll, failedApiCalls, markSent, openClient, sendToLine, taipeiDaysFromToday, uniqueSuffix } from './journey.ts'

type Listed = { cabinets: { id: number; name: string }[]; shareToken: string }

const phone = { width: 360, height: 640 }
const cabinet = (space: string, name: string, widthCm: number) => ({ space, name, kind: '系統櫃', form: '高櫃', widthCm, depthCm: 60, heightCm: null, toCeiling: true, door: '', board: '', hardware: '', interior: '', note: '' })

test('a client who finds a wrong size sends the table back without agreeing, and sees what changed', async ({ page, browser }) => {
  const failures = failedApiCalls(page)
  await logIn(page)
  const { id: caseId } = await apiCall<{ id: number }>(page, 'POST', '/cases', { name: `改櫃 ${uniqueSuffix()}`, clientName: '林小姐' })
  const maker = await apiCall<{ id: number }>(page, 'POST', `/cases/${caseId}/schedule`, { trade: '系統櫃工程', crewName: '阿櫃', startsOn: taipeiDaysFromToday(3), endsOn: taipeiDaysFromToday(5) })
  await apiCall(page, 'POST', `/cases/${caseId}/cabinets`, { cabinets: [cabinet('主臥', '衣櫃', 240), cabinet('玄關', '鞋櫃', 120)] })
  const { shareToken, cabinets } = await apiCall<Listed>(page, 'POST', `/cases/${caseId}/cabinets/share`)
  await markSent(page, shareToken)
  const { token: crewToken } = await apiCall<{ token: string }>(page, 'POST', `/schedule/${maker.id}/link`)
  const { client, clientPage, clientFailures } = await openClient(browser)
  await clientPage.setViewportSize(phone)

  await test.step('a note offers the change first, and nothing is agreed', async () => {
    await clientPage.goto(`/s/${shareToken}`)
    await clientPage.getByRole('button', { name: '字放大' }).click()
    await clientPage.getByRole('button', { name: '寫備註：主臥：衣櫃' }).click()
    await clientPage.getByLabel('備註（衣櫃）').fill('太寬，門會打到床')
    await clientPage.getByLabel('您的姓名').fill('林小姐')
    await expect(clientPage.getByText('您寫了 1 項備註，請選一個：')).toBeVisible()
    await clientPage.getByRole('button', { name: '這份還要改，請設計師修改' }).click()
    await expect(clientPage.getByRole('status').filter({ hasText: '已請設計師修改，這份還沒確認' })).toBeInViewport()
    await expectNoSidewaysScroll(clientPage)
    await clientPage.goto(`/s/${crewToken}`)
    await expect(clientPage.getByRole('region', { name: '先不要做' })).toContainText('先不要下料')
  })

  await test.step('the designer sees who asked for what, and sends a new version', async () => {
    await page.goto(`/cases/${caseId}`)
    await page.getByText('業主請你修改櫃體表').first().click()
    const status = page.getByRole('region', { name: '確認狀態' })
    await expect(status.getByText('業主請你修改', { exact: true })).toBeVisible()
    await expect(status.getByRole('region', { name: '業主請你修改' })).toContainText('主臥：衣櫃：太寬，門會打到床')
    await expect(page.getByText('業主已確認')).toHaveCount(0)
    const wardrobe = cabinets.find(({ name }) => name === '衣櫃')?.id ?? 0
    await apiCall(page, 'PUT', `/cabinets/${wardrobe}`, cabinet('主臥', '衣櫃', 200))
    await page.reload()
    await page.getByRole('button', { name: '把修改傳給業主' }).click()
    await sendToLine(page.getByRole('link', { name: '傳到 LINE' }))
    await expect(status).toContainText('等業主確認')
  })

  await test.step('the client sees the change she asked for, and agrees', async () => {
    await clientPage.goto(`/s/${shareToken}`)
    await expect(clientPage.getByRole('region', { name: '設計師的修改' })).toContainText('改成「寬 200')
    await clientPage.getByRole('button', { name: '確認這份櫃體表' }).click()
    await expect(clientPage.getByRole('heading', { name: '櫃體表（第 1 版）' })).toBeInViewport()
    await expect(clientPage.getByText('還有其他事要回覆的話，請打開設計師傳給您的進度連結。')).toBeVisible()
    await clientPage.goto(`/s/${crewToken}`)
    await expect(clientPage.getByText('業主已確認').first()).toBeVisible()
    await page.reload()
    await expect(page.getByRole('region', { name: '確認狀態' })).toContainText('業主已確認')
  })

  expect(failures).toEqual([])
  expect(clientFailures).toEqual([])
  await client.close()
})

test('the answer to a visit stays where the client tapped', async ({ page, browser }) => {
  await logIn(page)
  const { id: caseId } = await apiCall<{ id: number }>(page, 'POST', '/cases', { name: `到場 ${uniqueSuffix()}`, clientName: '林小姐' })
  for (const [index, title] of ['丈量', '看樣品', '驗收水電'].entries()) {
    await apiCall(page, 'POST', `/cases/${caseId}/appointments`, { startsOn: taipeiDaysFromToday(index + 1), startsAt: '10:00', title, place: '', note: '' })
  }
  const { token } = await apiCall<{ token: string }>(page, 'POST', `/cases/${caseId}/progress-link`)
  const { client, clientPage, clientFailures } = await openClient(browser)
  await clientPage.setViewportSize(phone)
  await clientPage.goto(`/s/${token}`)
  await clientPage.getByRole('button', { name: '字放大' }).click()
  await clientPage.getByRole('heading', { name: '有 2 件想請您處理' }).click()
  const last = clientPage.getByRole('region', { name: '待您處理' }).getByRole('listitem').filter({ hasText: '驗收水電' })
  await last.getByRole('button', { name: '可以到' }).click()
  await expect(last.getByLabel('您的姓名')).toHaveValue('林小姐')
  await last.getByRole('button', { name: '送出，可以到' }).click()
  const answer = last.getByRole('status')
  await expect(answer).toContainText('已告訴設計師')
  await expect(answer).toBeInViewport({ ratio: 1 })
  await expect(clientPage.getByRole('heading', { name: '有 1 件想請您處理' })).toBeVisible()
  await last.getByRole('button', { name: '想改時間' }).click()
  await clientPage.getByLabel('想改的日期').fill(taipeiDaysFromToday(6))
  await clientPage.getByRole('button', { name: '送出想改的時間' }).click()
  await expect(answer).toContainText('已告訴設計師您想改時間')
  await expect(answer).toBeInViewport({ ratio: 1 })
  expect(clientFailures).toEqual([])
  await client.close()
})
