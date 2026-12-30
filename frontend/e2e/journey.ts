import { expect, type Browser, type BrowserContext, type Locator, type Page, type Response } from '@playwright/test'

export function uniqueSuffix(): string {
  return `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`
}

function askedByHome(page: Page, response: Response): boolean {
  return new URL(response.request().headers().referer ?? page.url()).pathname === '/'
}

function isCoverDeletedByAnotherSpec(page: Page, response: Response): boolean {
  return response.status() === 404 && /\/api\/photos\/\d+\?size=thumb$/.test(response.url()) && askedByHome(page, response)
}

export function failedApiCalls(page: Page): string[] {
  const failures: string[] = []
  page.on('response', (response: Response) => {
    if (response.url().includes('/api/') && response.status() >= 400 && !isCoverDeletedByAnotherSpec(page, response)) {
      failures.push(`${response.status()} ${response.request().method()} ${response.url()}`)
    }
  })
  return failures
}

export async function signOnPad(page: Page) {
  const pad = page.getByRole('img', { name: '簽名區' })
  await pad.scrollIntoViewIfNeeded()
  const box = await pad.boundingBox()
  if (!box) {
    throw new Error('signature pad is not visible')
  }
  await page.mouse.move(box.x + 20, box.y + box.height / 2)
  await page.mouse.down()
  await page.mouse.move(box.x + box.width / 2, box.y + 15, { steps: 8 })
  await page.mouse.move(box.x + box.width - 20, box.y + box.height - 15, { steps: 8 })
  await page.mouse.up()
}

export async function openClient(browser: Browser): Promise<{ client: BrowserContext; clientPage: Page; clientFailures: string[] }> {
  const client = await browser.newContext({ viewport: { width: 390, height: 844 } })
  const clientPage = await client.newPage()
  return { client, clientPage, clientFailures: failedApiCalls(clientPage) }
}

type SeedItem = { trade: string; name: string; unit: string; quantity: number; unitPrice: number; unitCost?: number }

export async function apiCall<T>(page: Page, method: 'POST' | 'PUT' | 'DELETE', path: string, data?: unknown): Promise<T> {
  const response = await page.request.fetch(`/api${path}`, { method, data })
  expect(response.ok(), `${method} ${path} → ${response.status()} ${await response.text()}`).toBe(true)
  return (await response.json()) as T
}

export const worksEveryDay = { offWeekdays: [] as number[], workOnHolidays: true }

type SeedCalendar = Partial<typeof worksEveryDay>
type SeedCase = { address?: string; startOn?: string; calendar?: SeedCalendar }

export async function seedSentQuote(page: Page, caseName: string, items: SeedItem[], seed: SeedCase = {}): Promise<{ caseId: number; shareToken: string }> {
  const created = await apiCall<{ id: number }>(page, 'POST', '/cases', { ...(seed.calendar ?? worksEveryDay), name: caseName, clientName: '林小姐', clientPhone: '0912-345-678', address: seed.address ?? '', startOn: seed.startOn ?? '' })
  const quote = await apiCall<{ id: number }>(page, 'POST', `/cases/${created.id}/quotes`)
  const lineItems = items.map((item) => ({
    trade: item.trade,
    name: item.name,
    unit: item.unit,
    quantityMilli: item.quantity * 1000,
    unitPrice: item.unitPrice,
    unitCost: item.unitCost ?? 0,
    brandModel: '',
    note: '',
  }))
  await apiCall(page, 'PUT', `/quotes/${quote.id}`, { items: lineItems, terms: '', discount: 0 })
  const sent = await apiCall<{ shareToken: string }>(page, 'POST', `/quotes/${quote.id}/send`)
  return { caseId: created.id, shareToken: sent.shareToken }
}

export async function seedConfirmedQuote(page: Page, caseName: string, items: SeedItem[], address = '', calendar?: SeedCalendar): Promise<number> {
  const { caseId, shareToken } = await seedSentQuote(page, caseName, items, { address, calendar })
  await apiCall(page, 'POST', `/share/${encodeURIComponent(shareToken)}/confirm`, { name: '林美華' })
  return caseId
}

