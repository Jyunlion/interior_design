import type { Page } from '@playwright/test'
import { expect, test } from './fixtures.ts'
import { logIn, openHomeFold } from './designer.ts'
import { apiCall, failedApiCalls, openClient, uniqueSuffix } from './journey.ts'

const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64')

async function drawnPhotos(page: Page, count: number) {
  const drawn = await page.evaluate((amount) => {
    const canvas = document.createElement('canvas')
    canvas.width = 64
    canvas.height = 48
    const pen = canvas.getContext('2d') as CanvasRenderingContext2D
    return Array.from({ length: amount }, () => {
      for (let x = 0; x < 8; x++) {
        for (let y = 0; y < 6; y++) {
          pen.fillStyle = `hsl(${Math.random() * 360} 60% 60%)`
          pen.fillRect(x * 8, y * 8, 8, 8)
        }
      }
      return canvas.toDataURL('image/png').split(',')[1]
    })
  }, count)
  return drawn.map((base64, index) => ({ name: `reference-${index}.png`, mimeType: 'image/png', buffer: Buffer.from(base64, 'base64') }))
}

test('designer sends a design proposal, the client picks an option, and that version is locked', async ({ page, browser }) => {
  const caseName = `E2E 何宅提案 ${uniqueSuffix()}`
  const floor = `超耐磨 ${uniqueSuffix()}`
  const designerFailures = failedApiCalls(page)
  await logIn(page)
  const uploaded = await page.request.post('/api/material-photos', { multipart: { photo: { name: 'floor.png', mimeType: 'image/png', buffer: png } } })
  const { id: floorPhoto } = (await uploaded.json()) as { id: number }
  await apiCall(page, 'POST', '/materials', { trade: '木作', name: '木地板', spec: floor, vendor: '大同建材', vendorContact: '', price: 5200, unit: '坪', note: '', photoIds: [floorPhoto] })
  const { id: caseId } = await apiCall<{ id: number }>(page, 'POST', '/cases', { name: caseName, clientName: '何小姐', clientPhone: '', address: '', startOn: '' })

  await test.step('designer builds two options from the quote tab', async () => {
    await page.goto(`/cases/${caseId}`)
    await page.getByRole('button', { name: '設計提案' }).click()
    await page.getByRole('button', { name: '新增設計提案' }).click()
    await expect(page.getByRole('heading', { name: '設計提案（第 1 版）' })).toBeVisible()
    await page.locator('input[type="file"]').setInputFiles([
      { name: 'a.png', mimeType: 'image/png', buffer: png },
      { name: 'b.png', mimeType: 'image/png', buffer: png },
    ])
    await page.getByRole('button', { name: '整體風格照片 2' }).click()
    await page.getByLabel('品名（選填）').fill('布沙發')
    await page.getByRole('button', { name: '從材料庫加入' }).click()
    const library = page.getByRole('dialog', { name: '從材料庫帶入' })
    await library.getByLabel('搜尋材料庫').fill(floor)
    await library.getByRole('button', { name: new RegExp(floor) }).click()
    await expect(page.getByRole('button', { name: '整體風格照片 3：木地板' })).toBeVisible()
    await page.getByText('加配色').click()
    await page.getByRole('button', { name: '橡木' }).click()
    await page.getByLabel('內部備註（業主看不到）').fill('預算抓緊一點')
    await page.getByRole('button', { name: '複製成新方案' }).click()
    await page.getByLabel('方案名稱').filter({ visible: true }).fill('方案 B 深色')
    await expect(page.getByText(/已自動儲存/)).toBeVisible()
    await page.getByRole('button', { name: '傳給業主' }).click()
    await expect(page.getByRole('region', { name: '業主連結' })).toBeVisible()
  })

  const link = (await page.getByRole('link', { name: '預覽業主畫面' }).getAttribute('href')) ?? ''
  const oldPath = new URL(link, page.url()).pathname
  const { client, clientPage, clientFailures } = await openClient(browser)

  await test.step('client marks photos, picks an option and submits', async () => {
    await clientPage.goto(oldPath)
    await expect(clientPage.getByRole('heading', { name: '方案 B 深色' })).toBeVisible()
    await expect(clientPage.getByText('預算抓緊一點')).toHaveCount(0)
    await expect(clientPage.getByText(floor)).toHaveCount(2)
    await expect(clientPage.getByText(/大同建材|5,200/)).toHaveCount(0)
    const second = clientPage.getByRole('region', { name: '方案 B 深色' })
    await second.getByRole('group', { name: '布沙發' }).getByRole('button', { name: '喜歡' }).click()
    await second.getByRole('button', { name: '不要' }).first().click()
    const opener = second.getByRole('button', { name: '看大圖：布沙發' })
    await opener.scrollIntoViewIfNeeded()
    await opener.click()
    const viewer = clientPage.getByRole('dialog', { name: '看大圖' })
    const stayedAt = await clientPage.evaluate(() => window.scrollY)
    await expect(viewer.getByRole('status')).toHaveText('5／6')
    await expect(viewer.getByRole('group', { name: '大圖的布沙發' }).getByRole('button', { name: '喜歡' })).toHaveAttribute('aria-pressed', 'true')
    await clientPage.mouse.move(300, 300)
    await clientPage.mouse.down()
    await clientPage.mouse.move(90, 304, { steps: 6 })
    await clientPage.mouse.up()
    await expect(viewer.getByRole('status')).toHaveText('6／6')
    await viewer.getByRole('group', { name: '大圖的木地板' }).getByRole('button', { name: '喜歡' }).click()
    await clientPage.goBack()
    await expect(viewer).toHaveCount(0)
    expect(await clientPage.evaluate(() => window.scrollY)).toBe(stayedAt)
    await second.getByRole('group', { name: '木地板' }).getByRole('button', { name: '喜歡' }).click()
    await clientPage.getByRole('radio', { name: '方案 B 深色' }).check()
    await clientPage.getByLabel('想跟設計師說的話（選填）').fill('窗簾想要亞麻')
    await clientPage.getByLabel('您的姓名').fill('何小姐')
    await clientPage.getByRole('button', { name: '送出我的選擇' }).click()
    await expect(clientPage.getByText(/何小姐 已於 .+選了「方案 B 深色」/)).toBeInViewport()
    await clientPage.reload()
    await expect(clientPage.getByRole('button', { name: '送出我的選擇' })).toHaveCount(0)
  })

  await test.step('designer sees the reply at home and the version is locked', async () => {
    await openHomeFold(page, '業主與師傅最近的回覆')
    await expect(page.getByRole('link').filter({ hasText: caseName }).filter({ hasText: '設計提案' }).first()).toBeVisible()
    await page.goto(`/cases/${caseId}?tab=proposals`)
    await page.getByRole('link', { name: /^設計提案（第 1 版）/ }).click()
    await expect(page.getByText('業主留言：窗簾想要亞麻')).toBeVisible()
    await expect(page.getByText(/照片喜歡 1 張、不要 1 張/)).toBeVisible()
    await expect(page.getByLabel('提案名稱')).toHaveCount(0)
  })

  await test.step('designer turns what the client liked into selections once', async () => {
    const picks = page.getByRole('region', { name: '轉成選材' })
    await picks.getByRole('heading', { name: '轉成選材' }).click()
    await expect(picks.getByRole('checkbox', { name: /布沙發/ })).toBeChecked()
    await expect(picks.getByRole('checkbox', { name: new RegExp(floor) })).not.toBeChecked()
    await picks.getByText('業主不要或沒寫品名的 1 張').click()
    await expect(picks.getByRole('checkbox', { name: /業主不要/ })).not.toBeChecked()
    await picks.getByRole('checkbox', { name: new RegExp(floor) }).check()
    await picks.getByRole('button', { name: '建立 2 項選材' }).click()
    await expect(picks.getByText('已轉選材')).toHaveCount(2)
    await picks.getByRole('button', { name: '存到材料庫：整體風格・木地板' }).click()
    await expect(picks.getByText('材料庫已經有這項')).toBeVisible()
    await page.reload()
    await expect(picks.getByText('已轉選材')).toHaveCount(2)
    await picks.getByRole('heading', { name: '轉成選材' }).click()
    await picks.getByRole('link', { name: '到選材傳給業主' }).click()
    await expect(page.getByRole('img', { name: '整體風格・木地板 樣品照片' })).toBeVisible()
    await expect(page.getByText('2 項待業主確認', { exact: true })).toBeVisible()
    await page.goBack()
  })

  const credit = `設計雜誌 ${uniqueSuffix()}`

  await test.step('designer keeps reference photos in the inspiration library, tagged together', async () => {
    const proposalUrl = page.url()
    await page.goto('/catalog/materials')
    await page.getByRole('link', { name: '靈感', exact: true }).click()
    await page.getByLabel('＋ 加照片').setInputFiles(await drawnPhotos(page, 2))
    await expect(page.getByRole('button', { name: '存 2 張到圖庫' })).toBeEnabled()
    await page.getByRole('button', { name: '客廳', exact: true }).click()
    await page.getByRole('button', { name: '北歐', exact: true }).click()
    await page.getByLabel('出處（選填）').fill(credit)
    await page.getByRole('button', { name: '存 2 張到圖庫' }).click()
    await expect(page.getByText('✓ 已加 2 張')).toBeVisible()
    await page.goto(proposalUrl)
  })

  await test.step('a new draft leaves the old link alone until it is sent', async () => {
    await page.getByRole('button', { name: '改成第 2 版' }).click()
    await expect(page.getByRole('heading', { name: '設計提案（第 2 版）' })).toBeVisible()
    await expect(page.getByText('留言：窗簾想要亞麻')).toBeVisible()
    await expect(page.getByRole('list', { name: '不要' }).getByRole('img')).toHaveCount(1)
    await expect(page.getByRole('list', { name: '喜歡' }).getByRole('img', { name: '布沙發' })).toBeVisible()
    await clientPage.goto(oldPath)
    await expect(clientPage.getByText(/選了「方案 B 深色」/)).toBeVisible()
    await expect(clientPage.getByText(/這是舊版/)).toHaveCount(0)
    await page.getByRole('button', { name: '從靈感圖庫挑' }).click()
    const picker = page.getByRole('dialog', { name: '從靈感圖庫挑' })
    await picker.getByRole('button', { name: '搜尋', exact: true }).click()
    await picker.getByLabel('搜尋靈感圖庫').fill(credit)
    await picker.getByRole('button', { name: '照片 2，客廳、北歐', exact: true }).click()
    await picker.getByRole('button', { name: '照片 1，客廳、北歐', exact: true }).click()
    await picker.getByRole('button', { name: '加入 2 張' }).click()
    await expect(page.getByRole('button', { name: /^整體風格照片 5：/ })).toBeVisible()
    await page.getByRole('button', { name: '傳給業主' }).click()
    await expect(page.getByRole('region', { name: '業主連結' })).toBeVisible()
    await clientPage.reload()
    await expect(clientPage.getByText(/這是舊版/)).toBeVisible()
    await clientPage.getByRole('link', { name: '看第 2 版' }).click()
    await expect(clientPage.getByRole('button', { name: '送出我的選擇' })).toBeVisible()
    const picked = clientPage.getByRole('img', { name: '整體風格照片 5' })
    await picked.scrollIntoViewIfNeeded()
    await expect.poll(() => picked.evaluate((image: HTMLImageElement) => image.naturalWidth)).toBeGreaterThan(0)
    await expect(clientPage.getByText(credit)).toHaveCount(0)
    await expect(clientPage.getByText('北歐')).toHaveCount(0)
  })

  await test.step('deleting a library photo keeps it in the sent proposal', async () => {
    await page.goto('/catalog/inspiration')
    await page.getByRole('button', { name: '搜尋', exact: true }).click()
    await page.getByLabel('搜尋靈感圖庫').fill(credit)
    await page.getByRole('button', { name: '照片 1，客廳、北歐', exact: true }).click()
    const viewer = page.getByRole('dialog', { name: '靈感照片' })
    await expect(viewer.getByText('提案用過 1 案')).toBeVisible()
    await viewer.getByRole('button', { name: '刪除' }).click()
    await viewer.getByRole('button', { name: '確定刪除' }).click()
    await expect(viewer).toHaveCount(0)
    await expect(page.getByRole('list', { name: '靈感照片' }).getByRole('listitem')).toHaveCount(1)
    await clientPage.reload()
    const kept = clientPage.getByRole('img', { name: '整體風格照片 5' })
    await kept.scrollIntoViewIfNeeded()
    await expect.poll(() => kept.evaluate((image: HTMLImageElement) => image.naturalWidth)).toBeGreaterThan(0)
  })

  const secondPath = new URL(clientPage.url()).pathname

  await test.step('client wants none of the options and taps what to change', async () => {
    await clientPage.getByRole('group', { name: '布沙發' }).first().getByRole('button', { name: '不要' }).click()
    await clientPage.getByRole('radio', { name: '都不要，想再調整' }).check()
    await clientPage.getByRole('button', { name: '顏色' }).click()
    await clientPage.getByLabel('您的姓名').fill('何小姐')
    await clientPage.getByRole('button', { name: '送出，請設計師修改' }).click()
    await expect(clientPage.getByRole('status').filter({ hasText: '已請設計師修改，還沒選方案' })).toBeInViewport()
    await expect(clientPage.getByText('您寫的：想調整：顏色')).toBeVisible()
  })

  await test.step('designer sees it as unfinished and starts from the reply', async () => {
    await page.goto(`/cases/${caseId}/final`)
    await expect(page.getByText('業主請你修改設計提案 第 2 版')).toBeVisible()
    await page.goto(`/cases/${caseId}`)
    await page.getByRole('link', { name: /業主請你修改設計提案/ }).click()
    await expect(page.getByText('業主都不要，想再調整')).toBeVisible()
    await expect(page.getByRole('region', { name: '轉成選材' })).toHaveCount(0)
    await page.getByRole('button', { name: '改成第 3 版' }).click()
    await expect(page.getByText('業主對第 2 版的回覆')).toBeVisible()
    await expect(page.getByText('留言：想調整：顏色')).toBeVisible()
    await expect(page.getByRole('list', { name: '不要' }).getByRole('img', { name: '布沙發' })).toBeVisible()
    await page.getByRole('button', { name: '傳給業主' }).click()
    await expect(page.getByRole('region', { name: '業主連結' })).toBeVisible()
  })

  await test.step('client picks from the new version and both sides list the choice as final', async () => {
    await clientPage.goto(secondPath)
    await clientPage.getByRole('link', { name: '看第 3 版' }).click()
    await clientPage.getByRole('radio', { name: '方案 A', exact: true }).check()
    await clientPage.getByRole('button', { name: '送出我的選擇' }).click()
    await expect(clientPage.getByText(/何小姐 已於 .+選了「方案 A」/)).toBeInViewport()
    await page.goto(`/cases/${caseId}/final`)
    const settled = page.getByRole('link').filter({ hasText: '設計提案 第 3 版' })
    await expect(settled).toContainText(/方案 A・何小姐 .+選定/)
    const { token } = await apiCall<{ token: string }>(page, 'POST', `/cases/${caseId}/progress-link`)
    await clientPage.goto(`/s/${token}/final`)
    await clientPage.getByText('確認過的文件').click()
    await expect(clientPage.getByText('設計提案 第 3 版')).toBeVisible()
    await expect(clientPage.getByText(/何小姐 .+ 選定/)).toBeVisible()
  })

  await client.close()
  expect(designerFailures).toEqual([])
  expect(clientFailures).toEqual([])
})

