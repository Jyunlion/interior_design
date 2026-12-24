import { expect, test } from './fixtures.ts'
import { logIn } from './designer.ts'
import { apiCall, expectLinkText, expectNoSidewaysScroll, failedApiCalls, openClient, seedConfirmedQuote, taipeiDaysFromToday, taipeiToday, uniqueSuffix, worksEveryDay } from './journey.ts'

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
    const message = row.getByRole('link', { name: '傳到 LINE' })
    await expectLinkText(message, `原本 ${monthDay(confirmed)}（`)
    await expectLinkText(message, `改成 ${monthDay(moved)}（`)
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
    await apiCall(page, 'POST', `/share/${crewLink.token}/done`, { name: crewName, note: '', photoIds: [], unfinishedItemKeys: [], handoffNote: '', handoffPhotoIds: [], photosMissingReason: '改天補拍' })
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

test('designer moves a visit on the two-week board and the crew sees the new date', async ({ page, browser }) => {
  const suffix = uniqueSuffix()
  const crewName = `阿土${suffix}`
  const [starts, moved] = [taipeiDaysFromToday(1), taipeiDaysFromToday(2)]
  await logIn(page)
  const ids: number[] = []
  for (const site of ['甲', '乙']) {
    const { id } = await apiCall<{ id: number }>(page, 'POST', '/cases', { name: `看板${site}${suffix}`, ...worksEveryDay })
    ids.push(id)
  }
  const visit = { trade: '泥作', crewName, crewPhone: '', startsOn: starts, endsOn: starts, note: '', sundayWork: true, agreedPay: null, dayRate: null }
  const first = await apiCall<{ id: number }>(page, 'POST', `/cases/${ids[0]}/schedule`, visit)
  await apiCall(page, 'POST', `/cases/${ids[1]}/schedule`, visit)
  const { token } = await apiCall<{ token: string }>(page, 'POST', `/schedule/${first.id}/link`)
  const { client, clientPage } = await openClient(browser)
  await clientPage.goto(`/s/${token}`)
  await clientPage.getByRole('button', { name: '可以進場，確認' }).click()
  await expect(clientPage.getByText('已確認進場')).toBeVisible()

  await page.goto('/schedule')
  const bar = page.getByRole('button', { name: new RegExp(`^泥作，${crewName}，看板甲`) })
  await expect(bar).toHaveAccessibleName(new RegExp(`撞期，也排在看板乙${suffix}`))
  await expectNoSidewaysScroll(page)
  await bar.click()
  const sheet = page.getByRole('dialog', { name: `泥作・${crewName}` })
  await sheet.getByRole('button', { name: '延後一天' }).click()
  await sheet.getByRole('button', { name: '儲存新日期' }).click()
  await expect(sheet.getByText(/^✓ 已改到/)).toBeVisible()
  await expectLinkText(sheet.getByRole('link', { name: '傳到 LINE' }), '重新確認')
  await sheet.getByRole('button', { name: '關閉' }).click()
  await expect(bar).toBeFocused()
  await expect(bar).not.toHaveAccessibleName(/撞期/)

  await clientPage.reload()
  await expect(clientPage.getByText(`日期改了：原本 ${monthDay(starts)}，改成 ${monthDay(moved)}，請重新確認`)).toBeVisible()
  await client.close()

  await page.getByRole('link', { name: `看板乙${suffix} ${monthDay(moved)}`, exact: false }).click()
  await expect(page.getByRole('group', { name: '排工班' }).getByLabel('進場日')).toHaveValue(moved)
})

test('designer shifts every later trade from the board, takes it back, and tells each crew the second time', async ({ page, browser }) => {
  const suffix = uniqueSuffix()
  const day = (count: number) => taipeiDaysFromToday(count)
  await logIn(page)
  const { id: caseId } = await apiCall<{ id: number }>(page, 'POST', '/cases', { name: `順延${suffix}`, ...worksEveryDay })
  const book = (trade: string, crewName: string, startsOn: string, endsOn: string) =>
    apiCall<{ id: number }>(page, 'POST', `/cases/${caseId}/schedule`, { trade, crewName, crewPhone: '', startsOn, endsOn, note: '', sundayWork: true, agreedPay: null, dayRate: null })
  await book('泥作', `阿土${suffix}`, day(1), day(2))
  const carpenter = await book('木作', `阿華${suffix}`, day(3), day(5))
  await book('油漆', `阿漆${suffix}`, day(6), day(7))
  const { token } = await apiCall<{ token: string }>(page, 'POST', `/schedule/${carpenter.id}/link`)
  const { client, clientPage } = await openClient(browser)
  await clientPage.goto(`/s/${token}`)
  await clientPage.getByRole('button', { name: '可以進場，確認' }).click()
  await expect(clientPage.getByRole('region', { name: '進場資訊' }).getByText('已確認進場')).toBeVisible()

  async function shiftByOneDay() {
    await page.getByRole('button', { name: new RegExp(`^泥作，阿土${suffix}`) }).click()
    await page.getByRole('dialog', { name: `泥作・阿土${suffix}` }).getByRole('button', { name: '延後一天' }).click()
    await page.getByRole('button', { name: '後面的一起順延' }).click()
    const sheet = page.getByRole('dialog', { name: '後面的一起順延' })
    await expect(sheet.getByRole('checkbox', { name: `木作・阿華${suffix}` })).toBeChecked()
    await expect(sheet.getByRole('region', { name: '後面的' })).toContainText(monthDay(day(4)))
    await expect(sheet.getByRole('button', { name: '改 3 組的日期' })).toBeInViewport({ ratio: 1 })
    await sheet.getByRole('button', { name: '改 3 組的日期' }).click()
  }

  const notify = page.getByRole('dialog', { name: '通知新日期' })
  await page.goto('/schedule')

  await test.step('undo brings the dates and the confirmation back', async () => {
    await shiftByOneDay()
    await notify.getByRole('button', { name: '復原' }).click()
    await expect(notify.getByText('✓ 已復原，日期都改回來了')).toBeVisible()
    await clientPage.reload()
    await expect(clientPage.getByRole('region', { name: '進場資訊' }).getByText('已確認進場')).toBeVisible()
    await notify.getByRole('button', { name: '好', exact: true }).click()
  })

  await test.step('the crew sees old and new dates, and the list knows who is left', async () => {
    await shiftByOneDay()
    await expect(notify.getByText('還有 3 位沒傳')).toBeVisible()
    await expectLinkText(notify.getByRole('link', { name: `傳 LINE給阿華${suffix}` }), `改成 ${monthDay(day(4))}`)
    await clientPage.reload()
    await expect(clientPage.getByText('日期改了：')).toContainText(`改成 ${monthDay(day(4))}`)
    await clientPage.getByRole('button', { name: '可以進場，確認' }).click()
    await expect(clientPage.getByRole('region', { name: '進場資訊' }).getByText('已確認進場')).toBeVisible()
    await notify.getByRole('button', { name: '關閉' }).click()
    await page.goto(`/cases/${caseId}?tab=schedule`)
    await page.getByRole('button', { name: `繼續通知：順延${suffix}` }).click()
    await expect(notify.getByText('✓ 師傅已確認')).toBeVisible()
    await expect(notify.getByText('還有 2 位沒傳')).toBeVisible()
    await expectNoSidewaysScroll(page)
  })
  await client.close()
})
