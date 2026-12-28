import { expect, test } from './fixtures.ts'
import { accessibilityChecker } from './accessibility.ts'
import { logIn } from './designer.ts'
import { answerSelections, apiCall, chooseMore, failedApiCalls, openClient, taipeiDaysFromToday, uniqueSuffix } from './journey.ts'

const living = { name: '客廳', lengthCm: 500, widthCm: 400, heightCm: 280, note: '', openings: [{ kind: 'door', widthCm: 90, heightCm: 210, count: 1 }] }
const bedroom = { name: '主臥', lengthCm: 400, widthCm: 300, heightCm: 280, note: '', openings: [] }

test('the finish schedule goes from measurements and selections to the quote, and to the crew once confirmed', async ({ page, browser }) => {
  test.slow()
  const suffix = uniqueSuffix()
  const paint = `得利 ${suffix}`
  const failures = failedApiCalls(page)
  await logIn(page)
  const { id: caseId } = await apiCall<{ id: number }>(page, 'POST', '/cases', { name: `面材 ${suffix}`, clientName: '林小姐' })
  await apiCall(page, 'PUT', `/cases/${caseId}/measurements`, { items: [living, bedroom] })
  const wood = await apiCall<{ id: number }>(page, 'POST', `/cases/${caseId}/selections`, { location: '全室', item: '木地板', spec: '橡木 5 寸', note: '', trade: '木作', photoIds: [], priceDelta: 0 })
  await apiCall(page, 'POST', `/cases/${caseId}/selections`, { location: '客廳', item: '電視牆', spec: '灰色石紋', note: '', trade: '木作', photoIds: [], priceDelta: 0 })
  const { token: selectionsToken } = await apiCall<{ token: string }>(page, 'POST', `/cases/${caseId}/selections-link`)
  const { token: progressToken } = await apiCall<{ token: string }>(page, 'POST', `/cases/${caseId}/progress-link`)
  const carpenter = await apiCall<{ id: number }>(page, 'POST', `/cases/${caseId}/schedule`, { trade: '木作', crewName: '阿木', startsOn: taipeiDaysFromToday(3), endsOn: taipeiDaysFromToday(6) })
  const { token: crewToken } = await apiCall<{ token: string }>(page, 'POST', `/schedule/${carpenter.id}/link`)
  const room = (name: string) => page.locator('details').filter({ has: page.getByRole('heading', { name, exact: true }) })
  const surface = (space: string, name: string) => room(space).getByRole('button', { name: new RegExp(`^${name}`) })

  await test.step('floors come from the selections, the wall gets a colour and a feature wall', async () => {
    await page.goto(`/cases/${caseId}?tab=design`)
    await page.getByRole('link', { name: '面材表 2 間還沒選' }).click()
    await expect(page.getByText('2 個空間・沒選 8')).toBeVisible()
    await page.getByRole('button', { name: '從選材對上（2 項）' }).click()
    await page.getByRole('button', { name: '加入 2 項' }).click()
    await expect(page.getByText('2 個空間・沒選 6・業主還沒確認 2')).toBeVisible()
    await room('客廳').getByRole('heading').click()
    await expect(surface('客廳', '地板')).toContainText('6.0 坪（20.0 m²）')
    await surface('客廳', '地板').click()
    const floor = page.getByRole('form', { name: '客廳地板' })
    await floor.getByRole('button', { name: '10%' }).click()
    await floor.getByRole('button', { name: '主臥' }).click()
    await expect(floor.getByText('會換掉原本的：主臥（全室 木地板）')).toBeVisible()
    await floor.getByRole('button', { name: '儲存' }).click()
    await expect(surface('客廳', '地板')).toContainText('加損耗 10% 是 6.7 坪')
    await surface('客廳', '牆面').click()
    const wall = page.getByRole('form', { name: '客廳牆面' })
    await wall.getByRole('button', { name: '自己寫' }).click()
    await wall.getByLabel('材料或色號（師傅連結看不到）').fill(paint)
    await wall.getByRole('button', { name: /分出一塊/ }).click()
    await wall.getByLabel('哪一塊').fill('主牆')
    const part = wall.getByRole('group', { name: '主牆', exact: true })
    await part.getByLabel('寬 cm').fill('300')
    await part.getByLabel('高 cm').fill('280')
    await part.getByRole('button', { name: /電視牆/ }).click()
    await expect(wall.getByText('扣掉分出去的 2.5 坪，剩 12.1 坪')).toBeVisible()
    await wall.getByRole('button', { name: '儲存' }).click()
    await expect(surface('客廳', '牆面')).toContainText('主牆')
    await accessibilityChecker(page).check('面材表')
  })

  await test.step('the crew and the client learn where a material goes only after the client confirms it', async () => {
    const { client, clientPage, clientFailures } = await openClient(browser)
    await clientPage.goto(`/s/${crewToken}`)
    await expect(clientPage.getByRole('region', { name: '先不要做' })).toContainText('全室・木地板')
    await expect(clientPage.getByText('用在：')).toHaveCount(0)
    await answerSelections(page, selectionsToken, '林小姐', [wood.id])
    await clientPage.reload()
    await clientPage.getByRole('region', { name: '業主選定的材料' }).getByText('業主選定的材料').click()
    await expect(clientPage.getByText('用在：客廳 地板、主臥 地板')).toBeVisible()
    await expect(clientPage.getByText(paint)).toHaveCount(0)
    await clientPage.goto(`/s/${progressToken}/final`)
    await expect(clientPage.getByText('用在：客廳 地板、主臥 地板')).toBeVisible()
    await expect(clientPage.getByText(paint)).toHaveCount(0)
    expect(clientFailures).toEqual([])
    await client.close()
  })

  await test.step('areas with waste go into a quote, and a later change is offered as an update', async () => {
    await page.reload()
    await chooseMore(page, '面材表', '開報價並加入數量')
    const sheet = page.getByRole('dialog', { name: '從面材表加入' })
    await expect(sheet.getByLabel('全室 木地板（地板）數量')).toHaveValue('10.6')
    for (const name of ['全室 木地板（地板）', '客廳 電視牆（牆面）', `${paint}（牆面）`]) {
      const noCatalog = sheet.getByRole('listitem').filter({ hasText: name }).getByRole('button', { name: '不用項目庫' })
      if (await noCatalog.isVisible()) {
        await noCatalog.click()
      }
      await sheet.getByLabel(`${name}單價`).fill('4500')
    }
    await sheet.getByRole('button', { name: '加入 3 項' }).click()
    await expect(page.getByText('10.6 坪 × NT$ 4,500')).toBeVisible()
    await page.getByRole('button', { name: '儲存', exact: true }).click()
    await expect(page.getByText(/^已儲存/)).toBeVisible()
    await page.goto(`/cases/${caseId}/surfaces`)
    await room('主臥').getByRole('heading').click()
    await surface('主臥', '地板').click()
    const floor = page.getByRole('form', { name: '主臥地板' })
    await floor.getByRole('button', { name: '不做' }).click()
    await floor.getByRole('button', { name: '儲存' }).click()
    const difference = page.getByRole('region', { name: '和報價的差異' })
    await expect(difference).toContainText('全室 木地板（地板）')
    await difference.getByRole('link', { name: '到報價更新' }).click()
    await page.getByRole('button', { name: /更新/ }).first().click()
    await expect(page.getByText('6.7 坪 × NT$ 4,500')).toBeVisible()
  })

  await test.step('a colour is found by search and opens its room', async () => {
    await page.goto(`/search?q=${encodeURIComponent(paint)}`)
    await page.getByRole('region', { name: '面材表' }).getByRole('link', { name: new RegExp(paint) }).click()
    await expect(surface('客廳', '牆面')).toBeVisible()
  })

  await test.step('a call about one room is answered from the home page without opening anything', async () => {
    await page.goto('/')
    await page.getByRole('link', { name: '搜尋', exact: true }).click()
    await expect(page.getByLabel('搜尋所有紀錄')).toBeFocused()
    await page.keyboard.type(`主臥 ${suffix}`)
    await expect(page.getByRole('region', { name: '答案' }).getByRole('link', { name: new RegExp(`面材 ${suffix}・主臥`) })).toContainText('定了')
    await page.keyboard.press('Enter')
    await expect(page.getByRole('heading', { level: 1, name: '主臥' })).toBeVisible()
    await expect(page.getByRole('link', { name: '傳 LINE：主臥目前的狀況' })).toHaveAttribute('href', /line\.me/)
  })

  expect(failures).toEqual([])
})
