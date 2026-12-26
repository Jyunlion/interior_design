import { expect, test } from './fixtures.ts'
import { addBlankItem, fillItemTrade, logIn, skipStudioGateIfShown } from './designer.ts'
import { apiCall, expectNoSidewaysScroll, failedApiCalls, openClient, uniqueSuffix } from './journey.ts'
import { brokenNumbers, collidingText } from './unbroken.ts'

test('items get a room while quoting and the client reads the same total by room', async ({ page, browser }) => {
  const suffix = uniqueSuffix()
  const failures = failedApiCalls(page)
  await logIn(page)
  const created = await apiCall<{ id: number }>(page, 'POST', '/cases', { name: `E2E 依空間 ${suffix}`, clientName: '林小姐' })
  await apiCall(page, 'PUT', `/cases/${created.id}/measurements`, { items: [{ name: '主臥', lengthCm: 420, widthCm: 360, heightCm: 270, note: '', openings: [] }] })
  await apiCall(page, 'POST', `/cases/${created.id}/needs`, { needs: [{ space: '書房', text: '要整面書櫃', priority: 'want', sourceKey: '' }] })
  const quote = await apiCall<{ id: number }>(page, 'POST', `/cases/${created.id}/quotes`)

  await page.goto(`/quotes/${quote.id}`)
  const rooms = page.getByRole('group', { name: '選空間' })
  await page.getByRole('button', { name: '從空白開始' }).click()
  await page.getByLabel('項目名稱').fill(`書櫃${suffix}`)
  await fillItemTrade(page, '木作')
  await rooms.getByRole('button', { name: '書房' }).click()
  await page.getByLabel('單價（元）').fill('30000')
  await page.getByRole('button', { name: '完成這一項' }).click()

  await addBlankItem(page)
  await expect(rooms.getByRole('button', { name: '書房' })).toHaveAttribute('aria-pressed', 'true')
  await page.getByLabel('項目名稱').fill(`書房照明${suffix}`)
  await fillItemTrade(page, '水電')
  await page.getByLabel('單價（元）').fill('4500')
  await page.getByRole('button', { name: '完成這一項' }).click()

  await addBlankItem(page)
  await page.getByLabel('項目名稱').fill(`乳膠漆${suffix}`)
  await fillItemTrade(page, '油漆')
  await page.getByRole('button', { name: '帶入丈量' }).click()
  await page.getByRole('group', { name: '帶入丈量' }).getByRole('button', { name: /^地坪/ }).first().click()
  await expect(rooms.getByRole('button', { name: '主臥' })).toHaveAttribute('aria-pressed', 'true')
  await page.getByLabel('數量').fill('10')
  await page.getByLabel('單價（元）').fill('1200')
  await page.getByRole('button', { name: '完成這一項' }).click()

  await addBlankItem(page)
  await rooms.getByRole('button', { name: '全室／未分' }).click()
  await page.getByLabel('項目名稱').fill(`細清${suffix}`)
  await fillItemTrade(page, '清潔')
  await page.getByLabel('單價（元）').fill('9000')
  await page.getByRole('button', { name: '完成這一項' }).click()
  await page.getByLabel(/優惠折讓/).fill('500')

  await page.getByRole('button', { name: '送給業主確認' }).click()
  const milestoneSkip = page.getByRole('button', { name: '照樣傳' })
  await skipStudioGateIfShown(page, milestoneSkip)
  const sentResponse = page.waitForResponse((response) => response.url().endsWith(`/quotes/${quote.id}/send`))
  await milestoneSkip.click()
  const { shareToken } = (await (await sentResponse).json()) as { shareToken: string }

  const { client, clientPage } = await openClient(browser)
  await clientPage.setViewportSize({ width: 360, height: 640 })
  await clientPage.goto(`/s/${shareToken}`)
  const table = clientPage.locator('.items-table')
  const headings = table.locator('.items-table__group')
  await expect(clientPage.getByRole('button', { name: '依空間' })).toHaveAttribute('aria-pressed', 'true')
  await expect(headings).toHaveText([/一、書房\s*NT\$ 34,500/, /二、主臥\s*NT\$ 12,000/, /三、全室／未分\s*NT\$ 9,000/])
  await clientPage.getByRole('button', { name: '依工種' }).click()
  await expect(headings).toHaveText([/一、水電工程\s*NT\$ 4,500/, /二、木作工程\s*NT\$ 30,000/, /三、油漆工程\s*NT\$ 12,000/, /四、清潔工程\s*NT\$ 9,000/])
  await expect(table.locator('tfoot tr')).toHaveText([/小計\s*NT\$ 55,500/, /優惠折讓\s*-NT\$ 500/, /合計\s*NT\$ 55,000/])

  for (const larger of [false, true]) {
    if (larger) {
      const toggle = clientPage.getByRole('button', { name: '字放大' })
      await toggle.click()
      await expect(toggle).toHaveAttribute('aria-pressed', 'true')
    }
    for (const view of ['依工種', '依空間']) {
      await clientPage.getByRole('button', { name: view }).click()
      await expect(clientPage.getByRole('button', { name: view })).toHaveAttribute('aria-pressed', 'true')
      await expectNoSidewaysScroll(clientPage)
      expect(await brokenNumbers(clientPage)).toEqual([])
      expect(await collidingText(clientPage)).toEqual([])
    }
  }

  await clientPage.getByRole('button', { name: '依工種' }).click()
  await clientPage.emulateMedia({ media: 'print' })
  await expect(table.locator('.items-table__space', { hasText: '主臥' })).toBeVisible()
  await clientPage.emulateMedia({ media: 'screen' })
  await clientPage.getByRole('button', { name: '字放大' }).click()
  await clientPage.emulateMedia({ media: 'print' })
  await expect(table.getByRole('columnheader', { name: '空間' })).toBeVisible()
  await expect(clientPage.getByRole('group', { name: '明細排列方式' })).toBeHidden()
  await expect(clientPage.locator('.quote-division h2')).toHaveText(['依空間', '依工種'])
  await expect(clientPage.locator('.quote-division').getByText('水電工程')).toBeVisible()
  await expect(clientPage.getByText('設計師簽名')).toBeVisible()
  await client.close()
  expect(failures).toEqual([])
})

