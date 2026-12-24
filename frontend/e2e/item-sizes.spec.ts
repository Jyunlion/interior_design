import { expect, test } from './fixtures.ts'
import { logIn } from './designer.ts'
import { apiCall, failedApiCalls, openClient, seedConfirmedQuote, uniqueSuffix } from './journey.ts'

test('client fills appliance sizes one by one and the designer uses them for the outlets', async ({ page, browser }) => {
  const designerFailures = failedApiCalls(page)
  await logIn(page)
  const caseId = await seedConfirmedQuote(page, `E2E 尺寸宅 ${uniqueSuffix()}`, [{ trade: '水電', name: '全室配管', unit: '式', quantity: 1, unitPrice: 50000 }])
  const sizes = page.getByRole('region', { name: /家電家具尺寸/ })

  await test.step('designer picks what to ask', async () => {
    await page.goto(`/cases/${caseId}?tab=selections`)
    await sizes.getByRole('button', { name: '＋ 挑要問的' }).click()
    await sizes.getByRole('button', { name: '冰箱', exact: true }).click()
    await sizes.getByRole('button', { name: '床', exact: true }).click()
    await sizes.getByRole('button', { name: '加入 2 項' }).click()
    await sizes.getByRole('button', { name: '請業主填還缺的 2 項' }).click()
    await expect(sizes.getByRole('link', { name: '傳到 LINE' })).toHaveAttribute('href', /line/)
  })

  const { token } = await apiCall<{ token: string }>(page, 'POST', `/cases/${caseId}/progress-link`)
  const { client, clientPage, clientFailures } = await openClient(browser)

  await test.step('client fixes a height typed in millimetres and saves the fridge only', async () => {
    await clientPage.goto(`/s/${token}`)
    await clientPage.getByRole('region', { name: /待您處理/ }).getByRole('link', { name: /填家電家具尺寸/ }).click()
    await clientPage.getByRole('button', { name: '填寫：冰箱' }).click()
    await clientPage.getByRole('button', { name: '沿用舊的' }).click()
    await clientPage.getByLabel('寬', { exact: true }).fill('68.5')
    await clientPage.getByLabel('深', { exact: true }).fill('70')
    await clientPage.getByLabel('高', { exact: true }).fill('1800')
    await clientPage.getByRole('button', { name: '110V' }).click()
    await clientPage.getByRole('button', { name: '改成 180 公分' }).click()
    await clientPage.getByRole('button', { name: '儲存' }).click()
    await expect(clientPage.getByText('「冰箱」已儲存，還有 1 項沒填好')).toBeVisible()
  })

  await test.step('designer marks it used and reads it above the outlet list', async () => {
    await page.reload()
    await expect(sizes.getByText('68.5×70×180 cm・110V・沿用舊的')).toBeVisible()
    await sizes.getByRole('button', { name: '標記 1 項已用在圖上' }).click()
    await expect(sizes.getByText('✓ 已用在圖上')).toBeVisible()
    await page.goto(`/cases/${caseId}/outlets`)
    const reference = page.getByRole('region', { name: '家電家具尺寸' })
    await reference.getByText(/家電家具尺寸/).click()
    await expect(reference.getByText('68.5×70×180 cm・110V')).toBeVisible()
  })

  await test.step('a later change by the client is flagged', async () => {
    await clientPage.reload()
    await clientPage.getByRole('region', { name: /待您處理/ }).getByRole('link', { name: /填家電家具尺寸/ }).click()
    await clientPage.getByRole('button', { name: '修改：冰箱' }).click()
    await expect(clientPage.getByText(/設計師已經照這個尺寸畫圖/)).toBeVisible()
    await clientPage.getByLabel('寬', { exact: true }).fill('91')
    await clientPage.getByRole('button', { name: '儲存' }).click()
    await expect(clientPage.getByText('「冰箱」已儲存，還有 1 項沒填好')).toBeVisible()
    await page.goto(`/cases/${caseId}`)
    await expect(page.getByText('業主改了已用在圖上的家電尺寸 1 項')).toBeVisible()
    await page.goto(`/cases/${caseId}?tab=selections`)
    await expect(sizes.getByText(/圖上用的是 68.5×70×180 cm/)).toBeVisible()
    await sizes.getByRole('button', { name: '圖已照新的改：冰箱' }).click()
    await expect(sizes.getByText(/圖上用的是/)).toHaveCount(0)
  })

  await client.close()
  expect(designerFailures).toEqual([])
  expect(clientFailures).toEqual([])
})
