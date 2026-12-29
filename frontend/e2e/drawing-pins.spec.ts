import type { Page } from '@playwright/test'
import { accessibilityChecker } from './accessibility.ts'
import { logIn, openDrawing } from './designer.ts'
import { expect, test } from './fixtures.ts'
import { apiCall, expectNoSidewaysScroll, failedApiCalls, openClient, taipeiDaysFromToday, uniqueSuffix, worksEveryDay } from './journey.ts'

const blankPlan = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="1100"><rect x="40" y="40" width="1520" height="1020" fill="white" stroke="black" stroke-width="12"/></svg>')

const twoPagePdf = `%PDF-1.4
1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj
2 0 obj<</Type/Pages/Kids[3 0 R 5 0 R]/Count 2>>endobj
3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 842 595]/Contents 4 0 R>>endobj
4 0 obj<</Length 34>>stream
6 w 60 60 500 400 re S 300 60 m 300 460 l S
endstream endobj
5 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 842 595]/Contents 6 0 R>>endobj
6 0 obj<</Length 34>>stream
6 w 90 90 200 200 re S
endstream endobj
trailer<</Root 1 0 R>>`

async function planPicture(page: Page): Promise<Buffer> {
  const maker = await page.context().newPage()
  await maker.setViewportSize({ width: 1600, height: 1100 })
  await maker.goto(blankPlan)
  const picture = await maker.screenshot()
  await maker.close()
  return picture
}

async function upload(page: Page, caseId: number, file: { name: string; mimeType: string; buffer: Buffer }, fields: Record<string, string>): Promise<{ id: number; groupId: number }> {
  const response = await page.request.post(`/api/cases/${caseId}/documents`, { multipart: { file, category: 'drawing', note: '', clientVisible: 'true', ...fields } })
  expect(response.ok(), await response.text()).toBe(true)
  return (await response.json()) as { id: number; groupId: number }
}

const pinTip = async (page: Page, number: string) => {
  const box = await page.locator(`[data-pin="${number}"]`).boundingBox()
  return { x: (box?.x ?? 0) + (box?.width ?? 0) / 2, y: (box?.y ?? 0) + (box?.height ?? 0) }
}

