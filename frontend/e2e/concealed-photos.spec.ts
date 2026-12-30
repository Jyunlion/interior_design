import { expect, test } from './fixtures.ts'
import { logIn, openCrewForm, openPayAndNotes, typeCrew, typeTradeAndCrew } from './designer.ts'
import { apiCall, expectLinkText, failedApiCalls, openClient, taipeiDaysFromToday, uniqueSuffix } from './journey.ts'

const photo = {
  name: 'pipe.png',
  mimeType: 'image/png',
  buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64'),
}

test('waterproofing is photographed item by item before the tiles cover it, and is found again later', { tag: '@iphone' }, async ({ page, browser }) => {
  const suffix = uniqueSuffix()
  const failures = failedApiCalls(page)
  await logIn(page)
  const { id: caseId } = await apiCall<{ id: number }>(page, 'POST', '/cases', { name: `E2E 隱蔽照片 ${suffix}`, clientName: '簡小姐' })
  const tiler = await apiCall<{ id: number }>(page, 'POST', `/cases/${caseId}/schedule`, {
    trade: '泥作', crewName: '阿泥', crewPhone: '', startsOn: taipeiDaysFromToday(3), endsOn: taipeiDaysFromToday(5), note: '',
  })
  const progress = await apiCall<{ token: string }>(page, 'POST', `/cases/${caseId}/progress-link`)

  const crewPath = await test.step('scheduling a waterproofer fills in the photo list, and the designer edits it', async () => {
    await page.goto(`/cases/${caseId}?tab=schedule`)
    await openCrewForm(page)
    await typeTradeAndCrew(page, '油漆')
    await expect(page.getByRole('group', { name: '封起來前要拍的照片' })).toHaveCount(0)
    await page.getByLabel('工種', { exact: true }).fill('防水')
    await typeCrew(page, `阿防${suffix}`)
    await openPayAndNotes(page)
    await page.getByLabel('進場日').fill(taipeiDaysFromToday(0))
    const list = page.getByRole('group', { name: '封起來前要拍的照片' })
    await expect(list.getByRole('button', { name: '防水層與轉角' })).toHaveAttribute('aria-pressed', 'true')
    await list.getByRole('button', { name: '試水水位' }).click()
    await list.getByLabel('加一項要拍的').fill('門檻收邊')
    await list.getByRole('button', { name: '加入' }).click()
    await expect(list.getByText('師傅在連結裡會看到這 3 項')).toBeVisible()
    await page.getByRole('button', { name: '加入排程' }).click()
    await expect(page.getByText(/要拍 3 項照片/)).toBeVisible()
    const schedule: { id: number; trade: string }[] = await (await page.request.get(`/api/cases/${caseId}/schedule`)).json()
    const link = await apiCall<{ token: string }>(page, 'POST', `/schedule/${schedule.find((entry) => entry.trade === '防水')?.id}/link`)
    return `/s/${link.token}`
  })

  await test.step('the crew photographs one item and says why the others are missing', async () => {
    const { client, clientPage, clientFailures } = await openClient(browser)
    await clientPage.setViewportSize({ width: 360, height: 640 })
    await clientPage.goto(crewPath)
    await expect(clientPage.getByRole('button', { name: '可以進場，確認' })).toBeInViewport({ ratio: 1 })
    await expect(clientPage.getByText('還差 3 項', { exact: true })).toBeVisible()
    await clientPage.getByRole('button', { name: '可以進場，確認' }).click()
    await expect(clientPage.getByText(/確認可以進場/)).toBeVisible()
    await expect(clientPage.getByText('還差 3 項', { exact: true })).toBeVisible()
    await clientPage.getByLabel('拍照：防水層與轉角').setInputFiles(photo)
    await expect(clientPage.getByText('還差 2 項', { exact: true })).toBeVisible()
    await clientPage.getByRole('button', { name: '做完了，回報完工' }).click()
    await clientPage.getByRole('button', { name: '送出完工回報' }).click()
    const ask = clientPage.getByRole('alertdialog', { name: '確認回報完工' })
    await expect(ask.getByText('還有 2 項沒拍：管線根部與地排、門檻收邊')).toBeVisible()
    await ask.getByRole('button', { name: '改天補拍' }).click()
    await ask.getByRole('button', { name: '確定回報' }).click()
    await expect(clientPage.getByText(/回報完工/).first()).toBeVisible()
    expect(clientFailures).toEqual([])
    await client.close()
  })

  const { client: tilerContext, clientPage: tilerPage } = await openClient(browser)
  const holdForTiler = tilerPage.getByRole('region', { name: '先不要做' })

  await test.step('notifying the tiler and confirming the work first name the missing photos, and the tiler is told to wait', async () => {
    await page.goto(`/cases/${caseId}?tab=schedule`)
    await page.getByRole('button', { name: '確認完工' }).click()
    const ask = page.getByRole('alertdialog', { name: '照片還沒拍齊' })
    await expect(ask.getByText('防水還有 2 項沒拍照：管線根部與地排、門檻收邊')).toBeVisible()
    await ask.getByRole('button', { name: '先不確認' }).click()
    await page.getByRole('button', { name: '通知下一個工種：泥作' }).click()
    await ask.getByRole('button', { name: '仍要通知' }).click()
    await expectLinkText(page.getByRole('link', { name: '傳到 LINE' }), '先別蓋上去，等我通知。防水還沒拍照：管線根部與地排、門檻收邊')
    const { token } = await apiCall<{ token: string }>(page, 'POST', `/schedule/${tiler.id}/link`)
    await tilerPage.goto(`/s/${token}`)
    await expect(holdForTiler.getByText('防水還沒拍照：管線根部與地排、門檻收邊')).toBeVisible()
  })

  await test.step('the notice left open follows the photo list without a reload', async () => {
    const notice = page.getByRole('link', { name: '傳到 LINE' })
    const mark = async (action: string) => page.getByRole('button', { name: `${action}：門檻收邊` }).click()
    await page.getByText(/封起來前要拍 1\/3/).click()
    await mark('不用拍')
    await expectLinkText(notice, '防水還沒拍照：管線根部與地排\n')
    await mark('改回要拍')
    await expectLinkText(notice, '防水還沒拍照：管線根部與地排、門檻收邊')
  })

  await test.step('the tiler entry check warns until the designer adds a photo and waives the rest', async () => {
    await page.goto(`/cases/${caseId}?tab=schedule#schedule-${tiler.id}`)
    await page.reload()
    const gaps = page.getByRole('region', { name: '泥作進場前還缺' })
    await expect(gaps.getByText('前面的防水還有 2 項沒拍，封起來就看不到：管線根部與地排、門檻收邊')).toBeVisible()
    await gaps.getByRole('link', { name: '補照片' }).click()
    await expect(page.getByText('師傅沒拍的原因：改天補拍')).toBeVisible()
    await page.getByLabel('加照片：管線根部與地排').setInputFiles(photo)
    await page.locator(`#schedule-${tiler.id}`).getByText(/^還要準備 \d+ 件$/).click()
    await expect(gaps.getByText(/還有 1 項沒拍/)).toBeVisible()
    await page.getByRole('button', { name: '不用拍：門檻收邊' }).click()
    await expect(page.getByText(/封起來前要拍 2\/2/)).toBeVisible()
    await expect(gaps.getByText(/沒拍/)).toHaveCount(0)
    await tilerPage.reload()
    await expect(tilerPage.getByRole('region', { name: '進場資訊' })).toBeVisible()
    await expect(holdForTiler).toHaveCount(0)
    await tilerContext.close()
  })

  await test.step('the photos are grouped by item, and the client sees them only once they are in a log', async () => {
    const photosSeen = async () => (await (await page.request.get(`/api/share/${progress.token}`)).json()).progress.siteLogs.flatMap((log: { photoIds: number[] }) => log.photoIds)
    await page.goto(`/cases/${caseId}?tab=logs`)
    await page.getByRole('button', { name: /^更多/ }).last().click()
    await page.getByText('隱蔽工程照片', { exact: false }).first().click()
    await expect(page.getByRole('region', { name: '防水・防水層與轉角' }).getByRole('img')).toHaveCount(1)
    await expect(page.getByRole('link', { name: '下載全部照片（zip）' })).toBeVisible()
    expect(await photosSeen()).toEqual([])
    await page.getByRole('link', { name: '寫今日日誌' }).click()
    await page.getByRole('button', { name: /防水（阿防.*隱蔽工程・2 張照片/ }).click()
    await expect(page.getByRole('checkbox', { name: /隱蔽工程/ })).toBeChecked()
    await page.getByRole('button', { name: '儲存日誌' }).click()
    await expect(page.getByText('防水：封起來前已拍照（管線根部與地排、防水層與轉角）')).toBeVisible()
    await expect.poll(photosSeen).toHaveLength(2)
  })

  expect(failures).toEqual([])
})
