import type { Locator, Page } from '@playwright/test'
import { expect, test } from './fixtures.ts'
import { logIn, todayCrew } from './designer.ts'
import { accessibilityChecker } from './accessibility.ts'
import { apiCall, failedApiCalls, markSent, seedConfirmedQuote, taipeiDaysFromToday, uniqueSuffix } from './journey.ts'

const photo = {
  name: 'living-room.png',
  mimeType: 'image/png',
  buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64'),
}

const scrolled = (page: Page) => page.evaluate(() => Math.round(window.scrollY))

async function atRest(page: Page) {
  await page.waitForLoadState('networkidle')
  let last = -1
  await expect
    .poll(async () => {
      const now = await scrolled(page)
      const still = now === last
      last = now
      return still
    }, { intervals: [250] })
    .toBe(true)
}

async function topInView(locator: Locator): Promise<number> {
  return locator.evaluate((element) => Math.round(element.getBoundingClientRect().top))
}

async function addCrew(page: Page, caseId: number, trade: string, crewName: string, from: number, to: number): Promise<number> {
  const { id } = await apiCall<{ id: number }>(page, 'POST', `/cases/${caseId}/schedule`, { trade, crewName, crewPhone: '', startsOn: taipeiDaysFromToday(from), endsOn: taipeiDaysFromToday(to), note: '', sundayWork: true })
  return id
}

async function addFinishedCrew(page: Page, caseId: number, trade: string, crewName: string, from: number, to: number): Promise<number> {
  const id = await addCrew(page, caseId, trade, crewName, from, to)
  const { token } = await apiCall<{ token: string }>(page, 'POST', `/schedule/${id}/link`)
  await apiCall(page, 'POST', `/share/${token}/done`, { name: crewName, note: '' })
  await apiCall(page, 'PUT', `/schedule/${id}/done-confirmed`, { confirmed: true })
  return id
}

test('a case card opens the top of the case, and what waits for the client folds to the three most urgent', async ({ page }) => {
  const caseName = `E2E 落點 ${uniqueSuffix()}`
  const failures = failedApiCalls(page)
  await logIn(page)
  const caseId = await seedConfirmedQuote(page, caseName, [{ trade: '水電', name: '配管', unit: '式', quantity: 1, unitPrice: 200000 }], '台北市大安區和平東路一段 1 號')
  for (const title of ['加插座', '改門片', '加燈孔', '換水槽', '加層板', '改踢腳板']) {
    const order = await apiCall<{ id: number }>(page, 'POST', `/cases/${caseId}/change-orders`, {
      title, reason: '', items: [{ trade: '水電', name: title, unit: '處', quantityMilli: 1000, unitPrice: 3000, brandModel: '', note: '' }], photoIds: [], extraDays: 0, replyDays: 3,
    })
    await markSent(page, (await apiCall<{ shareToken: string }>(page, 'POST', `/change-orders/${order.id}/send`)).shareToken)
  }

  await page.goto('/')
  const card = page.locator('.case-card').filter({ hasText: caseName })
  await card.scrollIntoViewIfNeeded()
  await atRest(page)
  await card.click()
  const tabs = page.getByRole('tablist')
  await expect(tabs).toBeVisible()
  await atRest(page)
  await expect.poll(() => scrolled(page)).toBe(0)
  await expect(page.getByRole('heading', { name: caseName })).toBeInViewport()
  await expect(page.getByRole('button', { name: '業主進度連結' })).toBeInViewport()
  await expect(tabs).toBeInViewport({ ratio: 1 })

  await test.step('a cover photo is uploaded in place and tells the case apart on home', async () => {
    await page.getByRole('button', { name: '選封面照片' }).click()
    await page.getByLabel('上傳封面照片').setInputFiles(photo)
    const cover = page.getByRole('button', { name: '換封面照片' })
    await expect(cover).toBeVisible()
    await expect(page.getByRole('dialog', { name: '封面照片' })).toHaveCount(0)
    await cover.click()
    await expect(page.getByRole('group', { name: '從這個案件的照片選' }).getByRole('button', { pressed: true })).toBeVisible()
    await accessibilityChecker(page).check('封面照片')
    await page.getByRole('button', { name: '關閉', exact: true }).click()
    await page.goto('/')
    const thumbnail = card.locator('.case-cover img')
    await thumbnail.scrollIntoViewIfNeeded()
    await expect.poll(() => thumbnail.evaluate((image: HTMLImageElement) => image.naturalWidth)).toBeGreaterThan(0)
    await card.click()
    await expect(tabs).toBeVisible()
  })

  await page.getByRole('button', { name: /^等業主簽變更單 6 件/ }).click()
  const waiting = page.getByRole('region', { name: /^等業主處理/ })
  await expect(waiting.getByRole('heading')).toContainText('6')
  await expect(waiting.getByRole('link', { name: /簽變更單/ })).toHaveCount(3)
  await atRest(page)
  await expect.poll(() => tabs.evaluate((element) => element.getBoundingClientRect().top + window.scrollY)).toBeLessThan(844 * 1.5)
  await accessibilityChecker(page).check('案件頁等業主處理收合')
  await waiting.getByRole('button', { name: /^還有 3 件/ }).click()
  await expect(waiting.getByRole('link', { name: /簽變更單/ })).toHaveCount(6)
  expect(failures).toEqual([])
})

