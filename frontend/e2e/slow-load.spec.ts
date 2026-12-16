import { expect, test } from './fixtures.ts'
import { logIn } from './designer.ts'
import { failedApiCalls, uniqueSuffix } from './journey.ts'

test('editing a case on a slow network keeps its warranty lines', async ({ page }) => {
  const failures = failedApiCalls(page)
  await logIn(page)
  const created = await page.request.post('/api/cases', { data: { name: `E2E 慢網路 ${uniqueSuffix()}`, clientName: '林小姐' } })
  expect(created.ok()).toBe(true)
  const caseId = ((await created.json()) as { id: number }).id
  const warranty = await page.request.put(`/api/cases/${caseId}/warranty-items`, { data: { items: [{ trade: '防水', months: 60, note: '浴室' }] } })
  expect(warranty.ok()).toBe(true)

  let releaseWarranty: () => void = () => undefined
  const warrantyHeld = new Promise<void>((release) => {
    releaseWarranty = release
  })
  await page.route(`**/api/cases/${caseId}/warranty-items`, async (route) => {
    if (route.request().method() === 'GET') {
      await warrantyHeld
    }
    await route.continue()
  })

  await page.goto(`/cases/${caseId}/edit`)
  await expect(page.getByText('載入中…')).toBeVisible()
  await expect(page.getByLabel('地址')).toHaveCount(0)
  await expect(page.getByRole('button', { name: '儲存' })).toHaveCount(0)

  releaseWarranty()
  await page.getByLabel('地址').fill('台北市大安區和平東路一段 1 號')
  const saved = page.waitForResponse((response) => response.request().method() === 'PUT' && response.url().endsWith(`/api/cases/${caseId}`))
  await page.getByRole('button', { name: '儲存' }).click()
  expect((await saved).status()).toBe(200)

  await page.unroute(`**/api/cases/${caseId}/warranty-items`)
  const items = (await (await page.request.get(`/api/cases/${caseId}/warranty-items`)).json()) as { trade: string; months: number }[]
  expect(items).toEqual([expect.objectContaining({ trade: '防水', months: 60 })])
  expect(failures).toEqual([])
})

test('a quote opened from its case loads the case alongside the quote, and a wrong hint is ignored', async ({ page }) => {
  await logIn(page)
  const caseName = `E2E 報價預載 ${uniqueSuffix()}`
  const created = await page.request.post('/api/cases', { data: { name: caseName, clientName: '陳先生' } })
  expect(created.ok()).toBe(true)
  const caseId = ((await created.json()) as { id: number }).id
  const quoteResponse = await page.request.post(`/api/cases/${caseId}/quotes`, { data: {} })
  expect(quoteResponse.ok()).toBe(true)
  const quoteId = ((await quoteResponse.json()) as { id: number }).id

  await page.goto(`/cases/${caseId}?tab=quotes`)
  const quoteLink = page.locator(`a[href="/quotes/${quoteId}?case=${caseId}"]`).first()
  await expect(quoteLink).toBeVisible()

  let releaseQuote: () => void = () => undefined
  const quoteHeld = new Promise<void>((release) => {
    releaseQuote = release
  })
  const requestedWhileHeld: string[] = []
  let holding = true
  page.on('request', (request) => {
    if (holding && request.method() === 'GET' && request.url().includes('/api/')) {
      requestedWhileHeld.push(new URL(request.url()).pathname)
    }
  })
  await page.route(`**/api/quotes/${quoteId}`, async (route) => {
    if (route.request().method() === 'GET') {
      await quoteHeld
    }
    await route.continue()
  })

  await page.goto(`/quotes/${quoteId}?case=${caseId}`)
  await expect.poll(() => requestedWhileHeld).toEqual(expect.arrayContaining([`/api/quotes/${quoteId}`, `/api/cases/${caseId}`, `/api/cases/${caseId}/measurements`]))
  holding = false
  releaseQuote()
  await expect(page.getByText(`${caseName}，點項目即可修改`)).toBeVisible()
  await page.unroute(`**/api/quotes/${quoteId}`)

  await page.goto(`/quotes/${quoteId}?case=${caseId + 100000}`)
  await expect(page.getByText(`${caseName}，點項目即可修改`)).toBeVisible()
  await expect(page.getByRole('link', { name: '返回' })).toHaveAttribute('href', `/cases/${caseId}?tab=quotes`)
})
