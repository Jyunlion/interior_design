import { expect, test } from './fixtures.ts'
import { logIn } from './designer.ts'
import { apiCall, failedApiCalls, openClient, seedSentQuote, taipeiDaysFromToday, uniqueSuffix } from './journey.ts'

const kept = ['向管委會申請裝修並繳保證金', '清空施工區域物品', '貴重物品收好', '告知水電總開關位置']
const unchecked = '交付鑰匙或門禁卡'

test('designer applies the 開工前準備 template to the client with due dates counted back from the start, the progress link lists them, and applying again skips them', async ({ page, browser }) => {
  const caseName = `E2E 範本待辦 ${uniqueSuffix()}`
  const designerFailures = failedApiCalls(page)
  await logIn(page)
  const startOn = taipeiDaysFromToday(14)
  const [year, month, day] = taipeiDaysFromToday(7).split('-').map(Number)
  const { caseId, shareToken } = await seedSentQuote(page, caseName, [{ trade: '油漆', name: '全室粉刷', unit: '式', quantity: 1, unitPrice: 60000 }], { startOn })
  await apiCall(page, 'POST', `/share/${encodeURIComponent(shareToken)}/confirm`, { name: '林美華' })
  const progress = await apiCall<{ token: string }>(page, 'POST', `/cases/${caseId}/progress-link`)
  const todos = page.getByRole('region', { name: '待辦', exact: true })
  const sheet = page.getByRole('dialog', { name: '套用範本' })

  await test.step('apply the template with one item unchecked, assigned to the client', async () => {
    await page.goto(`/cases/${caseId}`)
    await todos.getByRole('button', { name: '套用範本', exact: true }).click()
    await sheet.getByRole('button', { name: /^開工前準備（5 項）$/ }).click()
    await expect(sheet.getByText(`到期 ${year}/${month}/${day}（開工前 7 天）`)).toBeVisible()
    await sheet.getByRole('checkbox', { name: unchecked }).uncheck()
    await sheet.getByRole('group', { name: '交辦給' }).getByRole('button', { name: '業主', exact: true }).click()
    await sheet.getByRole('button', { name: '加入 4 項', exact: true }).click()
    await expect(todos.getByRole('status')).toHaveText('已加入 4 項')
    for (const title of kept) {
      await expect(todos.getByText(title, { exact: true })).toBeVisible()
    }
    await expect(todos.getByText(unchecked, { exact: true })).toHaveCount(0)
    await expect(todos.getByText('給業主・進度連結「待您處理」')).toHaveCount(4)
    const saved = (await (await page.request.get(`/api/cases/${caseId}/todos`)).json()) as { title: string; dueOn: string }[]
    expect(saved.find((todo) => todo.title === kept[0])?.dueOn).toBe(taipeiDaysFromToday(7))
    expect(saved.find((todo) => todo.title === kept[1])?.dueOn).toBe(taipeiDaysFromToday(13))
  })

  const { client, clientPage, clientFailures } = await openClient(browser)

  await test.step('client sees the four items under 待您處理', async () => {
    await clientPage.goto(`/s/${progress.token}`)
    const section = clientPage.getByRole('region', { name: /^待您處理/ })
    await expect(section.getByRole('heading', { name: /共 4 件$/ })).toBeVisible()
    await section.getByRole('button', { name: /^還有 2 件，2 件有期限/ }).click()
    for (const title of kept) {
      await expect(section.getByText(title, { exact: true })).toBeVisible()
    }
    await expect(section.getByText(unchecked, { exact: true })).toHaveCount(0)
  })

  await test.step('applying the same template again skips the existing items', async () => {
    await todos.getByRole('button', { name: '套用範本', exact: true }).click()
    await sheet.getByRole('button', { name: /^開工前準備（5 項）$/ }).click()
    await expect(sheet.getByText('（已在待辦，會略過）')).toHaveCount(4)
    await sheet.getByRole('checkbox', { name: unchecked }).uncheck()
    for (const title of kept) {
      await sheet.getByRole('checkbox', { name: new RegExp(`^${title}`) }).check()
    }
    await sheet.getByRole('button', { name: '加入 4 項', exact: true }).click()
    await expect(todos.getByRole('status')).toHaveText('沒有新增待辦，4 項已有相同的未完成待辦，已略過')
    await expect(todos.getByText('給業主・進度連結「待您處理」')).toHaveCount(4)
  })

  await client.close()
  expect(designerFailures).toEqual([])
  expect(clientFailures).toEqual([])
})
