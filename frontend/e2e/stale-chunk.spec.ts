import { expect, test } from './fixtures.ts'
import { designerPassword } from './designer.ts'
import { seedSentQuote, uniqueSuffix } from './journey.ts'

test('a page chunk removed by a new deploy answers 404, reloads the app once and the page opens', async ({ page }) => {
  const loggedIn = await page.request.post('/api/auth/login', { data: { password: designerPassword } })
  expect(loggedIn.status()).toBe(200)
  let documentRequests = 0
  page.on('request', (request) => {
    if (request.isNavigationRequest()) {
      documentRequests += 1
    }
  })
  let staleStatus = 0
  await page.route('**/assets/CatalogPage-*.js', async (route) => {
    if (documentRequests > 1) {
      await route.continue()
      return
    }
    const response = await route.fetch({ url: new URL('/assets/CatalogPage-removed.js', route.request().url()).href })
    staleStatus = response.status()
    await route.fulfill({ response })
  })

  await page.goto('/catalog')
  await expect(page.getByRole('heading', { name: '報價項目庫', level: 1 })).toBeVisible()
  expect(staleStatus).toBe(404)
  expect(documentRequests).toBe(2)
})

for (const chunk of ['SharePage', 'QuoteView']) {
  test(`a share link whose ${chunk} chunk is gone after a deploy reloads once and the quote opens`, async ({ page, browser }) => {
    const loggedIn = await page.request.post('/api/auth/login', { data: { password: designerPassword } })
    expect(loggedIn.status()).toBe(200)
    const { shareToken } = await seedSentQuote(page, `舊版分享頁 ${uniqueSuffix()}`, [{ trade: '木作', name: '系統櫃', unit: '尺', quantity: 8, unitPrice: 6500 }])
    const client = await browser.newContext({ viewport: { width: 390, height: 844 } })
    const clientPage = await client.newPage()
    let documentRequests = 0
    clientPage.on('request', (request) => {
      if (request.isNavigationRequest()) {
        documentRequests += 1
      }
    })
    await clientPage.route(`**/assets/${chunk}-*.js`, async (route) => {
      if (documentRequests > 1) {
        await route.continue()
        return
      }
      await route.continue({ url: new URL(`/assets/${chunk}-removed.js`, route.request().url()).href })
    })

    await clientPage.goto(`/s/${shareToken}`)
    await expect(clientPage.getByText('系統櫃').first()).toBeVisible()
    expect(documentRequests).toBe(2)
    await client.close()
  })
}

for (const { chunk, tab, opensDirectly, content } of [
  { chunk: 'PunchPanel', tab: '驗收', opensDirectly: false, content: '#case-handover-title' },
  { chunk: 'PaymentsTab', tab: '帳務', opensDirectly: true, content: '.case-tab-panel h2' },
]) {
  test(`a ${chunk} chunk gone after a deploy reloads once and lands on the ${opensDirectly ? 'linked' : 'tapped'} tab`, async ({ page }) => {
    const loggedIn = await page.request.post('/api/auth/login', { data: { password: designerPassword } })
    expect(loggedIn.status()).toBe(200)
    const created = await page.request.post('/api/cases', { data: { name: `舊版案件分頁 ${uniqueSuffix()}`, clientName: '林小姐' } })
    expect(created.ok()).toBe(true)
    const caseId = ((await created.json()) as { id: number }).id
    let documentRequests = 0
    await page.route(`**/assets/${chunk}-*.js`, async (route) => {
      if (documentRequests > 1) {
        await route.continue()
        return
      }
      await route.continue({ url: new URL(`/assets/${chunk}-removed.js`, route.request().url()).href })
    })
    page.on('request', (request) => {
      if (request.isNavigationRequest()) {
        documentRequests += 1
      }
    })

    await page.goto(`/cases/${caseId}${opensDirectly ? '?tab=payments' : ''}`)
    if (!opensDirectly) {
      await page.getByRole('tab', { name: tab }).click()
    }
    await expect(page.getByRole('tab', { name: tab })).toHaveAttribute('aria-selected', 'true')
    await expect(page.locator(content).first()).toBeVisible()
    expect(documentRequests).toBe(2)
  })
}
