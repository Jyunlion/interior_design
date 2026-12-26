import type { BrowserContext, Locator, Page } from '@playwright/test'
import { designerPassword, logIn } from './designer.ts'
import { expect, test as base } from './fixtures.ts'
import { apiCall, drawnPhotos, uniqueSuffix, worksEveryDay } from './journey.ts'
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

const sitePhoto = { name: 'site.png', mimeType: 'image/png', buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64') }
const label = /^\d\d\/\d\d \d\d:\d\d 的資料/

const cacheNames = (page: Page) => page.evaluate(async () => (await caches.keys()).sort())
const keptPaths = (page: Page) => page.evaluate(async () => (await (await caches.open('kept-answers')).keys()).map(({ url }) => new URL(url).pathname))
const workers = (page: Page) => page.evaluate(async () => (await navigator.serviceWorker.getRegistrations()).length)
const entryOf = (page: Page) => page.locator('script[type="module"]:not([async])').getAttribute('src')
const today = () => new Date(Date.now() + 8 * 3_600_000).toISOString().slice(0, 10)

async function loseConnection(context: BrowserContext, server: Own) {
  await context.setOffline(true)
  await server.stop()
}

async function regainConnection(context: BrowserContext, server: Own) {
  await server.start()
  await context.setOffline(false)
}

async function dragByTouch(page: Page, photo: Locator, [fromX, fromY]: [number, number], [toX, toY]: [number, number]) {
  const box = (await photo.boundingBox())!
  const at = (share: number) => ({ x: box.x + box.width * (fromX + (toX - fromX) * share), y: box.y + box.height * (fromY + (toY - fromY) * share) })
  const touch = await page.context().newCDPSession(page)
  await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [at(0)] })
  for (const share of [0.25, 0.5, 0.75, 1]) {
    await touch.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [at(share)] })
  }
  await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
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
  await apiCall(first, 'PUT', `/cases/${caseId}/showroom-trip`, { day: today(), stops: ['磁磚行'], items: [{ location: '客浴', item: '壁磚', stop: '磁磚行' }] })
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

  await test.step('the list for today opens and a tick on it is still there after a reload', async () => {
    const seen = page.getByRole('region', { name: '要看的' }).getByRole('checkbox').first()
    await page.goto(`/cases/${caseId}/site-visit`)
    await seen.check()
    await page.reload()
    await expect(seen).toBeChecked()
  })

  await test.step('a sample photographed in the shop is still on the list after a reload', async () => {
    await page.goto(`/cases/${caseId}/showroom`)
    await page.getByLabel('拍：客浴・壁磚').setInputFiles(sitePhoto)
    await page.getByRole('region', { name: '剛拍的客浴・壁磚' }).getByRole('button', { name: '存好', exact: true }).click()
    await expect(page.getByText('先留在手機，連上就存')).toBeVisible()
    await page.reload()
    await expect(page.getByRole('img', { name: '還沒存好的客浴・壁磚' })).toBeVisible()
  })

  await test.step('a page without kept data asks for a connection, and client links are left alone', async () => {
    await page.goto('/money')
    await expect(page.getByText('這裡要連線才看得到，連上後會自己打開。')).toBeVisible()
    await expect(page.goto('/s/some-client-link')).rejects.toThrow()
  })

  await test.step('what is captured is stored after another cold start with a connection', async () => {
    const capture = await coldStart(context, `/cases/${caseId}`)
    await capture.getByRole('button', { name: /^快速新增/ }).click()
    const sheet = capture.getByRole('dialog')
    await sheet.getByRole('button', { name: '加待辦' }).click()
    await sheet.getByLabel('新增待辦').fill('補防水照片')
    await sheet.getByRole('button', { name: `存到 ${caseName}` }).click()
    await expect(sheet.getByText('待辦：補防水照片')).toBeVisible()
    await sheet.getByRole('button', { name: '再記一筆' }).click()
    const [wall] = await drawnPhotos(capture, 1)
    await sheet.getByLabel('拍照標尺寸').setInputFiles(wall)
    const editor = capture.getByRole('dialog', { name: '在照片上標尺寸' })
    const photo = editor.getByRole('group', { name: /^照片/ }).locator('> img')
    await expect(photo).toBeVisible()
    await editor.getByRole('group', { name: '量的是哪個空間' }).getByRole('button', { name: '主臥' }).click()
    await dragByTouch(capture, photo, [0.2, 0.5], [0.8, 0.5])
    await expect(editor.getByRole('textbox', { name: /的長度（公分）$/ })).toBeFocused()
    await capture.keyboard.type('385')
    await editor.getByRole('button', { name: '長', exact: true }).click()
    await editor.getByRole('button', { name: '完成' }).click()
    await expect(capture.getByText('已帶入丈量：主臥 長 385')).toBeVisible()
    await expect(capture.getByLabel('長 cm')).toHaveValue('385')
    await coldStart(context, 'about:blank')
    await regainConnection(context, server)
    const back = await coldStart(context, '/')
    await expect(back.getByRole('complementary', { name: '自動儲存結果' })).toContainText(`✓ 已存到 ${caseName}`)
    await expect(back.getByRole('status').filter({ hasText: label })).toBeHidden()
    const todos = (await (await back.request.get(`/api/cases/${caseId}/todos`)).json()) as { title: string }[]
    expect(todos.map(({ title }) => title)).toEqual(['補防水照片'])
    const candidates = async () => ((await (await back.request.get(`/api/cases/${caseId}/selections`)).json()) as { spec: string; photoIds: number[] }[]).map(({ spec, photoIds }) => [spec, photoIds.length])
    await expect.poll(candidates).toEqual([['型號見照片', 1]])
    const drawn = async () => ((await (await back.request.get(`/api/cases/${caseId}/photo-dimensions`)).json()) as { photos: { space: string; lines: { label: string; lengthCm: number }[] }[] }).photos.map(({ space, lines }) => [space, ...lines.map((line) => [line.label, line.lengthCm])])
    await expect.poll(drawn).toEqual([['主臥', ['長', 385]]])
    await back.goto(`/cases/${caseId}/measurements`)
    await expect(back.getByText(/已還原 .+ 還沒儲存的丈量/)).toBeVisible()
    await back.getByRole('button', { name: /^主臥/ }).click()
    await back.getByLabel('寬 cm', { exact: true }).fill('360')
    await back.getByRole('button', { name: '儲存丈量' }).click()
    await expect(back.getByText('已儲存 1 個空間')).toBeVisible()
    expect(await drawn()).toEqual([['主臥', ['長', 385]]])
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
    await expect.poll(() => workers(opened)).toBe(0)
  })
})

