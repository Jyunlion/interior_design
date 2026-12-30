import { expect, test } from './fixtures.ts'
import { homeTask, logIn, openCrewForm, openHome, openPayAndNotes, typeTradeAndCrew } from './designer.ts'
import { apiCall, failedApiCalls, openClient, openFold, seedConfirmedQuote, uniqueSuffix } from './journey.ts'

const receipt = {
  name: 'claim-receipt.png',
  mimeType: 'image/png',
  buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64'),
}

test('crew sends a claim with a receipt photo, the designer records it as a paid expense and the crew sees it paid', { tag: '@iphone' }, async ({ page, browser }) => {
  const suffix = uniqueSuffix()
  const caseName = `E2E 李宅水電 ${suffix}`
  const crewName = `阿德${suffix}`
  const designerFailures = failedApiCalls(page)
  await logIn(page)
  const caseId = await seedConfirmedQuote(page, caseName, [{ trade: '水電', name: '全室配管配線', unit: '式', quantity: 1, unitPrice: 120000 }], '台北市中山區南京東路二段 20 號')
  const assignment = page.getByRole('listitem').filter({ hasText: `水電・${crewName}` })

  const crewLink = await test.step('designer schedules the plumber and generates the crew link', async () => {
    await page.goto(`/cases/${caseId}?tab=schedule`)
    await expect(page.getByRole('heading', { name: '工班排程' })).toBeVisible()
    await openCrewForm(page)
    await typeTradeAndCrew(page, '水電', crewName)
    await openPayAndNotes(page)
    await page.getByLabel('議定工錢（選填，NT$）').fill('120000')
    await page.getByRole('button', { name: '加入排程' }).click()
    await expect(assignment).toBeVisible()
    await assignment.getByRole('button', { name: '傳給師傅' }).click()
    await expect(assignment.getByText('連結已產生，傳給師傅')).toBeVisible()
    const href = await assignment.getByRole('link', { name: '預覽師傅畫面' }).getAttribute('href')
    expect(href).toMatch(/\/s\/[\w-]+$/)
    return new URL(href ?? '', page.url()).pathname
  })

  await test.step('designer writes down what was agreed on the phone', async () => {
    await page.reload()
    const visit = page.getByRole('listitem').filter({ hasText: `水電・${crewName}` })
    await visit.getByRole('button', { name: `更多：水電 ${crewName}` }).click()
    await page.getByRole('menuitem', { name: '記下講好的' }).click()
    await visit.getByLabel(`和${crewName}講好什麼？`).fill('加一個迴路 3000')
    await expect(visit.getByRole('button', { name: '價錢' })).toHaveAttribute('aria-pressed', 'true')
    await visit.getByRole('button', { name: '記下來' }).click()
    await expect(visit.getByText('議定工錢還沒改')).toBeVisible()
    await expect(visit.getByRole('link', { name: '傳 LINE 請他回一聲' })).toHaveAttribute('href', new RegExp(encodeURIComponent('加一個迴路 3000')))
    await visit.getByRole('button', { name: '好了', exact: true }).click()
    await expect(visit.getByRole('region', { name: '電話講好的' }).getByRole('listitem')).toContainText('加一個迴路 3000')
  })

  const { client: crew, clientPage: crewPage, clientFailures: crewFailures } = await openClient(browser)
  const claims = crewPage.getByRole('region', { name: '請款', exact: true })

  await test.step('crew submits a claim with an amount and a receipt photo', async () => {
    await crewPage.goto(crewLink)
    await expect(crewPage.getByRole('heading', { name: caseName, level: 1 })).toBeVisible()
    await expect(crewPage.getByText('加一個迴路')).toHaveCount(0)
    await claims.getByText('請款', { exact: true }).click()
    await claims.getByRole('button', { name: '回報請款' }).click()
    const form = crewPage.getByRole('form', { name: '回報請款' })
    await form.getByLabel('這次要請多少（NT$）').fill('36000')
    await form.getByLabel('明細').fill('全室配管配線第一期')
    await form.locator('input[type="file"]').setInputFiles(receipt)
    await expect(form.getByRole('img', { name: '請款單據' })).toHaveCount(1)
    await expect(form.getByLabel(/姓名/)).toHaveCount(0)
    await expect(crewPage.getByRole('group', { name: '署名' })).toContainText(crewName)
    await form.getByRole('button', { name: '送給設計師核對' }).click()
    await expect(form).toHaveCount(0)
    const row = claims.getByRole('listitem').filter({ hasText: '全室配管配線第一期' })
    await expect(row.getByText('待核對')).toBeVisible()
    await expect(row.getByText('36,000')).toBeVisible()
    await expect(row.getByRole('img', { name: '請款單據' })).toHaveCount(1)
  })

  await test.step('designer sees the pending claim and records it as a paid expense', async () => {
    await openHome(page)
    await expect(homeTask(page, caseName, '師傅請款待核對 1 筆')).toBeVisible()
    await expect(page.getByRole('region', { name: '業主與師傅最近的回覆' }).getByText(`${crewName} 請款`)).toHaveCount(0)
    await page.goto(`/cases/${caseId}`)
    await page.getByRole('button', { name: /^師傅請款 1 筆 NT\$ 36,000/ }).click()
    const section = page.getByRole('region', { name: '師傅請款' })
    await expect(section.getByText('（1 筆待核對）')).toBeVisible()
    await page.goto(`/cases/${caseId}?tab=expenses#crew-claims`)
    await page.getByRole('button', { name: '記一筆支出' }).click()
    await page.getByLabel('金額（NT$）').fill('36000')
    await page.getByLabel('付給誰').fill(crewName)
    await expect(page.getByRole('button', { name: '不是同一筆，記下支出' })).toBeVisible()
    await page.getByRole('link', { name: '去記那筆請款' }).click()
    const spent = page.getByText('支出合計').locator('xpath=..')
    await expect(spent).toContainText('NT$ 0')
    const claim = section.getByRole('listitem').filter({ hasText: '全室配管配線第一期' })
    await expect(claim.getByText(`水電・${crewName}`)).toBeVisible()
    await expect(claim.getByRole('img', { name: '師傅附的請款單據' })).toHaveCount(1)
    await expect(claim.getByRole('group', { name: '電話講好的' })).toContainText('加一個迴路 3000')
    await claim.getByRole('button', { name: '記成支出' }).click()
    const form = claim.getByRole('form', { name: '記成支出' })
    await expect(form.getByLabel('金額（NT$）')).toHaveValue('36000')
    await expect(form.getByLabel('付給誰')).toHaveValue(crewName)
    await form.getByRole('checkbox', { name: '已付款（已經匯給師傅）' }).check()
    await expect(form.getByText('會記成「水電」已付款支出。')).toBeVisible()
    await expect(page.locator('.action-bar:visible').getByRole('button')).toHaveText(['取消', '確定記成支出'])
    await form.getByRole('button', { name: '確定記成支出' }).click()
    await expect(claim.getByText('傳 LINE 告訴師傅')).toBeVisible()
    await expect(claim.getByText('已付款')).toBeVisible()
    await expect(spent).toContainText('NT$ 36,000')
  })

  await test.step('crew link shows the claim as paid', async () => {
    await crewPage.reload()
    await claims.getByText('請款', { exact: true }).click()
    const row = claims.getByRole('listitem').filter({ hasText: '全室配管配線第一期' })
    await expect(row.getByText('已付款')).toBeVisible()
    await expect(row.getByText('待核對')).toHaveCount(0)
    await expect(claims.getByText('已付款 1 筆')).toBeVisible()
  })

  const statementLink = await test.step('designer keeps the crew in contacts and generates the statement link', async () => {
    await apiCall(page, 'POST', '/crew-contacts', { name: crewName, trades: ['水電'], phone: '', lineId: '', note: '', aliases: [] })
    await page.goto('/crews')
    await page.getByRole('link').filter({ hasText: crewName }).click()
    await expect(page).toHaveURL(/\/crews\/\d+$/)
    const statement = page.getByRole('region', { name: '師傅對帳單' })
    await statement.getByRole('heading', { name: '對帳單' }).click()
    await statement.getByRole('button', { name: '產生對帳連結' }).click()
    const href = await statement.getByRole('link', { name: '預覽師傅畫面' }).getAttribute('href')
    expect(href).toMatch(/\/s\/[\w-]+$/)
    return new URL(href ?? '', page.url()).pathname
  })

  await test.step('crew statement lists the paid expense from the claim', async () => {
    await crewPage.goto(statementLink)
    await expect(crewPage.getByRole('region', { name: '合計' }).getByText('NT$ 36,000')).toBeVisible()
    const paid = crewPage.getByRole('region', { name: '已付 1 筆' })
    const entry = paid.getByRole('listitem').filter({ hasText: '全室配管配線第一期' })
    await expect(entry).toBeHidden()
    await openFold(crewPage, '已付 1 筆')
    await expect(entry.getByText('NT$ 36,000')).toBeVisible()
    await entry.locator('summary').click()
    await expect(entry.getByText(/已付 .+您的請款/)).toBeVisible()
  })

  await test.step('crew link links to the shared statement', async () => {
    await crewPage.goto(crewLink)
    await claims.getByText('請款', { exact: true }).click()
    await expect(claims.getByRole('link', { name: '看我的對帳單（各案已付、未付合計）' })).toHaveAttribute('href', statementLink)
  })

  await crew.close()
  expect(designerFailures).toEqual([])
  expect(crewFailures).toEqual([])
})
