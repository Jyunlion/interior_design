import type { Page } from '@playwright/test'
import { accessibilityChecker } from './accessibility.ts'
import { logIn } from './designer.ts'
import { expect, test } from './fixtures.ts'
import { apiCall, failedApiCalls, openClient, openFold, seedConfirmedQuote, seedSentQuote, taipeiDaysFromToday, uniqueSuffix, worksEveryDay } from './journey.ts'

const items = [{ trade: '木作', name: '系統櫃', unit: '式', quantity: 1, unitPrice: 300000 }]

function addVisit(page: Page, caseId: number, title: string, days: number) {
  return apiCall<{ id: number }>(page, 'POST', `/cases/${caseId}/appointments`, { startsOn: taipeiDaysFromToday(days), startsAt: '14:00', title, place: '', note: '', agreed: false })
}

test('a busy client sees what is urgent above the photos and the rest behind one row', { tag: '@iphone' }, async ({ page, browser }) => {
  const caseName = `E2E 業主頁順序 ${uniqueSuffix()}`
  const designerFailures = failedApiCalls(page)
  await logIn(page)
  const caseId = await seedConfirmedQuote(page, caseName, items)
  const task = (title: string, dueOn: string) => apiCall(page, 'POST', `/cases/${caseId}/todos`, { title, dueOn, forClient: true })
  await task('找大樓管委會蓋章', '')
  await task('選門把', taipeiDaysFromToday(20))
  await task('給鑰匙', taipeiDaysFromToday(5))
  await task('確認冷氣位置', '')
  await addVisit(page, caseId, '丈量', 1)
  await addVisit(page, caseId, '看磁磚', 3)
  const later = await addVisit(page, caseId, '看木皮', 12)
  for (const [day, summary] of [[-2, '拆除完成'], [-1, '水電放樣'], [0, '今天配管']] as const) {
    await apiCall(page, 'POST', `/cases/${caseId}/site-logs`, { logDate: taipeiDaysFromToday(day), summary, concealedWork: false, photoIds: [] })
  }
  await apiCall(page, 'POST', `/cases/${caseId}/client-items`, { name: '嵌燈', quantity: 6, specNote: '', neededBy: '', trade: '' })
  const { token } = await apiCall<{ token: string }>(page, 'POST', `/cases/${caseId}/progress-link`)
  const { client, clientPage, clientFailures } = await openClient(browser)
  await clientPage.setViewportSize({ width: 360, height: 640 })
  const urgent = clientPage.getByRole('region', { name: /請先看|收到了/ })
  const todos = clientPage.getByRole('region', { name: '待您處理' })
  const shown = todos.locator('.client-todos__list > li:visible')

  await test.step('tomorrow is on the first screen, then the photos, then one row with the nearest day', async () => {
    await clientPage.goto(`/s/${token}`)
    await expect(clientPage.getByRole('heading', { level: 2 }).first()).toHaveText('請先看這件')
    await expect(urgent.getByRole('listitem')).toHaveCount(1)
    await expect(urgent.getByRole('listitem')).toContainText('丈量')
    await expect(urgent.getByRole('button', { name: '可以到' })).toBeInViewport()
    await expect(clientPage.getByRole('heading', { level: 2 }).nth(1)).toHaveText('施工日誌')
    await expect(shown).toHaveCount(0)
    await todos.getByText(/^最近 /).click()
    await expect(todos.getByRole('heading', { name: '有 7 件想請您處理' })).toBeVisible()
    await expect(shown).toHaveCount(7)
    await expect(shown.nth(0)).toContainText('看磁磚')
    await expect(shown.nth(1)).toContainText('給鑰匙')
    await expect(shown.nth(2)).toContainText('找大樓管委會蓋章')
    await expect(shown.filter({ hasText: '您自己要買的' })).toContainText('嵌燈 ×6')
    await expect(shown.last()).toContainText('選門把')
  })

  await test.step('the name is asked with the first answer only and each answer is confirmed', async () => {
    await expect(clientPage.getByLabel('您的姓名')).toHaveCount(0)
    await urgent.getByRole('button', { name: '可以到' }).click()
    await expect(clientPage.getByLabel('您的姓名')).toBeFocused()
    await clientPage.getByLabel('您的姓名').fill('林美華')
    await urgent.getByRole('button', { name: '送出，可以到' }).click()
    await expect(urgent.getByRole('status')).toContainText('丈量，您可以到')
    await expect(clientPage.getByLabel('您的姓名')).toHaveCount(0)
    await shown.nth(0).getByRole('button', { name: '可以到' }).click()
    await expect(shown.nth(0).getByRole('status')).toContainText('看磁磚，您可以到')
    await shown.filter({ hasText: '給鑰匙' }).getByRole('button', { name: '我完成了' }).click()
    await todos.getByRole('button', { name: '送出，我完成了' }).click()
    await expect(todos.getByRole('heading', { name: '有 5 件想請您處理' })).toBeVisible()
    await todos.getByText('已完成 1 件').click()
    await expect(todos.getByText('給鑰匙', { exact: true })).toBeVisible()
  })

  await test.step('answered visits, older logs and the rest open with one tap', async () => {
    await openFold(clientPage, '需要您到場')
    await expect(clientPage.getByRole('region', { name: '需要您到場' }).getByText('已回覆可以到')).toHaveCount(2)
    await expect(clientPage.getByText('今天配管')).toBeVisible()
    await expect(clientPage.getByText('拆除完成')).toBeHidden()
    await clientPage.getByText('更早的日誌 2 篇').click()
    await expect(clientPage.getByText('拆除完成')).toBeVisible()
    await accessibilityChecker(clientPage).check('業主進度頁')
  })

  await test.step('the address in a message opens the row at that item', async () => {
    await clientPage.goto('about:blank')
    await clientPage.goto(`/s/${token}#client-todo-appointment-${later.id}`)
    await expect(shown.filter({ hasText: '看木皮' }).getByRole('button', { name: '可以到' })).toBeInViewport()
  })

  await test.step('a section address opens its fold, and closing a document returns to the open list', async () => {
    await expect(clientPage.getByRole('button', { name: '我買好了' })).toBeHidden()
    await clientPage.goto('about:blank')
    await clientPage.goto(`/s/${token}#client-items`)
    await expect(clientPage.getByRole('button', { name: '我買好了' })).toBeInViewport()
    await clientPage.evaluate(() => { window.location.hash = 'client-documents' })
    await clientPage.getByRole('button', { name: /報價單（第 1 版）/ }).click()
    await clientPage.getByRole('button', { name: '‹ 回到施工進度' }).click()
    await expect(clientPage.getByRole('button', { name: /報價單（第 1 版）/ })).toBeInViewport()
  })

  await test.step('printing shows what was folded', async () => {
    await clientPage.goto('about:blank')
    await clientPage.goto(`/s/${token}`)
    await expect(clientPage.getByText('更早的日誌 2 篇')).toBeVisible()
    await expect(clientPage.getByText('拆除完成')).toBeHidden()
    await clientPage.evaluate(() => window.dispatchEvent(new Event('beforeprint')))
    await clientPage.emulateMedia({ media: 'print' })
    await expect(clientPage.getByText('拆除完成')).toBeVisible()
    await expect(clientPage.getByRole('button', { name: /報價單（第 1 版）/ })).toBeVisible()
  })

  await client.close()
  expect(designerFailures).toEqual([])
  expect(clientFailures).toEqual([])
})

