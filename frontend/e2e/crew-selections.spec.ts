import { expect, test } from './fixtures.ts'
import { backToSelections, logIn, openPendingSelections, openSelection } from './designer.ts'
import { answerSelections, apiCall, failedApiCalls, openClient, taipeiDaysFromToday, uniqueSuffix } from './journey.ts'

test('the tiler sees the confirmed tile once the designer sets the trade, and a waiting tile stays on hold', async ({ page, browser }) => {
  const failures = failedApiCalls(page)
  await logIn(page)
  const created = await apiCall<{ id: number }>(page, 'POST', '/cases', { name: `E2E 選材給師傅 ${uniqueSuffix()}` })
  const casePath = `/cases/${created.id}`
  const tile = await apiCall<{ id: number }>(page, 'POST', `${casePath}/selections`, { location: '客浴', item: '地磚', spec: '冠軍 60x60 霧面灰', note: '錯縫', trade: '', photoIds: [] })
  const selections = await apiCall<{ token: string }>(page, 'POST', `${casePath}/selections-link`)
  await answerSelections(page, selections.token, '陳小姐', [tile.id])
  const crew = await apiCall<{ id: number }>(page, 'POST', `${casePath}/schedule`, { trade: '泥作工程', crewName: '阿土', startsOn: taipeiDaysFromToday(2), endsOn: taipeiDaysFromToday(4) })
  const crewLink = await apiCall<{ token: string }>(page, 'POST', `/schedule/${crew.id}/link`)
  const { client, clientPage, clientFailures } = await openClient(browser)
  const section = clientPage.getByRole('region', { name: '業主選定的材料' })

  await test.step('without a trade the crew sees nothing and the designer gets a hint', async () => {
    await clientPage.goto(`/s/${crewLink.token}`)
    await expect(clientPage.getByRole('region', { name: '進場資訊' })).toBeVisible()
    await expect(section).toHaveCount(0)
    await page.goto(`${casePath}?tab=selections`)
    const pending = await openPendingSelections(page)
    await expect(pending.getByText('泥作工程師傅的連結看不到')).toBeVisible()
    await pending.getByRole('button', { name: /^設為泥作工程：客浴・地磚/ }).click()
    await expect(pending.getByText(/沒設工種/)).toHaveCount(0)
    const tile = await openSelection(page, '客浴・地磚')
    await expect(tile.getByRole('definition').filter({ hasText: '泥作工程' })).toBeVisible()
    await backToSelections(page)
  })

  await test.step('a new selection is prefilled with the trade and waits for the client', async () => {
    await page.getByRole('button', { name: '新增選材' }).click()
    await page.getByRole('button', { name: '沒有照片，直接填' }).click()
    await page.getByLabel('位置').fill('主浴')
    await page.getByLabel('項目').fill('壁磚')
    await expect(page.getByLabel('給哪個工種看（選填）')).toHaveValue('泥作工程')
    await page.getByLabel('品牌、型號或色號').fill('還在挑的白磚')
    await page.getByRole('button', { name: '加入選材' }).click()
    await expect(page.getByText('主浴・壁磚')).toBeVisible()
  })

  await test.step('the crew link shows the confirmed tile and holds the waiting one', async () => {
    await clientPage.reload()
    await expect(clientPage.getByRole('region', { name: '先不要做' })).toContainText('主浴・壁磚：還在等業主確認，先不要施作')
    await section.getByText('業主選定的材料').click()
    await expect(section.getByText('冠軍 60x60 霧面灰')).toBeVisible()
    await expect(section.getByText('錯縫')).toBeVisible()
    await expect(section.getByRole('listitem').filter({ hasText: '主浴・壁磚' })).toContainText('還在等業主確認，先不要施作')
    await expect(clientPage.getByText('還在挑的白磚')).toHaveCount(0)
    await expect(clientPage.getByText('陳小姐')).toHaveCount(0)
  })

  await test.step('the LINE entry text mentions the selections', async () => {
    await page.goto(`${casePath}?tab=schedule`)
    await page.getByRole('button', { name: '傳給師傅' }).click()
    const line = page.getByRole('link', { name: /LINE/ }).first()
    await expect(line).toHaveAttribute('href', new RegExp(encodeURIComponent('業主選定的材料也在連結裡')))
  })

  expect(failures).toEqual([])
  expect(clientFailures).toEqual([])
  await client.close()
})

