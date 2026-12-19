import { expect, test } from './fixtures.ts'
import { logIn } from './designer.ts'
import { failedApiCalls, openClient, seedConfirmedQuote, uniqueSuffix } from './journey.ts'

test('day-labor crew reports two workers today and both sides see the same worker-days and amount', async ({ page, browser }) => {
  const suffix = uniqueSuffix()
  const caseName = `E2E 鄭宅點工 ${suffix}`
  const crewName = `阿財${suffix}`
  const designerFailures = failedApiCalls(page)
  await logIn(page)
  const caseId = await seedConfirmedQuote(page, caseName, [{ trade: '拆除', name: '室內拆除', unit: '式', quantity: 1, unitPrice: 30000 }], '台北市信義區松仁路 50 號')
  const assignment = page.getByRole('listitem').filter({ hasText: `拆除・${crewName}` })

  const crewLink = await test.step('designer schedules a day-labor crew and generates the link', async () => {
    await page.goto(`/cases/${caseId}?tab=schedule`)
    await page.getByLabel('工種', { exact: true }).fill('拆除')
    await page.getByLabel('師傅', { exact: true }).fill(crewName)
    await page.getByRole('button', { name: '點工（每工單價）' }).click()
    await page.getByLabel('每工單價（選填，NT$）').fill('2800')
    await page.getByRole('button', { name: '加入排程' }).click()
    await expect(assignment).toBeVisible()
    await expect(assignment.getByText(/點工 每工 NT\$ 2,800/)).toBeVisible()
    await assignment.getByRole('button', { name: '傳給師傅' }).click()
    await expect(assignment.getByText('連結已產生，傳給師傅')).toBeVisible()
    const href = await assignment.getByRole('link', { name: '預覽師傅畫面' }).getAttribute('href')
    expect(href).toMatch(/\/s\/[\w-]+$/)
    return new URL(href ?? '', page.url()).pathname
  })

  const { client: crew, clientPage: crewPage, clientFailures: crewFailures } = await openClient(browser)

  await test.step('crew sees the day rate and reports 2 workers today', async () => {
    await crewPage.goto(crewLink)
    const labor = crewPage.getByRole('region', { name: '出工回報' })
    await expect(labor.getByText(/點工 每工 NT\$ 2,800/)).toBeVisible()
    await labor.getByRole('button', { name: '多一人' }).click()
    await expect(labor.getByText('2 人', { exact: true })).toBeVisible()
    await labor.getByLabel('您的姓名').fill(crewName)
    await labor.getByRole('button', { name: '回報今天出工 2 人' }).click()
    await expect(labor.getByText(/共 2 工・應計 NT\$ 5,600/)).toBeVisible()
    await expect(labor.getByRole('list', { name: '已回報的出工' })).toContainText('2 人')
  })

  await test.step('crew claim section shows worker-days and amount payable', async () => {
    const claims = crewPage.getByRole('region', { name: '請款', exact: true })
    await claims.getByText('請款', { exact: true }).click()
    await expect(claims.getByText(/已出工 2 工、應計 NT\$ 5,600、已請 NT\$ 0、還可請 NT\$ 5,600/)).toBeVisible()
  })

  await test.step('designer schedule row shows the worker-days and amount payable', async () => {
    await page.reload()
    await expect(assignment.getByText(/出工 1 天・共 2 工・應付 NT\$ 5,600/)).toBeVisible()
  })

  await crew.close()
  expect(designerFailures).toEqual([])
  expect(crewFailures).toEqual([])
})
