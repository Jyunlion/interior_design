import { expect, test } from './fixtures.ts'
import { logIn, openHome, openPendingSelections } from './designer.ts'
import { apiCall, expectNoSidewaysScroll, failedApiCalls, openClient, openFold, uniqueSuffix } from './journey.ts'

type Created = { id: number }

test('a drafted price difference follows the client taking it back and the designer removing or deleting it', async ({ page, browser }) => {
  const failures = failedApiCalls(page)
  await logIn(page)
  const { id: caseId } = await apiCall<Created>(page, 'POST', '/cases', { name: `E2E 價差草稿 ${uniqueSuffix()}` })
  const add = (location: string, item: string, spec: string, priceDelta: number) =>
    apiCall<Created>(page, 'POST', `/cases/${caseId}/selections`, { location, item, spec, note: '', trade: '', photoIds: [], priceDelta })
  await add('廚房', '檯面', '石英石 雪花白 2 公分', 12000)
  await add('客廳', '地板', '海島型木地板 淺橡木', 3000)
  const { token } = await apiCall<{ token: string }>(page, 'POST', `/cases/${caseId}/selections-link`)
  const { client, clientPage, clientFailures } = await openClient(browser)
  await clientPage.setViewportSize({ width: 360, height: 640 })
  const takeBackCounter = clientPage.getByRole('button', { name: '收回這個回覆：廚房・檯面' })

  await test.step('the result box says until when, and leads to the take back', async () => {
    await clientPage.goto(`/s/${token}`)
    for (const name of ['廚房・檯面', '客廳・地板']) {
      await clientPage.getByRole('group', { name }).getByRole('radio', { name: /就用這個/ }).check()
    }
    await clientPage.getByLabel('您的姓名').fill('陳小姐')
    await clientPage.getByRole('button', { name: '確認這 2 項選材' }).click()
    const sent = clientPage.getByRole('status').filter({ hasText: '已送出' })
    await expect(sent).toContainText(/按錯了？\d+\/\d+ \d\d:\d\d 前可以收回。/)
    await sent.getByRole('button', { name: '看可以收回的項目' }).click()
    await expect(takeBackCounter).toBeInViewport()
    await expectNoSidewaysScroll(clientPage)
  })

  await test.step('an unsent draft does not stop the client, and the designer sees the line leave', async () => {
    await page.goto(`/cases/${caseId}?tab=selections`)
    await openPendingSelections(page)
    await page.getByRole('button', { name: '做成變更單草稿' }).click()
    await expect(page.getByText('來自業主確認的選材：廚房・檯面、客廳・地板')).toBeVisible()
    await clientPage.reload()
    await takeBackCounter.click()
    await clientPage.getByRole('button', { name: '確定收回' }).click()
    await expect(clientPage.getByText('已收回「廚房・檯面」的回覆，設計師會看到。請在下面重新選。')).toBeInViewport()
    await page.reload()
    await expect(page.getByText('業主收回了「廚房・檯面」的確認，草稿已拿掉這一行。')).toBeVisible()
    await expect(page.getByText('來自業主確認的選材：客廳・地板')).toBeVisible()
    await expect(page.getByText('淨額NT$ 3,000')).toBeVisible()
  })

  await test.step('a sent change order explains why the answer stays', async () => {
    const orderId = Number(new URL(page.url()).pathname.split('/').at(-1))
    await apiCall(page, 'POST', `/change-orders/${orderId}/send`)
    await clientPage.reload()
    await openFold(clientPage, '已回覆的選材')
    await expect(clientPage.getByText('這一項的變更單已經傳給您，所以不能在這裡收回。要更改請直接跟設計師說。')).toBeVisible()
    await expect(clientPage.getByRole('button', { name: /收回這個回覆/ })).toHaveCount(0)
    await apiCall(page, 'POST', `/change-orders/${orderId}/withdraw`)
    await page.reload()
    await expect(page.getByText('來自業主確認的選材：客廳・地板')).toBeVisible()
  })

  await test.step('removing the line asks for the difference again', async () => {
    await page.getByRole('button', { name: /地板 選材價差.*客廳/ }).click()
    await page.getByRole('button', { name: '第 1 項其他動作' }).click()
    await page.getByRole('menuitem', { name: '刪除' }).click()
    await page.getByRole('button', { name: '儲存' }).click()
    await expect(page.getByText('已儲存，拿掉的價差已放回選材頁')).toBeVisible()
    await expect(page.getByText(/來自業主確認的選材/)).toHaveCount(0)
    await expect(page.getByRole('button', { name: '送給業主簽認' })).toBeDisabled()
    await expect(page.getByText('還沒有項目，加了才能送給業主')).toBeInViewport()
    await openHome(page)
    await expect(page.getByText('業主選的比報價貴，還沒放進報價').first()).toBeVisible()
  })

  await test.step('the emptied draft is used again, and deleting it puts its difference back too', async () => {
    await page.goto(`/cases/${caseId}?tab=selections`)
    await openPendingSelections(page)
    await page.getByRole('button', { name: '做成變更單草稿' }).click()
    await page.getByRole('button', { name: '刪除這張草稿' }).click()
    const asked = page.getByRole('alertdialog', { name: '刪除變更單 #1' })
    await expect(asked).toContainText('「客廳・地板」的價差會放回選材頁。')
    await asked.getByRole('button', { name: '確定刪除' }).click()
    await expect(page).toHaveURL(new RegExp(`/cases/${caseId}\\?tab=changes`))
    await expect(page.getByText('#1 客廳 地板 選材價差')).toHaveCount(0)
    await page.goto(`/cases/${caseId}?tab=selections`)
    await openPendingSelections(page)
    await expect(page.getByRole('region', { name: '選材價差' })).toContainText('客廳・地板')
  })

  await test.step('a draft nobody wrote in goes away with its only line', async () => {
    await page.getByRole('button', { name: '做成變更單草稿' }).click()
    await expect(page.getByText('來自業主確認的選材：客廳・地板')).toBeVisible()
    await page.goto(`/cases/${caseId}?tab=changes`)
    await expect(page.getByText('#2 客廳 地板 選材價差')).toBeVisible()
    await clientPage.reload()
    await openFold(clientPage, '已回覆的選材')
    await clientPage.getByRole('button', { name: '收回這個回覆：客廳・地板' }).click()
    await clientPage.getByRole('button', { name: '確定收回' }).click()
    await expect(clientPage.getByText(/已收回「客廳・地板」的回覆/)).toBeVisible()
    await page.reload()
    await expect(page.getByText(/^還沒有變更單/)).toBeVisible()
    await expect(page.getByText(/選材價差/)).toHaveCount(0)
  })

  expect([...failures, ...clientFailures]).toEqual([])

  await test.step('text typed in a draft the client emptied meanwhile can be saved as a new draft', async () => {
    await clientPage.getByRole('group', { name: '客廳・地板' }).getByRole('radio', { name: /就用這個/ }).check()
    await clientPage.getByRole('button', { name: '先送出已回覆的 1 項' }).click()
    await expect(clientPage.getByRole('status').filter({ hasText: '已送出' })).toBeVisible()
    await page.goto(`/cases/${caseId}?tab=selections`)
    await openPendingSelections(page)
    await page.getByRole('button', { name: '做成變更單草稿' }).click()
    await page.getByLabel('為什麼要改').fill('地板與踢腳板')
    await page.getByLabel('補充說明').fill('踢腳板一起換成同色')
    await openFold(clientPage, '已回覆的選材')
    await clientPage.getByRole('button', { name: '收回這個回覆：客廳・地板' }).click()
    await clientPage.getByRole('button', { name: '確定收回' }).click()
    await expect(clientPage.getByText(/已收回「客廳・地板」的回覆/)).toBeVisible()
    await page.getByRole('button', { name: '儲存' }).click()
    const kept = page.getByRole('alert').filter({ hasText: '你打的內容都還在這一頁' })
    await expect(kept).toContainText('這張草稿已經被刪除')
    await kept.getByRole('button', { name: '存成新的草稿' }).click()
    await expect(page.getByText('已存成新的草稿')).toBeVisible()
    await page.reload()
    await expect(page.getByLabel('為什麼要改')).toHaveValue('地板與踢腳板')
    await expect(page.getByLabel('補充說明')).toHaveValue('踢腳板一起換成同色')
  })
  await client.close()
})