test('the client sees price differences, dislikes one item, and the designer drafts one change order while the crew sees neither', async ({ page, browser }) => {
  const failures = failedApiCalls(page)
  await logIn(page)
  const { id: caseId } = await apiCall<{ id: number }>(page, 'POST', '/cases', { name: `E2E 選材價差 ${uniqueSuffix()}` })
  const casePath = `/cases/${caseId}`
  const add = (location: string, item: string, spec: string, trade: string, priceDelta: number | null) =>
    apiCall(page, 'POST', `${casePath}/selections`, { location, item, spec, note: '', trade, photoIds: [], priceDelta })
  await add('客廳', '地板', '超耐磨木地板', '木作', 0)
  await add('客浴', '地磚', '霧面黑', '泥作', null)
  const { token } = await apiCall<{ token: string }>(page, 'POST', `${casePath}/selections-link`)
  const crew = await apiCall<{ id: number }>(page, 'POST', `${casePath}/schedule`, { trade: '木作', crewName: '阿木', startsOn: taipeiDaysFromToday(2), endsOn: taipeiDaysFromToday(4) })
  const crewLink = await apiCall<{ token: string }>(page, 'POST', `/schedule/${crew.id}/link`)
  const { client, clientPage, clientFailures } = await openClient(browser)

  await test.step('the designer adds a dearer option', async () => {
    await page.goto(`${casePath}?tab=selections`)
    const floor = await openSelection(page, '客廳・地板')
    await floor.getByRole('button', { name: '加一個選項' }).click()
    await page.getByRole('button', { name: '沒有照片，直接填' }).click()
    await page.getByLabel('品牌、型號或色號').fill('海島型木地板')
    await page.locator('summary').filter({ hasText: /^更多/ }).click()
    await page.getByRole('button', { name: '加價' }).click()
    await page.getByLabel('加多少（NT$）').fill('12000')
    await page.getByRole('button', { name: '加入選項' }).click()
    await expect(floor.getByRole('listitem').filter({ hasText: '選項 B' })).toContainText('加 NT$ 12,000')
  })

  await test.step('the client compares, comments and dislikes the tile', async () => {
    await clientPage.goto(`/s/${token}`)
    await expect(clientPage.getByText('已含在報價')).toBeVisible()
    await clientPage.getByRole('radio', { name: /選項 B/ }).check()
    await expect(clientPage.getByRole('status')).toContainText('合計加 NT$ 12,000')
    await clientPage.getByRole('radio', { name: '不喜歡，請設計師再找', exact: true }).check()
    await clientPage.getByLabel(/想要什麼感覺/).fill('黑色太暗，想要淺色')
    await clientPage.getByLabel('您的姓名').fill('陳小姐')
    await clientPage.getByRole('button', { name: '確認 1 項，另外 1 項請設計師再找' }).click()
    await expect(clientPage.getByRole('list', { name: '設計師再找的選材' })).toContainText('黑色太暗，想要淺色')
  })

  await test.step('one tap makes one draft that links back', async () => {
    await page.goto(`${casePath}?tab=selections`)
    await openPendingSelections(page)
    await expect(page.getByRole('region', { name: '業主都不喜歡的選材' })).toContainText('黑色太暗，想要淺色')
    await page.getByRole('button', { name: '做成變更單草稿' }).click()
    await expect(page.getByLabel('為什麼要改')).toHaveValue('客廳 地板 選材價差')
    await page.getByRole('link', { name: '客廳・地板' }).click()
    await expect(page.getByRole('link', { name: '變更單 #1：草稿還沒傳給業主' })).toBeVisible()
    await backToSelections(page)
    await openPendingSelections(page)
    await expect(page.getByRole('button', { name: '做成變更單草稿' })).toHaveCount(0)
  })

  await test.step('a new tile waits for the client again', async () => {
    await page.getByRole('button', { name: '補新選項：客浴・地磚' }).click()
    await page.getByRole('button', { name: '沒有照片，直接填' }).click()
    await page.getByLabel('品牌、型號或色號').fill('米白洗石子')
    await page.getByRole('button', { name: '加入選項' }).click()
    await expect(page.getByRole('dialog', { name: '客浴・地磚' }).getByText('還沒請業主選')).toBeVisible()
    await clientPage.reload()
    await expect(clientPage.getByText(/您上次說：黑色太暗/)).toBeVisible()
  })

  await test.step('the carpenter sees the floor without price or comment', async () => {
    await clientPage.goto(`/s/${crewLink.token}`)
    await expect(clientPage.getByRole('region', { name: '先不要做' })).toContainText('客廳・地板：款式定了，價錢還沒簽，先等設計師通知')
    await expect(clientPage.getByRole('region', { name: '業主選定的材料' })).toContainText('款式定了，價錢還沒簽，先等設計師通知海島型木地板')
    await expect(clientPage.getByText('12,000')).toHaveCount(0)
    await expect(clientPage.getByText('黑色太暗')).toHaveCount(0)
  })

  await test.step('the client wants a cheaper floor: the old one stays and the carpenter pauses until they confirm', async () => {
    await page.goto(`${casePath}?tab=selections`)
    const floor = await openSelection(page, '客廳・地板')
    await floor.getByRole('button', { name: '業主想換', exact: true }).click()
    await expect(floor.getByText('客廳・地板・木作')).toBeVisible()
    await expect(floor.getByRole('region', { name: '換款前先處理' })).toContainText('木作（阿木）看過原本這一款')
    await page.getByRole('button', { name: '沒有照片，直接填' }).click()
    await floor.getByLabel(/改成哪一款/).fill('國產超耐磨')
    await floor.getByRole('button', { name: '減價' }).click()
    await floor.getByLabel('總共減多少').fill('4000')
    await floor.getByRole('button', { name: '加入選項' }).click()
    await expect(floor.getByRole('region', { name: '想換成' })).toContainText('比原本減 NT$ 4,000')
    await clientPage.reload()
    await expect(clientPage.getByRole('region', { name: '先不要做' })).toContainText('客廳・地板：業主想換這一項，先暫停，等設計師通知')
    await expect(clientPage.getByText('國產超耐磨')).toHaveCount(0)
  })

  await test.step('the client sees from what to what, and only the reduction goes into the next draft', async () => {
    await clientPage.goto(`/s/${token}`)
    const item = clientPage.getByRole('group', { name: /客廳・地板/ })
    await expect(item).toContainText('原本：海島型木地板')
    await expect(item).toContainText('改成：國產超耐磨')
    await clientPage.getByRole('radio', { name: /換成這款/ }).check()
    await clientPage.getByLabel('您的姓名').fill('陳小姐')
    await clientPage.getByRole('button', { name: '先送出已回覆的 1 項' }).click()
    await expect(clientPage.getByRole('status').filter({ hasText: '已送出' })).toContainText('國產超耐磨')
    await page.goto(`${casePath}?tab=selections`)
    await openPendingSelections(page)
    await page.getByRole('button', { name: '做成變更單草稿' }).click()
    await expect(page.getByLabel('補充說明')).toHaveValue(/客廳 地板：原本 海島型木地板，改成 國產超耐磨/)
    await expect(page.getByText('-NT$ 4,000').first()).toBeVisible()
  })

  expect(failures).toEqual([])
  expect(clientFailures).toEqual([])
  await client.close()
})