test('switching it off also clears an app that stays open, and what waits to be sent is kept', async ({ page, context, server }) => {
  await logIn(page)
  const caseName = `關閉離線宅 ${uniqueSuffix()}`
  const { id: caseId } = await apiCall<{ id: number }>(page, 'POST', '/cases', { ...worksEveryDay, name: caseName, clientName: '林小姐' })
  await page.goto(`/cases/${caseId}`)
  await expect.poll(() => keptPaths(page), { timeout: 30_000 }).toContain(`/api/cases/${caseId}`)
  const plus = page.getByRole('button', { name: /^快速新增/ })
  const waiting = '快速新增，1 筆還沒存'

  await test.step('a log with a photo is saved but does not reach the server', async () => {
    await plus.click()
    const sheet = page.getByRole('dialog')
    await expect(sheet.getByRole('button', { name: '寫日誌' })).toBeEnabled()
    await loseConnection(context, server)
    await sheet.getByLabel('拍照記日誌').setInputFiles(sitePhoto)
    await sheet.getByLabel('今日施工內容').fill('關閉前記的')
    await sheet.getByRole('button', { name: `存到 ${caseName}` }).click()
    await expect(sheet.getByText(`先記在手機，連上網路就自動存到 ${caseName}`)).toBeVisible()
    await sheet.getByRole('button', { name: '關閉', exact: true }).click()
    await expect(plus).toHaveAccessibleName(waiting)
  })

  await test.step('coming back to the open app removes the worker and its data, not what waits', async () => {
    await context.route('**/api/**', (route) => (route.request().method() === 'POST' ? route.abort('connectionreset') : route.continue()))
    await server.start({ OFFLINE_APP: 'off' })
    await context.setOffline(false)
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
    await expect.poll(() => cacheNames(page), { timeout: 30_000 }).toEqual([])
    await expect.poll(() => workers(page)).toBe(0)
    await expect(plus).toHaveAccessibleName(waiting)
  })

  await test.step('the log and its photo are stored on the next open', async () => {
    await context.unroute('**/api/**')
    await page.reload()
    await expect(plus).toHaveAccessibleName('快速新增', { timeout: 30_000 })
    const logs = (await (await page.request.get(`/api/cases/${caseId}/site-logs`)).json()) as { summary: string; photoIds: number[] }[]
    expect(logs.map(({ summary, photoIds }) => [summary, photoIds.length])).toEqual([['關閉前記的', 1]])
    await expect.poll(() => workers(page)).toBe(0)
  })
})