test('designer pins outlets on the drawing, checks them after a new version, and the electrician sees only the outlets', async ({ page, browser }) => {
  const suffix = uniqueSuffix()
  const failures = failedApiCalls(page)
  await logIn(page)
  const { id: caseId } = await apiCall<{ id: number }>(page, 'POST', '/cases', { ...worksEveryDay, name: `E2E 標圖 ${suffix}`, clientName: '林小姐' })
  const line = { quantity: 1, heightCm: 30, note: '' }
  await apiCall(page, 'POST', `/cases/${caseId}/outlets`, { outlets: [{ ...line, space: '客廳', kind: '雙插', purpose: '電視櫃' }, { ...line, space: '廚房', kind: '單插', purpose: '冰箱' }] })
  const file = { name: 'plan.png', mimeType: 'image/png', buffer: await planPicture(page) }
  const drawing = await upload(page, caseId, file, { title: '水電配置圖', trades: '水電' })

  await test.step('one tap on the drawing, then what it is', async () => {
    await page.goto(`/cases/${caseId}?tab=documents`)
    await openDrawing(page, '水電配置圖')
    await page.getByRole('link', { name: '標位置：水電配置圖' }).click()
    await page.getByRole('button', { name: '標位置' }).click()
    const stage = await page.getByRole('application').boundingBox()
    const spot = { x: (stage?.x ?? 0) + 110, y: (stage?.y ?? 0) + (stage?.height ?? 0) / 2 }
    await page.mouse.click(spot.x, spot.y)
    const choices = page.getByRole('region', { name: '這裡是什麼' })
    await choices.getByRole('button', { name: /客廳 雙插/ }).click()
    await expect(page.getByRole('region', { name: '1 號圖釘' })).toContainText('電視櫃')
    expect(Math.abs((await pinTip(page, '1')).x - spot.x)).toBeLessThan(3)
    await expectNoSidewaysScroll(page)
  })

  await test.step('the pin follows a drag and stays there after zooming out and in', async () => {
    await page.getByRole('button', { name: '移動' }).click()
    const from = await pinTip(page, 'new')
    await page.mouse.move(from.x, from.y - 20)
    await page.mouse.down()
    await page.mouse.move(from.x + 90, from.y - 60, { steps: 6 })
    await page.mouse.up()
    expect(Math.abs((await pinTip(page, 'new')).x - from.x - 90)).toBeLessThan(3)
    await page.getByRole('button', { name: '存這個位置' }).click()
    await expect(page.getByRole('region', { name: '1 號圖釘' })).toBeVisible()
    await page.getByRole('button', { name: '關閉' }).click()
    await page.getByRole('button', { name: '放大' }).click()
    await page.getByRole('button', { name: '全圖' }).click()
    const moved = await pinTip(page, '1')
    expect(Math.abs(moved.x - from.x - 90)).toBeLessThan(3)
    await page.mouse.click(moved.x, moved.y - 14)
    await expect(page.getByRole('region', { name: '1 號圖釘' })).toBeVisible()
    await page.getByRole('button', { name: '關閉' }).click()
  })

  await test.step('a note for the designer alone', async () => {
    await page.getByRole('button', { name: '標位置' }).click()
    await page.getByRole('button', { name: '放在畫面中間' }).click()
    await page.getByRole('button', { name: '備註', exact: true }).click()
    await page.getByRole('textbox', { name: /^備註/ }).fill('樑下 238')
    await page.getByRole('button', { name: '標上備註' }).click()
    await expect(page.getByRole('region', { name: '2 號圖釘' })).toContainText('樑下 238')
    await page.getByRole('button', { name: '關閉' }).click()
    await page.getByRole('button', { name: '清單・還沒標 1' }).click()
    await expect(page.getByRole('region', { name: '圖釘清單' }).getByRole('button', { name: /單插/ })).toContainText('標到圖上')
    await accessibilityChecker(page).check('圖面標位置清單')
  })

  const crew = await apiCall<{ id: number }>(page, 'POST', `/cases/${caseId}/schedule`, { trade: '水電', crewName: '阿明', crewPhone: '', startsOn: taipeiDaysFromToday(3), endsOn: taipeiDaysFromToday(5), note: '' })
  const { token } = await apiCall<{ token: string }>(page, 'POST', `/schedule/${crew.id}/link`)
  const { clientPage } = await openClient(browser)
  await clientPage.goto(`/s/${token}`)
  await expect(clientPage.getByText('水電配置圖').first()).toBeVisible()
  await upload(page, caseId, file, { title: '水電配置圖', groupId: String(drawing.groupId) })
  const seePins = clientPage.getByRole('button', { name: '看標示的位置（1）：水電配置圖' })

  await test.step('after a new version the crew waits for the designer to check the pins', async () => {
    await clientPage.goto(`/s/${token}`)
    await expect(clientPage.getByText('水電配置圖').first()).toBeVisible()
    await expect(seePins).toHaveCount(0)
    await page.goto(`/cases/${caseId}/outlets`)
    await page.getByRole('link', { name: /^在圖上：/ }).click()
    await page.getByRole('button', { name: '關閉' }).click()
    await page.getByRole('button', { name: '位置都對' }).click()
    await expect(page.getByRole('button', { name: '位置都對' })).toHaveCount(0)
  })

  await test.step('the electrician sees the outlet on the plan and not the note', async () => {
    await clientPage.reload()
    await seePins.click()
    const viewer = clientPage.getByRole('dialog', { name: '水電配置圖標示的位置' })
    await viewer.getByRole('button', { name: '清單（1）' }).click()
    await expect(viewer.getByRole('region', { name: '1 號圖釘' })).toContainText('離地 30 cm')
    await expect(viewer).not.toContainText('樑下')
    await clientPage.keyboard.press('Escape')
    await expect(viewer.getByRole('region', { name: '1 號圖釘' })).toHaveCount(0)
    await clientPage.keyboard.press('Escape')
    await expect(viewer).toHaveCount(0)
  })

  await test.step('a pin added later is news for the electrician once the designer leaves the drawing', async () => {
    await page.goto(`/cases/${caseId}/drawings/${drawing.groupId}/pins`)
    await page.getByRole('button', { name: '清單・還沒標 1' }).click()
    await page.getByRole('region', { name: '圖釘清單' }).getByRole('button', { name: /單插/ }).click()
    await page.getByRole('button', { name: '放在畫面中間' }).click()
    await page.getByRole('button', { name: '標在這裡' }).click()
    await expect(page.getByRole('region', { name: '3 號圖釘' })).toContainText('水電看到的是 2 號')
    await page.getByRole('button', { name: '關閉' }).click()
    await page.getByRole('link', { name: '返回' }).click()
    await expect(page.getByText(/圖上新增 1 個插座$/)).toBeVisible()
    await clientPage.reload()
    await expect(clientPage.getByText(/水電配置圖新增 2 個插座位置：1 號 客廳 雙插.*2 號 廚房 單插/)).toBeVisible()
    await clientPage.getByRole('button', { name: /在圖上看改了哪裡/ }).click()
    await expect(clientPage.getByRole('region', { name: '圖釘清單' })).toContainText('改過的 2 個')
    await clientPage.keyboard.press('Escape')
    await clientPage.keyboard.press('Escape')
    await clientPage.getByRole('button', { name: '知道改了哪裡' }).click()
    await expect(clientPage.getByText(/新增 2 個插座位置/)).toHaveCount(0)
    await page.reload()
    await expect(page.getByText('還有 1 組師傅沒看過新版')).toBeVisible()
    await expect(page.getByText(/圖上新增/)).toHaveCount(0)
  })

  await test.step('the drawing opens with its pins, and comparing says which one is new', async () => {
    await page.goto(`/cases/${caseId}/drawings/${drawing.groupId}`)
    await expect(page.locator('[data-dot]')).toHaveCount(3)
    const dot = await page.locator('[data-dot]').first().boundingBox()
    await page.mouse.click((dot?.x ?? 0) + 6, (dot?.y ?? 0) + 6)
    await expect(page.getByRole('link', { name: /雙插/ })).toBeVisible()
    await page.getByRole('button', { name: '比較兩版' }).click()
    await page.getByRole('region', { name: '圖釘的差別' }).getByRole('button', { name: /新增.*廚房 單插/ }).click()
    await expect(page.locator('[data-dot]')).toHaveCount(1)
    await expect(page.locator('.sheet-label')).toContainText('新增')
    await accessibilityChecker(page).check('比較兩版圖釘')
    await expectNoSidewaysScroll(page)
  })

  expect(failures).toEqual([])
})

