import { expect, test } from './fixtures.ts'
import { logIn } from './designer.ts'
import { apiCall, failedApiCalls, openClient, seedConfirmedQuote, taipeiDaysFromToday, taipeiToday, uniqueSuffix } from './journey.ts'

function monthDay(isoDate: string): string {
  const [, month, day] = isoDate.split('-').map(Number)
  return `${month}/${day}`
}

test('crew sees what the date was after the designer moves it, confirms again, finishes and claims from the reopened link', async ({ page, browser }) => {
  const suffix = uniqueSuffix()
  const crewName = `阿強${suffix}`
  const confirmed = taipeiDaysFromToday(9)
  const moved = taipeiDaysFromToday(4)
  const changeText = `日期改了：原本 ${monthDay(confirmed)}，改成 ${monthDay(moved)}，請重新確認`
  const designerFailures = failedApiCalls(page)
  await logIn(page)
  const caseId = await seedConfirmedQuote(page, `E2E 磁磚改期 ${suffix}`, [{ trade: '磁磚', name: '浴室地壁磚', unit: '坪', quantity: 4, unitPrice: 9000 }], '新北市板橋區文化路一段 10 號')
  const input = { trade: '磁磚', crewName, crewPhone: '', startsOn: confirmed, endsOn: confirmed, note: '', sundayWork: false, agreedPay: 36000, dayRate: null, photoList: ['防水層'] }
  const assignment = await apiCall<{ id: number }>(page, 'POST', `/cases/${caseId}/schedule`, input)
  const crewLink = await apiCall<{ token: string }>(page, 'POST', `/schedule/${assignment.id}/link`)
  const contact = await apiCall<{ id: number }>(page, 'POST', '/crew-contacts', { name: crewName, trades: ['磁磚'], phone: '', lineId: '', note: '', aliases: [] })
  const schedule = await apiCall<{ token: string }>(page, 'POST', `/crew-contacts/${contact.id}/schedule-link`)
  const { client: crew, clientPage: crewPage, clientFailures: crewFailures } = await openClient(browser)

  await test.step('crew confirms the first date', async () => {
    await crewPage.goto(`/s/${crewLink.token}`)
    await crewPage.getByRole('button', { name: '可以進場，確認' }).click()
    await expect(crewPage.getByText('已確認進場')).toBeVisible()
  })

  const row = page.locator(`#schedule-${assignment.id}`)
  await test.step('designer moves the date and gets the LINE text with both dates', async () => {
    await page.goto(`/cases/${caseId}?tab=schedule`)
    await row.getByRole('button', { name: /^更多/ }).click()
    await row.getByRole('menuitem', { name: '改期、編輯' }).click()
    const form = page.locator('form').filter({ has: page.getByRole('button', { name: '儲存' }) })
    await form.getByLabel('進場日').fill(moved)
    await form.getByLabel('完成日（選填）').fill(moved)
    await form.getByRole('button', { name: '儲存' }).click()
    await expect(row.getByText('日期改了，告訴師傅')).toBeVisible()
    const message = decodeURIComponent((await row.getByRole('link', { name: '傳到 LINE' }).getAttribute('href')) ?? '')
    expect(message).toContain(`原本 ${monthDay(confirmed)}（`)
    expect(message).toContain(`改成 ${monthDay(moved)}（`)
    await expect(row.getByText(`日期改成 ${monthDay(moved)}，師傅還沒看過新日期`)).toBeVisible()
  })

  await test.step('both crew links name the old date until the crew confirms', async () => {
    await crewPage.goto(`/s/${schedule.token}`)
    await expect(crewPage.getByText(changeText)).toBeVisible()
    await crewPage.goto(`/s/${crewLink.token}`)
    await expect(crewPage.getByText(changeText)).toBeVisible()
    await page.reload()
    await expect(row.getByText(/看過新日期，還沒確認進場/)).toBeVisible()
    await crewPage.setViewportSize({ width: 360, height: 640 })
    await expect(crewPage.getByRole('button', { name: '可以進場，確認' })).toBeInViewport({ ratio: 1 })
    await crewPage.getByRole('button', { name: '可以進場，確認' }).click()
    await expect(crewPage.getByText('已確認進場')).toBeVisible()
    await expect(crewPage.getByText(/日期改了/)).toHaveCount(0)
    await crewPage.goto(`/s/${schedule.token}`)
    await expect(crewPage.getByText('已確認進場')).toBeVisible()
    await expect(crewPage.getByText(/日期改了/)).toHaveCount(0)
  })

  await test.step('after finishing with photos missing the claim stays right under the photos and needs no details', async () => {
    const today = taipeiToday()
    await apiCall(page, 'PUT', `/schedule/${assignment.id}`, { ...input, startsOn: today, endsOn: today })
    await apiCall(page, 'POST', `/share/${crewLink.token}/done`, { name: crewName, note: '', photoIds: [], unfinishedItemKeys: [], handoffNote: '', handoffPhotoIds: [], photosMissingReason: '已經貼磚' })
    await crewPage.goto(`/s/${crewLink.token}`)
    const claim = crewPage.getByRole('button', { name: /^請款，還可請/ })
    await expect(claim).toBeVisible()
    const photos = await crewPage.getByText('封起來前要拍').first().boundingBox()
    const claimBox = await claim.boundingBox()
    const report = await crewPage.getByText(/已於 .+ 回報完工/).boundingBox()
    expect(claimBox?.y ?? 0).toBeGreaterThan(photos?.y ?? Infinity)
    expect(claimBox?.y ?? Infinity).toBeLessThan(report?.y ?? 0)
    await claim.click()
    const form = crewPage.getByRole('form', { name: '回報請款' })
    await expect(form.getByLabel('明細（選填）')).toHaveValue('')
    await form.getByRole('button', { name: '送給設計師核對' }).click()
    await expect(form).toHaveCount(0)
    await expect(crewPage.getByRole('button', { name: /^請款，還可請/ })).toHaveCount(0)
    await crewPage.getByRole('region', { name: '請款', exact: true }).getByText('請款', { exact: true }).click()
    await expect(crewPage.getByText('磁磚議定工錢')).toBeVisible()
  })

  await crew.close()
  expect(designerFailures).toEqual([])
  expect(crewFailures).toEqual([])
})
