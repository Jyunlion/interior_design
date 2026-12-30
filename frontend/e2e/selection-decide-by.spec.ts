import { expect, test } from './fixtures.ts'
import { accessibilityChecker } from './accessibility.ts'
import { backToSelections, homeTask, logIn, openHome, openSelection } from './designer.ts'
import { apiCall, expectLinkText, failedApiCalls, openClient, taipeiDaysFromToday, uniqueSuffix, worksEveryDay } from './journey.ts'

function dayText(iso: string): string {
  const [year, month, day] = iso.split('-').map(Number)
  return `${month}/${day}（${'日一二三四五六'[new Date(Date.UTC(year, month - 1, day)).getUTCDay()]}）`
}

test('the client is told when to decide each selection, sees the day move with the schedule, and can still answer an open page', async ({ page, browser }) => {
  const suffix = uniqueSuffix()
  const caseName = `E2E 選材期限 ${suffix}`
  const tile = `霧面灰 ${suffix}`
  const failures = failedApiCalls(page)
  const { check } = accessibilityChecker(page)
  await logIn(page)
  const { id: caseId } = await apiCall<{ id: number }>(page, 'POST', '/cases', { ...worksEveryDay, name: caseName, clientName: '林小姐' })
  const casePath = `/cases/${caseId}`
  const add = (location: string, item: string, spec: string, trade: string) =>
    apiCall<{ id: number }>(page, 'POST', `${casePath}/selections`, { location, item, spec, note: '', trade, photoIds: [], priceDelta: null })
  await apiCall(page, 'POST', '/materials', { name: '地磚', spec: tile, trade: '泥作', vendor: '', unit: '坪', price: 1800, photoIds: [], leadDays: 14 })
  await add('客浴', '鏡櫃', `白 ${suffix}`, '木作')
  await add('客浴', '地磚', tile, '泥作')
  const { id: crewId } = await apiCall<{ id: number }>(page, 'POST', `${casePath}/schedule`, { trade: '泥作工程', crewName: '阿土', startsOn: taipeiDaysFromToday(20), endsOn: taipeiDaysFromToday(22) })
  const { token } = await apiCall<{ token: string }>(page, 'POST', `${casePath}/selections-link`)
  const progress = await apiCall<{ token: string }>(page, 'POST', `${casePath}/progress-link`)
  const firstDay = dayText(taipeiDaysFromToday(3))
  const movedDay = dayText(taipeiDaysFromToday(5))
  const ownDay = dayText(taipeiDaysFromToday(4))
  const { client, clientPage, clientFailures } = await openClient(browser)
  const items = clientPage.getByRole('group', { name: /請/ })
  const todo = clientPage.getByRole('region', { name: /待您處理/ }).getByRole('link', { name: /確認選材/ })

  await test.step('the client sees the day on both pages, dated items first', async () => {
    await clientPage.goto(`/s/${progress.token}`)
    await expect(todo).toContainText(`客浴・地磚還有 1 項請在 ${firstDay}前決定，要先訂貨`)
    await expect(todo).not.toContainText('鏡櫃')
    await clientPage.goto(`/s/${token}`)
    await expect(items.first()).toContainText(`請在 ${firstDay}前決定，地磚要先訂貨`)
    await expect(items.nth(1)).toContainText('客浴・鏡櫃')
    await expect(items.nth(1)).not.toContainText('前決定')
  })

  await test.step('the designer is reminded on the home and case pages, and the LINE text names the item', async () => {
    await openHome(page)
    await expect(homeTask(page, caseName, `客浴・地磚 ${firstDay}前要決定`)).toBeVisible()
    await page.goto(casePath)
    await page.getByRole('button', { name: /等業主確認選材.*客浴・地磚要先決定/ }).click()
    const waiting = page.getByRole('region', { name: /等業主處理/ })
    await expect(waiting.getByText(`客浴・地磚 ${firstDay}前要決定`)).toBeVisible()
    await expectLinkText(waiting.getByRole('link', { name: 'LINE 提醒業主' }), `1. 客浴 地磚：${firstDay}`)
    await check('case page with a selection to decide')
  })

  await test.step('the day follows the schedule and says what it was', async () => {
    await apiCall(page, 'PUT', `/schedule/${crewId}`, { trade: '泥作工程', crewName: '阿土', startsOn: taipeiDaysFromToday(22), endsOn: taipeiDaysFromToday(24) })
    await clientPage.goto(`/s/${progress.token}`)
    await expect(todo).toContainText(`請在 ${movedDay}前決定，要先訂貨`)
    await expect(todo).not.toContainText(firstDay)
    await clientPage.goto(`/s/${token}`)
    await expect(items.first()).toContainText(`日期改了，${firstDay}改成 ${movedDay}`)
    await accessibilityChecker(clientPage).check('selections with a day to decide')
  })

  await test.step('the designer sets another day, and the page the client already opened still submits', async () => {
    await page.goto(`${casePath}?tab=selections`)
    await openSelection(page, '客浴・鏡櫃')
    await expect(page.getByText('沒有決定期限（還沒排木作進場）')).toBeVisible()
    await page.getByRole('button', { name: '下一項：客浴・地磚' }).click()
    await page.getByRole('button', { name: '改期限：客浴・地磚' }).click()
    await page.getByLabel('請業主在哪天前決定').fill(taipeiDaysFromToday(4))
    await check('editing the day to decide')
    await page.getByRole('button', { name: '存期限' }).click()
    await expect(page.getByText(`請業主 ${ownDay}前決定`)).toBeVisible()
    await items.first().getByRole('radio', { name: /就用這個/ }).check()
    await clientPage.getByLabel('您的姓名').fill('林小姐')
    await clientPage.getByRole('button', { name: '先送出已回覆的 1 項' }).click()
    await expect(clientPage.getByText('您確認了 1 項：')).toBeVisible()
  })

  await test.step('a new item asks how long it takes, and the link says what still has no day', async () => {
    await backToSelections(page)
    await page.getByRole('button', { name: '新增選材' }).click()
    await page.getByRole('button', { name: '沒有照片，直接填' }).click()
    await page.getByLabel('位置', { exact: true }).fill('主浴')
    await page.getByLabel('項目', { exact: true }).fill('壁磚')
    await page.getByLabel('品牌、型號或色號').fill(`花磚 ${suffix}`)
    await expect(page.locator('summary').filter({ hasText: '還沒填交期' })).toBeVisible()
    await page.locator('summary').filter({ hasText: /^更多/ }).click()
    await page.getByRole('group', { name: '交期快選' }).getByRole('button', { name: '1 週' }).click()
    const newDay = dayText(taipeiDaysFromToday(12))
    await expect(page.getByRole('group', { name: '決定期限' })).toContainText(`請業主 ${newDay}前決定`)
    await check('new selection with a day to decide')
    await page.getByRole('button', { name: '加入選材' }).click()
    await openSelection(page, '主浴・壁磚')
    await expect(page.getByText(`請業主 ${newDay}前決定`)).toBeVisible()
    await backToSelections(page)

    await page.getByRole('region', { name: '要處理的選材' }).getByRole('button', { name: /共 \d+ 件/ }).click()
    await page.getByRole('button', { name: '再傳一次連結' }).click()
    const hint = page.getByRole('group', { name: '還沒訂決定期限' })
    await expect(hint).toContainText('1 項沒寫哪天前要決定：客浴・鏡櫃')
    await expect(page.getByRole('link', { name: '傳到 LINE' })).toBeVisible()
    await check('selections link with an item without a day')
    await hint.getByRole('button', { name: '訂這天' }).click()
    await expect(hint).toHaveCount(0)
    await openSelection(page, '客浴・鏡櫃')
    await expect(page.getByText(`請業主 ${dayText(taipeiDaysFromToday(7))}前決定`)).toBeVisible()
  })

  expect(clientFailures).toEqual([])
  expect(failures).toEqual([])
  await client.close()
})