test('the completion percentage waits for the signature and the designer, on both pages', async ({ page, browser }) => {
  const caseName = `E2E 完成比例 ${uniqueSuffix()}`
  await logIn(page)
  const { caseId, shareToken } = await seedSentQuote(page, caseName, ['拆除', '水電'].map((trade) => ({ ...items[0], trade, name: `${trade}工程` })))
  const crew = (trade: string, from: number, to: number) =>
    apiCall<{ id: number }>(page, 'POST', `/cases/${caseId}/schedule`, { trade, crewName: '阿明', crewPhone: '', startsOn: taipeiDaysFromToday(from), endsOn: taipeiDaysFromToday(to), note: '', sundayWork: true })
  const demolition = await crew('拆除', -3, -1)
  await crew('水電', 0, 0)
  const crewLink = await apiCall<{ token: string }>(page, 'POST', `/schedule/${demolition.id}/link`)
  await apiCall(page, 'POST', `/share/${crewLink.token}/done`, { name: '阿明', note: '' })
  const { token } = await apiCall<{ token: string }>(page, 'POST', `/cases/${caseId}/progress-link`)
  const { client, clientPage } = await openClient(browser)
  const stage = clientPage.getByRole('region', { name: '工程階段' })

  await clientPage.goto(`/s/${token}`)
  await expect(clientPage.getByRole('region', { name: '請先看這件' }).getByRole('link', { name: /確認報價/ })).toBeVisible()
  await expect(stage).toContainText('拆除已回報完工，設計師確認後才算完成')
  await expect(stage).not.toContainText('%')

  await apiCall(page, 'POST', `/share/${shareToken}/confirm`, { name: '林美華' })
  await clientPage.reload()
  await expect(stage).not.toContainText('%')

  await apiCall(page, 'PUT', `/schedule/${demolition.id}/done-confirmed`, { confirmed: true })
  await clientPage.reload()
  await expect(stage).toContainText('約完成 75%')
  await expect(stage).not.toContainText('設計師確認後')
  await page.goto(`/cases/${caseId}`)
  await expect(page.getByRole('group', { name: '工程階段' })).toContainText('約 75%')
  await client.close()
})

