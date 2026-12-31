import { expect, test } from './fixtures.ts'
import { accessibilityChecker } from './accessibility.ts'
import { logIn } from './designer.ts'
import { apiCall, expectNoSidewaysScroll, uniqueSuffix } from './journey.ts'

const today = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Taipei' })

test('the designer goes from one task to the next without returning home', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 640 })
  await logIn(page)
  const suffix = uniqueSuffix()
  const ids: number[] = []
  for (const name of ['林宅', '陳宅', '王宅']) {
    const { id } = await apiCall<{ id: number }>(page, 'POST', '/cases', { name: `${name} ${suffix}`, clientName: '業主' })
    await apiCall(page, 'POST', `/cases/${id}/todos`, { title: `打給${name}`, dueOn: today() })
    ids.push(id)
  }
  await page.route('**/api/todos/due', async (route) => {
    const response = await route.fetch()
    const todos = (await response.json()) as { caseId: number }[]
    return route.fulfill({ response, json: todos.filter(({ caseId }) => ids.includes(caseId)) })
  })
  await page.route('**/api/cases', async (route) => {
    const response = await route.fetch()
    const cases = (await response.json()) as { id: number }[]
    return route.fulfill({ response, json: cases.filter(({ id }) => ids.includes(id)) })
  })
  for (const others of ['payables/due', 'stop-notices', 'overpayments', 'borrowed-samples/due', 'archived-replies', 'crew-week?*']) {
    await page.route(`**/api/${others}`, (route) => route.fulfill({ json: others === 'overpayments' ? { items: [] } : others === 'crew-week?*' ? { people: [] } : [] }))
  }
  await page.route('**/api/leads', (route) => route.fulfill({ json: { leads: [] } }))

  await page.goto('/')
  await page.getByRole('region', { name: '今天要做的事' }).getByRole('link', { name: /打給林宅/ }).first().click()
  const bar = page.getByRole('complementary', { name: '今天要做的事' })
  await expect(bar).toContainText('還有 3 件・下一件：陳宅')
  await expectNoSidewaysScroll(page)
  for (const button of await bar.getByRole('button').all()) {
    expect((await button.boundingBox())?.height).toBeGreaterThanOrEqual(44)
  }

  await accessibilityChecker(page).check('待辦一件接一件：還沒做完')
  await page.getByRole('checkbox', { name: /打給林宅/ }).click()
  await expect(bar).toContainText('✓ 好了，還有 2 件')
  await accessibilityChecker(page).check('待辦一件接一件：做完了')
  await bar.getByRole('button', { name: /陳宅.*下一件/ }).click()
  await expect(page).toHaveURL(new RegExp(`/cases/${ids[1]}`))
  await expect(page.getByRole('checkbox', { name: /打給陳宅/ })).toBeInViewport()
  await bar.getByRole('button', { name: /下一件：王宅.*先跳過/ }).click()
  await expect(page.getByRole('checkbox', { name: /打給王宅/ })).toBeInViewport()
  const header = await page.locator('.page-header').boundingBox()
  expect(header?.y).toBeGreaterThanOrEqual((await bar.boundingBox())?.height ?? 0)
  await page.getByRole('checkbox', { name: /打給王宅/ }).click()
  await expect(bar).toContainText('跳過的 1 件還在首頁')

  await page.goBack()
  await expect(page.getByRole('region', { name: '今天要做的事' })).toContainText('打給陳宅')
  await expect(bar).toHaveCount(0)
  await page.locator('.case-card').first().click()
  await expect(page).toHaveURL(/\/cases\/\d+/)
  await expect(bar).toHaveCount(0)
})
