import type { Page } from '@playwright/test'
import { expect, test } from './fixtures.ts'
import { logIn, openWholeCase } from './designer.ts'
import { apiCall, failedApiCalls, taipeiDaysFromToday, uniqueSuffix } from './journey.ts'

type Outlets = { outlets: { id: number; purpose: string }[] }

const outlet = (purpose: string) => ({ space: '客廳', kind: '雙插', quantity: 1, heightCm: 30, purpose, note: '' })
const asking = (page: Page) => page.getByRole('alertdialog', { name: '還沒儲存' })

async function savedOutlets(page: Page, caseId: number): Promise<string[]> {
  return ((await (await page.request.get(`/api/cases/${caseId}/outlets`)).json()) as Outlets).outlets.map(({ purpose }) => purpose)
}

test('typing survives another row, the back button and a link @iphone', async ({ page }) => {
  const failures = failedApiCalls(page)
  await logIn(page)
  const { id: caseId } = await apiCall<{ id: number }>(page, 'POST', '/cases', { name: `打字 ${uniqueSuffix()}`, clientName: '林小姐' })
  const purposes = ['電視櫃', '沙發左', '沙發右', '冰箱', '電鍋', '洗衣機', '除濕機', '吸塵器', '掃地機', '書桌', '落地窗', '玄關櫃']
  await apiCall(page, 'POST', `/cases/${caseId}/outlets`, { outlets: purposes.map(outlet) })
  const room = page.getByRole('region', { name: '客廳', exact: true })
  const row = (purpose: string) => room.locator('button.sheet-row__main').filter({ hasText: purpose })
  const typed = room.getByLabel('用途或位置')

  await test.step('opening another row saves the first one, without moving the page under the finger', async () => {
    await page.goto(`/cases/${caseId}/final`)
    await page.locator(`a[href^="/cases/${caseId}/outlets"]`).first().click()
    await row('電視櫃').click()
    await typed.fill('電視牆')
    await row('書桌').scrollIntoViewIfNeeded()
    const before = (await row('書桌').boundingBox())?.y ?? 0
    await row('書桌').click()
    await expect(room.getByText('✓ 已儲存「客廳：雙插（電視櫃）」')).toBeVisible()
    await expect(typed).toHaveCount(1)
    await expect(typed).toHaveValue('書桌')
    expect(Math.abs(((await row('書桌').boundingBox())?.y ?? 0) - before)).toBeLessThan(4)
    expect(await savedOutlets(page, caseId)).toContain('電視牆')
  })

  await test.step('the quiet save can be undone', async () => {
    await room.getByRole('button', { name: /^復原「客廳：雙插/ }).click()
    await expect(room.getByText('「客廳：雙插（電視櫃）」已改回原來的內容')).toBeVisible()
    expect(await savedOutlets(page, caseId)).toContain('電視櫃')
  })

  await test.step('the back button asks once; staying keeps the text, saving goes on to where she was going', async () => {
    await typed.fill('書桌右邊')
    await page.goBack()
    await expect(asking(page)).toContainText('還沒儲存')
    await asking(page).getByRole('button', { name: '留下' }).click()
    await expect(asking(page)).toHaveCount(0)
    await expect(page).toHaveURL(new RegExp(`/cases/${caseId}/outlets`))
    await expect(typed).toHaveValue('書桌右邊')
    await page.goBack()
    await asking(page).getByRole('button', { name: '儲存後離開' }).click()
    await expect(page).toHaveURL(new RegExp(`/cases/${caseId}/final$`))
    expect(await savedOutlets(page, caseId)).toContain('書桌右邊')
  })

  await test.step('going forward again and leaving untouched rows never asks', async () => {
    await page.goForward()
    await row('落地窗').click()
    await expect(typed).toHaveValue('落地窗')
    await row('玄關櫃').click()
    await expect(typed).toHaveValue('玄關櫃')
    await page.goBack()
    await expect(page).toHaveURL(new RegExp(`/cases/${caseId}/final$`))
    await expect(asking(page)).toHaveCount(0)
  })
  expect(failures).toEqual([])
})