test('the client reads when to move in once the designer shows it, and what moved later', async ({ page, browser }) => {
  const caseName = `E2E 搬進來 ${uniqueSuffix()}`
  const designerFailures = failedApiCalls(page)
  await logIn(page)
  const caseId = await seedConfirmedQuote(page, caseName, items, '', worksEveryDay)
  const visit = (trade: string, from: number, to: number) => ({ trade, crewName: '阿明', crewPhone: '', startsOn: taipeiDaysFromToday(from), endsOn: taipeiDaysFromToday(to), note: '', sundayWork: true })
  const add = (trade: string, from: number, to: number) => apiCall<{ id: number }>(page, 'POST', `/cases/${caseId}/schedule`, visit(trade, from, to))
  await add('木作', 1, 5)
  const paint = await add('油漆', 6, 10)
  await add('清潔', 30, 30)
  const { client, clientPage, clientFailures } = await openClient(browser)
  await clientPage.setViewportSize({ width: 360, height: 640 })
  const { token } = await apiCall<{ token: string }>(page, 'POST', `/cases/${caseId}/progress-link`)

  await test.step('nothing shows before the designer looked at it', async () => {
    await clientPage.goto(`/s/${token}`)
    await expect(clientPage.getByRole('heading', { name: '接下來 7 天' })).toBeVisible()
    await expect(clientPage.getByRole('heading', { name: '哪天可以搬進來' })).toHaveCount(0)
    await page.goto(`/cases/${caseId}?tab=schedule`)
    await page.getByRole('heading', { name: '業主哪天可以搬進來' }).click()
    await page.getByRole('button', { name: '給業主看', exact: true }).click()
    await expect(page.getByRole('button', { name: '不給業主看' })).toBeVisible()
    await accessibilityChecker(page).check('案件排程的搬進來日期')
  })

  const internet = clientPage.getByRole('region', { name: '哪天可以搬進來' }).getByRole('listitem').filter({ hasText: '網路裝機' })
  await test.step('the section address opens it with the reason and what to book first', async () => {
    await clientPage.goto('about:blank')
    await clientPage.goto(`/s/${token}#move-in-title`)
    await expect(internet).toContainText('之後')
    await expect(internet).toContainText('現在就可以先約')
    await expect(internet).toContainText('油漆排到')
    await accessibilityChecker(clientPage).check('業主進度頁的搬進來日期')
  })

  const arrange = clientPage.getByRole('region', { name: '搬進來之前要辦的事' })
  await test.step('one of the family ticks what is arranged, the others and the designer see it', async () => {
    await arrange.getByRole('heading').click()
    await expect(arrange.getByRole('listitem').filter({ hasText: '申請開通瓦斯' })).toContainText('建議')
    await arrange.getByRole('checkbox', { name: /申請開通瓦斯/ }).click()
    await expect(arrange.getByRole('listitem').filter({ hasText: '申請開通瓦斯' })).toContainText('辦好')
    await accessibilityChecker(clientPage).check('業主搬家前要辦的事')
    await clientPage.reload()
    await expect(arrange.getByRole('checkbox', { name: /申請開通瓦斯/, includeHidden: true })).toBeChecked()
    await page.goto('about:blank')
    await page.goto(`/cases/${caseId}?tab=schedule#move-in`)
    await expect(page.getByText(/^✓ 業主 .+ 打勾$/)).toBeVisible()
    await clientPage.goto('about:blank')
    await clientPage.goto(`/s/${token}#move-in-title`)
  })

  await test.step('a later paint job says so on the client page', async () => {
    await apiCall(page, 'PUT', `/schedule/${paint.id}`, visit('油漆', 6, 14))
    await clientPage.reload()
    await expect(internet).toContainText('晚了一點，原本說')
  })

  await client.close()
  expect(designerFailures).toEqual([])
  expect(clientFailures).toEqual([])
})
