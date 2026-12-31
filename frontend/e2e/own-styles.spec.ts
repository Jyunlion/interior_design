import type { Locator } from '@playwright/test'
import { logIn } from './designer.ts'
import { expect, test } from './fixtures.ts'
import { apiCall, uniqueSuffix } from './journey.ts'

const widthOf = async (locator: Locator) => (await locator.boundingBox())!.width

test('pages opened directly look right before the other pages are preloaded', async ({ page }) => {
  const suffix = uniqueSuffix()
  await logIn(page)
  await page.addInitScript(() => {
    window.requestIdleCallback = () => 0
    window.cancelIdleCallback = () => {}
  })
  const { id: caseId } = await apiCall<{ id: number }>(page, 'POST', '/cases', { name: `E2E 直接打開 ${suffix}`, clientName: '林小姐' })
  await apiCall(page, 'POST', `/cases/${caseId}/punch-items`, { description: '踢腳板有縫', trade: '木作', location: '客廳' })

  await test.step('the camera on the acceptance tab stays an icon', async () => {
    await page.goto(`/cases/${caseId}?tab=punch`)
    const icon = page.locator('.action-bar .quick-icon').first()
    await expect(icon).toBeVisible()
    expect(await widthOf(icon)).toBeLessThan(40)
  })

  await test.step('the two photo buttons of a material share the row', async () => {
    await page.goto('/catalog/materials/new')
    await page.getByLabel('從相簿選').setInputFiles({ name: 'tile.png', mimeType: 'image/png', buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64') })
    const buttons = page.locator('.photo-sources > .button')
    await expect(buttons).toHaveCount(2)
    expect(Math.abs((await widthOf(buttons.first())) - (await widthOf(buttons.last())))).toBeLessThan(2)
  })

  await test.step('the links under the case list line up in columns', async () => {
    await page.goto('/')
    const links = page.locator('.home-links > .button')
    await expect(links).toHaveCount(6)
    const lefts = await links.evaluateAll((all) => all.map((link) => Math.round(link.getBoundingClientRect().left)))
    expect(lefts.slice(3)).toEqual(lefts.slice(0, 3))
  })

  await test.step('a text button at the end of a row ends where the row ends', async () => {
    await page.goto(`/cases/${caseId}`)
    const gap = await page.getByRole('button', { name: '新增待辦' }).evaluate((button) => {
      const text = document.createRange()
      text.selectNodeContents(button)
      return Math.abs(button.closest('section, main')!.getBoundingClientRect().right - text.getBoundingClientRect().right)
    })
    expect(gap).toBeLessThan(2)
  })
})
