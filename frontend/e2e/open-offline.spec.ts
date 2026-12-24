import type { BrowserContext, Page } from '@playwright/test'
import { designerPassword, logIn } from './designer.ts'
import { expect, test as base } from './fixtures.ts'
import { apiCall, uniqueSuffix, worksEveryDay } from './journey.ts'
import { ownServer } from './ownServer.ts'

type Own = Awaited<ReturnType<typeof ownServer>>

const test = base.extend<{ server: Own }>({
  // oxlint-disable-next-line no-empty-pattern
  server: async ({}, provide) => {
    const server = await ownServer()
    await server.start()
    await provide(server)
    await server.remove()
  },
  baseURL: async ({ server }, provide) => {
    await provide(server.url)
  },
  serviceWorkers: 'allow',
})

const label = /^\d\d\/\d\d \d\d:\d\d 的資料/

const cacheNames = (page: Page) => page.evaluate(async () => (await caches.keys()).sort())
const keptPaths = (page: Page) => page.evaluate(async () => (await (await caches.open('kept-answers')).keys()).map(({ url }) => new URL(url).pathname))
const entryOf = (page: Page) => page.locator('script[type="module"]').getAttribute('src')
const today = () => new Date(Date.now() + 8 * 3_600_000).toISOString().slice(0, 10)

async function loseConnection(context: BrowserContext, server: Own) {
  await context.setOffline(true)
  await server.stop()
}

async function regainConnection(context: BrowserContext, server: Own) {
  await server.start()
  await context.setOffline(false)
}

async function coldStart(context: BrowserContext, path: string): Promise<Page> {
  const opened = await context.newPage()
  await Promise.all(context.pages().filter((page) => page !== opened).map((page) => page.close()))
  await opened.goto(path)
  return opened
}

test('the app opens without a connection, shows the case with the time of its data, and stores what was captured once it is back', async ({ page: first, context, server }) => {
  const caseName = `地下室宅 ${uniqueSuffix()}`
  await logIn(first)
  const { id: caseId } = await apiCall<{ id: number }>(first, 'POST', '/cases', { ...worksEveryDay, name: caseName, clientName: '林小姐', address: '台北市信義路 9 號' })
  await apiCall(first, 'POST', `/cases/${caseId}/outlets`, { outlets: [{ space: '主臥', kind: 'duplex', purpose: '床頭燈', quantity: 2, heightCm: 30, note: '' }] }).catch(() => undefined)
  await apiCall(first, 'POST', `/cases/${caseId}/schedule`, { trade: '水電', crewName: '阿明', crewPhone: '0912345678', startsOn: today(), endsOn: today(), note: '', agreedPay: null, sundayWork: true })
  await first.goto(`/cases/${caseId}`)
  await expect.poll(() => keptPaths(first), { timeout: 30_000 }).toContain(`/api/cases/${caseId}/client-items`)
  await loseConnection(context, server)

  const page = await coldStart(context, '/')
  await test.step('today and the case are readable, and say when they are from', async () => {
    await expect(page.getByRole('status').filter({ hasText: label })).toContainText('沒有網路')
    const agenda = page.getByRole('region', { name: '今天的行程' })
    await expect(agenda.getByRole('link', { name: '撥打給阿明' }).or(agenda.getByRole('button', { name: /^還有/ })).first()).toBeVisible()
    await page.getByRole('region', { name: '案件清單' }).getByRole('link').filter({ hasText: caseName }).click()
    await expect(page.getByText('台北市信義路 9 號').first()).toBeVisible()
    await expect(page.getByRole('status').filter({ hasText: label })).toBeVisible()
    await page.getByRole('tab', { name: '帳務' }).click()
    await expect(page.getByText('這裡要連線才看得到')).toBeVisible()
  })

  await test.step('a page without kept data asks for a connection, and client links are left alone', async () => {
    await page.goto('/money')
    await expect(page.getByText('這裡要連線才看得到，連上後會自己打開。')).toBeVisible()
    await expect(page.goto('/s/some-client-link')).rejects.toThrow()
  })

  await test.step('what is captured is stored after another cold start with a connection', async () => {
    const capture = await coldStart(context, `/cases/${caseId}`)
    await capture.getByRole('button', { name: '快速新增', exact: true }).click()
    const sheet = capture.getByRole('dialog')
    await sheet.getByRole('button', { name: '加待辦' }).click()
    await sheet.getByLabel('新增待辦').fill('補防水照片')
    await sheet.getByRole('button', { name: `存到 ${caseName}` }).click()
    await expect(sheet.getByText('待辦：補防水照片')).toBeVisible()
    await coldStart(context, 'about:blank')
    await regainConnection(context, server)
    const back = await coldStart(context, '/')
    await expect(back.getByRole('complementary', { name: '自動儲存結果' })).toContainText(`✓ 已存到 ${caseName}`)
    await expect(back.getByRole('status').filter({ hasText: label })).toBeHidden()
    const todos = (await (await back.request.get(`/api/cases/${caseId}/todos`)).json()) as { title: string }[]
    expect(todos.map(({ title }) => title)).toEqual(['補防水照片'])
  })

  await test.step('an open page refreshes itself when the connection returns', async () => {
    await loseConnection(context, server)
    const waiting = await coldStart(context, `/cases/${caseId}`)
    await expect(waiting.getByRole('status').filter({ hasText: label })).toBeVisible()
    await server.start()
    expect((await waiting.request.post('/api/auth/login', { data: { password: designerPassword } })).ok()).toBe(true)
    await apiCall(waiting, 'POST', `/cases/${caseId}/todos`, { title: '辦公室加的', dueOn: '', forClient: false })
    await context.setOffline(false)
    await expect(waiting.getByRole('status').filter({ hasText: label })).toBeHidden()
    await waiting.getByRole('button', { name: /^待辦/ }).first().click()
    await expect(waiting.getByText('辦公室加的')).toBeVisible()
  })
})

