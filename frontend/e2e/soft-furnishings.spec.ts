import { expect, test } from './fixtures.ts'
import { logIn } from './designer.ts'
import { apiCall, failedApiCalls, openClient, taipeiDaysFromToday, uniqueSuffix } from './journey.ts'

const day = (date: string) => `${Number(date.slice(5, 7))}/${Number(date.slice(8))}`

test('furniture listed by room is chosen on the selection link, bought by the client and dated by the placement day', async ({ page, browser }) => {
  const suffix = uniqueSuffix()
  const failures = failedApiCalls(page)
  await logIn(page)
  const { id: caseId } = await apiCall<{ id: number }>(page, 'POST', '/cases', { name: `軟裝 ${suffix}`, clientName: '林小姐' })
  await apiCall(page, 'PUT', `/cases/${caseId}/measurements`, { items: [{ name: '客廳', lengthCm: 500, widthCm: 400, heightCm: 280, note: '', openings: [] }] })
  const sofa = page.getByRole('button', { name: /^沙發/ })
  const placement = page.getByRole('region', { name: '擺場日' })

  await test.step('the designer lists what to buy, sets the day and hands the sofa to the client', async () => {
    await page.goto(`/cases/${caseId}?tab=design`)
    await page.getByRole('link', { name: /軟裝採購/ }).click()
    await page.getByRole('button', { name: '＋ 列要買的' }).click()
    await page.getByRole('button', { name: '沙發', exact: true }).click()
    await page.getByRole('button', { name: '地毯', exact: true }).click()
    await page.getByRole('button', { name: '列入 2 樣' }).click()
    await expect(sofa).toContainText('還沒找款式')
    await placement.getByRole('button', { name: '訂日期' }).click()
    await placement.getByLabel('哪天擺場').fill(taipeiDaysFromToday(40))
    await placement.getByRole('button', { name: '儲存' }).click()
    await expect(placement).toContainText('你訂的日期')
    await page.getByRole('button', { name: '完成' }).click()
    await sofa.click()
    await page.getByRole('link', { name: '加款式給業主選' }).click()
    await expect(page.getByLabel(/項目/).first()).toHaveValue('沙發')
    await page.getByRole('button', { name: '2 週' }).click()
    await expect(page.getByRole('group', { name: '決定期限' })).toContainText(`請業主 ${day(taipeiDaysFromToday(40 - 14 - 3))}`)
  })

  await test.step('the client chooses it on the selection link and reads that they pay the shop', async () => {
    await apiCall(page, 'POST', `/cases/${caseId}/selections`, { location: '客廳', item: '沙發', spec: `三人座 ${suffix}`, note: '', trade: '軟裝', photoIds: [], priceDelta: 48000, leadDays: 36 })
    await page.goto(`/cases/${caseId}/furnishings`)
    await expect(sofa).toContainText(`${day(taipeiDaysFromToday(1))} 前要決定`)
    await sofa.click()
    await page.getByRole('group', { name: '沙發誰買' }).getByRole('button', { name: '業主自己買' }).click()
    await expect(sofa).toContainText('業主買')
    await page.getByRole('button', { name: '請業主選（1 項）' }).click()
    const { token } = await apiCall<{ token: string }>(page, 'POST', `/cases/${caseId}/selections-link`)
    const { client, clientPage, clientFailures } = await openClient(browser)
    await clientPage.goto(`/s/${token}`)
    await expect(clientPage.getByText('約 NT$ 48,000，您自己買')).toBeVisible()
    await expect(clientPage.getByText('才來得及買沙發')).toBeVisible()
    await clientPage.getByRole('radio', { name: /就用這個/ }).click()
    await clientPage.getByLabel('您的姓名').fill('林小姐')
    await clientPage.getByRole('button', { name: '確認這 1 項選材' }).click()
    await expect(clientPage.getByRole('radio', { name: /就用這個/ })).toBeHidden()
    expect(clientFailures).toEqual([])
    await client.close()
  })

  await test.step('it waits for the client to buy it, not for an order or a change order', async () => {
    await page.reload()
    await expect(sofa).toContainText('業主還沒買')
    await placement.getByRole('button', { name: '改日期' }).click()
    await placement.getByLabel('哪天擺場').fill(taipeiDaysFromToday(30))
    await placement.getByRole('button', { name: '儲存' }).click()
    await expect(placement).toContainText('業主的日期趕不上')
    await placement.getByRole('button', { name: '業主的期限訂在擺場日前（1 件）' }).click()
    await expect(placement).toContainText('業主還沒買')
    expect(failures).toEqual([])
  })
})