test('a defect found on the drawing is recorded and placed there, and the zoom buttons never cover a pin', async ({ page }) => {
  await logIn(page)
  const { id: caseId } = await apiCall<{ id: number }>(page, 'POST', '/cases', { ...worksEveryDay, name: `E2E 圖上缺失 ${uniqueSuffix()}`, clientName: '林小姐' })
  const drawing = await upload(page, caseId, { name: 'plan.png', mimeType: 'image/png', buffer: await planPicture(page) }, { title: '平面配置圖' })
  await apiCall(page, 'POST', `/documents/${drawing.id}/pins`, { kind: 'note', itemId: 0, note: '右下角', x: 1, y: 1 })
  await page.goto(`/cases/${caseId}/drawings/${drawing.groupId}/pins`)
  await page.getByRole('button', { name: '標位置' }).click()
  await page.getByRole('button', { name: '放在畫面中間' }).click()
  await page.getByRole('button', { name: '缺失', exact: true }).click()
  await page.getByRole('button', { name: '＋ 記新缺失' }).click()
  await page.getByLabel('缺失說明').fill('牆面刮痕')
  await page.getByRole('button', { name: '記下並標在這裡' }).click()
  await expect(page.getByRole('region', { name: '2 號圖釘' })).toContainText('牆面刮痕')
  await page.getByRole('button', { name: '關閉' }).click()

  const overlap = () =>
    page.evaluate(() => {
      const zoom = document.querySelector('.plan-zoom')?.getBoundingClientRect()
      const stage = document.querySelector('.plan-stage')?.getBoundingClientRect()
      const pin = document.querySelector('[data-pin="1"]')?.getBoundingClientRect()
      return !zoom || !stage || !pin || (zoom.height > 0 && pin.bottom > zoom.top) || pin.right > stage.right || pin.bottom > stage.bottom
    })
  for (const size of [{ width: 390, height: 844 }, { width: 360, height: 640 }]) {
    await page.setViewportSize(size)
    await page.getByRole('button', { name: /^清單/ }).click()
    await expect.poll(overlap).toBe(false)
    await page.getByRole('button', { name: '關閉' }).click()
    await expect.poll(overlap).toBe(false)
  }
})

