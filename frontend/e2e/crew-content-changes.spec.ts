import { expect, test } from './fixtures.ts'
import { logIn, openHome, openPayAndNotes } from './designer.ts'
import { apiCall, expectLinkText, failedApiCalls, openClient, taipeiDaysFromToday, uniqueSuffix } from './journey.ts'

test('changed standards, note and outlets are announced once, and stay marked until the crew has read them on the case link', async ({ page, browser }) => {
  test.slow()
  const crewName = `阿電${uniqueSuffix()}`
  const failures = failedApiCalls(page)
  await logIn(page)
  const { id: caseId } = await apiCall<{ id: number }>(page, 'POST', '/cases', { name: `改內容 ${crewName}`, clientName: '林小姐' })
  const { outlets } = await apiCall<{ outlets: { id: number }[] }>(page, 'POST', `/cases/${caseId}/outlets`, { outlets: [{ space: '客廳', kind: '雙插', quantity: 2, heightCm: 30, purpose: '電視櫃', note: '' }] })
  const visit = { trade: '水電', crewName, startsOn: taipeiDaysFromToday(3), endsOn: taipeiDaysFromToday(5), note: '先做客廳', standards: ['管線走牆', '先放樣'] }
  const { id: assignmentId } = await apiCall<{ id: number }>(page, 'POST', `/cases/${caseId}/schedule`, visit)
  const { token } = await apiCall<{ token: string }>(page, 'POST', `/schedule/${assignmentId}/link`)
  const contact = await apiCall<{ id: number }>(page, 'POST', '/crew-contacts', { name: crewName, trades: ['水電'], phone: '', lineId: '', note: '', aliases: [] })
  const agenda = await apiCall<{ token: string }>(page, 'POST', `/crew-contacts/${contact.id}/schedule-link`)
  const row = page.locator(`#schedule-${assignmentId}`)
  const unseen = page.getByText(/師傅還沒看過/)

  await test.step('changes before the crew opened the link are not nagged about', async () => {
    await apiCall(page, 'PUT', `/schedule/${assignmentId}`, { ...visit, standards: ['管線走牆', '先放樣再配管'] })
    await page.goto(`/cases/${caseId}?tab=schedule`)
    await expect(row).toBeVisible()
    await expect(unseen).toHaveCount(0)
  })

  const { client, clientPage, clientFailures } = await openClient(browser)
  const update = clientPage.getByRole('region', { name: '設計師改了內容' })
  await test.step('the crew reads the link once', async () => {
    await clientPage.goto(`/s/${token}`)
    await expect(clientPage.getByRole('region', { name: '施工要求' })).toContainText('先放樣再配管')
    await expect(update).toHaveCount(0)
  })

  await test.step('saving a change offers one text, which also names the outlets changed later', async () => {
    await page.reload()
    await row.getByRole('button', { name: /^更多/ }).click()
    await row.getByRole('menuitem', { name: '改期、編輯' }).click()
    const editing = page.getByRole('listitem').filter({ has: page.getByRole('button', { name: '取消' }) })
    await openPayAndNotes(editing)
    const standards = editing.getByRole('group', { name: '施工要求', exact: true })
    await standards.getByRole('checkbox', { name: '先放樣再配管' }).uncheck()
    await standards.getByLabel('加一條這次的要求').fill('完工拍照給我')
    await standards.getByRole('button', { name: '加入這條要求' }).click()
    await editing.getByLabel('備註（會一起傳給師傅）').fill('先做主臥')
    await editing.getByRole('button', { name: '儲存', exact: true }).click()
    await expect(page.getByText('施工要求、設計師交代改了，告訴師傅')).toBeVisible()
    await expect(page.getByText('改了施工要求、設計師交代，師傅還沒看過')).toBeVisible()
    await apiCall(page, 'PUT', `/outlets/${outlets[0].id}`, { space: '客廳', kind: '雙插', quantity: 3, heightCm: 30, purpose: '電視櫃', note: '' })
    await page.reload()
    await expect(row.getByText('改了施工要求、設計師交代、開關插座，師傅還沒看過')).toBeVisible()
    await row.getByRole('button', { name: /^傳給師傅/ }).click()
    for (const line of ['施工要求：新增「完工拍照給我」', '施工要求：拿掉「先放樣再配管」', '設計師交代：「先做主臥」', '數量 2 改成 3', `/s/${token}`]) {
      await expectLinkText(page.getByRole('link', { name: '傳到 LINE' }), line)
    }
  })

  await test.step('the home page reminds the designer once', async () => {
    await openHome(page)
    await expect(page.getByText(/施工內容改了，師傅還沒看過/).first()).toBeVisible()
  })

  await test.step('confirming from the agenda does not count as having read it', async () => {
    await clientPage.goto(`/s/${agenda.token}`)
    const confirm = clientPage.getByRole('button', { name: '確認會到' })
    await confirm.click()
    await expect(confirm).toHaveCount(0)
    await page.goto(`/cases/${caseId}?tab=schedule`)
    await expect(row.getByText('改了施工要求、設計師交代、開關插座，師傅還沒看過')).toBeVisible()
  })

  await test.step('the case link shows what was added, changed and removed until the crew says so', async () => {
    await clientPage.goto(`/s/${token}`)
    await update.getByRole('heading', { name: '設計師改了內容' }).click()
    await expect(update.getByRole('listitem')).toHaveText(['新增「完工拍照給我」', '拿掉「先放樣再配管」', '原本「先做客廳」，改成「先做主臥」', '「客廳：雙插（電視櫃）」數量 2 改成 3'])
    await page.reload()
    await expect(row.getByText(/看過修改的內容/)).toBeVisible()
    await expect(unseen).toHaveCount(0)
    await clientPage.reload()
    await update.getByRole('heading', { name: '設計師改了內容' }).click()
    await update.getByRole('button', { name: '知道改了哪裡' }).click()
    await expect(update).toHaveCount(0)
    await clientPage.reload()
    await expect(clientPage.getByRole('region', { name: '施工要求' })).toBeVisible()
    await expect(update).toHaveCount(0)
  })

  expect(clientFailures).toEqual([])
  expect(failures).toEqual([])
  await client.close()
})
