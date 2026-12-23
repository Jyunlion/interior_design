import { expect, test } from './fixtures.ts'
import { accessibilityChecker } from './accessibility.ts'
import { logIn } from './designer.ts'
import { apiCall, failedApiCalls, openClient, taipeiDaysFromToday, uniqueSuffix } from './journey.ts'

const photo = {
  name: 'pipe.png',
  mimeType: 'image/png',
  buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64'),
}

test('a visit past its last day asks for the report, takes more days, and lets a wrong photo be undone', async ({ page, browser }) => {
  const crewName = `阿防${uniqueSuffix()}`
  const failures = failedApiCalls(page)
  await logIn(page)
  const { id: caseId } = await apiCall<{ id: number }>(page, 'POST', '/cases', { name: `過期 ${crewName}`, clientName: '林小姐' })
  const { id: assignmentId } = await apiCall<{ id: number }>(page, 'POST', `/cases/${caseId}/schedule`, {
    trade: '防水', crewName, startsOn: taipeiDaysFromToday(-4), endsOn: taipeiDaysFromToday(-2), note: '', photoList: ['防水層與轉角', '試水水位'],
  })
  const { token } = await apiCall<{ token: string }>(page, 'POST', `/schedule/${assignmentId}/link`)
  const contact = await apiCall<{ id: number }>(page, 'POST', '/crew-contacts', { name: crewName, trades: ['防水'], phone: '', lineId: '', note: '', aliases: [] })
  const agenda = await apiCall<{ token: string }>(page, 'POST', `/crew-contacts/${contact.id}/schedule-link`)
  const { client, clientPage: crew, clientFailures } = await openClient(browser)
  const accessible = accessibilityChecker(crew)
  const late = crew.getByRole('region', { name: '日期過了，做完了嗎？' })
  const report = crew.getByRole('button', { name: '做完了，回報完工' })

  await test.step('my schedule asks first, and the case link leads with reporting done', async () => {
    await crew.goto(`/s/${agenda.token}`)
    await expect(late.getByRole('link', { name: '回報完工，或說還要幾天' })).toBeInViewport({ ratio: 1 })
    await accessible.check('my schedule with a late visit')
    await late.getByRole('link', { name: '回報完工，或說還要幾天' }).click()
    await expect(report).toBeInViewport({ ratio: 1 })
    await expect(crew.getByRole('button', { name: '可以進場，確認' })).toHaveCount(0)
  })

  await test.step('more days need only the finish date', async () => {
    await crew.getByRole('button', { name: '還沒做完，要多幾天' }).click()
    await crew.getByLabel('哪一天做得完').fill(taipeiDaysFromToday(2))
    await crew.getByRole('button', { name: '材料未到' }).click()
    await accessible.check('asking for more days')
    await crew.getByRole('button', { name: '送出改期需求' }).click()
    await expect(crew.getByRole('region', { name: '改期需求' })).toBeVisible()
    await crew.goto(`/s/${agenda.token}`)
    await expect(late.getByText('改期申請中')).toBeVisible()
  })

  await test.step('a wrong photo can be deleted after a reload, until the designer confirms', async () => {
    await crew.goto(`/s/${token}`)
    await crew.getByText('還差 2 項', { exact: true }).click()
    await crew.getByLabel('拍照：防水層與轉角').setInputFiles(photo)
    await expect(crew.getByText('還差 1 項', { exact: true })).toBeVisible()
    await crew.reload()
    await crew.getByText('還差 1 項', { exact: true }).click()
    await crew.getByRole('button', { name: '刪除防水層與轉角照片' }).click()
    await expect(crew.getByRole('alertdialog', { name: '刪除防水層與轉角照片' })).toBeInViewport({ ratio: 1 })
    await accessible.check('deleting a wrong photo')
    await crew.getByRole('button', { name: '確定刪除' }).click()
    await expect(crew.getByText('還差 2 項', { exact: true })).toBeVisible()
    await crew.getByLabel('拍照：防水層與轉角').setInputFiles(photo)
    await expect(crew.getByText('還差 1 項', { exact: true })).toBeVisible()
    await report.click()
    await crew.getByRole('button', { name: '送出完工回報' }).click()
    await crew.getByRole('button', { name: '改天補拍' }).click()
    await crew.getByRole('button', { name: '確定回報' }).click()
    await expect(crew.getByText(/已於 .+ 回報完工$/)).toBeVisible()
    await crew.reload()
    await expect(crew.getByRole('button', { name: '刪除防水層與轉角照片' })).toBeVisible()
    await apiCall(page, 'PUT', `/schedule/${assignmentId}/done-confirmed`, { confirmed: true })
    await crew.reload()
    await expect(crew.getByRole('button', { name: '刪除防水層與轉角照片' })).toHaveCount(0)
    await crew.goto(`/s/${agenda.token}`)
    await expect(late).toHaveCount(0)
  })

  expect(clientFailures).toEqual([])
  expect(failures).toEqual([])
  await client.close()
})
