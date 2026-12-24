import { expect, test } from './fixtures.ts'
import { logIn } from './designer.ts'
import { apiCall, drawnSignature, failedApiCalls, openClient, seedConfirmedQuote, taipeiDaysFromToday, taipeiToday, uniqueSuffix } from './journey.ts'

const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64')

type Link = { token: string }

test('a finished case becomes a portfolio work and a new prospect goes from the link to the needs form', async ({ page, browser }) => {
  const suffix = uniqueSuffix()
  const caseName = `E2E 林宅作品 ${suffix}`
  const title = `留給餐桌的光 ${suffix}`
  const designerFailures = failedApiCalls(page)
  await logIn(page)
  const { client, clientPage, clientFailures } = await openClient(browser)
  const caseId = await seedConfirmedQuote(page, caseName, [{ trade: '油漆', name: '全室粉刷', unit: '式', quantity: 1, unitPrice: 60000 }], '台北市信義區松仁路100號8樓')

  const log = async (logDate: string, count: number) => {
    const photoIds: number[] = []
    for (let index = 0; index < count; index++) {
      const uploaded = await page.request.post(`/api/cases/${caseId}/photos`, { multipart: { photo: { name: 'site.png', mimeType: 'image/png', buffer: png } } })
      expect(uploaded.ok()).toBe(true)
      photoIds.push(((await uploaded.json()) as { id: number }).id)
    }
    await apiCall(page, 'POST', `/cases/${caseId}/site-logs`, { logDate, summary: '現場照片', concealedWork: false, photoIds })
    return photoIds
  }
  const [beforePhotoId] = await log(taipeiDaysFromToday(-60), 1)
  const finished = await log(taipeiToday(), 5)
  await apiCall(page, 'POST', `/cases/${caseId}/before-after`, { space: '客廳', beforePhotoId, afterPhotoId: finished[0] })
  const acceptance = await apiCall<Link>(page, 'POST', `/cases/${caseId}/acceptance-link`)
  await apiCall(clientPage, 'POST', `/share/${acceptance.token}/confirm`, { name: '林小姐', signature: await drawnSignature(page) })
  const progress = await apiCall<Link>(page, 'POST', `/cases/${caseId}/progress-link`)
  await apiCall(clientPage, 'POST', `/share/${progress.token}/feedback`, { rating: 5, comment: '', displayName: '林小姐', consentPhotos: true, consentQuote: false })
  const other = await apiCall<{ id: number }>(page, 'POST', '/portfolio/works', {
    caseId, title: `另一個作品 ${suffix}`, styles: [], areaPing: 0, district: '', story: '',
    items: [{ photo: { id: 0, casePhotoId: finished[1], inspirationId: 0 }, before: null, space: '', cover: true }],
  })
  await apiCall(page, 'POST', `/portfolio/works/${other.id}/publish`, { agreedBy: '', agreedOn: '', agreedHow: '' })

  await test.step('the designer names the preselected photos and publishes', async () => {
    await page.goto(`/catalog/portfolio/new?case=${caseId}`)
    await expect(page.getByText(/林小姐同意公開/)).toBeVisible()
    await expect(page.getByRole('list', { name: '作品照片' }).getByRole('button', { name: '照片 1，封面 客廳，有施工前' })).toBeVisible()
    await page.getByLabel('作品名稱').fill(`林宅 ${suffix}`)
    await page.getByRole('button', { name: '發布', exact: true }).click()
    await expect(page.getByRole('alert')).toBeVisible()
    await page.getByLabel('作品名稱').fill(title)
    await page.getByRole('button', { name: '發布', exact: true }).click()
    await expect(page.getByRole('status')).toContainText(`已發布「${title}」`)
  })

  let shared = ''
  await test.step('the prospects page leads to a link for a new prospect', async () => {
    await page.goto('/intakes')
    await page.getByRole('link', { name: '傳作品集' }).click()
    const sheet = page.getByRole('dialog', { name: '傳作品集' })
    await sheet.getByLabel('稱呼').fill(`張小姐${suffix}`)
    await sheet.getByRole('button', { name: '準備連結' }).click()
    await expect(sheet.getByRole('link', { name: '傳到 LINE' })).toBeVisible()
    shared = (await sheet.getByRole('link', { name: '預覽對方畫面' }).getAttribute('href')) ?? ''
    await sheet.getByRole('button', { name: '關閉', exact: true }).click()
    await expect(page).toHaveURL(/\/intakes/)
  })

  await test.step('the prospect reads a work without anything that points to the client', async () => {
    await clientPage.goto(shared)
    await clientPage.getByRole('list', { name: '作品' }).getByRole('link', { name: new RegExp(title) }).click()
    await expect(clientPage.getByRole('heading', { level: 1, name: title })).toBeVisible()
    const slider = clientPage.getByRole('slider', { name: '左右拖曳，比較客廳施工前和完工後' })
    await slider.focus()
    await slider.press('ArrowRight')
    await expect(slider).toHaveValue('51')
    const after = clientPage.getByRole('img', { name: '客廳完工後' })
    await expect.poll(() => after.evaluate((element: HTMLImageElement) => element.complete && element.naturalWidth > 0)).toBe(true)
    await expect(clientPage.locator('body')).not.toContainText(/林宅|林小姐|林美華|松仁路|60,000/)
  })

  await test.step('back returns to the works and the next step is the needs form', async () => {
    await clientPage.goBack()
    await expect(clientPage.getByRole('list', { name: '作品' })).toBeVisible()
    await clientPage.getByRole('link', { name: '填我家的需求' }).click()
    await expect(clientPage).not.toHaveURL(shared)
    await expect(clientPage.getByLabel(/您的姓名|怎麼稱呼|姓名/).first()).toBeVisible()
  })

  await test.step('the prospects page says the portfolio was opened', async () => {
    await page.goto('/intakes')
    await expect(page.getByRole('list', { name: '洽談中的客人' }).getByRole('listitem').filter({ hasText: `張小姐${suffix}` })).toContainText('作品集看過 1 次')
  })

  await test.step('withdrawn permission takes the work off the link', async () => {
    await page.goto('/catalog/portfolio')
    await expect(page.getByRole('button', { name: new RegExp(`張小姐${suffix}.*看過 1 次`) })).toBeVisible()
    await page.getByRole('link', { name: new RegExp(title) }).click()
    await page.getByRole('button', { name: '業主收回同意' }).click()
    await page.getByRole('button', { name: '確定下架' }).click()
    await expect(page.getByText(/業主收回同意$/).first()).toBeVisible()
    await clientPage.goto(shared)
    await expect(clientPage.getByRole('heading', { level: 1 })).toBeVisible()
    await expect(clientPage.getByText(title)).toHaveCount(0)
  })

  await client.close()
  expect(designerFailures.filter((failure) => !failure.startsWith('400 POST'))).toEqual([])
  expect(clientFailures).toEqual([])
})
