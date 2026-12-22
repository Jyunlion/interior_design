import { expect, test } from './fixtures.ts'
import { logIn } from './designer.ts'
import { apiCall, failedApiCalls, openClient, openFold, seedConfirmedQuote, taipeiToday, uniqueSuffix } from './journey.ts'

const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64')

test('designer pairs two site log photos and the client sees only paired photos in the album', async ({ page, browser }) => {
  const suffix = uniqueSuffix()
  const caseName = `E2E 許宅前後對照 ${suffix}`
  const designerFailures = failedApiCalls(page)
  await logIn(page)
  const caseId = await seedConfirmedQuote(page, caseName, [{ trade: '木作', name: '客廳天花板', unit: '式', quantity: 1, unitPrice: 50000 }])

  const upload = async (name: string) => {
    const response = await page.request.post(`/api/cases/${caseId}/photos`, { multipart: { photo: { name, mimeType: 'image/png', buffer: png } } })
    expect(response.ok()).toBe(true)
    return ((await response.json()) as { id: number }).id
  }
  const beforeId = await upload('before.png')
  const afterId = await upload('after.png')
  const strayId = await upload('stray.png')
  const today = taipeiToday()
  await apiCall(page, 'POST', `/cases/${caseId}/site-logs`, { logDate: today, summary: '拆除前現況', concealedWork: false, photoIds: [beforeId] })
  await apiCall(page, 'POST', `/cases/${caseId}/site-logs`, { logDate: today, summary: '完工拍照', concealedWork: false, photoIds: [afterId] })
  await apiCall(page, 'POST', `/cases/${caseId}/punch-items`, { location: '客廳', description: '牆角補土', trade: '油漆', photoIds: [strayId] })
  const progress = await apiCall<{ token: string }>(page, 'POST', `/cases/${caseId}/progress-link`)

  await test.step('designer creates a pair in 驗收 › 前後對照', async () => {
    await page.goto(`/cases/${caseId}?tab=punch`)
    const album = page.getByRole('region', { name: /前後對照/ })
    await expect(album.getByText('挑同一個空間的施工前和完工照片')).toBeVisible()
    await album.getByRole('button', { name: '＋ 新增一組' }).click()
    await album.getByRole('button', { name: '客廳', exact: true }).click()
    await album.getByRole('button', { name: '選施工前照片' }).click()
    await page.getByRole('dialog', { name: '選施工前照片' }).getByRole('button', { name: new RegExp(`照片 ${beforeId}$`) }).click()
    await album.getByRole('button', { name: '選完工後照片' }).click()
    await page.getByRole('dialog', { name: '選完工後照片' }).getByRole('button', { name: new RegExp(`照片 ${afterId}$`) }).click()
    await album.getByRole('button', { name: '儲存' }).click()
    await expect(album.getByText('1 組')).toBeVisible()
    await expect(album.getByRole('img', { name: '客廳施工前' })).toBeVisible()
    await expect(album.getByRole('img', { name: '客廳完工後' })).toBeVisible()
  })

  const { client, clientPage, clientFailures } = await openClient(browser)

  await test.step('client progress link shows the album and both photos load', async () => {
    await clientPage.goto(`/s/${progress.token}`)
    const album = clientPage.getByRole('region', { name: '完工前後對照' })
    await expect(album).toBeVisible()
    await openFold(clientPage, '完工前後對照')
    await expect(album.getByText('客廳')).toBeVisible()
    const before = album.getByRole('img', { name: '客廳施工前' })
    const after = album.getByRole('img', { name: '客廳完工後' })
    await expect(before).toBeVisible()
    await expect(after).toBeVisible()
    for (const image of [before, after]) {
      await expect.poll(() => image.evaluate((element: HTMLImageElement) => element.complete && element.naturalWidth > 0)).toBe(true)
    }
    for (const id of [beforeId, afterId]) {
      const response = await clientPage.request.get(`/api/share/${progress.token}/photos/${id}`)
      expect(response.status()).toBe(200)
    }
  })

  await test.step('a photo outside every pair is not reachable through the progress link', async () => {
    const response = await clientPage.request.get(`/api/share/${progress.token}/photos/${strayId}`)
    expect(response.status()).toBe(404)
  })

  await client.close()
  expect(designerFailures).toEqual([])
  expect(clientFailures).toEqual([])
})
