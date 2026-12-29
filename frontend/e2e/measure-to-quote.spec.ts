import type { Page } from '@playwright/test'
import { expect, test } from './fixtures.ts'
import { logIn, openAddItems, skipStudioGateIfShown } from './designer.ts'
import { apiCall, drawnPhotos, failedApiCalls, openClient, uniqueSuffix } from './journey.ts'

async function addRoom(page: Page, name: string, [length, width, height]: [string, string, string]) {
  const names = page.getByRole('group', { name: '新增空間' })
  await expect(page.getByText('坪數怎麼算')).toBeVisible()
  if (!(await names.isVisible())) {
    await page.getByRole('button', { name: '＋ 加空間' }).click()
  }
  await names.getByRole('button', { name, exact: true }).click()
  const card = page.getByRole('group', { name, exact: true })
  await expect(card.getByLabel('長 cm')).toBeFocused()
  await page.keyboard.type(length)
  await page.getByRole('button', { name: '下一格' }).click()
  await page.keyboard.type(width)
  await page.keyboard.press('Enter')
  await expect(card.getByLabel('天花高 cm')).toBeFocused()
  await page.keyboard.type(height)
  return card
}

async function drawSize(page: Page, [fromX, fromY]: [number, number], [toX, toY]: [number, number], cm: string, label: string) {
  const editor = page.getByRole('dialog', { name: '在照片上標尺寸' })
  const photo = editor.getByRole('group', { name: /^照片/ }).locator('> img')
  await expect(photo).toBeVisible()
  const box = (await photo.boundingBox())!
  await page.mouse.move(box.x + box.width * fromX, box.y + box.height * fromY)
  await page.mouse.down()
  await page.mouse.move(box.x + box.width * toX, box.y + box.height * toY, { steps: 4 })
  await page.mouse.up()
  await expect(editor.getByRole('textbox', { name: /的長度（公分）$/ })).toBeFocused()
  await page.keyboard.type(cm)
  await editor.getByRole('button', { name: label, exact: true }).click()
  await expect(editor.getByText('完成後帶入')).toBeVisible()
  return editor
}

test('a finished site measurement becomes quote items for every room', async ({ page, browser }) => {
  const suffix = uniqueSuffix()
  const ceilingName = `平釘天花板${suffix}`
  const paintName = `壁面乳膠漆${suffix}`
  const skirtingName = `踢腳板${suffix}`
  const failures = failedApiCalls(page)
  await logIn(page)
  const created = await apiCall<{ id: number }>(page, 'POST', '/cases', { name: `E2E 丈量報價 ${suffix}`, clientName: '林小姐' })
  await apiCall(page, 'POST', '/catalog', { trade: '木作', name: ceilingName, unit: '坪', unitPrice: 3800, brandModel: '', unitCost: 0 })
  await apiCall(page, 'POST', '/catalog', { trade: '油漆', name: paintName, unit: '坪', unitPrice: 1200, brandModel: '', unitCost: 0 })
  await apiCall(page, 'POST', '/catalog', { trade: '木作', name: skirtingName, unit: '尺', unitPrice: 0, brandModel: '', unitCost: 0 })
  const quote = await apiCall<{ id: number }>(page, 'POST', `/cases/${created.id}/quotes`)

  await page.goto(`/cases/${created.id}/measurements`)
  const living = await addRoom(page, '客廳', ['520', '410', '280'])
  await living.getByRole('button', { name: '＋ 門' }).click()
  const [photo] = await drawnPhotos(page, 1)
  await living.getByLabel(/^(?:從相簿選|選照片標尺寸)$/).setInputFiles(photo)
  await drawSize(page, [0.2, 0.2], [0.8, 0.2], '180', '窗寬')
  const editor = await drawSize(page, [0.8, 0.25], [0.8, 0.75], '120', '窗高')
  await editor.getByRole('button', { name: '完成' }).click()
  await expect(page.getByText('已帶入丈量：客廳 窗寬 180、窗高 120')).toBeVisible()
  await expect(living.getByLabel('窗寬 cm')).toHaveValue('180')
  await expect(living.getByLabel('窗高 cm')).toHaveValue('120')
  await expect(living.getByRole('button', { name: '客廳照片，2 條尺寸' })).toBeVisible()
  await expect(living.getByText('牆面 48.0 m²（已扣門窗 4.1）')).toBeVisible()
  await addRoom(page, '主臥', ['420', '360', '270'])
  await page.getByRole('button', { name: '儲存丈量' }).click()
  await expect(page.getByText('已儲存 2 個空間')).toBeVisible()

  await page.goto(`/quotes/${quote.id}`)
  await (await openAddItems(page)).getByRole('button', { name: '丈量' }).click()
  const sheet = page.getByRole('dialog', { name: '從丈量加入項目' })
  await sheet.getByRole('searchbox', { name: '搜尋項目' }).fill(suffix)
  await sheet.getByRole('checkbox', { name: new RegExp(ceilingName) }).check()
  await expect(sheet.getByText('客廳：6.4＋主臥：4.6＝11.0 坪')).toBeVisible()
  await sheet.getByRole('checkbox', { name: new RegExp(paintName) }).check()
  await expect(sheet.getByText('客廳：14.5＋主臥：12.7＝27.3 坪（先加總再取到小數一位）')).toBeVisible()
  await sheet.getByRole('checkbox', { name: new RegExp(skirtingName) }).check()
  await sheet.getByRole('button', { name: '加入 3 項' }).click()

  const adding = page.getByRole('dialog', { name: '加項目' })
  await expect(adding.getByText('已從丈量加入 3 項。')).toBeVisible()
  await adding.getByRole('button', { name: '完成（3）' }).click()
  await expect(page.getByText('11 坪（照丈量） × NT$ 3,800')).toBeVisible()
  await expect(page.getByText('27.3 坪（照丈量） × NT$ 1,200')).toBeVisible()
  const skirting = page.getByRole('button', { name: new RegExp(skirtingName) })
  await expect(skirting).toHaveAttribute('aria-expanded', 'true')
  await page.getByLabel('單價（元）').fill('150')
  await page.getByRole('button', { name: '完成這一項' }).click()

  await (await openAddItems(page)).getByRole('button', { name: '丈量' }).click()
  await sheet.getByRole('searchbox', { name: '搜尋項目' }).fill(suffix)
  await sheet.getByRole('button', { name: /^客廳/ }).click()
  await sheet.getByRole('checkbox', { name: new RegExp(ceilingName) }).check()
  await expect(sheet.getByText('報價已有：11 坪')).toBeVisible()
  await sheet.getByRole('button', { name: '不加' }).click()
  await sheet.getByRole('button', { name: '關閉', exact: true }).click()
  await adding.getByRole('button', { name: '關閉', exact: true }).click()
  await expect(page.getByText('11 坪（照丈量） × NT$ 3,800')).toBeVisible()

  await page.getByRole('button', { name: '儲存', exact: true }).click()
  await expect(page.getByText(/^已儲存/)).toBeVisible()
  await page.getByRole('button', { name: '送給業主確認' }).click()
  const milestoneSkip = page.getByRole('button', { name: '照樣傳' })
  await skipStudioGateIfShown(page, milestoneSkip)
  const sentResponse = page.waitForResponse((response) => response.url().endsWith(`/quotes/${quote.id}/send`))
  await milestoneSkip.click()
  const { shareToken } = (await (await sentResponse).json()) as { shareToken: string }
  await expect(page.getByRole('button', { name: '＋ 加項目' })).toHaveCount(0)

  const { client, clientPage } = await openClient(browser)
  await clientPage.goto(`/s/${shareToken}`)
  await expect(clientPage.getByText(ceilingName)).toBeVisible()
  await expect(clientPage.getByText('520')).toHaveCount(0)
  await expect(clientPage.getByText('主臥')).toHaveCount(0)
  await client.close()
  expect(failures).toEqual([])
})

