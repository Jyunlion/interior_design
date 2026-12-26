import type { Page } from '@playwright/test'
import { designerPassword, logIn } from './designer.ts'
import { expect, test } from './fixtures.ts'
import { apiCall, uniqueSuffix, worksEveryDay } from './journey.ts'

const sitePhoto = { name: 'site.png', mimeType: 'image/png', buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64') }

type Expense = { payee: string; amount: number }
type SiteLog = { summary: string; photoIds: number[] }

async function read<T>(page: Page, path: string): Promise<T> {
  return (await (await page.request.get(`/api${path}`)).json()) as T
}

test('what is saved without a connection is stored once after the panel is closed', async ({ page, context }) => {
  const caseName = `離線宅 ${uniqueSuffix()}`
  await logIn(page)
  const { id: caseId } = await apiCall<{ id: number }>(page, 'POST', '/cases', { ...worksEveryDay, name: caseName, clientName: '林小姐' })
  const sheet = page.getByRole('dialog')
  const plus = page.getByRole('button', { name: /^快速新增/ })
  const result = page.getByRole('complementary', { name: '自動儲存結果' })
  const senderReady = page.waitForResponse(/AfterSignIn-.*\.js$/)
  await page.goto(`/cases/${caseId}`)
  await senderReady

  await test.step('a log with a photo and an expense are saved offline, then the panel is closed', async () => {
    await plus.click()
    await expect(sheet.getByRole('button', { name: '寫日誌' })).toBeEnabled()
    await context.setOffline(true)
    await sheet.getByLabel('拍照記日誌').setInputFiles(sitePhoto)
    await sheet.getByLabel('今日施工內容').fill('地下室放樣')
    await sheet.getByRole('button', { name: `存到 ${caseName}` }).click()
    await expect(sheet.getByText(`先記在手機，連上網路就自動存到 ${caseName}`)).toBeVisible()

    await sheet.getByRole('button', { name: '再記一筆' }).click()
    await sheet.getByRole('button', { name: '記支出' }).click()
    await sheet.getByLabel('金額（NT$）').fill('320')
    await sheet.getByRole('button', { name: '還缺付給誰' }).click()
    await sheet.getByRole('button', { name: '五金行', exact: true }).click()
    await sheet.getByRole('button', { name: `存到 ${caseName}` }).click()
    await expect(sheet.getByText('支出：五金行 NT$ 320')).toBeVisible()
    await sheet.getByRole('button', { name: '關閉', exact: true }).click()
    await expect(plus).toHaveAccessibleName('快速新增，2 筆還沒存')
  })

  await test.step('the answer to the expense is lost after the server stored it, and a second tab is open too', async () => {
    let lost = 0
    await context.route('**/quick-records', async (route) => {
      const response = await route.fetch()
      if (lost === 0 && route.request().postDataJSON().expense) {
        lost++
        await route.abort('connectionreset')
        return
      }
      await route.fulfill({ response })
    })
    await context.setOffline(false)
    const second = await context.newPage()
    await second.goto(`/cases/${caseId}`)
    await expect(plus).toHaveAccessibleName('快速新增', { timeout: 30_000 })
    expect(lost).toBe(1)
    await second.close()
    expect((await read<Expense[]>(page, `/cases/${caseId}/expenses`)).map(({ payee, amount }) => [payee, amount])).toEqual([['五金行', 320]])
    const logs = await read<SiteLog[]>(page, `/cases/${caseId}/site-logs`)
    expect(logs.map(({ summary, photoIds }) => [summary, photoIds.length])).toEqual([['地下室放樣', 1]])
  })

  await test.step('signing out and in again does not send what was saved before', async () => {
    await context.setOffline(true)
    await plus.click()
    await sheet.getByRole('button', { name: '加待辦' }).click()
    await sheet.getByLabel('新增待辦').fill('問磁磚')
    await sheet.getByRole('button', { name: `存到 ${caseName}` }).click()
    await expect(sheet.getByText('待辦：問磁磚')).toBeVisible()
    await page.goto('about:blank')
    await context.setOffline(false)
    await page.goto('/login')
    await page.getByLabel('密碼').fill(designerPassword)
    await page.getByRole('button', { name: '登入' }).click()
    await expect(page.getByRole('heading', { name: '案件', level: 1, exact: true })).toBeVisible()
    await plus.click()
    await expect(sheet.getByText('登出過，要打開再存一次')).toBeVisible()
    expect(await read<unknown[]>(page, `/cases/${caseId}/todos`)).toEqual([])
    await sheet.getByRole('button', { name: `繼續：${caseName} 待辦` }).click()
    await sheet.getByRole('button', { name: `存到 ${caseName}` }).click()
    await expect(sheet.getByText(`✓ 已存到 ${caseName}`)).toBeVisible()
    await expect(result).toBeHidden()
  })
})
