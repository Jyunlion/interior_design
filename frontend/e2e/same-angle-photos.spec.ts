import { devices } from '@playwright/test'
import { accessibilityChecker } from './accessibility.ts'
import { logIn } from './designer.ts'
import { expect, test } from './fixtures.ts'
import { apiCall, failedApiCalls, uniqueSuffix, worksEveryDay } from './journey.ts'

type Spot = { name: string; photos: { id: number }[]; pair: { beforePhotoId: number; afterPhotoId: number } | null }

test.use({
  ...devices['Pixel 7'],
  viewport: { width: 390, height: 844 },
  launchOptions: { args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] },
})

test('the designer photographs the same angle again with the last photo laid over the camera, offline too, and makes a before-after pair', async ({ page, context }) => {
  const failures = failedApiCalls(page)
  const accessibility = accessibilityChecker(page)
  await logIn(page)
  const { id: caseId } = await apiCall<{ id: number }>(page, 'POST', '/cases', { ...worksEveryDay, name: `同角度宅 ${uniqueSuffix()}`, clientName: '林小姐' })
  const strip = page.getByRole('region', { name: '同角度拍照' })
  const shutter = page.getByRole('button', { name: '拍照', exact: true })
  const spots = async () => (await (await page.request.get(`/api/cases/${caseId}/photo-spots`)).json()) as Spot[]

  await test.step('the first photo and a space chip make an angle', async () => {
    const senderReady = page.waitForResponse(/AfterSignIn-.*\.js$/)
    await page.goto(`/cases/${caseId}?tab=logs`)
    await senderReady
    await page.getByRole('button', { name: '更多', exact: true }).click()
    await page.getByRole('button', { name: '同角度拍照' }).click()
    await strip.getByRole('link', { name: /拍第一個角度/ }).click()
    await shutter.click()
    await page.getByRole('button', { name: '客廳', exact: true }).click()
    await accessibility.check('同角度命名')
    await page.getByRole('button', { name: '存成角度' }).click()
    await expect(strip.getByRole('link', { name: /客廳.*1 張/ })).toBeVisible()
    await expect(strip.getByText('✓ 今天')).toBeVisible()
    await accessibility.check('工地同角度拍照')
  })

  await test.step('the next photo is taken over the last one without a connection and is stored once afterwards', async () => {
    await strip.getByRole('link', { name: /客廳/ }).click()
    await page.getByRole('link', { name: '照這個角度拍' }).click()
    await expect(page.getByRole('img', { name: '客廳第一張' })).toBeVisible()
    await expect(shutter).toBeEnabled()
    await accessibility.check('同角度相機')
    await context.setOffline(true)
    await shutter.click()
    await page.getByRole('button', { name: '重拍' }).click()
    await shutter.click()
    await expect(page.getByRole('slider', { name: /^左右拖曳/ })).toBeVisible()
    await page.getByRole('button', { name: '留下', exact: true }).click()
    await expect(page.getByText('1 張等網路就自動存')).toBeVisible()
    expect(await page.evaluate(() => document.querySelectorAll('video').length)).toBe(0)
    await context.setOffline(false)
    await expect(page.getByRole('slider', { name: '拖曳看每一次拍的' })).toHaveAttribute('aria-valuetext', /第 2 張，共 2 張/, { timeout: 30_000 })
    expect((await spots()).map(({ name, photos }) => [name, photos.length])).toEqual([['客廳', 2]])
  })

  await test.step('one press puts the first and last photo into the before-after album', async () => {
    await accessibility.check('同角度過程')
    await page.getByRole('button', { name: '前後', exact: true }).click()
    await accessibility.check('同角度前後')
    expect((await spots())[0].pair).toBeNull()
    await page.getByRole('button', { name: '放進前後對照' }).click()
    await page.getByRole('link', { name: '前後對照' }).click()
    await expect(page.getByRole('region', { name: /前後對照/ }).getByRole('img', { name: '客廳完工後' })).toBeVisible()
  })

  expect(failures).toEqual([])
})