test('measurements typed but not saved survive leaving the page, and 地壁 items only count the bathroom', async ({ page }) => {
  const suffix = uniqueSuffix()
  const tileName = `浴室地壁磁磚${suffix}`
  await logIn(page)
  const created = await apiCall<{ id: number }>(page, 'POST', '/cases', { name: `E2E 丈量暫存 ${suffix}`, clientName: '林小姐' })
  await apiCall(page, 'POST', '/catalog', { trade: '泥作', name: tileName, unit: '坪', unitPrice: 5000, brandModel: '', unitCost: 0 })
  const quote = await apiCall<{ id: number }>(page, 'POST', `/cases/${created.id}/quotes`)

  await page.goto(`/cases/${created.id}/measurements`)
  await addRoom(page, '客廳', ['520', '410', '280'])
  await addRoom(page, '浴室', ['240', '180', '240'])
  await page.getByRole('link', { name: '回報價' }).click()
  const unsaved = page.getByRole('alertdialog', { name: '還沒儲存' })
  await expect(unsaved).toContainText('「丈量尺寸」還沒儲存。')
  await unsaved.getByRole('button', { name: '不存' }).click()
  await page.getByRole('tab', { name: '設計', exact: true }).click()
  await page.getByRole('link', { name: /丈量尺寸.*沒儲存/ }).click()
  await expect(page.getByRole('button', { name: /^浴室/ })).toContainText('240 × 180 × 240 cm')
  await page.reload()
  await expect(page.getByText(/已還原 .+ 還沒儲存的丈量/)).toBeVisible()
  await page.getByRole('button', { name: '儲存丈量' }).click()
  await expect(page.getByText('已儲存 2 個空間')).toBeVisible()

  await page.goto(`/quotes/${quote.id}`)
  await (await openAddItems(page)).getByRole('button', { name: '丈量' }).click()
  const sheet = page.getByRole('dialog', { name: '從丈量加入項目' })
  await sheet.getByRole('searchbox', { name: '搜尋項目' }).fill(suffix)
  await sheet.getByRole('checkbox', { name: new RegExp(tileName) }).check()
  await expect(sheet.getByRole('button', { name: '地坪＋牆面' })).toHaveAttribute('aria-pressed', 'true')
  await expect(sheet.getByText('浴室：7.4 坪')).toBeVisible()
  await sheet.getByRole('button', { name: '加入 1 項' }).click()
  await page.getByRole('button', { name: '完成（1）' }).click()
  await expect(page.getByText('7.4 坪（照丈量） × NT$ 5,000')).toBeVisible()
})
