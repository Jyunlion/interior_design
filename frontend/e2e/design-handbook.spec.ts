import type { Page } from '@playwright/test'
import { accessibilityChecker } from './accessibility.ts'
import { logIn } from './designer.ts'
import { expect, test } from './fixtures.ts'
import { apiCall, expectNoSidewaysScroll, failedApiCalls, uniqueSuffix } from './journey.ts'

const cabinet = (space: string, name: string, widthCm: number | null) => ({ space, name, kind: '系統櫃', form: '高櫃', widthCm, depthCm: 60, heightCm: null, toCeiling: true, door: '', board: '', hardware: '', interior: '', note: '' })

async function printedPages(page: Page): Promise<number> {
  const file = await page.pdf({ preferCSSPageSize: true, printBackground: true })
  return file.toString('latin1').match(/\/Type\s*\/Page\b/g)?.length ?? 0
}

test('the settled design is put together as a book on a phone, and the copy for crews has its own choices', async ({ page }) => {
  const name = `林美華宅 ${uniqueSuffix()}`
  const failures = failedApiCalls(page)
  await logIn(page)
  const { id: caseId } = await apiCall<{ id: number }>(page, 'POST', '/cases', { name, clientName: '林美華', address: '新北市新店區安康路 8 號' })
  await apiCall(page, 'PUT', `/cases/${caseId}/measurements`, { items: ['主臥', '次臥'].map((room) => ({ name: room, lengthCm: 420, widthCm: 330, heightCm: 270, note: '', openings: [] })) })
  await apiCall(page, 'POST', `/cases/${caseId}/cabinets`, { cabinets: [cabinet('主臥', '衣櫃', 240), cabinet('主臥', '床頭櫃', null), cabinet('次臥', '書櫃', 150)] })
  await page.addInitScript(() => {
    window.print = () => {
      document.documentElement.dataset.printed = 'yes'
    }
  })
  await page.goto(`/cases/${caseId}/handbook`)
  const cover = page.getByRole('article', { name: '封面' })

  await test.step('the client copy fits the phone and fills whole A4 sheets', async () => {
    await expect(cover).toContainText('第 1 版')
    await expect(page.getByText('還有 2 件沒定')).toBeVisible()
    await expect(page.getByRole('article', { name: '還沒定的' })).toHaveCount(0)
    await expectNoSidewaysScroll(page)
    await accessibilityChecker(page).check('設計定案說明書')
    expect(await printedPages(page)).toBe(4)
    await page.getByRole('button', { name: '列印或存成 PDF' }).click()
    await expect(page.locator('html')).toHaveAttribute('data-printed', 'yes')
  })

  await test.step('the crew copy leaves the client out and keeps its rooms after a reload', async () => {
    await page.getByRole('button', { name: '給師傅' }).click()
    await expect(cover).toContainText('施工用')
    await expect(page.locator('.book')).not.toContainText('林美華')
    await page.getByRole('button', { name: '選內容' }).click()
    const sheet = page.getByRole('dialog', { name: '選內容' })
    await sheet.getByRole('button', { name: '次臥' }).click()
    const saved = page.waitForResponse((response) => response.request().method() === 'PUT' && response.url().endsWith('/handbook'))
    await sheet.getByLabel('還沒定的也印一頁').check()
    await saved
    await accessibilityChecker(page).check('選說明書的內容')
    await sheet.getByRole('button', { name: '完成' }).click()
    await page.reload()
    await expect(page.getByRole('article', { name: '次臥' })).toHaveCount(1)
    await page.getByRole('button', { name: '給師傅' }).click()
    await expect(page.getByRole('article', { name: '次臥' })).toHaveCount(0)
    await expect(page.getByRole('article', { name: '還沒定的' })).toContainText('床頭櫃')
    expect(await printedPages(page)).toBe(3)
  })

  await test.step('changing the design makes the next version', async () => {
    await apiCall(page, 'POST', `/cases/${caseId}/cabinets`, { cabinets: [cabinet('次臥', '衣櫃', 180)] })
    await page.reload()
    await expect(cover).toContainText('第 2 版')
    expect(failures).toEqual([])
  })
})
