import { expect, test } from './fixtures.ts'
import { accessibilityChecker } from './accessibility.ts'
import { createIntakeLink, leadRow, logIn, pickFromMore } from './designer.ts'
import { expectNoSidewaysScroll, failedApiCalls, openClient, taipeiDaysFromToday, taipeiToday, uniqueSuffix } from './journey.ts'

const photo = {
  name: 'living-room.png',
  mimeType: 'image/png',
  buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64'),
}

test('prospect fills the intake link with a photo and the designer turns it into a case that keeps condition and reference photos apart', async ({ page, browser }) => {
  const suffix = uniqueSuffix()
  const label = `陳小姐${suffix}`
  const contactName = `陳美玲${suffix}`
  const address = '台北市松山區民生東路四段 55 號 8 樓'
  const designerFailures = failedApiCalls(page)
  const accessibility = accessibilityChecker(page)
  await logIn(page)

  const intakeLink = await test.step('designer creates an intake link', async () => {
    const link = await createIntakeLink(page, label, '朋友介紹')
    const row = leadRow(page, label)
    await expect(page.getByRole('region', { name: '等對方' }).locator(row)).toBeVisible()
    await expect(row.getByText('調查還沒填')).toBeVisible()
    await expect(row.getByText('朋友介紹')).toBeVisible()
    return link
  })

  const { client: prospect, clientPage: prospectPage, clientFailures: prospectFailures } = await openClient(browser)

  await test.step('prospect fills the intake with one photo and submits', async () => {
    await prospectPage.goto(intakeLink)
    await expect(prospectPage.getByRole('heading', { name: `${label}您好`, level: 1 })).toBeVisible()
    await expect(prospectPage.getByText('朋友介紹')).toHaveCount(0)
    await prospectPage.getByLabel('怎麼稱呼您').fill(contactName)
    await prospectPage.getByLabel('聯絡電話（選填）').fill('0922-111-333')
    await prospectPage.getByLabel('房子地址（選填）').fill(address)
    await prospectPage.getByRole('button', { name: '中古屋' }).click()
    await prospectPage.getByLabel('室內坪數').fill('28.5')
    await prospectPage.getByLabel('裝修預算（萬元）').fill('180')
    await prospectPage.getByRole('button', { name: '6 個月內' }).click()
    await prospectPage.getByRole('button', { name: '6 個月內' }).click()
    await prospectPage.getByRole('button', { name: '更衣室' }).click()
    await prospectPage.getByLabel('空間需求').fill('三房兩廳，廚房改開放式')
    await prospectPage.getByLabel('加入現況照片（最多 10 張）').setInputFiles(photo)
    await expect(prospectPage.getByRole('img', { name: '現況照片' })).toHaveCount(1)
    await expect(prospectPage.getByRole('button', { name: '北歐' }).first()).toBeHidden()
    await prospectPage.getByText('生活習慣與喜歡的風格（選填）').click()
    await prospectPage.getByRole('button', { name: '大人多一位' }).dblclick()
    await prospectPage.getByRole('button', { name: '長輩多一位' }).click()
    await prospectPage.getByRole('button', { name: '貓', exact: true }).click()
    await prospectPage.getByRole('button', { name: '幾乎每天' }).click()
    await prospectPage.getByRole('button', { name: '衣服鞋包多' }).click()
    await prospectPage.getByRole('button', { name: '鋼琴' }).click()
    await prospectPage.getByRole('group', { name: '喜歡的風格', exact: true }).getByRole('button', { name: '北歐' }).click()
    await prospectPage.getByRole('group', { name: '不喜歡的風格', exact: true }).getByRole('button', { name: '工業風' }).click()
    await prospectPage.getByLabel('風格補充').fill('不要太暗')
    await prospectPage.getByLabel('加入風格參考照片（最多 6 張）').setInputFiles({ ...photo, name: 'style.png' })
    await expect(prospectPage.getByRole('img', { name: '參考照片' })).toHaveCount(1)
    await prospectPage.getByRole('button', { name: '送給設計師' }).click()
    await expect(prospectPage.getByText(/已送給設計師/)).toBeVisible()
    const answers = prospectPage.getByRole('region', { name: '您填寫的需求' })
    await expect(answers.getByText(contactName)).toBeVisible()
    await expect(answers.getByRole('img', { name: '現況照片' })).toHaveCount(1)
    await expect(answers.getByRole('img', { name: '參考照片' })).toHaveCount(1)
    await expect(answers.getByText('同住成員：大人 2 位、長輩 1 位')).toBeVisible()
  })

  const caseName = `${contactName} ${address}`

  const caseId = await test.step('designer sees the submitted intake from home and creates the prefilled case', async () => {
    await page.goto('/')
    const prospects = page.getByRole('link', { name: /^洽談中的客人/ })
    await expect(prospects).toContainText(/\d+ 位換你處理/)
    await prospects.click()
    await expect(page).toHaveURL(/\/intakes/)
    const item = leadRow(page, contactName)
    await expect(page.getByRole('region', { name: '換你處理' }).locator(item)).toBeVisible()
    await expect(item.getByText('28.5 坪・松山區・中古屋・預算 180 萬・北歐')).toBeVisible()
    await expect(item.getByText('換你約見面')).toBeVisible()
    await expect(item.getByRole('link', { name: `LINE 約見面：${contactName}` })).toBeVisible()
    await pickFromMore(item, '約好了，記時間')
    await item.getByLabel('見面日期').fill(taipeiDaysFromToday(3))
    await item.getByLabel('時間（選填）').fill('14:00')
    await item.getByRole('button', { name: '記下見面時間' }).click()
    await expect(item.getByText(/^約好 \d+\/\d+ 14:00$/)).toBeVisible()
    await item.getByRole('link', { name: contactName, exact: true }).click()
    const profile = page.getByRole('region', { name: contactName, exact: true })
    await expect(page.getByRole('heading', { name: contactName, level: 1 })).toBeVisible()
    await expect(profile.getByRole('link', { name: '撥打 0922-111-333' })).toBeVisible()
    await expect(profile.getByText(address)).toBeVisible()
    await expect(profile.getByRole('img', { name: '參考照片' })).toHaveCount(1)
    await expect(profile.getByRole('region', { name: '風格' })).toContainText('喜歡的風格北歐')
    await profile.getByRole('img', { name: '現況照片' }).click()
    await expect(page.getByRole('dialog', { name: '看大圖' })).toBeVisible()
    await page.goBack()
    await expect(page.getByRole('dialog', { name: '看大圖' })).toHaveCount(0)
    await profile.getByRole('textbox', { name: /^筆記/ }).fill('太太怕吵')
    await profile.getByRole('button', { name: '儲存筆記' }).click()
    await expect(profile.getByRole('button', { name: '儲存筆記' })).toHaveCount(0)
    await accessibility.check('客人介紹')
    await expectNoSidewaysScroll(page)
    await page.setViewportSize({ width: 1280, height: 800 })
    await expect(item.getByRole('link', { name: contactName, exact: true })).toHaveAttribute('aria-current', 'true')
    await expect(profile.getByRole('heading', { name: contactName, level: 2 })).toBeVisible()
    await accessibility.check('寬螢幕的洽談中客人')
    await page.setViewportSize({ width: 390, height: 844 })
    await profile.getByRole('link', { name: `準備見面要問的：${contactName}` }).click()
    await expect(page.getByText(/1 張現況照片會放進第一篇施工日誌，1 張參考照片會另放一篇/)).toBeVisible()
    await expect(page.getByLabel('案件名稱')).toHaveValue(caseName)
    await expect(page.getByLabel('業主姓名')).toHaveValue(contactName)
    await expect(page.getByLabel('業主電話')).toHaveValue('0922-111-333')
    await expect(page.getByLabel('地址')).toHaveValue(address)
    await expect(page.getByRole('textbox', { name: '坪數', exact: true })).toHaveValue('28.5')
    await expect(page.getByRole('textbox', { name: '想怎麼住、備註', exact: true })).toHaveValue(/預算：約 NT\$ 1,800,000（180 萬）/)
    await expect(page.getByRole('textbox', { name: '想怎麼住、備註', exact: true })).toHaveValue(/下廚：幾乎每天\n收納習慣：衣服鞋包多\n保留或沿用：鋼琴\n喜歡的風格：北歐\n不喜歡的風格：工業風\n風格補充：不要太暗/)
    await expect(page.getByRole('textbox', { name: '想怎麼住、備註', exact: true })).toHaveValue(/想要的空間：更衣室/)
    await page.getByRole('button', { name: '建立案件' }).click()
    await expect(page).toHaveURL(/\/cases\/\d+\/first-meeting$/)
    await expect(page.getByRole('heading', { name: '第一次見面要問的', level: 1 })).toBeVisible()
    return Number(new URL(page.url()).pathname.split('/').at(-2))
  })

  await test.step('the agreed meeting stays agreed in the case', async () => {
    await page.goto(`/cases/${caseId}?tab=visits`)
    const visits = page.getByRole('region', { name: '業主到場' })
    await expect(visits.getByText('初次見面')).toBeVisible()
    await expect(visits.getByText('已約好', { exact: true })).toBeVisible()
  })

  await test.step('the case leads to what is still to ask, and the topics have what the questionnaire left open already picked', async () => {
    await page.goto(`/cases/${caseId}`)
    await page.getByRole('region', { name: '設計階段' }).getByRole('link', { name: /已約：.* 見面，看還要問的問題/ }).click()
    await expect(page.getByRole('button', { name: /^有養寵物嗎？（需求調查）\s*貓/ })).toBeVisible()
    await expect(page.getByRole('listitem', { name: '什麼時候要搬進去？', exact: true })).toBeVisible()
    await page.goto(`/cases/${caseId}/agenda`)
    const followUps = page.getByRole('region', { name: /^需求調查要追問的/ })
    await expect(followUps.getByRole('button', { name: /希望什麼時候完工/ })).toHaveAttribute('aria-pressed', 'true')
    await expect(followUps.getByRole('button', { name: /要保留或沿用的：鋼琴/ })).toHaveAttribute('aria-pressed', 'true')
  })

  await test.step('condition and reference photos land in separate site logs', async () => {
    await page.goto(`/cases/${caseId}?tab=logs`)
    const log = page.getByRole('listitem').filter({ hasText: '新客需求調查附的現況照片（1 張）' })
    await expect(log).toBeVisible()
    await expect(log.getByRole('img', { name: `${taipeiToday()} 施工照片` })).toHaveCount(1)
    const references = page.getByRole('listitem').filter({ hasText: '新客需求調查附的喜歡風格參考照片（1 張）' })
    await expect(references.getByRole('img', { name: `${taipeiToday()} 施工照片` })).toHaveCount(1)
  })

  await test.step('the case takes over the row, can be set aside with a reason and comes back', async () => {
    await page.goto('/intakes')
    const row = leadRow(page, caseName)
    await expect(leadRow(page, contactName)).toHaveCount(1)
    await expect(row.getByText('已建案')).toBeVisible()
    await expect(row.getByText(/14:00 .*見面/)).toBeVisible()
    await expect(row.getByRole('link', { name: `抓概算：${caseName}` })).toHaveAttribute('href', `/cases/${caseId}/estimate`)
    await pickFromMore(row, '暫不進行')
    await row.getByLabel('原因（選填）').fill('預算不夠')
    await row.getByRole('button', { name: '確定暫不進行' }).click()
    await expect(row).toHaveCount(0)
    await page.getByText(/^暫不進行 \d+ 位$/).click()
    const paused = page.getByRole('list', { name: '暫不進行的客人' }).getByRole('listitem').filter({ hasText: caseName })
    await expect(paused.getByText(/封存・預算不夠$/)).toBeVisible()
    await paused.getByRole('button', { name: `恢復洽談：${caseName}` }).click()
    await expect(page.getByRole('region', { name: '換你處理' }).or(page.getByRole('region', { name: '等對方' })).locator(row)).toBeVisible()
  })

  await test.step('prospect link is locked after the case is created', async () => {
    await prospectPage.reload()
    await expect(prospectPage.getByText('設計師已經收到，並依這份需求建立案件。')).toBeVisible()
    await expect(prospectPage.getByRole('link', { name: '要補充或修改，用 LINE 跟設計師說' })).toBeVisible()
    await expect(prospectPage.getByRole('button', { name: '修改內容' })).toHaveCount(0)
  })

  await prospect.close()
  expect(designerFailures).toEqual([])
  expect(prospectFailures).toEqual([])
})
