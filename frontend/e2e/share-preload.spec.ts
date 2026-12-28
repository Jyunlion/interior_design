import { expect, test } from './fixtures.ts'
import { designerPassword, logIn } from './designer.ts'
import { seedSentQuote, uniqueSuffix } from './journey.ts'

const homeOrCasePattern = /\/assets\/(home|case|designer)-/
const preloadPattern = /<link rel="modulepreload" crossorigin href="\/assets\/SharePage-[^"]+\.js">/

test('share links preload the share page chunk with the entry, designer pages do not', async ({ request }) => {
  const share = await request.get('/s/not-a-real-token')
  expect(share.status()).toBe(200)
  expect(share.headers()['cache-control']).toBe('no-cache')
  const shareHTML = await share.text()
  expect(shareHTML).toMatch(preloadPattern)
  const preloaded = [...shareHTML.matchAll(/rel="modulepreload" crossorigin href="([^"]+)"/g)].map(([, href]) => href)
  for (const href of preloaded) {
    expect((await request.get(href)).status(), href).toBe(200)
  }

  const designer = await request.get('/cases/1')
  expect(await designer.text()).not.toMatch(preloadPattern)

  const missing = await request.get('/assets/SharePage-removed.js')
  expect(missing.status()).toBe(404)
})

test('an unknown share link has a neutral LINE preview with a reachable image', async ({ request }) => {
  const html = await (await request.get('/s/not-a-real-token')).text()
  expect(html.match(/<title>/g)).toHaveLength(1)
  expect(html).toContain('<meta property="og:title" content="室內設計文件">')
  expect(html).toContain('<meta name="robots" content="noindex">')
  const image = html.match(/property="og:image" content="([^"]+)"/)?.[1] ?? ''
  const response = await request.get(image)
  expect(response.headers()['content-type']).toBe('image/png')

  expect(await (await request.get('/cases/1')).text()).not.toContain('og:title')
})

test('a quote link preloads every script it needs and no crew or progress code', async ({ page, browser }) => {
  const loggedIn = await page.request.post('/api/auth/login', { data: { password: designerPassword } })
  expect(loggedIn.status()).toBe(200)
  const { shareToken } = await seedSentQuote(page, `只載報價 ${uniqueSuffix()}`, [{ trade: '木作', name: '系統櫃', unit: '尺', quantity: 8, unitPrice: 6500 }])
  const html = await (await page.request.get(`/s/${shareToken}`)).text()
  const linked = [...html.matchAll(/(?:href|src)="(\/assets\/[^"]+\.js)"/g)].map(([, href]) => href)
  expect(linked.some((href) => href.includes('/QuoteView-'))).toBe(true)

  const client = await browser.newContext({ viewport: { width: 390, height: 844 } })
  const clientPage = await client.newPage()
  const loaded = new Set<string>()
  clientPage.on('request', (request) => {
    const { pathname } = new URL(request.url())
    if (pathname.endsWith('.js')) {
      loaded.add(pathname)
    }
  })
  await clientPage.goto(`/s/${shareToken}`)
  await expect(clientPage.getByText('系統櫃').first()).toBeVisible()
  expect([...loaded].filter((path) => !linked.includes(path))).toEqual([])
  expect([...loaded].filter((path) => /Crew|ProgressView/.test(path))).toEqual([])
  expect([...loaded].filter((path) => homeOrCasePattern.test(path))).toEqual([])
  await client.close()
})

test('the home and case pages preload only their own first chunk', async ({ page }) => {
  await logIn(page)
  const { caseId } = await seedSentQuote(page, `首頁預載 ${uniqueSuffix()}`, [{ trade: '木作', name: '系統櫃', unit: '尺', quantity: 8, unitPrice: 6500 }])
  for (const [path, own, other] of [['/', 'home', 'case'], [`/cases/${caseId}`, 'case', 'home']]) {
    const html = await (await page.request.get(path)).text()
    expect(html).toContain(`href="/assets/${own}-`)
    expect(html).not.toContain(`href="/assets/${other}-`)
    for (const [, href] of html.matchAll(/(?:href|src)="(\/assets\/[^"]+)"/g)) {
      expect((await page.request.get(href)).status(), href).toBe(200)
    }
  }
})

test('a quote opened directly downloads its code in one wave and asks for the quote before the app runs', async ({ page }) => {
  await logIn(page)
  const { caseId } = await seedSentQuote(page, `直接開報價 ${uniqueSuffix()}`, [{ trade: '木作', name: '系統櫃', unit: '尺', quantity: 8, unitPrice: 6500 }])
  const [quote] = (await (await page.request.get(`/api/cases/${caseId}/quotes`)).json()) as { id: number }[]
  await page.goto('/')
  await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible()
  await page.goto(`/quotes/${quote.id}?case=${caseId}`)
  await expect(page.getByText('系統櫃').first()).toBeVisible()
  const quoteReads = await page.evaluate((path) => performance.getEntriesByName(new URL(path, location.href).href).length, `/api/quotes/${quote.id}`)
  expect(quoteReads).toBe(1)

  const html = await (await page.request.get(`/quotes/${quote.id}`)).text()
  const linked = [...html.matchAll(/(?:href|src)="(\/assets\/[^"]+\.js)"/g)].map(([, href]) => href)
  expect(linked.some((href) => href.includes('/first-reads-'))).toBe(true)
  const firstWave = await page.evaluate(() => {
    const drawn = performance.getEntriesByName(`${location.origin}/api/auth/me`)[0].startTime
    return performance.getEntriesByType('resource').filter(({ name, startTime }) => /\/assets\/.+\.js$/.test(name) && startTime < drawn).map(({ name }) => new URL(name).pathname)
  })
  expect(firstWave.filter((path) => !linked.includes(path))).toEqual([])
})
