import { expect, test } from './fixtures.ts'
import { logIn, openCrewForm, openPayAndNotes, typeTradeAndCrew } from './designer.ts'
import { apiCall, expectLinkText, failedApiCalls, openClient, taipeiDaysFromToday, uniqueSuffix } from './journey.ts'

test('the standards of a trade are saved once, go with the visit, and later changes are marked for the crew', async ({ page, browser }) => {
  const suffix = uniqueSuffix()
  const trade = `石材${suffix}`
  const failures = failedApiCalls(page)
  await logIn(page)
  const { id: caseId } = await apiCall<{ id: number }>(page, 'POST', '/cases', { name: `E2E 施工要求 ${suffix}`, clientName: '簡小姐' })

  await test.step('the designer adds a trade to the studio list', async () => {
    await page.goto('/studio')
    await page.getByText(/^還沒用到的 \d+ 項/).click()
    await page.getByRole('link', { name: /^各工種的施工要求/ }).click()
    await page.getByRole('button', { name: '＋ 新增工種' }).click()
    await page.getByLabel('工種', { exact: true }).fill(trade)
    await page.getByRole('textbox', { name: '第 1 條' }).fill('留縫 2 mm\n六面防護')
    await page.getByRole('textbox', { name: '第 2 條' }).press('End')
    await page.keyboard.press('Enter')
    await page.keyboard.type('先排版給我看')
    await page.getByRole('button', { name: '調整順序' }).click()
    await page.getByRole('button', { name: '上移：先排版給我看' }).click()
    await page.getByRole('button', { name: '儲存' }).click()
    await expect(page.getByText('已儲存，之後排工班會用新的清單')).toBeVisible()
    await expect(page.getByRole('button', { name: new RegExp(`^${trade} 3 條`) })).toBeFocused()
  })

  const field = page.getByRole('group', { name: '施工要求', exact: true })
  const assignmentId = await test.step('scheduling ticks them all; one is removed and one is added for this case', async () => {
    await page.goto(`/cases/${caseId}?tab=schedule`)
    await openCrewForm(page)
    await typeTradeAndCrew(page, trade, `阿石${suffix}`)
    await page.getByLabel('進場日').fill(taipeiDaysFromToday(0))
    await openPayAndNotes(page)
    await page.getByLabel('備註（會一起傳給師傅）').fill('先做玄關')
    await expect(field.getByRole('checkbox', { checked: true })).toHaveCount(3)
    await field.getByLabel('六面防護').uncheck()
    await field.getByLabel('加一條這次的要求').fill('主牆對花')
    await field.getByRole('button', { name: '加入這條要求' }).click()
    await page.getByRole('button', { name: '加入排程' }).click()
    await page.getByRole('button', { name: '傳給師傅' }).click()
    await expectLinkText(page.getByRole('link', { name: '傳到 LINE' }), '施工要求 3 條在連結裡。')
    const schedule: { id: number }[] = await (await page.request.get(`/api/cases/${caseId}/schedule`)).json()
    return schedule[0].id
  })

  const { token } = await apiCall<{ token: string }>(page, 'POST', `/schedule/${assignmentId}/link`)
  const { client, clientPage, clientFailures } = await openClient(browser)
  const standards = clientPage.getByRole('region', { name: '施工要求' })

  await test.step('the crew reads the numbered list and confirms', async () => {
    await clientPage.goto(`/s/${token}`)
    await expect(standards.getByRole('listitem')).toHaveText(['留縫 2 mm', '先排版給我看', '主牆對花'])
    await expect(clientPage.getByRole('region', { name: '注意事項' })).toContainText('先做玄關')
    await clientPage.getByRole('button', { name: '可以進場，確認' }).click()
    await expect(clientPage.getByText(/確認可以進場/)).toBeVisible()
  })

  await test.step('a line added afterwards is marked as new', async () => {
    await page.reload()
    await page.getByRole('button', { name: /^更多：/ }).click()
    await page.getByRole('menuitem', { name: '改期、編輯' }).click()
    await openPayAndNotes(page)
    const editing = page.getByRole('listitem').filter({ has: page.getByRole('button', { name: '取消' }) }).getByRole('group', { name: '施工要求', exact: true })
    await expect(editing.getByLabel('六面防護')).not.toBeChecked()
    await editing.getByLabel('加一條這次的要求').fill('轉角收邊先問我')
    await editing.getByRole('button', { name: '加入這條要求' }).click()
    await page.getByRole('button', { name: '儲存', exact: true }).click()
    await expect(page.getByRole('button', { name: /^更多：/ })).toBeVisible()
    await expect(page.getByText('施工要求改了，告訴師傅')).toBeVisible()
    await clientPage.reload()
    await expect(clientPage.getByRole('region', { name: '設計師改了內容' }).getByRole('listitem')).toHaveText(['新增「轉角收邊先問我」'])
    await expect(standards.getByRole('listitem').last()).toHaveText('新轉角收邊先問我')
  })

  await test.step('after the crew reports done the list folds, and the designer checks against it', async () => {
    await clientPage.getByRole('button', { name: '做完了，回報完工' }).click()
    await clientPage.getByRole('button', { name: '送出完工回報' }).click()
    await expect(standards.getByText('4 條', { exact: true })).toBeVisible()
    await expect(standards.getByText('留縫 2 mm')).toBeHidden()
    await page.reload()
    await page.getByText('對照施工要求 4 條').click()
    await expect(page.getByRole('region', { name: '完工確認' }).getByRole('listitem').first()).toHaveText('留縫 2 mm')
  })

  expect(clientFailures).toEqual([])
  expect(failures).toEqual([])
  await client.close()
})