test('a long quote folds on the phone and is whole on paper', async ({ page, browser }) => {
  const suffix = uniqueSuffix()
  await logIn(page)
  const created = await apiCall<{ id: number }>(page, 'POST', '/cases', { name: `E2E 長報價 ${suffix}`, clientName: '林小姐' })
  const quote = await apiCall<{ id: number }>(page, 'POST', `/cases/${created.id}/quotes`)
  const items = Array.from({ length: 24 }, (_, index) => ({ trade: ['木作', '水電', '泥作'][index % 3], name: `工項${index + 1}`, unit: '式', quantityMilli: 1000, unitPrice: 1000, brandModel: '', note: index === 0 ? '燈具另計' : '' }))
  await apiCall(page, 'PUT', `/quotes/${quote.id}`, { items, terms: '', discount: 0 })
  const { shareToken } = await apiCall<{ shareToken: string }>(page, 'POST', `/quotes/${quote.id}/send`)

  const { client, clientPage } = await openClient(browser)
  await clientPage.goto(`/s/${shareToken}`)
  const wood = clientPage.getByRole('button', { name: /木作工程/ })
  await expect(wood).toHaveAttribute('aria-expanded', 'false')
  await expect(clientPage.getByText('工項1：燈具另計')).toBeVisible()
  await expect(clientPage.getByText('工項24', { exact: true })).toBeHidden()
  await wood.click()
  await expect(clientPage.getByText('工項4', { exact: true })).toBeVisible()
  await expect(clientPage.getByText('工項24', { exact: true })).toBeHidden()
  await expectNoSidewaysScroll(clientPage)
  await clientPage.getByRole('button', { name: '看完了，去簽名' }).click()
  await expect(clientPage.getByRole('button', { name: '我確認這份報價' })).toBeInViewport()

  await clientPage.emulateMedia({ media: 'print' })
  await expect(clientPage.getByText('工項24', { exact: true })).toBeVisible()
  await expect(clientPage.locator('.items-table thead')).toHaveCSS('display', 'table-header-group')
  await client.close()
})
