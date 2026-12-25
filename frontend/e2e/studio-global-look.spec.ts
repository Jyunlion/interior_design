import type { Page } from '@playwright/test'
import { expect, test } from './fixtures.ts'
import { logIn } from './designer.ts'
import { apiCall, openClient, seedConfirmedQuote, taipeiDaysFromToday, taipeiToday, uniqueSuffix } from './journey.ts'

const defaultGreen = 'rgb(14, 94, 87)'

function primaryOf(page: Page) {
  return page.evaluate(() => {
    const probe = document.body.appendChild(document.createElement('i'))
    probe.style.setProperty('color', 'var(--primary)')
    const color = getComputedStyle(probe).color
    probe.remove()
    return color
  })
}

test('the studio colour reaches client pages and their print, never crew links or the designer app', async ({ page, browser }) => {
  await logIn(page)
  const before = (await (await page.request.get('/api/studio')).json()) as Record<string, unknown>
  const caseId = await seedConfirmedQuote(page, `E2E 主色案 ${uniqueSuffix()}`, [{ trade: '水電', name: '全室配線', unit: '式', quantity: 1, unitPrice: 80000 }])
  const progress = await apiCall<{ token: string }>(page, 'POST', `/cases/${caseId}/progress-link`)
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
  const { client, clientPage } = await openClient(browser)
  const blocked: string[] = []
  clientPage.on('console', (message) => message.text().includes('Content Security Policy') && blocked.push(message.text()))

  try {
    await page.goto('/studio/brand')
    await page.getByRole('button', { name: '靛藍', exact: true }).click()
    await page.getByRole('button', { name: '儲存', exact: true }).click()
    await expect(page.getByText('已儲存，業主打開的連結與列印的單據會顯示這些資料。')).toBeVisible()
    expect(await primaryOf(page)).toBe(defaultGreen)

    await clientPage.goto(`/s/${progress.token}`)
    await expect(clientPage.getByRole('heading', { level: 1 })).toHaveCSS('color', 'rgb(255, 255, 255)')
    expect(await primaryOf(clientPage)).toBe('rgb(39, 65, 94)')
    await expect(clientPage.locator('meta[name="theme-color"]')).toHaveAttribute('content', '#27415e')
    await clientPage.emulateMedia({ media: 'print' })
    expect(await primaryOf(clientPage)).toBe('rgb(39, 65, 94)')
    await clientPage.emulateMedia({ media: 'screen' })
    expect(blocked).toEqual([])

    await clientPage.goto(`/s/${crew.token}`)
    await expect(clientPage.getByRole('button', { name: '字放大' })).toBeVisible()
    expect(await primaryOf(clientPage)).toBe(defaultGreen)

    await page.getByRole('button', { name: '預設', exact: true }).click()
    await page.getByRole('button', { name: '儲存', exact: true }).click()
    await expect.poll(async () => ((await (await page.request.get('/api/studio')).json()) as { color: string }).color).toBe('')
    await clientPage.goto(`/s/${progress.token}`)
    await expect(clientPage.getByRole('button', { name: '字放大' })).toBeVisible()
    expect(await primaryOf(clientPage)).toBe(defaultGreen)
  } finally {
    await apiCall(page, 'PUT', '/studio', before)
    await client.close()
  }
})
