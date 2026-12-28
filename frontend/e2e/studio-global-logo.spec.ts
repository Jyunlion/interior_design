import type { Page } from '@playwright/test'
import { expect, test } from './fixtures.ts'
import { logIn } from './designer.ts'
import { apiCall, expectNoSidewaysScroll, openClient, seedConfirmedQuote, taipeiDaysFromToday, taipeiToday, uniqueSuffix } from './journey.ts'

async function drawWideLogo(page: Page): Promise<Buffer> {
  const dataUrl = await page.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 2000
    canvas.height = 400
    const context = canvas.getContext('2d')
    context?.fillRect(1000, 0, 1000, 400)
    return canvas.toDataURL('image/png')
  })
  return Buffer.from(dataUrl.split(',')[1], 'base64')
}

test('the studio logo shows on client links and their print, never on crew links', async ({ page, browser }) => {
  await logIn(page)
  await page.request.delete('/api/studio/logo')
  const caseId = await seedConfirmedQuote(page, `E2E 標誌案 ${uniqueSuffix()}`, [{ trade: '水電', name: '全室配線', unit: '式', quantity: 1, unitPrice: 80000 }])
  const progress = await apiCall<{ token: string }>(page, 'POST', `/cases/${caseId}/progress-link`)
  const acceptance = await apiCall<{ token: string }>(page, 'POST', `/cases/${caseId}/acceptance-link`)
  const assignment = await apiCall<{ id: number }>(page, 'POST', `/cases/${caseId}/schedule`, {
    trade: '水電',
    crewName: '阿川',
    crewPhone: '',
    startsOn: taipeiToday(),
    endsOn: taipeiDaysFromToday(3),
    note: '',
    sundayWork: true,
    agreedPay: null,
    dayRate: null,
  })
  const crew = await apiCall<{ token: string }>(page, 'POST', `/schedule/${assignment.id}/link`)
  await apiCall(page, 'PUT', `/cases/${caseId}/construction-finished`, { finished: true })
  await apiCall(page, 'POST', `/share/${encodeURIComponent(acceptance.token)}/confirm`, { name: '林美華' })
  const { client, clientPage } = await openClient(browser)
  const logo = clientPage.getByRole('img', { name: /標誌$/ })
  const toggle = clientPage.getByRole('button', { name: '字放大' })

  await clientPage.goto(`/s/${progress.token}`)
  await expect(toggle).toBeVisible()
  await expect(logo).toHaveCount(0)

  try {
    await test.step('designer uploads a wide transparent logo', async () => {
      await page.goto('/studio/brand')
      const input = page.getByLabel('上傳標誌')
      await expect(input).toBeEnabled()
      await input.setInputFiles({ name: 'logo.png', mimeType: 'image/png', buffer: await drawWideLogo(page) })
      await expect(page.getByText('標誌已更新')).toBeVisible()
      await expect(page.getByRole('img', { name: /標誌$/ })).toBeVisible()
    })

    await test.step('client pages show it at once and fit with large text on', async () => {
      await clientPage.setViewportSize({ width: 360, height: 640 })
      for (const path of [`/s/${progress.token}`, `/s/${progress.token}/closing`]) {
        await clientPage.goto(path)
        await expect(logo).toBeVisible()
        if ((await toggle.getAttribute('aria-pressed')) !== 'true') {
          await toggle.click()
        }
        await expect(toggle).toHaveAttribute('aria-pressed', 'true')
        await expect.poll(() => logo.evaluate((element: HTMLImageElement) => element.complete)).toBe(true)
        const image = await logo.evaluate((element: HTMLImageElement) => ({
          natural: [element.naturalWidth, element.naturalHeight],
          ratio: element.clientWidth / element.clientHeight,
          right: element.getBoundingClientRect().right,
        }))
        expect(image.natural).toEqual([512, 102])
        expect(image.ratio).toBeCloseTo(5, 0)
        expect(image.right).toBeLessThan((await toggle.boundingBox())?.x ?? 0)
        expect((await toggle.boundingBox())?.width ?? 0).toBeGreaterThanOrEqual(44)
        await expectNoSidewaysScroll(clientPage, path)
        await clientPage.emulateMedia({ media: 'print' })
        await expect(logo).toBeVisible()
        await clientPage.emulateMedia({ media: 'screen' })
      }
    })

    await test.step('crew link keeps its compact header', async () => {
      await clientPage.goto(`/s/${crew.token}`)
      await expect(toggle).toBeVisible()
      await expect(logo).toHaveCount(0)
    })

    await test.step('removing it brings the plain header back', async () => {
      await page.getByRole('button', { name: '移除標誌' }).click()
      await page.getByRole('button', { name: '確定移除標誌' }).click()
      await expect(page.getByText('標誌已移除')).toBeVisible()
      await clientPage.goto(`/s/${progress.token}`)
      await expect(toggle).toBeVisible()
      await expect(logo).toHaveCount(0)
    })
  } finally {
    await page.request.delete('/api/studio/logo')
    await client.close()
  }
})
