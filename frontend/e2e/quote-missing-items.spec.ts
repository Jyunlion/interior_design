import { expect, test } from './fixtures.ts'
import { accessibilityChecker } from './accessibility.ts'
import { logIn, skipStudioGateIfShown } from './designer.ts'
import { apiCall, expectNoSidewaysScroll, failedApiCalls, taipeiDaysFromToday, uniqueSuffix, worksEveryDay } from './journey.ts'

test('a draft quote points out work it implies but leaves out, and never guesses the quantity', async ({ page }) => {
  const failures = failedApiCalls(page)
  await logIn(page)
  const { id: caseId } = await apiCall<{ id: number }>(page, 'POST', '/cases', { name: `漏項 ${uniqueSuffix()}`, clientName: '林小姐' })
  const quote = await apiCall<{ id: number }>(page, 'POST', `/cases/${caseId}/quotes`)
  const line = (trade: string, name: string, unitPrice: number) => ({ trade, name, unit: '式', quantityMilli: 1000, unitPrice, brandModel: '', note: '' })
  await apiCall(page, 'PUT', `/quotes/${quote.id}`, { items: [line('拆除', '舊櫥櫃拆除', 8000), line('泥作', '浴室地壁磁磚', 50000)], terms: '', discount: 0, taxRate: 0 })
  const missing = page.locator('.missing-items')
  const row = (text: string) => missing.locator('.missing-items__list > li').filter({ hasText: text })
  const mention = page.getByRole('button', { name: /可能漏了 \d+ 項/ })

  await test.step('the bar mentions it once and opens the list', async () => {
    await page.goto(`/quotes/${quote.id}`)
    await mention.click()
    await expect(row('有拆除，沒有清運')).toBeInViewport()
    await expect(row('浴室有貼磚，沒有防水')).toBeVisible()
    await expect(mention).toHaveCount(0)
    await expectNoSidewaysScroll(page)
  })

  await test.step('what this case does not need is remembered and can come back', async () => {
    const saved = page.waitForResponse((response) => response.url().endsWith('/unneeded-items'))
    await row('浴室有貼磚').getByRole('button', { name: /^這案不需要/ }).click()
    expect((await saved).ok()).toBe(true)
    await page.reload()
    await expect(missing.getByText('這案不需要的 1 項')).toBeAttached()
    await mention.click()
    await missing.getByText('這案不需要的 1 項').click()
    await missing.getByRole('button', { name: /^放回清單/ }).click()
    await expect(row('浴室有貼磚，沒有防水')).toBeVisible()
  })

  await test.step('one tap adds the line and leaves the quantity to the designer', async () => {
    await row('有拆除，沒有清運').getByRole('button', { name: /^加入報價/ }).click()
    await expect(row('有拆除，沒有清運')).toHaveCount(0)
    await expect(page.locator('.action-bar__total')).toContainText('58,000')
    await page.getByRole('button', { name: '去填數量' }).click()
    await expect(page.getByLabel('數量', { exact: true })).toBeFocused()
    await page.getByLabel('數量', { exact: true }).fill('2')
    await page.getByLabel('單價（元）').fill('6000')
    await expect(page.locator('.action-bar__total')).toContainText('70,000')
    await page.getByRole('button', { name: '儲存', exact: true }).click()
    await expect(page.getByText(/^已儲存/)).toBeVisible()
  })
  expect(failures).toEqual([])
})

