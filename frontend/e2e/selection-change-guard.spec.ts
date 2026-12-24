import { expect, test } from './fixtures.ts'
import { logIn, openHomeFold, openSelection } from './designer.ts'
import { apiCall, expectNoSidewaysScroll, failedApiCalls, openClient, openFold, uniqueSuffix } from './journey.ts'

type Created = { id: number }

test('an edit while the page is open refuses only that item, and a mistaken tap can be taken back', async ({ page, browser }) => {
  const failures = failedApiCalls(page)
  await logIn(page)
  const caseName = `E2E 選材改過 ${uniqueSuffix()}`
  const { id: caseId } = await apiCall<Created>(page, 'POST', '/cases', { name: caseName })
  const input = (location: string, item: string, spec: string, priceDelta: number | null) => ({ location, item, spec, note: '', trade: '泥作', photoIds: [], priceDelta })
  const add = (...args: Parameters<typeof input>) => apiCall<Created>(page, 'POST', `/cases/${caseId}/selections`, input(...args))
  const floor = await add('客廳', '地板', '超耐磨木地板 淺橡木色 編號 QS-2208', 12000)
  const tile = await add('客浴', '淋浴間壁磚', '亮面白 30x60', 500)
  const { token } = await apiCall<{ token: string }>(page, 'POST', `/cases/${caseId}/selections-link`)
  const { client, clientPage, clientFailures } = await openClient(browser)
  await clientPage.setViewportSize({ width: 360, height: 640 })
  const item = (name: string) => clientPage.getByRole('group', { name })
  const fitsScreen = () => expectNoSidewaysScroll(clientPage)

  await test.step('the item the designer just edited stays, the other one goes through', async () => {
    await clientPage.goto(`/s/${token}`)
    await clientPage.getByRole('button', { name: '字放大' }).click()
    await item('客廳・地板').getByRole('radio', { name: /就用這個/ }).check()
    await item('客浴・淋浴間壁磚').getByRole('radio', { name: /就用這個/ }).check()
    await clientPage.getByLabel('您的姓名').fill('陳小姐')
    await apiCall(page, 'PUT', `/selections/${tile.id}`, input('客浴', '淋浴間壁磚', '霧面灰 30x60', 500))
    await clientPage.getByRole('button', { name: '確認這 2 項選材' }).click()
    await expect(clientPage.getByText('設計師剛改過 1 項，所以還沒送出')).toBeInViewport()
    await expect(clientPage.getByRole('status').filter({ hasText: '已送出' })).toContainText('您確認了 1 項')
    await expect(item('客浴・淋浴間壁磚')).toContainText('規格從「亮面白 30x60」改成「霧面灰 30x60」')
    await expect(item('客浴・淋浴間壁磚').getByRole('radio', { checked: true })).toHaveCount(0)
    await fitsScreen()
    await item('客浴・淋浴間壁磚').getByRole('radio', { name: /就用這個/ }).check()
    await clientPage.getByRole('button', { name: '確認這 1 項選材' }).click()
    await expect(clientPage.getByText('每一項都回覆了，沒有等您確認的選材。')).toBeInViewport()
  })

  await test.step('the client takes the tiles back and the designer sees it', async () => {
    await clientPage.getByRole('button', { name: '收回這個回覆：客浴・淋浴間壁磚' }).click()
    await fitsScreen()
    await clientPage.getByRole('button', { name: '確定收回' }).click()
    await expect(clientPage.getByText('已收回「客浴・淋浴間壁磚」的回覆，設計師會看到。請在下面重新選。')).toBeInViewport()
    await expect(item('客浴・淋浴間壁磚').getByRole('radio', { checked: true })).toHaveCount(0)
    const replies = await openHomeFold(page, '業主與師傅最近的回覆')
    await replies.getByRole('button', { name: new RegExp(caseName) }).click()
    await expect(page.getByRole('link', { name: /收回了 客浴 淋浴間壁磚的確認（霧面灰 30x60）/ })).toBeVisible()
    await page.goto(`/cases/${caseId}?tab=selections`)
    await expect(page.getByRole('button', { name: /1 項等業主選/ })).toBeVisible()
    const tiles = await openSelection(page, '客浴・淋浴間壁磚')
    await expect(tiles.getByRole('list', { name: '業主收回過的回覆' })).toContainText('確認「霧面灰 30x60」（加 NT$ 500）')
  })

  await test.step('once the floor is ordered the client is told to ask the designer', async () => {
    await apiCall(page, 'POST', `/cases/${caseId}/selection-orders`, { orders: [{ selectionId: floor.id, vendor: '大同建材', note: '' }], crewSupplied: [] })
    await clientPage.reload()
    await openFold(clientPage, '已回覆的選材')
    await expect(clientPage.getByRole('list', { name: '已確認的選材' })).toContainText('客廳・地板')
    await expect(clientPage.getByRole('button', { name: /收回這個回覆/ })).toHaveCount(0)
    await expect(clientPage.getByText('設計師已經照這個選擇往下安排，所以不能在這裡收回。要更改請直接跟設計師說。')).toBeVisible()
  })

  expect([...failures, ...clientFailures]).toEqual([])
  await client.close()
})