test('signing out leaves nothing of the cases on the phone', async ({ page, context, server }) => {
  await logIn(page)
  const caseName = `登出宅 ${uniqueSuffix()}`
  await apiCall(page, 'POST', '/cases', { ...worksEveryDay, name: caseName, clientName: '林小姐' })
  await page.goto('/')
  await expect.poll(() => cacheNames(page), { timeout: 30_000 }).toContain('kept-answers')
  await expect.poll(() => page.evaluate(() => localStorage.getItem('offlineFilled')), { timeout: 30_000 }).not.toBeNull()
  await page.reload()
  await page.getByRole('button', { name: '登出' }).click()
  await expect(page.getByLabel('密碼')).toBeVisible()
  await expect.poll(() => cacheNames(page)).toEqual([expect.stringMatching(/^shell-/)])
  await loseConnection(context, server)
  const opened = await coldStart(context, '/')
  await expect(opened.getByLabel('密碼')).toBeVisible()
  await expect(opened.getByText(caseName)).toHaveCount(0)
})

test('a new build is used on the next open, a rollback without a worker still works, and the worker can be switched off', async ({ page, context, server }) => {
  await logIn(page)
  await page.goto('/')
  await expect.poll(() => cacheNames(page), { timeout: 30_000 }).toContain('kept-answers')
  const [oldShell] = (await cacheNames(page)).filter((name) => name.startsWith('shell-'))
  const oldEntry = await entryOf(page)
  const home = (opened: Page) => expect(opened.getByRole('heading', { name: '案件', level: 1, exact: true })).toBeVisible()

  await test.step('the next open runs the new build, and so does the one after without a connection', async () => {
    await server.stop()
    server.deploy({ version: 2 })
    await server.start()
    const opened = await coldStart(context, '/')
    await home(opened)
    expect(await entryOf(opened)).toContain('-version2.js')
    await expect.poll(async () => (await cacheNames(opened)).filter((name) => name.startsWith('shell-')), { timeout: 30_000 }).toEqual(['shell-version2'])
    expect(oldShell).not.toBe('shell-version2')
    await expect.poll(() => cacheNames(opened), { timeout: 30_000 }).toContain('kept-answers')
    await loseConnection(context, server)
    const offline = await coldStart(context, '/')
    await home(offline)
    expect(await entryOf(offline)).toContain('-version2.js')
  })

  await test.step('the version before the worker existed runs online', async () => {
    server.deploy({ worker: false })
    await regainConnection(context, server)
    const opened = await coldStart(context, '/')
    await home(opened)
    expect(await entryOf(opened)).toBe(oldEntry)
    await opened.goto('/catalog')
    await expect(opened.getByRole('heading', { name: '報價項目庫', level: 1 })).toBeVisible()
  })

  await test.step('switching it off removes the worker and everything it stored', async () => {
    await server.stop()
    server.deploy()
    await server.start({ OFFLINE_APP: 'off' })
    await coldStart(context, 'about:blank')
    const opened = await coldStart(context, '/')
    await home(opened)
    await expect.poll(() => cacheNames(opened), { timeout: 30_000 }).toEqual([])
    await expect.poll(() => opened.evaluate(async () => (await navigator.serviceWorker.getRegistrations()).length)).toBe(0)
  })
})
