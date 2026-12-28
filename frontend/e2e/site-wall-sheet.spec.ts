import jsqr from 'jsqr'
import type { Locator, Page } from '@playwright/test'
import { expect, test } from './fixtures.ts'
import { accessibilityChecker } from './accessibility.ts'
import { logIn } from './designer.ts'
import { apiCall, expectNoSidewaysScroll, failedApiCalls, openClient, taipeiDaysFromToday, uniqueSuffix } from './journey.ts'

async function scan(page: Page, code: Locator): Promise<string | undefined> {
  const picture = `data:image/png;base64,${(await code.screenshot()).toString('base64')}`
  const reader = await page.context().newPage()
  const { data, width, height } = await reader.evaluate(async (source) => {
    const image = new Image()
    image.src = source
    await image.decode()
    const canvas = document.createElement('canvas')
    canvas.width = image.width
    canvas.height = image.height
    const context = canvas.getContext('2d')!
    context.drawImage(image, 0, 0)
    return { data: [...context.getImageData(0, 0, image.width, image.height).data], width: image.width, height: image.height }
  }, picture)
  await reader.close()
  return jsqr.default(new Uint8ClampedArray(data), width, height)?.data
}

async function printedPages(page: Page): Promise<number> {
  const file = await page.pdf({ preferCSSPageSize: true })
  return file.toString('latin1').match(/\/Type\s*\/Page\b/g)?.length ?? 0
}

test('the site notice prints on one A4 and its code opens the latest dates without anything private', async ({ page, browser }) => {
  const suffix = uniqueSuffix()
  const failures = failedApiCalls(page)
  await logIn(page)
  const { id: caseId } = await apiCall<{ id: number }>(page, 'POST', '/cases', { name: `施工單 ${suffix}`, clientName: '林雅婷', address: '台北市大安區和平東路 1 號', siteRules: '搬料走貨梯\n大門密碼 1234#' })
  for (const [index, trade] of ['拆除', '水電', '泥作', '木作', '油漆', '系統櫃'].entries()) {
    await apiCall(page, 'POST', `/cases/${caseId}/schedule`, { trade, crewName: '阿明', startsOn: taipeiDaysFromToday(index * 5 + 1), endsOn: taipeiDaysFromToday(index * 5 + 4), standards: trade === '水電' ? ['開關離地 120 公分'] : [] })
  }
  await page.goto(`/cases/${caseId}?tab=logs`)
  await page.getByRole('button', { name: /^更多/ }).click()
  await page.getByRole('link', { name: '印施工單貼工地' }).click()
  const paper = page.getByRole('article', { name: '整個工地的施工單' })
  await expect(paper).toContainText('搬料走貨梯')
  await expect(paper).not.toContainText('1234#')
  await expectNoSidewaysScroll(page)
  await accessibilityChecker(page).check('印施工單')
  expect(await printedPages(page)).toBe(1)
  await page.getByRole('button', { name: '水電', exact: true }).click()
  expect(await printedPages(page)).toBe(2)

  await page.setViewportSize({ width: 1280, height: 800 })
  const link = await scan(page, page.getByRole('article', { name: '水電的施工單' }).getByRole('img', { name: /QR code/ }))
  expect(link).toMatch(/\/s\/[\w-]+\?v=\d+$/)
  const { client, clientPage, clientFailures } = await openClient(browser)
  await clientPage.goto(link!)
  await expect(clientPage.getByRole('heading', { name: '進場日期' })).toBeVisible()
  await expect(clientPage.getByText('開關離地 120 公分')).toBeVisible()
  await expect(clientPage.locator('body')).not.toContainText(/1234#|林雅婷|和平東路|阿明|貨梯/)
  await expectNoSidewaysScroll(clientPage)
  await accessibilityChecker(clientPage).check('掃 QR code 看到的施工單')
  await client.close()
  expect(failures).toEqual([])
  expect(clientFailures).toEqual([])
})
