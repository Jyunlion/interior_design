import { expect, test } from './fixtures.ts'
import { logIn } from './designer.ts'
import { apiCall, failedApiCalls, taipeiDaysFromToday, taipeiToday, uniqueSuffix } from './journey.ts'

test('importing from schedules puts every scheduled crew in the contacts', async ({ page }) => {
  const crewName = `阿匯${uniqueSuffix()}`
  const failures = failedApiCalls(page)
  await logIn(page)
  const { id: caseId } = await apiCall<{ id: number }>(page, 'POST', '/cases', { name: `E2E 匯入 ${crewName}`, clientName: '林小姐' })
  await apiCall(page, 'POST', `/cases/${caseId}/schedule`, { trade: '水電', crewName, startsOn: taipeiToday(), endsOn: taipeiDaysFromToday(1), note: '' })
  await page.goto('/crews')
  const importButton = page.getByRole('button', { name: '匯入排過工的' })
  const more = page.getByRole('button', { name: '更多：師傅通訊錄' })
  await expect(importButton.or(more)).toBeVisible()
  if (await more.isVisible()) {
    await more.click()
    await page.getByRole('menuitem', { name: '匯入師傅' }).click()
  } else {
    await importButton.click()
  }
  await expect(page.getByRole('status').filter({ hasText: '已從排程匯入' })).toBeVisible()
  await page.getByRole('link').filter({ hasText: crewName }).click()
  await expect(page).toHaveURL(/\/crews\/\d+$/)
  expect(failures).toEqual([])
})
