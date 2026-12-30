import { expect, test } from './fixtures.ts'
import { logIn, openSelection, pickFromMore } from './designer.ts'
import { apiCall, failedApiCalls, openClient, uniqueSuffix } from './journey.ts'

const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64')

test('designer photographs a material in a showroom, reuses it in a case and an order, and the client never sees vendor or price', async ({ page, browser }) => {
  const suffix = uniqueSuffix()
  const tile = `霧面灰 ${suffix}`
  const vendor = `大同建材${suffix}`
  const lamp = `嵌燈 ${suffix}`
  const failures = failedApiCalls(page)
  await logIn(page)
  const { id: caseId } = await apiCall<{ id: number }>(page, 'POST', '/cases', { name: `E2E 選材庫 ${suffix}` })

  await test.step('add a material, photo first', async () => {
    await page.goto('/catalog')
    await page.getByRole('navigation', { name: '素材庫分類' }).getByRole('link', { name: '材料' }).click()
    await expect(page.getByRole('heading', { name: '材料庫' })).toBeVisible()
    await page.getByRole('link', { name: '＋ 新增材料' }).click()
    await page.getByLabel('從相簿選').setInputFiles({ name: 'tile.png', mimeType: 'image/png', buffer: png })
    await expect(page.getByRole('img', { name: '材料照片' })).toBeVisible()
    await page.getByLabel('名稱').fill('地磚')
    await page.getByLabel('品牌、型號或色號').fill(tile)
    await page.getByRole('button', { name: '泥作', exact: true }).click()
    await page.getByText('廠商、價格、交期').click()
    await page.getByLabel('廠商（選填）').fill(vendor)
    await page.getByLabel('參考價（NT$，選填）').fill('1800')
    await page.getByRole('button', { name: '坪', exact: true }).click()
    await page.getByRole('button', { name: '儲存', exact: true }).click()
    await page.getByLabel('搜尋材料庫').fill(vendor)
    await expect(page.getByRole('list', { name: '材料' }).getByRole('listitem')).toHaveCount(1)
    await expect(page.getByText('NT$ 1,800／坪', { exact: true })).toBeVisible()
  })

  await test.step('the same search is still there after looking at a material', async () => {
    await page.getByRole('link', { name: new RegExp(tile) }).click()
    await expect(page.getByLabel('名稱')).toHaveValue('地磚')
    await page.getByRole('link', { name: '返回' }).click()
    await expect(page.getByLabel('搜尋材料庫')).toHaveValue(vendor)
    await expect(page.getByRole('list', { name: '材料' }).getByRole('listitem')).toHaveCount(1)
  })

  const materialPath = (await page.getByRole('link', { name: new RegExp(tile) }).getAttribute('href')) ?? ''

  await test.step('fill a selection from the library', async () => {
    await page.goto(`/cases/${caseId}?tab=selections`)
    await page.getByRole('button', { name: '新增選材' }).click()
    await page.getByRole('button', { name: '從材料庫帶入' }).click()
    const sheet = page.getByRole('dialog', { name: '從材料庫帶入' })
    await sheet.getByLabel('搜尋材料庫').fill(suffix)
    await sheet.getByRole('button', { name: new RegExp(tile) }).click()
    await expect(sheet).toHaveCount(0)
    await expect(page.getByLabel('項目')).toHaveValue('地磚')
    await expect(page.getByLabel('品牌、型號或色號')).toHaveValue(tile)
    await page.getByLabel('位置').fill('客浴')
    await page.getByRole('button', { name: '加入選材' }).click()
    const added = await openSelection(page, '客浴・地磚')
    await added.getByRole('button', { name: `看大圖：${tile}` }).click()
    const photo = page.getByRole('dialog', { name: '看大圖' })
    await expect(photo.getByRole('img', { name: tile })).toBeVisible()
    await expect(photo.locator('button:focus')).toHaveCount(1)
    await page.keyboard.press('Escape')
    await expect(photo).toHaveCount(0)
    await expect(added).toBeVisible()
    await page.goto(`/cases/${caseId}?tab=selections`)
  })

  await test.step('fill a material order from the library', async () => {
    const orders = page.getByRole('region', { name: /材料下訂/ })
    await orders.getByRole('button', { name: '＋ 新增下訂' }).click()
    await orders.getByRole('button', { name: '從材料庫帶入' }).click()
    const sheet = page.getByRole('dialog', { name: '從材料庫帶入' })
    await sheet.getByLabel('搜尋材料庫').fill(suffix)
    await sheet.getByRole('button', { name: new RegExp(tile) }).click()
    await expect(orders.getByLabel('品項')).toHaveValue(`地磚 ${tile}`)
    await expect(orders.getByLabel('廠商（選填）')).toHaveValue(vendor)
    await orders.getByRole('button', { name: '儲存' }).click()
    await expect(orders.getByRole('listitem').filter({ hasText: tile })).toBeVisible()
  })

  await test.step('save another selection into the library once', async () => {
    await apiCall(page, 'POST', `/cases/${caseId}/selections`, { location: '書房', item: '燈具', spec: lamp, note: '', photoIds: [] })
    await page.reload()
    await openSelection(page, '書房・燈具')
    await pickFromMore(page, '存到材料庫', '書房・燈具')
    await expect(page.getByText('✓ 已存到材料庫')).toBeVisible()
    await page.reload()
    await pickFromMore(page, '存到材料庫', '書房・燈具')
    await expect(page.getByText('材料庫已經有這項')).toBeVisible()
    await page.goto('/catalog/materials')
    await page.getByLabel('搜尋材料庫').fill(lamp)
    await expect(page.getByRole('list', { name: '材料' }).getByRole('listitem')).toHaveCount(1)
  })

  await test.step('the case keeps its photo after the material is deleted', async () => {
    await page.goto(`/search?q=${encodeURIComponent(vendor)}`)
    await page.getByRole('region', { name: '材料庫' }).getByRole('link').click()
    await expect(page).toHaveURL(new RegExp(`${materialPath}$`))
    await page.getByRole('button', { name: '從材料庫刪除' }).click()
    await page.getByRole('button', { name: '確定刪除' }).click()
    await expect(page.getByRole('heading', { name: '材料庫' })).toBeVisible()
  })

  await test.step('the client sees the material and its photo, not the vendor or price', async () => {
    const { token } = await apiCall<{ token: string }>(page, 'POST', `/cases/${caseId}/selections-link`)
    const { client, clientPage, clientFailures } = await openClient(browser)
    const loaded = clientPage.waitForResponse((response) => /\/photos\/\d+/.test(response.url()))
    await clientPage.goto(`/s/${token}`)
    await expect(clientPage.getByText(tile)).toBeVisible()
    expect((await loaded).ok()).toBe(true)
    await expect(clientPage.getByText(vendor)).toHaveCount(0)
    await expect(clientPage.getByText('1,800')).toHaveCount(0)
    expect(clientFailures).toEqual([])
    await client.close()
  })

  expect(failures).toEqual([])
})
