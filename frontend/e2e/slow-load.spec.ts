import type { Page } from '@playwright/test'
import { expect, test } from './fixtures.ts'
import { logIn, skipStudioGateIfShown } from './designer.ts'
import { apiCall, failedApiCalls, uniqueSuffix } from './journey.ts'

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
  await expect(page.getByText('載入中…').first()).toBeVisible()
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
  const quoteLink = page.locator(`a[href="/quotes/${quoteId}?case=${caseId}"]:visible`).first()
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
  await expect(page.getByText(caseName, { exact: true })).toBeVisible()
  await page.unroute(`**/api/quotes/${quoteId}`)

  await page.goto(`/quotes/${quoteId}?case=${caseId + 100000}`)
  await expect(page.getByText(caseName, { exact: true })).toBeVisible()
  await expect(page.getByRole('link', { name: '返回' })).toHaveAttribute('href', `/cases/${caseId}?tab=quotes`)
})

async function holdGets(page: Page, path: string): Promise<() => void> {
  let release: () => void = () => undefined
  const held = new Promise<void>((done) => {
    release = done
  })
  await page.route(path, async (route) => {
    if (route.request().method() === 'GET') {
      await held
    }
    await route.continue()
  })
  return () => release()
}

async function seedDraftQuote(page: Page): Promise<{ caseId: number; quoteId: number }> {
  const created = await apiCall<{ id: number }>(page, 'POST', '/cases', { name: `E2E 慢網路報價 ${uniqueSuffix()}`, clientName: '林小姐' })
  const quote = await apiCall<{ id: number }>(page, 'POST', `/cases/${created.id}/quotes`)
  await apiCall(page, 'PUT', `/quotes/${quote.id}`, {
    items: [{ trade: '泥作', name: '浴室貼磚', unit: '坪', quantityMilli: 6000, unitPrice: 5000, unitCost: 0, brandModel: '', note: '' }],
    terms: '',
    discount: 0,
    taxRate: 0,
  })
  return { caseId: created.id, quoteId: quote.id }
}

test('sending a quote before its payments arrive waits for them, then still asks about payment stages', async ({ page }) => {
  await logIn(page)
  const { caseId, quoteId } = await seedDraftQuote(page)
  const release = await holdGets(page, `**/api/cases/${caseId}/payments`)
  let sends = 0
  page.on('request', (request) => {
    sends += request.method() === 'POST' && request.url().endsWith(`/api/quotes/${quoteId}/send`) ? 1 : 0
  })

  await page.goto(`/quotes/${quoteId}`)
  await page.getByRole('button', { name: '送給業主確認' }).click()
  await expect(page.getByRole('button', { name: '處理中…' })).toBeDisabled()
  expect(sends).toBe(0)

  release()
  await skipStudioGateIfShown(page, page.getByText('還沒設付款分期').first())
  expect(sends).toBe(0)
})

test('when the payments cannot be loaded, sending a quote says so and tries again', async ({ page }) => {
  await logIn(page)
  const { caseId, quoteId } = await seedDraftQuote(page)
  const payments = `**/api/cases/${caseId}/payments`
  await page.route(payments, (route) => (route.request().method() === 'GET' ? route.abort() : route.continue()))

  await page.goto(`/quotes/${quoteId}`)
  await page.getByRole('button', { name: '送給業主確認' }).click()
  const retry = page.getByRole('button', { name: '再試一次' })
  await expect(retry).toBeVisible()
  await expect(page.getByRole('button', { name: '不檢查，照樣傳' })).toBeVisible()

  await page.unroute(payments)
  await retry.click()
  await skipStudioGateIfShown(page, page.getByText('還沒設付款分期').first())
})

test('a case opened from an intake is only filled in once the intake arrives, so nothing the client wrote is lost', async ({ page }) => {
  await logIn(page)
  const name = `E2E 慢網路需求 ${uniqueSuffix()}`
  const intake = await apiCall<{ id: number }>(page, 'POST', '/client-intakes', { label: name })
  const release = await holdGets(page, `**/api/client-intakes/${intake.id}`)

  await page.goto(`/cases/new?intake=${intake.id}`)
  await expect(page.getByText('載入中…').first()).toBeVisible()
  await expect(page.getByRole('button', { name: '建立案件' })).toHaveCount(0)

  release()
  await expect(page.getByRole('button', { name: '建立案件' })).toBeVisible()
})
