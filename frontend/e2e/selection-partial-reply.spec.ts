import { expect, test } from './fixtures.ts'
import { logIn } from './designer.ts'
import { apiCall, expectNoSidewaysScroll, failedApiCalls, openClient, taipeiDaysFromToday, uniqueSuffix } from './journey.ts'

const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64')

test('the client confirms two items, leaves the tiles for later and comes back', { tag: '@iphone' }, async ({ page, browser }) => {
  const failures = failedApiCalls(page)
  await logIn(page)
  const { id: caseId } = await apiCall<{ id: number }>(page, 'POST', '/cases', { name: `E2E 選材分次回覆 ${uniqueSuffix()}` })
  const uploaded = await page.request.post(`/api/cases/${caseId}/photos`, { multipart: { photo: { name: 'floor.png', mimeType: 'image/png', buffer: png } } })
  const { id: photoId } = (await uploaded.json()) as { id: number }
  const add = (location: string, item: string, spec: string, priceDelta: number | null, photoIds: number[] = []) =>
    apiCall(page, 'POST', `/cases/${caseId}/selections`, { location, item, spec, note: '', trade: '', photoIds, priceDelta })
  await add('客廳', '地板', '超耐磨木地板 淺橡木色 編號 QS-2208', 12000, [photoId])
  await add('客浴', '面盆龍頭', '霧黑單槍龍頭', 0)
  await add('客浴', '淋浴間壁磚', '亮面白 30x60', null)
  await add('客浴', '淋浴間壁磚', '霧面灰 30x60', 3000)
  await add('主浴', '乾區壁磚', '特白 20x20', null)
  const { token } = await apiCall<{ token: string }>(page, 'POST', `/cases/${caseId}/selections-link`)
  const { client, clientPage, clientFailures } = await openClient(browser)
  await clientPage.setViewportSize({ width: 360, height: 640 })
  const item = (name: string) => clientPage.getByRole('group', { name })
  const fitsScreen = () => expectNoSidewaysScroll(clientPage)

  await test.step('the link sent from a showroom trip lists the same items as its text', async () => {
    await apiCall(page, 'PUT', `/cases/${caseId}/showroom-trip`, { day: taipeiDaysFromToday(0), stops: ['磁磚行'], items: [{ location: '客浴', item: '淋浴間壁磚', stop: '磁磚行' }] })
    await page.goto(`/cases/${caseId}/showroom`)
    await page.getByRole('button', { name: '候選傳給業主' }).click()
    await expect(page.getByRole('link', { name: '補價差：客浴・淋浴間壁磚' })).toBeVisible()
    const text = decodeURIComponent((await page.getByRole('link', { name: '傳到 LINE' }).getAttribute('href')) ?? '')
    expect(text.match(/^・.*$/gm)).toEqual(['・客浴・淋浴間壁磚 2 款'])
    await clientPage.goto(/\/s\/\S+/.exec(text)?.[0] ?? '')
    await expect(clientPage.getByRole('group', { name: /・/ })).toHaveCount(1)
    await expect(item('客浴・淋浴間壁磚').getByRole('radio', { name: /選項/ })).toHaveCount(2)
    await clientPage.getByRole('button', { name: '看這個案子的全部選材' }).click()
    await expect(clientPage.getByRole('group', { name: /・/ })).toHaveCount(4)
    await clientPage.goto('about:blank')
  })

  await test.step('nothing is preselected and missing photos are said out loud', async () => {
    await clientPage.goto(`/s/${token}`)
    await clientPage.getByRole('button', { name: '字放大' }).click()
    await expect(clientPage.getByRole('radio', { checked: true })).toHaveCount(0)
    await expect(clientPage.getByRole('button', { name: '送出選材回覆' })).toBeDisabled()
    await expect(item('客廳・地板')).not.toContainText('沒有照片')
    await expect(item('主浴・乾區壁磚')).toContainText('沒有照片，請先看實品')
    await fitsScreen()
  })

  await test.step('two answers go out and the page says what waits', async () => {
    await item('客廳・地板').getByRole('radio', { name: /就用這個/ }).check()
    await item('客浴・面盆龍頭').getByRole('radio', { name: /就用這個/ }).check()
    await expect(clientPage.getByText('還有 2 項沒回覆：客浴・淋浴間壁磚、主浴・乾區壁磚。')).toBeVisible()
    await fitsScreen()
    await clientPage.getByLabel('您的姓名').fill('陳小姐')
    await clientPage.getByRole('button', { name: '先送出已回覆的 2 項' }).click()
    const sent = clientPage.getByRole('status').filter({ hasText: '已送出，設計師會收到通知' })
    await expect(sent).toBeInViewport({ ratio: 1 })
    await expect(sent).toContainText('您確認了 2 項')
    await expect(sent).toContainText('還有 2 項等您回覆：客浴・淋浴間壁磚、主浴・乾區壁磚')
    await fitsScreen()
    await page.goto(`/cases/${caseId}?tab=selections`)
    await expect(page.getByRole('button', { name: /2 項等業主選/ })).toBeVisible()
  })

  await test.step('a family member says what they like without deciding', async () => {
    const { client: husband, clientPage: husbandPage, clientFailures: husbandFailures } = await openClient(browser)
    await husbandPage.goto(`/s/${token}`)
    await husbandPage.getByRole('heading', { name: '家人一起選' }).click()
    await husbandPage.getByRole('button', { name: '先生', exact: true }).click()
    const liked = husbandPage.waitForResponse((response) => response.url().endsWith('/selection-opinion'))
    await husbandPage.getByRole('button', { name: '喜歡：客浴・淋浴間壁磚 選項 A' }).click()
    expect((await liked).status()).toBe(200)
    await expect(husbandPage.getByRole('radio', { checked: true })).toHaveCount(0)
    expect(husbandFailures).toEqual([])
    await husband.close()
  })

  await test.step('the rest is answered later from the same link', async () => {
    await clientPage.reload()
    await clientPage.getByRole('heading', { name: '家人一起選' }).click()
    await clientPage.getByRole('button', { name: '太太', exact: true }).click()
    await fitsScreen()
    await expect(clientPage.getByRole('radio', { checked: true })).toHaveCount(0)
    await item('客浴・淋浴間壁磚').getByRole('radio', { name: /選項 B/ }).check()
    await expect(clientPage.getByText('客浴・淋浴間壁磚：先生喜歡選項 A')).toBeVisible()
    await item('主浴・乾區壁磚').getByRole('radio', { name: '不喜歡，請設計師再找' }).check()
    await clientPage.getByLabel('您的姓名').fill('陳小姐')
    await clientPage.getByRole('button', { name: '確認 1 項，另外 1 項請設計師再找' }).click()
    await expect(clientPage.getByText('每一項都回覆了，沒有等您確認的選材。')).toBeInViewport()
    await expect(clientPage.getByRole('button', { name: /送出|確認/ })).toHaveCount(0)
  })

  expect([...failures, ...clientFailures]).toEqual([])
  await client.close()
})
