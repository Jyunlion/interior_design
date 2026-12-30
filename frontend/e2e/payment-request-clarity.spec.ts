import { expect, test } from './fixtures.ts'
import { logIn, openInstallment, skipStudioGateIfShown } from './designer.ts'
import { apiCall, failedApiCalls, openClient, openFold, seedConfirmedQuote, taipeiDaysFromToday, uniqueSuffix } from './journey.ts'

type Milestone = { id: number; shareToken: string }

test('early request asks first, a changed due date and the other requested payment reach the client', async ({ page, browser }) => {
  const failures = failedApiCalls(page)
  await logIn(page)
  const caseId = await seedConfirmedQuote(page, `E2E 陳宅請款 ${uniqueSuffix()}`, [{ trade: '油漆', name: '全室油漆', unit: '式', quantity: 1, unitPrice: 1461001 }])
  const { milestones } = await apiCall<{ milestones: Milestone[] }>(page, 'PUT', `/cases/${caseId}/payments`, {
    milestones: [
      { name: '拆除完成', amount: 509333 },
      { name: '油漆完成', amount: 475833 },
      { name: '完工', amount: 475835 },
    ],
  })
  await apiCall(page, 'POST', `/cases/${caseId}/schedule`, { trade: '油漆', crewName: '', crewPhone: '', startsOn: taipeiDaysFromToday(30), endsOn: taipeiDaysFromToday(38), note: '' })
  await apiCall(page, 'PUT', `/payments/${milestones[1].id}/trigger`, { kind: 'trade_done', trade: '油漆' })
  const first = await apiCall<Milestone>(page, 'POST', `/payments/${milestones[0].id}/request`)

  const painting = page.getByRole('listitem').filter({ hasText: '油漆完成' })
  await test.step('designer is asked before requesting too early', async () => {
    await page.goto(`/cases/${caseId}?tab=payments`)
    await expect(page.getByRole('button', { name: /^請款：/ })).toHaveCount(0)
    await openInstallment(page, '工程款（油漆完成）')
    await page.getByRole('button', { name: '請款這期：工程款（油漆完成）' }).click()
    await expect(page.getByRole('alert')).toContainText('還沒到請款時機：油漆完工，排程到')
    await expect(page.getByRole('alert')).toContainText('前面的「工程款（拆除完成）」還有 NT$ 509,333 沒收到')
    await page.getByRole('button', { name: '先不請款' }).click()
    await page.getByRole('button', { name: '請款這期：工程款（油漆完成）' }).click()
    await page.getByRole('button', { name: /^仍要請款/ }).click()
    await skipStudioGateIfShown(page, painting.filter({ hasText: /(還沒|已)傳給業主/ }))
  })

  await test.step('designer moves the due date after requesting', async () => {
    await page.getByRole('button', { name: '改期限：工程款（油漆完成）' }).click()
    await page.getByRole('group', { name: '工程款（油漆完成）付款期限' }).getByRole('button', { name: '14 天後' }).click()
    await page.getByRole('button', { name: '改成這天' }).click()
    await expect(painting.getByText(/^原訂 .+業主的連結會寫出新舊期限/)).toBeVisible()
  })

  const { client, clientPage, clientFailures } = await openClient(browser)
  await test.step('client sees the total due and the changed date', async () => {
    await clientPage.goto(`/s/${first.shareToken}`)
    await expect(clientPage.locator('.share-page__amount')).toHaveText('NT$ 985,166')
    await expect(clientPage.locator('.tape-legend > div')).toHaveText([/這次要付.*985,166/, /還沒請款.*475,835/])
    await expect(clientPage.getByRole('list', { name: '這次要付的每一筆' }).getByRole('listitem')).toHaveText([/拆除完成.*509,333/, /油漆完成.*475,833/])
    const href = await painting.getByRole('link', { name: '預覽業主畫面' }).getAttribute('href')
    await clientPage.goto(new URL(href ?? '', page.url()).pathname)
    await expect(clientPage.getByText(/^設計師已把付款期限從 .+改成 .+。$/)).toBeVisible()
    const progress = await apiCall<{ token: string }>(page, 'POST', `/cases/${caseId}/progress-link`)
    await clientPage.goto(`/s/${progress.token}`)
    await openFold(clientPage, '款項')
    await expect(clientPage.getByRole('region', { name: '這次要付' })).toContainText('NT$ 985,166')
    await expect(clientPage.getByRole('region', { name: '這次要付' })).toContainText('原訂')
  })
  await client.close()
  expect(failures).toEqual([])
  expect(clientFailures).toEqual([])
})
