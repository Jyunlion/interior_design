import { expect, test } from './fixtures.ts'
import { accessibilityChecker } from './accessibility.ts'
import { homeTask, logIn, openHome } from './designer.ts'
import { answerSelections, apiCall, expectLinkText, failedApiCalls, linkText, openClient, taipeiDaysFromToday, uniqueSuffix, worksEveryDay } from './journey.ts'

test('designer orders what the client confirmed in one go, and learns when the client changes a choice afterwards', async ({ page, browser }) => {
  const suffix = uniqueSuffix()
  const caseName = `E2E 選材下訂 ${suffix}`
  const vendor = `大同建材${suffix}`
  const tile = `霧面灰 ${suffix}`
  const newTile = `亮面白 ${suffix}`
  const failures = failedApiCalls(page)
  const { check } = accessibilityChecker(page)
  await logIn(page)
  const { id: caseId } = await apiCall<{ id: number }>(page, 'POST', '/cases', { name: caseName, clientName: '林小姐', address: '台北市信義路 1 號', ...worksEveryDay })
  const casePath = `/cases/${caseId}`
  const add = (location: string, item: string, spec: string, trade: string, priceDelta: number | null = null) =>
    apiCall<{ id: number }>(page, 'POST', `${casePath}/selections`, { location, item, spec, note: '', trade, photoIds: [], priceDelta })
  await apiCall(page, 'POST', '/materials', { name: '地磚', spec: tile, trade: '泥作', vendor, unit: '坪', price: 1800, photoIds: [], leadDays: 14 })
  const choices = [
    await add('客浴', '地磚', tile, '泥作'),
    await add('客浴', '填縫劑', `淺灰 ${suffix}`, '泥作'),
    await add('客浴', '門檻', `人造石 ${suffix}`, '泥作', 3000),
    await add('客廳', '乳膠漆', `百合白 ${suffix}`, '油漆'),
  ].map(({ id }) => id)
  const { token } = await apiCall<{ token: string }>(page, 'POST', `${casePath}/selections-link`)
  await answerSelections(page, token, '林小姐', choices)
  const section = page.getByRole('region', { name: '選材下訂' })
  const orders = page.getByRole('region', { name: /材料下訂/ })

  await test.step('home stays quiet until a crew is scheduled, then links to the list', async () => {
    await openHome(page)
    await expect(page.locator('.case-card').filter({ hasText: caseName })).toBeVisible()
    await expect(homeTask(page, caseName, '選材該下訂')).toHaveCount(0)
    await apiCall(page, 'POST', `${casePath}/schedule`, { trade: '泥作工程', crewName: '阿土', startsOn: taipeiDaysFromToday(10), endsOn: taipeiDaysFromToday(14) })
    await openHome(page)
    await expect(homeTask(page, caseName, '選材該下訂：客浴 地磚')).toBeVisible()
    await page.goto(casePath)
    await page.getByRole('link', { name: /選材該下訂：客浴 地磚/ }).first().click()
    await expect(section.getByRole('button', { name: '收起' })).toBeVisible()
  })

  await test.step('the list is grouped by vendor, late first, and leaves the unsigned price unticked', async () => {
    await expect(section.getByRole('heading', { level: 3 })).toHaveText([vendor, '還不知道廠商'])
    await expect(section.getByText(/已晚 4 天（泥作 .*進場，交期 14 天）/)).toBeVisible()
    await expect(section.getByRole('checkbox', { name: /客浴・門檻/ })).not.toBeChecked()
    await expect(section.getByText('價差還沒簽，簽好再訂比較保險')).toBeVisible()
    await check('selections to order')
  })

  await test.step('a missing lead time is filled in on the spot', async () => {
    await section.getByRole('button', { name: '填交期：客浴・填縫劑' }).click()
    await section.getByLabel(/^平常訂了幾天會到/).fill('2')
    await section.getByRole('button', { name: '存交期' }).click()
    await expect(section.getByText(/交期 2 天/)).toBeVisible()
  })

  await test.step('what the crew brings is unticked, the rest is created once even on a double tap', async () => {
    await section.getByRole('checkbox', { name: /客浴・填縫劑/ }).uncheck()
    await section.getByRole('checkbox', { name: /客廳・乳膠漆/ }).uncheck()
    await section.getByRole('group', { name: '不訂的原因：客廳・乳膠漆' }).getByRole('button', { name: '之後再訂' }).click()
    await section.getByLabel('數量／備註：客浴・地磚').fill('客浴、40 箱')
    await section.getByRole('button', { name: '建立 1 筆下訂，1 項師傅自備' }).dblclick()
    await expect(orders.getByRole('button', { name: new RegExp(`^地磚 ${tile}`) })).toHaveCount(1)
    await expect(section).toHaveCount(0)
    await page.getByRole('button', { name: /2 項選好了，報價簽完再下訂/ }).click()
    await page.getByRole('button', { name: '去下訂', exact: true }).click()
    await expect(section.getByRole('heading', { name: '還沒下訂 2 項' })).toBeVisible()
    await expect(section.getByText('師傅自備 1 項')).toBeVisible()
    await section.getByRole('button', { name: '收起' }).click()
  })

  await test.step('the LINE text for the vendor lists the item without the client or a price', async () => {
    const message = orders.getByRole('link', { name: `LINE 下訂：${vendor}` })
    await expectLinkText(message, `1. 地磚 ${tile}（客浴、40 箱）`)
    const text = await linkText(message)
    expect(text).toContain('送貨地點：台北市信義路 1 號')
    expect(text).not.toMatch(/林小姐|E2E 選材下訂|1,?800|NT\$/)
    await check('orders to send to vendors')
  })

  await test.step('the order says when the client is choosing again and what they changed to', async () => {
    const again = await add('客浴', '地磚', newTile, '泥作')
    await page.goto(`${casePath}?tab=selections`)
    await expect(orders.getByText('業主還在重選這項，先跟廠商說暫緩')).toBeVisible()
    await answerSelections(page, token, '林小姐', [again.id])
    await page.reload()
    await expect(orders.getByText(`業主改選「${newTile}」，要跟廠商改單`)).toBeVisible()
    await page.getByRole('button', { name: /項選好了，報價簽完再下訂/ }).click()
    await page.getByRole('button', { name: '去下訂', exact: true }).click()
    await expect(section.getByText(new RegExp(`這項訂過「地磚 ${tile}」`))).toBeVisible()
    await expect(section.getByRole('checkbox', { name: /客浴・地磚/ })).not.toBeChecked()
  })

  await test.step('neither the client nor the crew sees the vendor or the lead time', async () => {
    const schedule = await page.request.get(`/api${casePath}/schedule`)
    const [crew] = (await schedule.json()) as { id: number }[]
    const crewLink = await apiCall<{ token: string }>(page, 'POST', `/schedule/${crew.id}/link`)
    const { client, clientPage, clientFailures } = await openClient(browser)
    for (const link of [token, crewLink.token]) {
      const answer = clientPage.waitForResponse((response) => response.url().includes(`/api/share/${link}`))
      await clientPage.goto(`/s/${link}`)
      const body = await (await answer).text()
      expect(body).toContain(newTile)
      expect(body).not.toMatch(new RegExp(`${vendor}|leadDays|orderBy|1800`))
    }
    expect(clientFailures).toEqual([])
    await client.close()
  })

  expect(failures).toEqual([])
})
