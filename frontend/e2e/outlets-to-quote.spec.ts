import { expect, test } from './fixtures.ts'
import { logIn, openAddItems } from './designer.ts'
import { apiCall, chooseMore, failedApiCalls, openClient, uniqueSuffix } from './journey.ts'

type Listed = { outlets: { id: number; space: string; kind: string }[] }

test('outlet totals become quote lines, and a later change to the list is offered as an update', async ({ page, browser }) => {
  const suffix = uniqueSuffix()
  const caseName = `插座報價 ${suffix}`
  const circuitKind = `迴路${suffix.slice(-6)}`
  const failures = failedApiCalls(page)
  await logIn(page)
  const { id: caseId } = await apiCall<{ id: number }>(page, 'POST', '/cases', { name: caseName, clientName: '林小姐' })
  await apiCall(page, 'POST', '/catalog', { trade: '水電', name: circuitKind, unit: '迴', unitPrice: 3500, brandModel: '', unitCost: 0 })
  const outlet = (space: string, kind: string, quantity: number, purpose: string) => ({ space, kind, quantity, heightCm: 30, purpose, note: '' })
  const listed = await apiCall<Listed>(page, 'POST', `/cases/${caseId}/outlets`, {
    outlets: [outlet('客廳', '雙插', 8, '電視櫃'), outlet('主臥', '雙插', 4, '床頭'), outlet('廚房', circuitKind, 3, '電器櫃'), outlet('客廳', '網路', 1, '電視櫃')],
  })
  const sheet = page.getByRole('dialog', { name: '從開關插座表加入' })

  await test.step('the outlet list opens a quote with a preview of the totals', async () => {
    await page.goto(`/cases/${caseId}/outlets`)
    await chooseMore(page, '開關插座表', '開報價並加入數量')
    await expect(sheet.getByText('客廳 8、主臥 4')).toBeVisible()
    await expect(sheet.getByRole('checkbox', { name: new RegExp(`${circuitKind} 3 迴`) })).toBeChecked()
    await expect(sheet.getByLabel(`${circuitKind}單價`)).toHaveValue('3500')
    await expect(sheet.getByText('NT$ 10,500')).toBeVisible()
    await sheet.getByLabel('雙插單價').fill('900')
    await expect(sheet.getByText('NT$ 10,800')).toBeVisible()
    await sheet.getByRole('checkbox', { name: /網路 1 處/ }).uncheck()
    await sheet.getByRole('button', { name: '加入 2 項' }).click()
    await expect(sheet).toHaveCount(0)
    await expect(page).not.toHaveURL(/outlets=1/)
    await expect(page.getByText('12 處 × NT$ 900')).toBeVisible()
    await expect(page.getByText('含：客廳 8 處、主臥 4 處')).toBeVisible()
    await expect(page.getByText('合計 NT$ 21,300')).toBeVisible()
    await expect(page.getByText('開關插座表還有沒加進報價的：網路 1 處')).toBeVisible()
  })

  await test.step('adding again finds nothing to duplicate', async () => {
    const adding = await openAddItems(page)
    await adding.getByRole('button', { name: /^開關插座表/ }).click()
    await expect(sheet.getByText(`已經在報價裡：雙插 12 處、${circuitKind} 3 迴`)).toBeVisible()
    await sheet.getByRole('button', { name: '關閉', exact: true }).click()
    await adding.getByRole('button', { name: '關閉', exact: true }).click()
    await page.getByRole('button', { name: '儲存', exact: true }).click()
    await expect(page.getByText(/^已儲存/)).toBeVisible()
  })

  await test.step('after the list grows the draft shows both quantities and updates', async () => {
    const bedside = listed.outlets.find(({ space }) => space === '主臥')?.id ?? 0
    await apiCall(page, 'PUT', `/outlets/${bedside}`, outlet('主臥', '雙插', 6, '床頭'))
    await page.goto(`/cases/${caseId}/outlets`)
    const difference = page.getByRole('region', { name: '和報價的差異' })
    await expect(difference).toContainText('雙插：原本 12 處，現在 14 處')
    await difference.getByText(/報價.*不一樣/).click()
    await difference.getByRole('link', { name: '到報價更新' }).click()
    const changed = page.getByRole('region', { name: '開關插座表改過了' })
    await expect(changed).toContainText('雙插：原本 12 處，現在 14 處')
    await changed.getByRole('button', { name: '更新報價' }).click()
    await expect(changed).toHaveCount(0)
    await expect(page.getByText('14 處 × NT$ 900')).toBeVisible()
    await expect(page.getByText('合計 NT$ 23,100')).toBeVisible()
    await page.getByRole('button', { name: '儲存', exact: true }).click()
    await expect(page.getByText(/^已儲存/)).toBeVisible()
  })

  await test.step('a sent quote only shows the difference', async () => {
    const sent = await apiCall<{ shareToken: string }>(page, 'POST', `${new URL(page.url()).pathname}/send`)
    await apiCall(page, 'PUT', `/outlets/${listed.outlets.find(({ space }) => space === '主臥')?.id}`, outlet('主臥', '雙插', 7, '床頭'))
    const { client, clientPage } = await openClient(browser)
    await clientPage.goto(`/s/${sent.shareToken}`)
    await expect(clientPage.getByText('含：客廳 8 處、主臥 6 處')).toBeVisible()
    await client.close()
    await page.goto(`/cases/${caseId}/outlets`)
    const difference = page.getByRole('region', { name: '和報價的差異' })
    await expect(difference).toContainText('雙插：原本 14 處，現在 15 處')
    await difference.getByText(/報價.*不一樣/).click()
    await difference.getByRole('link', { name: '看報價' }).click()
    await expect(page.getByText('NT$ 12,600').first()).toBeVisible()
    await expect(page.getByRole('button', { name: '更新報價' })).toHaveCount(0)
  })

  await test.step('site search opens the outlet in its list', async () => {
    await page.goto(`/search?q=${encodeURIComponent(circuitKind)}`)
    await page.getByRole('region', { name: '開關插座表' }).getByRole('link').click()
    await expect(page.getByRole('region', { name: '廚房', exact: true }).getByRole('button', { name: new RegExp(circuitKind), expanded: true })).toBeInViewport()
  })
  expect(failures).toEqual([])
})
