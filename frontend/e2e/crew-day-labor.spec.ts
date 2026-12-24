import { expect, test } from './fixtures.ts'
import { logIn, openCrewForm } from './designer.ts'
import { failedApiCalls, openClient, seedConfirmedQuote, taipeiDaysFromToday, uniqueSuffix } from './journey.ts'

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
    await openCrewForm(page)
    await page.getByLabel('工種', { exact: true }).fill('拆除')
    await page.getByLabel('師傅', { exact: true }).fill(crewName)
    await page.getByLabel('進場日').fill(taipeiDaysFromToday(0))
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

  await test.step('crew agrees to the day rate', async () => {
    await crewPage.goto(crewLink)
    const rate = crewPage.getByRole('region', { name: '點工單價' })
    await expect(rate).toContainText('點工 每工 NT$ 2,800')
    await expect(crewPage.getByRole('group', { name: '署名' })).toContainText(`署名：${crewName}`)
    await expect(crewPage.getByRole('button', { name: '不是我，改名' })).toHaveCount(1)
    await rate.getByRole('button', { name: '工錢我同意' }).click()
    await expect(rate.getByText(new RegExp(`✓ ${crewName} \\d+/\\d+ 已同意這個工錢`))).toBeVisible()
    await expect(crewPage.getByRole('region', { name: '進場資訊' }).getByText('請確認能否進場')).toBeVisible()
  })

  await test.step('crew sees the day rate and reports 2 workers today without retyping the name', async () => {
    const labor = crewPage.getByRole('region', { name: '出工回報' })
    await labor.getByText('出工回報', { exact: true }).click()
    await labor.getByRole('button', { name: '多一人' }).click()
    await expect(labor.getByText('2 人', { exact: true })).toBeVisible()
    await expect(labor.getByLabel(/姓名/)).toHaveCount(0)
    await labor.getByRole('button', { name: '回報今天出工 2 人' }).click()
    await expect(crewPage.getByText('✓ 今天已回報出工 2 人')).toBeVisible()
    await expect(labor.getByText(/^共 2 工・應計 NT\$\s5,600$/)).toBeVisible()
    await expect(labor.getByRole('list', { name: '已回報的出工' })).toContainText('2 人')
  })

  await test.step('the labor report also confirms the entry, so the crew is not asked again', async () => {
    await expect(crewPage.getByRole('region', { name: '進場資訊' }).getByText('已確認進場')).toBeVisible()
    await expect(crewPage.getByText(new RegExp(`${crewName} 已於 .* 確認可以進場`))).toBeVisible()
    await expect(crewPage.getByRole('button', { name: '可以進場，確認' })).toHaveCount(0)
    await crewPage.reload()
    await expect(crewPage.getByRole('region', { name: '進場資訊' }).getByText('已確認進場')).toBeVisible()
  })

  await test.step('crew claim section shows worker-days and amount payable', async () => {
    const claims = crewPage.getByRole('region', { name: '請款', exact: true })
    await expect(claims.locator('summary').getByText('還可請 NT$ 5,600', { exact: true })).toBeVisible()
    await claims.getByText('請款', { exact: true }).click()
    await expect(claims.getByRole('row', { name: '點工 2 工 5,600 0 0 5,600' })).toBeVisible()
  })

  await test.step('designer schedule row shows the acknowledged rate, worker-days and amount payable', async () => {
    await page.reload()
    await expect(assignment.getByText(/出工 1 天・共 2 工・應付 NT\$ 5,600/)).toBeVisible()
    await expect(assignment.getByText(/師傅已同意/)).toBeVisible()
    await expect(assignment.getByText(new RegExp(`${crewName} .* 確認可以進場`))).toBeVisible()
  })

  await test.step('designer records the crew pay with the unpaid labor amount filled in', async () => {
    await assignment.getByRole('link', { name: '記工資' }).click()
    await expect(page.getByLabel('付給誰')).toHaveValue(crewName)
    await expect(page.getByLabel('金額（NT$）')).toHaveValue('5600')
    await expect(page.getByLabel('備註（選填）')).toHaveValue('點工 2 工 × 每工 NT$ 2,800')
  })

  await crew.close()
  expect(designerFailures).toEqual([])
  expect(crewFailures).toEqual([])
})
