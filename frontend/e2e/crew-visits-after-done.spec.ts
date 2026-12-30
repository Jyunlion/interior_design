import { expect, test } from './fixtures.ts'
import { accessibilityChecker } from './accessibility.ts'
import { logIn } from './designer.ts'
import { apiCall, failedApiCalls, openClient, openFold, taipeiDaysFromToday, uniqueSuffix, worksEveryDay } from './journey.ts'

test('a finished visit stays on my schedule while the crew still has something to do', async ({ page, browser }) => {
  test.slow()
  const crewName = `阿木${uniqueSuffix()}`
  const caseName = `完工後 ${crewName}`
  const failures = failedApiCalls(page)
  await logIn(page)
  const { id: caseId } = await apiCall<{ id: number }>(page, 'POST', '/cases', { ...worksEveryDay, name: caseName, clientName: '林小姐' })
  const visit = { trade: '木作', crewName, startsOn: taipeiDaysFromToday(0), endsOn: taipeiDaysFromToday(1), note: '', sundayWork: true, standards: ['層板倒角'], photoList: [] }
  const { id: assignmentId } = await apiCall<{ id: number }>(page, 'POST', `/cases/${caseId}/schedule`, visit)
  const { token } = await apiCall<{ token: string }>(page, 'POST', `/schedule/${assignmentId}/link`)
  const contact = await apiCall<{ id: number }>(page, 'POST', '/crew-contacts', { name: crewName, trades: ['木作'], phone: '', lineId: '', note: '', aliases: [] })
  const agenda = await apiCall<{ token: string }>(page, 'POST', `/crew-contacts/${contact.id}/schedule-link`)
  const { client, clientPage: crew, clientFailures } = await openClient(browser)
  const accessible = accessibilityChecker(crew)
  const todo = crew.getByRole('region', { name: '做完了，還有事要處理' })

  await test.step('changed content is named on the upcoming visit', async () => {
    await crew.goto(`/s/${token}`)
    await expect(crew.getByRole('button', { name: '可以進場，確認' })).toBeVisible()
    await apiCall(page, 'PUT', `/schedule/${assignmentId}`, { ...visit, standards: ['層板倒角', '五金用緩衝'] })
    await crew.goto(`/s/${agenda.token}`)
    await expect(crew.getByText('設計師改了施工要求')).toBeVisible()
    await crew.getByRole('button', { name: '確認會到' }).click()
    await expect(crew.getByRole('button', { name: '確認會到' })).toHaveCount(0)
    await expect(crew.getByText('進行中', { exact: true })).toBeVisible()
  })

  await test.step('reporting done brings the result into view, and the visit is folded away', async () => {
    await crew.goto(`/s/${token}`)
    await crew.getByRole('button', { name: '做完了，回報完工' }).click()
    await crew.getByRole('button', { name: '送出完工回報' }).click()
    await expect(crew.getByText(/已於 .+ 回報完工$/)).toBeInViewport()
    await expect(crew.getByText('已回報完工', { exact: true })).toBeInViewport()
    await crew.goto(`/s/${agenda.token}`)
    await openFold(crew, '最近完工')
    await expect(crew.getByRole('link', { name: new RegExp(caseName) })).toHaveAttribute('href', `/s/${token}`)
    await expect(todo).toHaveCount(0)
  })

  await test.step('rework, a defect, a changed standard and a returned claim are said in one line', async () => {
    await apiCall(page, 'PUT', `/schedule/${assignmentId}`, { ...visit, standards: ['層板倒角', '五金用緩衝', '門片對縫'] })
    await apiCall(page, 'POST', `/schedule/${assignmentId}/rework`, { note: '門片重新對縫', photoIds: [] })
    await apiCall(page, 'POST', `/cases/${caseId}/punch-items`, { location: '主臥', description: '抽屜卡住', trade: '木作', photoIds: [] })
    await apiCall(page, 'POST', `/share/${token}/crew-claims`, { name: crewName, amount: 5000, description: '木作', photoIds: [], resubmittedFrom: null })
    const claims = (await (await page.request.get(`/api/cases/${caseId}/crew-claims`)).json()) as { id: number }[]
    await apiCall(page, 'POST', `/crew-claims/${claims[0].id}/return`, { reason: '扣掉材料' })
    await crew.reload()
    await expect(todo.getByText('設計師請您補做；1 項缺失要改善；設計師改了施工要求；1 筆請款被退回')).toBeVisible()
    await accessible.check('my schedule with unfinished business')
  })

  await test.step('the case link says the change once, inside the rework request', async () => {
    await todo.getByRole('link', { name: '打開進場連結' }).click()
    const request = crew.getByRole('region', { name: '設計師請您補做' })
    await expect(request.getByText('新增「門片對縫」')).toBeVisible()
    await expect(crew.getByText('新增「門片對縫」')).toHaveCount(1)
    await expect(crew.getByRole('button', { name: '知道改了哪裡' })).toHaveCount(0)
    await request.getByRole('button', { name: '補好了，回報補做完成' }).click()
    await request.getByRole('button', { name: '送出補做完成' }).click()
    await expect(crew.getByText(/回報補做完成，等設計師確認$/)).toBeInViewport()
    await crew.goto(`/s/${agenda.token}`)
    await expect(todo.getByText('1 項缺失要改善；1 筆請款被退回')).toBeVisible()
  })

  expect(clientFailures).toEqual([])
  expect(failures).toEqual([])
  await client.close()
})