test('a tab, a link and an unfinished form do not drop what was typed @iphone', async ({ page }) => {
  const failures = failedApiCalls(page)
  await logIn(page)
  const { id: caseId } = await apiCall<{ id: number }>(page, 'POST', '/cases', { name: `換頁 ${uniqueSuffix()}`, clientName: '陳先生', clientPhone: '0912345678' })
  await apiCall(page, 'POST', `/cases/${caseId}/schedule`, { trade: '水電', crewName: '阿明', startsOn: taipeiDaysFromToday(3), endsOn: taipeiDaysFromToday(5) })
  const tab = (name: string) => page.getByRole('tab', { name })

  await test.step('closing a new selection asks', async () => {
    await page.goto(`/cases/${caseId}?tab=selections`)
    await page.getByRole('button', { name: '新增選材' }).click()
    await page.getByRole('button', { name: '沒有照片，直接填' }).click()
    await page.getByLabel('項目', { exact: true }).fill('地磚')
    await page.getByRole('button', { name: '選材', exact: true }).click()
    await expect(asking(page)).toContainText('地磚')
    await asking(page).getByRole('button', { name: '留下' }).click()
    await expect(page.getByLabel('項目', { exact: true })).toHaveValue('地磚')
    await page.getByRole('button', { name: '選材', exact: true }).click()
    await asking(page).getByRole('button', { name: '不存' }).click()
    await expect(page.getByLabel('項目', { exact: true })).toHaveCount(0)
  })

  await test.step('switching tabs asks; not saving leaves, and nothing is asked twice', async () => {
    await page.getByRole('button', { name: '＋ 新增下訂' }).click()
    await page.getByLabel('品項', { exact: true }).fill('木皮')
    await tab('帳務').click()
    await expect(asking(page)).toContainText('木皮')
    await asking(page).getByRole('button', { name: '留下' }).click()
    await expect(page.getByLabel('品項', { exact: true })).toHaveValue('木皮')
    await tab('帳務').click()
    await asking(page).getByRole('button', { name: '不存' }).click()
    await expect(tab('帳務')).toHaveAttribute('aria-selected', 'true')
    await expect(asking(page)).toHaveCount(0)
  })

  await test.step('a half typed todo stays while tabs change, and is asked about when leaving the case', async () => {
    await openWholeCase(page)
    await page.getByRole('button', { name: '＋ 新增待辦' }).click()
    await page.getByRole('textbox', { name: '新增待辦' }).fill('問磁磚顏色')
    await tab('工地').click()
    await expect(tab('工地')).toHaveAttribute('aria-selected', 'true')
    await openWholeCase(page)
    await expect(page.getByRole('textbox', { name: '新增待辦' })).toHaveValue('問磁磚顏色')
    await page.getByRole('link', { name: '編輯', exact: true }).first().click()
    await asking(page).getByRole('button', { name: '儲存後離開' }).click()
    await expect(page.getByRole('heading', { name: '編輯案件' })).toBeVisible()
    const todos = (await (await page.request.get(`/api/cases/${caseId}/todos`)).json()) as { title: string }[]
    expect(todos.map(({ title }) => title)).toEqual(['問磁磚顏色'])
  })

  await test.step('the case form: a mistake keeps her on the page, a normal save never asks', async () => {
    await page.getByLabel('坪數').fill('三十')
    await page.goBack()
    await asking(page).getByRole('button', { name: '儲存後離開' }).click()
    await expect(asking(page)).toContainText('還沒存成')
    await asking(page).getByRole('button', { name: '回去改' }).click()
    await expect(page.getByLabel('坪數')).toBeFocused()
    await page.getByLabel('坪數').fill('30')
    await page.getByRole('button', { name: '儲存', exact: true }).click()
    await expect(page).toHaveURL(new RegExp(`/cases/${caseId}$`))
    await expect(asking(page)).toHaveCount(0)
  })
  expect(failures).toEqual([])
})