test('designer presents a draft face to face, records marks and a choice, and the client link still asks', async ({ page, browser }) => {
  const suffix = uniqueSuffix()
  const failures = failedApiCalls(page)
  await logIn(page)
  const { id: caseId } = await apiCall<{ id: number }>(page, 'POST', '/cases', { name: `E2E 簡報 ${suffix}`, clientName: '何小姐', clientPhone: '', address: '', startOn: '' })
  const sections = (hex: string) => [{ name: '客廳', description: '採光留給沙發區', colors: [{ name: '主色', hex }], items: [] }]
  const { id } = await apiCall<{ id: number }>(page, 'POST', `/cases/${caseId}/proposals`, {
    title: '客廳風格', designerNote: '毛利抓三成', options: [{ name: '木質', description: '', sections: sections('#c8a27a') }, { name: '純白', description: '', sections: sections('#f3eee4') }],
  })
  await page.goto(`/proposals/${id}`)
  await page.locator('input[type="file"]').first().setInputFiles(await drawnPhotos(page, 2))
  await expect(page.getByRole('button', { name: /^客廳照片 2/ })).toBeVisible()
  await page.getByText('加配色').first().click()
  await page.getByRole('button', { name: '從照片吸色' }).click()
  const sampler = page.getByRole('dialog', { name: '從照片吸色' })
  await expect(sampler.getByRole('group', { name: '照片裡的主要顏色' }).getByRole('button').nth(4)).toBeVisible()
  await sampler.getByRole('img', { name: '點照片上的一點吸色' }).click({ position: { x: 40, y: 40 } })
  await sampler.getByLabel(/ 的色名$/).fill('照片裡的藍')
  await sampler.getByRole('button', { name: '加入 1 色' }).click()
  await expect(page.getByRole('button', { name: '移除配色 照片裡的藍' })).toBeVisible()
  await page.getByRole('button', { name: '簡報給業主看' }).click()

  await page.emulateMedia({ reducedMotion: 'reduce' })
  const place = page.getByRole('status')
  await page.getByRole('button', { name: '開始看' }).click()
  await expect(place).toHaveText('2／6')
  await expect(page.getByText('毛利抓三成')).toHaveCount(0)
  await page.getByRole('group', { name: '木質客廳照片 1' }).getByRole('button', { name: '喜歡' }).click()

  await page.mouse.move(300, 300)
  await page.mouse.down()
  await page.mouse.move(90, 304, { steps: 6 })
  await page.mouse.up()
  await expect(place).toHaveText('3／6')
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('ArrowRight')
  await expect(page.getByRole('list', { name: '客廳比較' })).toBeVisible()

  for (const size of [{ width: 844, height: 390 }, { width: 1024, height: 768 }, { width: 390, height: 844 }]) {
    await page.setViewportSize(size)
    const [first, second] = await page.getByRole('list', { name: '客廳比較' }).locator('> li').evaluateAll((sides) => sides.map((side) => side.getBoundingClientRect().toJSON() as DOMRect))
    expect(first.width).toBeGreaterThan(100)
    expect(second.right).toBeLessThanOrEqual(size.width)
    expect(second.bottom).toBeLessThanOrEqual(size.height)
  }
  await page.keyboard.press('ArrowRight')
  await page.getByRole('button', { name: '選這個：純白' }).click()
  await page.getByRole('button', { name: '確定選定' }).click()
  await expect(page.getByText('當面選定', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: '結束簡報' }).last().click()

  await expect(page.getByRole('region', { name: '當面選定' })).toContainText('當面選了「純白」，照片喜歡 1 張')
  await page.goto(`/cases/${caseId}?tab=proposals`)
  await expect(page.getByText('當面選定', { exact: true })).toBeVisible()
  await expect(page.getByRole('link', { name: '簡報給業主看：客廳風格（第 1 版）' })).toBeVisible()

  const { shareToken } = (await (await page.request.get(`/api/proposals/${id}`)).json()) as { shareToken: string }
  const { client, clientPage, clientFailures } = await openClient(browser)
  await clientPage.goto(`/s/${shareToken}`)
  await expect(clientPage.getByRole('button', { name: '送出我的選擇' })).toBeVisible()
  await expect(clientPage.getByText('當面')).toHaveCount(0)
  await expect(clientPage.getByRole('radio', { name: '純白' })).not.toBeChecked()
  await client.close()
  expect(failures).toEqual([])
  expect(clientFailures).toEqual([])
})
