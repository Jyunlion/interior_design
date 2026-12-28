import { expect, test } from './fixtures.ts'
import { cutOffDates } from './unbroken.ts'
import { logIn, openCrewForm, openHome } from './designer.ts'
import { expectNoSidewaysScroll, failedApiCalls, openClient, seedConfirmedQuote, uniqueSuffix } from './journey.ts'

const weekdays = ['日', '一', '二', '三', '四', '五', '六']

function isoDayAfter(isoDate: string, days: number): string {
  const [year, month, day] = isoDate.split('-').map(Number)
  return new Date(Date.UTC(year, month - 1, day + days)).toISOString().slice(0, 10)
}

function taipeiDayFromToday(days: number): string {
  return isoDayAfter(new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Taipei' }), days)
}

function daysUntilSunday(from: number): number {
  return shownDay(taipeiDayFromToday(from)).endsWith('（日）') ? from : daysUntilSunday(from + 1)
}

function shownDay(isoDate: string): string {
  const [year, month, day] = isoDate.split('-').map(Number)
  return `${month}/${day}（${weekdays[new Date(Date.UTC(year, month - 1, day)).getUTCDay()]}）`
}

function shownRange(startsOn: string, endsOn: string): string {
  return `${shownDay(startsOn)}～${shownDay(endsOn)}`
}

test('crew asks to reschedule from the crew link and the designer accepts the new dates', async ({ page, browser }) => {
  const caseName = `E2E 王宅泥作 ${uniqueSuffix()}`
  const crewName = `阿強${uniqueSuffix()}`
  const designerFailures = failedApiCalls(page)
  const nextSunday = daysUntilSunday(3)
  const plannedStart = taipeiDayFromToday(nextSunday + 1)
  const plannedEnd = taipeiDayFromToday(nextSunday + 2)
  const askedSunday = taipeiDayFromToday(nextSunday + 7)
  let askedStart = ''
  let askedEnd = ''
  await logIn(page)
  const caseId = await seedConfirmedQuote(page, caseName, [{ trade: '泥作', name: '浴室地壁磚', unit: '坪', quantity: 4, unitPrice: 9000 }], '新北市板橋區文化路一段 10 號', { offWeekdays: [0], workOnHolidays: true })
  const assignment = page.getByRole('listitem').filter({ hasText: `泥作・${crewName}` })

  const crewLink = await test.step('designer schedules the tiler and generates the crew link', async () => {
    await page.goto(`/cases/${caseId}?tab=schedule`)
    await expect(page.getByRole('heading', { name: '工班排程' })).toBeVisible()
    await openCrewForm(page)
    await page.getByLabel('工種', { exact: true }).fill('泥作')
    await page.getByLabel('師傅', { exact: true }).fill(crewName)
    await page.getByLabel('進場日').fill(plannedStart)
    await page.getByLabel('完成日（選填）').fill(plannedEnd)
    await page.getByRole('button', { name: '加入排程' }).click()
    await expect(assignment.getByText(shownRange(plannedStart, plannedEnd))).toBeVisible()
    await assignment.getByRole('button', { name: '傳給師傅' }).click()
    await expect(assignment.getByText('連結已產生，傳給師傅')).toBeVisible()
    const href = await assignment.getByRole('link', { name: '預覽師傅畫面' }).getAttribute('href')
    expect(href).toMatch(/\/s\/[\w-]+$/)
    return new URL(href ?? '', page.url()).pathname
  })

  const { client: crew, clientPage: crewPage, clientFailures: crewFailures } = await openClient(browser)
  const hero = crewPage.getByRole('region', { name: '進場資訊' })

  await test.step('crew picks a later day with one tap, and large text cuts no date', async () => {
    await crewPage.goto(crewLink)
    await crewPage.getByRole('button', { name: '字放大' }).click()
    await crewPage.getByRole('button', { name: '無法如期進場' }).click()
    const form = crewPage.getByRole('form', { name: '無法如期進場' })
    const nextDay = isoDayAfter(plannedStart, 1)
    await form.getByRole('button', { name: `晚 1 天 ${shownDay(nextDay)}` }).click()
    await expect(form.getByLabel('可以進場的日期')).toHaveValue(nextDay)
    await form.getByLabel('完成日（選填）').fill(nextDay)
    for (const size of ['large', 'normal']) {
      for (const width of [360, 390]) {
        await crewPage.setViewportSize({ width, height: 844 })
        await expect.poll(() => cutOffDates(crewPage), `${size} text at ${width}`).toEqual([])
        await expectNoSidewaysScroll(crewPage)
      }
      await crewPage.getByRole('button', { name: '字放大' }).click()
    }
    await crewPage.getByRole('button', { name: '字放大' }).click()
  })

  await test.step('crew asks for a Sunday, takes the next working day instead and gives a reason', async () => {
    await crewPage.goto(crewLink)
    await expect(crewPage.getByRole('heading', { name: caseName, level: 1 })).toBeVisible()
    await expect(hero.getByText(shownRange(plannedStart, plannedEnd))).toBeVisible()
    await crewPage.getByRole('button', { name: '無法如期進場' }).click()
    const form = crewPage.getByRole('form', { name: '無法如期進場' })
    await form.getByLabel('可以進場的日期').fill(askedSunday)
    await expect(form.getByText(`${shownDay(askedSunday)}不能施工`)).toBeVisible()
    await form.getByRole('button', { name: /^進場日改成/ }).click()
    await expect(form.getByLabel('可以進場的日期')).not.toHaveValue(askedSunday)
    askedStart = await form.getByLabel('可以進場的日期').inputValue()
    askedEnd = isoDayAfter(askedStart, 2)
    await form.getByLabel('完成日（選填）').fill(askedEnd)
    await form.getByRole('button', { name: '前一個工地延誤' }).click()
    await form.getByLabel('原因說明').fill('前一個工地延誤：中和那間還沒收尾')
    await form.getByRole('button', { name: '送出改期需求' }).click()
    const notice = crewPage.getByRole('region', { name: '改期需求' })
    await expect(notice.getByText(shownRange(askedStart, askedEnd))).toBeVisible()
    await expect(notice.getByText('原因：前一個工地延誤：中和那間還沒收尾')).toBeVisible()
  })

  await test.step('designer finds the request among the tasks on home, opens the visit and accepts it', async () => {
    const today = await openHome(page)
    await today.getByRole('link', { name: new RegExp(`泥作 ${crewName} 要改期：.*${caseName}`, 's') }).click()
    await expect(page).toHaveURL(new RegExp(`/cases/${caseId}\\?tab=schedule#schedule-\\d+$`))
    const request = assignment.getByRole('region', { name: '師傅要求改期' })
    await expect(request.getByText(shownRange(askedStart, askedEnd))).toBeVisible()
    await expect(request.getByText('原因：前一個工地延誤：中和那間還沒收尾')).toBeVisible()
    await request.getByRole('button', { name: '改成師傅提的日期' }).click()
    await expect(request).toHaveCount(0)
    await expect(assignment.getByText(shownRange(askedStart, askedEnd)).first()).toBeVisible()
  })

  await test.step('crew link shows the new dates', async () => {
    await crewPage.reload()
    await expect(hero.getByText(shownRange(askedStart, askedEnd))).toBeVisible()
    await expect(crewPage.getByRole('region', { name: '改期需求' })).toHaveCount(0)
    await expect(crewPage.getByRole('button', { name: '無法如期進場' })).toBeVisible()
  })

  await crew.close()
  expect(designerFailures).toEqual([])
  expect(crewFailures).toEqual([])
})