test('a crew on home opens its own card, saving stays on it and says so, and a new selection comes into view', async ({ page }) => {
  const suffix = uniqueSuffix()
  const caseName = `E2E 師傅落點 ${suffix}`
  const failures = failedApiCalls(page)
  await logIn(page)
  const caseId = await seedConfirmedQuote(page, caseName, [{ trade: '水電', name: '配管', unit: '式', quantity: 1, unitPrice: 200000 }])
  for (const [trade, from] of [['保護', 1], ['水電', 3], ['泥作', 5], ['木作', 12], ['油漆', 20]] as const) {
    await addCrew(page, caseId, trade, `${trade}師傅${suffix}`, from, from + 1)
  }
  const crewName = `阿拆${suffix}`
  const crewId = await addCrew(page, caseId, '拆除', crewName, 0, 1)
  const finished = await addFinishedCrew(page, caseId, '清運', `阿清${suffix}`, -6, -5)
  const justFinished = await addFinishedCrew(page, caseId, '放樣', `阿放${suffix}`, -3, -2)

  const card = page.locator(`#schedule-${crewId}`)
  await test.step('home lands on the card', async () => {
    await (await todayCrew(page, crewName)).click()
    await expect(card).toBeVisible()
    await atRest(page)
    await expect.poll(() => topInView(card)).toBeGreaterThanOrEqual(0)
    await expect.poll(() => topInView(card)).toBeLessThan(200)
  })

  await test.step('finished and far-off crews take one line and open in place', async () => {
    await page.getByRole('button', { name: /^做完了/ }).click()
    const done = page.getByRole('button', { name: new RegExp(`^清運・阿清${suffix}`) })
    await expect(done).toHaveAttribute('aria-expanded', 'false')
    await expect(done).toContainText('✓ 已確認完工')
    await expect(page.getByRole('button', { name: new RegExp(`^油漆・油漆師傅${suffix}`) })).toHaveAttribute('aria-expanded', 'false')
    await expect(page.locator(`#schedule-${justFinished}`).getByRole('button', { name: '通知下一個工種：拆除' })).toBeVisible()
    await done.click()
    await expect(page.locator(`#schedule-${finished}`).getByRole('button', { name: '取消確認' })).toBeVisible()
    await accessibilityChecker(page).check('工班排程收合')
    await done.click()
  })

  await test.step('saving a new date keeps the edited card in view with a confirmation', async () => {
    await card.getByRole('button', { name: /^更多/ }).click()
    await page.getByRole('menuitem', { name: '改期、編輯' }).click()
    const form = page.locator('form').filter({ has: page.getByLabel('完成日（選填）') })
    await form.getByLabel('進場日').fill(taipeiDaysFromToday(15))
    await form.getByLabel('完成日（選填）').fill(taipeiDaysFromToday(16))
    await form.getByRole('button', { name: '只改這一組', exact: true }).click()
    await expect(card.getByRole('status').filter({ hasText: '已儲存' })).toBeVisible()
    await atRest(page)
    await expect(card.getByRole('status').filter({ hasText: '已儲存' })).toBeInViewport()
    await expect(card.getByText(`・${crewName}`)).toBeInViewport()
  })

  await test.step('a link opens the folded card it names', async () => {
    await page.goto(`/cases/${caseId}?tab=schedule#schedule-${finished}`)
    const target = page.locator(`#schedule-${finished}`)
    await expect(target.getByRole('button', { name: '取消確認' })).toBeVisible()
    await atRest(page)
    await expect(target.getByRole('button', { name: '取消確認' })).toBeInViewport()
  })

  await test.step('a new selection comes into view once added', async () => {
    for (const item of ['壁磚', '地磚', '面盆', '龍頭', '鏡櫃']) {
      await apiCall(page, 'POST', `/cases/${caseId}/selections`, { location: '主浴', item, spec: `${item}款`, note: '', trade: '泥作', photoIds: [], priceDelta: null })
    }
    await page.goto(`/cases/${caseId}?tab=selections`)
    await expect(page.getByText('主浴・鏡櫃')).toBeVisible()
    await page.getByRole('button', { name: '新增選材' }).click()
    await page.getByLabel('從相簿選').setInputFiles(photo)
    await page.getByRole('group', { name: '這案的空間' }).getByRole('button', { name: '客廳', exact: true }).click()
    await page.getByLabel('項目').fill('主燈')
    await expect(page.getByAltText('已上傳照片')).toBeVisible()
    await page.getByRole('button', { name: '加入選材' }).click()
    const added = page.getByRole('listitem').filter({ hasText: '客廳・主燈' })
    await expect(added.getByRole('status')).toHaveText('✓ 已加入')
    await atRest(page)
    await expect(added.getByRole('status')).toBeInViewport()
  })
  expect(failures).toEqual([])
})