test('a page of a PDF drawing becomes the plan', async ({ page }) => {
  await logIn(page)
  const { id: caseId } = await apiCall<{ id: number }>(page, 'POST', '/cases', { ...worksEveryDay, name: `E2E 標圖 PDF ${uniqueSuffix()}`, clientName: '林小姐' })
  const drawing = await upload(page, caseId, { name: 'plan.pdf', mimeType: 'application/pdf', buffer: Buffer.from(twoPagePdf) }, { title: '平面配置圖' })
  await page.goto(`/cases/${caseId}/drawings/${drawing.groupId}/pins`)
  await page.getByRole('button', { name: '第 2 頁' }).click()
  await page.getByRole('button', { name: '標位置' }).click()
  const width = await page.locator('.plan-stage__image').evaluate((image: HTMLImageElement) => image.naturalWidth)
  expect(width).toBe(3400)
})

test('the cabinet makes the picture of a PDF, and the sheet zooms and turns its pages', async ({ page }) => {
  const failures = failedApiCalls(page)
  await logIn(page)
  const { id: caseId } = await apiCall<{ id: number }>(page, 'POST', '/cases', { ...worksEveryDay, name: `E2E 圖櫃 ${uniqueSuffix()}`, clientName: '林小姐' })
  await upload(page, caseId, { name: 'plan.pdf', mimeType: 'application/pdf', buffer: Buffer.from(twoPagePdf) }, { title: '平面配置圖' })
  await page.goto(`/cases/${caseId}?tab=documents`)
  const picture = page.getByRole('link', { name: /^平面配置圖 第 1 版/ }).locator('img')
  await expect.poll(() => picture.evaluate((image: HTMLImageElement) => image.naturalWidth)).toBeGreaterThan(300)
  await openDrawing(page, '平面配置圖')
  const sheet = page.locator('.sheet-stage__image')
  await expect.poll(async () => Math.round((await sheet.boundingBox())?.width ?? 0)).toBe(page.viewportSize()?.width)
  await expectNoSidewaysScroll(page)
  await sheet.dblclick({ force: true })
  await expect(page.getByRole('button', { name: '全圖' })).toBeVisible()
  await page.getByRole('button', { name: '全圖' }).click()
  await page.getByRole('button', { name: '下一頁' }).click()
  await expect(page.getByText('第 2／2 頁')).toBeVisible()
  await expect(sheet).toHaveAttribute('src', /^blob:/)
  await accessibilityChecker(page).check('圖面大圖')
  expect(failures).toEqual([])
})