export const designAgreementInput = {
  feeMode: 'area',
  areaMilli: 28500,
  unitPrice: 3500,
  lumpSum: 0,
  taxRate: 5,
  deliverables: [
    { name: '平面配置圖', count: 1, unit: '張' },
    { name: '3D 透視圖（客廳、餐廳、主臥）', count: 3, unit: '張' },
  ],
  includedRevisions: 2,
  extraRevisionFee: 3000,
  expectedDays: 30,
  terms: '工程施工另外報價與簽約。',
  installments: [
    { name: '設計簽約', percent: 30 },
    { name: '施工圖交付', percent: 70 },
  ],
}

export function drawnSignature(page: Page): Promise<string> {
  return page.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 300
    canvas.height = 120
    const pen = canvas.getContext('2d')
    pen?.moveTo(10, 100)
    pen?.lineTo(150, 10)
    pen?.lineTo(290, 100)
    pen?.stroke()
    return canvas.toDataURL('image/png')
  })
}

export const estimateInput = {
  areaMilli: 28500,
  houseType: 'resale',
  level: 'standard',
  taxRate: 5,
  lines: [
    { name: '水電', included: true, low: 310000, high: 400000, basis: 'manual', cases: 0 },
    { name: '木作與系統櫃', included: true, low: 400000, high: 550000, basis: 'manual', cases: 0 },
    { name: '冷氣', included: false, low: 0, high: 0, basis: '', cases: 0 },
  ],
  raises: '更改格局，或廚房、浴室位置\n增加訂製櫃體',
  lowers: '保留還能用的地板、門片或廚具',
}

export function taipeiToday(): string {
  return new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Taipei' })
}

export function taipeiDaysFromToday(days: number): string {
  const [year, month, day] = taipeiToday().split('-').map(Number)
  return new Date(Date.UTC(year, month - 1, day + days)).toISOString().slice(0, 10)
}

export async function markSent(page: Page, token: string) {
  const response = await page.request.post(`/api/share-links/${token}/sent`)
  expect(response.ok()).toBe(true)
}

export async function openInLine(link: Locator) {
  const context = link.page().context()
  await context.route('https://line.me/**', (route) => route.abort())
  const [opened] = await Promise.all([context.waitForEvent('page'), link.click()])
  await opened.close()
}

export async function sendToLine(link: Locator) {
  const recorded = link.page().waitForResponse((response) => response.request().method() === 'POST' && /(sent|crew-dates-told)$/.test(new URL(response.url()).pathname))
  const [response] = await Promise.all([recorded, openInLine(link)])
  expect(response.ok(), `${response.url()} → ${response.status()}`).toBe(true)
}

export async function answerSelections(page: Page, token: string, name: string, choices: number[]) {
  const response = await page.request.get(`/api/share/${token}`)
  const { selections } = (await response.json()) as { selections: { fingerprint?: string }[] }
  await apiCall(page, 'POST', `/share/${token}/confirm`, { name, choices, seen: selections.flatMap(({ fingerprint }) => fingerprint ?? []) })
}

export async function openFold(page: Page, title: string | RegExp) {
  const fold = page.locator('details').filter({ has: page.getByRole('heading', { name: title }) })
  await expect(fold).not.toHaveAttribute('open')
  await fold.locator('summary').first().click()
  await expect(fold).toHaveAttribute('open')
}

export async function linkText(link: Locator): Promise<string> {
  return decodeURIComponent((await link.getAttribute('href')) ?? '')
}

export async function expectLinkText(link: Locator, text: string) {
  await expect.poll(() => linkText(link)).toContain(text)
}

export async function expectNoSidewaysScroll(page: Page, about?: string) {
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), about).toBeLessThanOrEqual(0)
}

export async function chooseMore(page: Page, sheet: string, action: string | RegExp): Promise<void> {
  await page.getByRole('button', { name: `更多：${sheet}` }).click()
  await page.getByRole('menuitem', { name: action }).click()
}

export async function drawnPhotos(page: Page, count: number) {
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

export async function showAllMaterials(page: Page) {
  await expect(page.getByRole('main').getByRole('listitem').first()).toBeVisible()
  const folded = page.getByRole('main').getByRole('button', { name: /^還有 \d+ 項/ })
  while ((await folded.count()) > 0) {
    await folded.first().click()
  }
}

export async function openOrder(row: Locator, item: string) {
  const toggle = row.getByRole('button', { name: new RegExp(`^${item}`) })
  if ((await toggle.getAttribute('aria-expanded')) === 'false') {
    await toggle.click()
  }
}

export function monthDay(isoDate: string): string {
  const [, month, day] = isoDate.split('-').map(Number)
  return `${month}/${day}`
}