test('the two-week schedule always starts at today, from home and on the way back', async ({ page }) => {
  const caseName = `E2E 兩週行程 ${uniqueSuffix()}`
  await logIn(page)
  const caseId = await seedConfirmedQuote(page, caseName, [{ trade: '水電', name: '配管', unit: '式', quantity: 1, unitPrice: 200000 }])
  for (let day = 0; day < 12; day += 1) {
    await addCrew(page, caseId, `工種${day}`, '', day, day)
  }
  const today = page.getByRole('region', { name: /^今天 / })
  const days = page.getByRole('region', { name: /\d+\/\d+（[日一二三四五六]）$/ })

  await page.goto('/')
  const link = page.getByRole('link', { name: '看兩週行程 ›' })
  await expect(page.getByRole('region', { name: '今天的行程' })).toBeVisible()
  await link.scrollIntoViewIfNeeded()
  await atRest(page)
  await link.click()
  await page.getByRole('button', { name: '逐日清單' }).click()
  await expect(today).toBeVisible()
  await atRest(page)
  await expect.poll(() => scrolled(page)).toBe(0)
  await expect(days.first()).toHaveAccessibleName(/^今天 /)

  const later = page.getByRole('link').filter({ hasText: caseName }).last()
  await later.scrollIntoViewIfNeeded()
  await atRest(page)
  await expect.poll(() => scrolled(page)).toBeGreaterThan(200)
  await later.click()
  await expect(page.getByRole('heading', { name: caseName })).toBeVisible()
  await atRest(page)
  await page.goBack()
  await expect(today).toBeVisible()
  await atRest(page)
  await expect.poll(() => scrolled(page)).toBe(0)
})