test('one check before sending brings in the listed air-con, fixes the split and is not repeated for the next version', async ({ page }) => {
  const failures = failedApiCalls(page)
  await logIn(page)
  const suffix = uniqueSuffix()
  const { id: caseId } = await apiCall<{ id: number }>(page, 'POST', '/cases', { name: `對一次 ${suffix}`, clientName: '陳小姐', startOn: taipeiDaysFromToday(30), ...worksEveryDay })
  await apiCall(page, 'POST', '/catalog', { trade: '空調', name: `分離式冷氣 ${suffix}`, unit: '台', unitPrice: 32000, brandModel: '', unitCost: 25000 })
  await apiCall(page, 'POST', `/cases/${caseId}/aircons`, { aircons: [{ space: '主臥', kind: '壁掛式', place: '床側', quantity: 1, coolingW: 2800, outdoor: '後陽台', drain: '自然排水', power: '220V 專用迴路', alsoCools: '', westSun: false, topFloor: false, note: '' }] })
  await apiCall(page, 'POST', `/cases/${caseId}/doors`, { doors: [{ space: '主臥', kind: '房間門', place: '', quantity: 1, widthCm: 90, heightCm: 210, opening: '單開', swing: '往內推，鉸鏈在左', finish: '', lock: '', stopper: '', note: '' }] })
  const quote = await apiCall<{ id: number }>(page, 'POST', `/cases/${caseId}/quotes`)
  const floor = { trade: '木地板', name: '超耐磨木地板', unit: '坪', quantityMilli: 10000, unitPrice: 8000, unitCost: 6000, brandModel: '', note: '' }
  await apiCall(page, 'PUT', `/quotes/${quote.id}`, { items: [floor], terms: '', discount: 0, taxRate: 0 })
  await apiCall(page, 'PUT', `/cases/${caseId}/payments`, { milestones: [{ name: '簽約', amount: 24000 }, { name: '木地板完成', amount: 32000 }, { name: '完工驗收', amount: 24000 }] })
  const check = page.getByRole('alert', { name: '傳之前對一次' })
  const row = (text: string) => check.locator('.quote-check__row').filter({ hasText: text })
  const sent = page.getByRole('region', { name: '業主連結' })
  const accessibility = accessibilityChecker(page)

  await test.step('a discount given last is what the advance is counted from', async () => {
    await page.goto(`/quotes/${quote.id}`)
    await page.getByLabel(/優惠折讓/).fill('5000')
    await page.getByRole('button', { name: '送給業主確認' }).click()
    await skipStudioGateIfShown(page, row('冷氣配置表還沒加進報價：壁掛式 2.8 kW 1 台'))
    await expect(row('室內門表還沒加進報價：房間門 1 樘')).toBeVisible()
    await expect(check.getByText(/最多要先墊 NT\$\s37,500/)).toBeVisible()
    await expectNoSidewaysScroll(page)
    await accessibility.check('傳之前對一次')
  })

  await test.step('each one is one tap: fix the split, bring in the air-con, say this case needs no doors', async () => {
    await row('最多要先墊').getByRole('button', { name: /^套用：/ }).click()
    await expect(check.getByText(/^分期改好了：/)).toBeVisible()
    const remembered = page.waitForResponse((response) => response.url().endsWith('/unneeded-items'))
    await row('室內門表').getByRole('button', { name: '這案不用再提：室內門表' }).click()
    expect((await remembered).ok()).toBe(true)
    await row('冷氣配置表').getByRole('button', { name: '從冷氣配置表加進報價' }).click()
    await page.getByRole('dialog', { name: '從冷氣配置表加入' }).getByRole('button', { name: '加入 1 項' }).click()
    await expect(row('冷氣配置表')).toHaveCount(0)
    await expect(page.locator('.action-bar__total')).toContainText('107,000')
  })

  await test.step('the quote goes out, and the next version does not ask about the doors again', async () => {
    const anyway = check.getByRole('button', { name: /^(照樣傳|傳給業主)$/ })
    await anyway.click()
    await expect(sent.or(check.getByText(/最多要先墊/)).first()).toBeVisible()
    if (await anyway.isVisible()) {
      await anyway.click()
    }
    await expect(sent).toBeVisible()
    await page.getByRole('button', { name: '改成第 2 版' }).click()
    await expect(page.getByRole('heading', { name: '第 2 版報價' })).toBeVisible()
    const checked = page.waitForResponse((response) => response.url().endsWith(`/cases/${caseId}/needs`) && response.ok())
    await page.getByRole('button', { name: '送給業主確認' }).click()
    await checked
    await expect(sent.or(check).first()).toBeVisible()
    await expect(row('室內門表')).toHaveCount(0)
    await expect(row('冷氣配置表')).toHaveCount(0)
  })
  expect(failures).toEqual([])
})
