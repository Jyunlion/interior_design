import { devices } from '@playwright/test'
import { accessibilityChecker } from './accessibility.ts'
import { logIn } from './designer.ts'
import { expect, test } from './fixtures.ts'
import { apiCall, failedApiCalls, uniqueSuffix, worksEveryDay } from './journey.ts'

type Item = { id: number; location: string; description: string; trade: string; status: string; photoIds: number[]; mark?: { photoId: number; x: number; y: number }; recheck?: { note: string } }

test.use({
  ...devices['Pixel 7'],
  viewport: { width: 390, height: 844 },
  launchOptions: { args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] },
})

test('the designer walks through the rooms without a connection, sends the crew its list and rechecks what the crew fixed', async ({ page, context, browser }) => {
  const failures = failedApiCalls(page)
  const accessibility = accessibilityChecker(page)
  await logIn(page)
  const { id: caseId } = await apiCall<{ id: number }>(page, 'POST', '/cases', { ...worksEveryDay, name: `走一圈宅 ${uniqueSuffix()}`, clientName: '林小姐' })
  const items = async () => (await (await page.request.get(`/api/cases/${caseId}/punch-items`)).json()) as Item[]
  const shutter = page.getByRole('button', { name: '拍照', exact: true })
  let crewLink = ''

  await test.step('two photos, one tap each, and a clear room are kept on the phone', async () => {
    const senderReady = page.waitForResponse(/AfterSignIn-.*\.js$/)
    await page.goto(`/cases/${caseId}?tab=punch`)
    await senderReady
    await page.getByRole('link', { name: '逐間拍缺失' }).click()
    await expect(shutter).toBeEnabled()
    await accessibility.check('走一圈相機')
    await context.setOffline(true)
    await shutter.click()
    await page.getByRole('button', { name: '漏漆', exact: true }).click()
    await expect(page.getByRole('button', { name: '油漆', exact: true })).toHaveAttribute('aria-pressed', 'true')
    await page.getByRole('button', { name: '點照片標出位置' }).click({ position: { x: 60, y: 60 } })
    await accessibility.check('走一圈寫哪裡不對')
    await page.getByRole('button', { name: '拍下一張' }).click()
    await shutter.click()
    await page.getByRole('button', { name: '色差', exact: true }).click()
    await page.getByRole('button', { name: '拍下一張' }).click()
    await page.getByRole('button', { name: '餐廳，還沒看' }).click()
    await page.getByRole('button', { name: '沒問題', exact: true }).click()
    await expect(page.getByRole('button', { name: '餐廳，沒問題' })).toBeVisible()
    await expect(page.getByRole('button', { name: '客廳，記了 2 項' })).toBeVisible()
  })

  await test.step('everything is stored once the connection is back, and the crew gets one link', async () => {
    await context.setOffline(false)
    await expect.poll(async () => (await items()).length, { timeout: 30_000 }).toBe(2)
    await page.getByRole('button', { name: /先到這裡|走完了/ }).click()
    await expect(page.getByRole('heading', { name: '這次記下 2 項' })).toBeVisible()
    await accessibility.check('走一圈結果')
    await page.locator('.action-bar').getByRole('button', { name: '傳給油漆師傅（2）' }).click()
    crewLink = (await page.getByRole('link', { name: '預覽師傅畫面' }).getAttribute('href')) ?? ''
    const [marked] = (await items()).filter(({ description }) => description === '漏漆')
    expect(marked).toMatchObject({ location: '客廳', trade: '油漆', mark: { photoId: marked.photoIds[0] } })
  })

  await test.step('the crew sees the marked place and reports both', async () => {
    const crew = await browser.newPage()
    await crew.goto(crewLink)
    await expect(crew.getByRole('img', { name: '圈出位置的缺失照片' })).toBeVisible()
    for (const left of [2, 1]) {
      await crew.getByRole('button', { name: '改好了，回報' }).first().click()
      await crew.getByLabel('回報人姓名').fill('阿明')
      await crew.getByRole('button', { name: '送出改善回報' }).click()
      await expect(crew.getByRole('button', { name: '改好了，回報' })).toHaveCount(left - 1)
    }
    await crew.close()
  })

  await test.step('the recheck passes one and sends one back with a word', async () => {
    await page.goto(`/cases/${caseId}?tab=punch`)
    await expect(page.getByText('師傅說好了', { exact: true })).toHaveCount(2)
    await accessibility.check('驗收缺失照片')
    await page.getByRole('link', { name: '複驗 2 項' }).click()
    await expect(page.getByText('1／2')).toBeVisible()
    await accessibility.check('複驗')
    await page.getByRole('button', { name: '通過', exact: true }).click()
    await expect(page.getByText('2／2')).toBeVisible()
    await page.getByRole('button', { name: '還要改', exact: true }).click()
    await page.getByRole('button', { name: '只改一半' }).click()
    await page.getByRole('button', { name: '還要改，看結果' }).click()
    await expect(page.getByText('通過 1 項，還要改 1 項')).toBeVisible()
    await page.locator('.action-bar').getByRole('button', { name: '傳給油漆師傅（1）' }).click()
    await expect(page.getByRole('link', { name: '傳到 LINE' })).toBeVisible()
    await accessibility.check('複驗結果')
    expect((await items()).map(({ status, recheck }) => [status, recheck?.note ?? '']).sort()).toEqual([
      ['fixed', ''],
      ['open', '只改一半'],
    ])
  })

  expect(failures).toEqual([])
})