test('a picked tab shows its content first without moving, the case opens from its bar, and going back returns to the same spot', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 640 })
  const suffix = uniqueSuffix()
  const caseName = `E2E 先看內容 ${suffix}`
  const failures = failedApiCalls(page)
  await logIn(page)
  const { id: caseId } = await apiCall<{ id: number }>(page, 'POST', '/cases', { name: caseName, clientName: '林太太', clientPhone: '0912-000-111', address: '台北市大安區和平東路一段 1 號' })
  await apiCall(page, 'POST', `/cases/${caseId}/todos`, { title: '問管委會', dueOn: taipeiDaysFromToday(-1), forClient: false })
  const tabs = page.getByRole('tablist')
  const head = page.getByRole('region', { name: '業主與地點' })

  await test.step('the case card shows the whole case, still in design', async () => {
    await page.goto('/')
    const card = page.locator('.case-card').filter({ hasText: caseName })
    await expect(card).toContainText('設計中')
    await card.click()
    await expect(head).toContainText('設計中')
    await atRest(page)
  })

  await test.step('a picked tab comes right under the bar and stays there while the rest loads', async () => {
    await page.getByRole('tab', { name: '設計' }).click()
    await expect(head).toBeHidden()
    await expect.poll(() => scrolled(page)).toBe(0)
    const top = await topInView(tabs)
    expect(top).toBeLessThan(80)
    await expect(page.getByRole('link', { name: /^第一次見面要問的/ })).toBeInViewport({ ratio: 1 })
    await page.reload()
    await expect(tabs).toBeVisible()
    const early = await topInView(tabs)
    await atRest(page)
    expect([early, await topInView(tabs)]).toEqual([top, top])
    await accessibilityChecker(page).check('案件頁先看分頁內容')
  })

  await test.step('a design screen and back lands where the finger was', async () => {
    const drawings = page.getByRole('button', { name: /^圖面/ })
    await drawings.evaluate((row) => row.scrollIntoView({ block: 'center' }))
    await atRest(page)
    const from = await scrolled(page)
    expect(from).toBeGreaterThan(100)
    await drawings.click()
    await expect(page.getByRole('heading', { name: '圖面' })).toBeInViewport()
    await atRest(page)
    await page.goBack()
    await expect(drawings).toBeInViewport()
    await atRest(page)
    expect(Math.abs((await scrolled(page)) - from)).toBeLessThan(5)
    await page.goForward()
    await expect(page.getByRole('heading', { name: '圖面' })).toBeInViewport()
    await expect(head).toBeHidden()
    await page.goBack()
    await expect(drawings).toBeInViewport()
  })

  await test.step('another tab picked from far down starts at its top', async () => {
    for (let day = 0; day < 6; day += 1) {
      await addCrew(page, caseId, `工種${day}`, '', day + 1, day + 1)
    }
    const content = page.locator('[data-tab-content]')
    const startsAtTop = async () => {
      await atRest(page)
      await expect.poll(async () => (await topInView(content)) - (await tabs.evaluate((element) => Math.round(element.getBoundingClientRect().bottom)))).toBeGreaterThanOrEqual(0)
    }
    const toBottom = async () => {
      await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight))
      await atRest(page)
      expect(await scrolled(page)).toBeGreaterThan(150)
    }
    for (const name of ['工地', '驗收', '設計', '帳務']) {
      await page.goto(`/cases/${caseId}?tab=${name === '工地' ? 'design' : 'schedule'}`)
      await expect(tabs).toBeVisible()
      await atRest(page)
      await toBottom()
      await page.getByRole('tab', { name }).click()
      await expect(page.getByRole('tab', { name })).toHaveAttribute('aria-selected', 'true')
      await startsAtTop()
    }
    await page.goto(`/cases/${caseId}?tab=design`)
    await atRest(page)
  })

  await test.step('the bar says what is urgent and opens the list, from which another screen and back returns to it', async () => {
    await page.getByRole('button', { name: '1 件先處理，打開案件概況' }).click()
    await expect(head).toBeInViewport()
    await expect.poll(() => scrolled(page)).toBe(0)
    const todo = page.getByRole('region', { name: '這個案件要處理的事' }).getByRole('button', { name: /^待辦：問管委會/ })
    await expect(todo).toBeInViewport()
    await page.getByRole('region', { name: '設計階段' }).getByRole('link').first().click()
    await expect(head).toHaveCount(0)
    await page.goBack()
    await expect(head).toBeVisible()
    await atRest(page)
    await expect(todo).toBeInViewport()
    await page.getByRole('tab', { name: '帳務' }).click()
    await expect(head).toBeHidden()
    await expect(tabs).toBeInViewport({ ratio: 1 })
  })
  expect(failures).toEqual([])
})
