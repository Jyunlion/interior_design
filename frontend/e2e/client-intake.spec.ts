import { expect, test } from './fixtures.ts'
import { logIn } from './designer.ts'
import { failedApiCalls, openClient, taipeiToday, uniqueSuffix } from './journey.ts'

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
  await logIn(page)

  const intakeLink = await test.step('designer creates an intake link', async () => {
    await page.goto('/intakes')
    await expect(page.getByRole('heading', { name: '新客需求調查' })).toBeVisible()
    const form = page.getByRole('form', { name: '產生需求調查連結' })
    await form.getByLabel('稱呼（選填，會出現在對方畫面）').fill(label)
    await form.getByLabel('備註（選填，只有你看得到）').fill('朋友介紹')
    await form.getByRole('button', { name: '產生需求調查連結' }).click()
    const item = page.getByRole('listitem').filter({ hasText: label })
    await expect(item.getByText('備註：朋友介紹')).toBeVisible()
    const href = await item.getByRole('link', { name: '預覽對方畫面' }).getAttribute('href')
    expect(href).toMatch(/\/s\/[\w-]+$/)
    return new URL(href ?? '', page.url()).pathname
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
    await prospectPage.getByLabel('加入喜歡風格的參考照片（最多 6 張）').setInputFiles({ ...photo, name: 'style.png' })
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
    const notice = page.locator('.notice').filter({ hasText: '填好需求調查了' })
    await expect(notice).toBeVisible()
    await notice.getByRole('link', { name: '查看' }).click()
    await expect(page).toHaveURL(/\/intakes$/)
    const item = page.getByRole('listitem').filter({ hasText: contactName })
    await expect(item.getByText('0922-111-333，' + address)).toBeVisible()
    await expect(item.getByRole('img', { name: '現況照片' })).toHaveCount(1)
    await expect(item.getByRole('img', { name: '參考照片' })).toHaveCount(1)
    await expect(item.getByText('喜歡的風格：北歐', { exact: true })).toBeVisible()
    await item.getByRole('link', { name: '建立案件' }).click()
    await expect(page.getByText(/1 張現況照片會放進第一篇施工日誌，1 張參考照片會另放一篇/)).toBeVisible()
    await expect(page.getByLabel('案件名稱')).toHaveValue(caseName)
    await expect(page.getByLabel('業主姓名')).toHaveValue(contactName)
    await expect(page.getByLabel('業主電話')).toHaveValue('0922-111-333')
    await expect(page.getByLabel('地址')).toHaveValue(address)
    await expect(page.getByRole('textbox', { name: '坪數', exact: true })).toHaveValue('28.5')
    await expect(page.getByRole('textbox', { name: '備註', exact: true })).toHaveValue(/預算：約 NT\$ 1,800,000（180 萬）/)
    await expect(page.getByRole('textbox', { name: '備註', exact: true })).toHaveValue(/下廚：幾乎每天\n收納習慣：衣服鞋包多\n保留或沿用：鋼琴\n喜歡的風格：北歐\n不喜歡的風格：工業風\n風格補充：不要太暗/)
    await page.getByRole('button', { name: '建立案件' }).click()
    await expect(page).toHaveURL(/\/cases\/\d+$/)
    await expect(page.getByRole('heading', { name: caseName, level: 1 })).toBeVisible()
    return Number(new URL(page.url()).pathname.split('/').pop())
  })

  await test.step('condition and reference photos land in separate site logs', async () => {
    await page.goto(`/cases/${caseId}?tab=logs`)
    const log = page.getByRole('listitem').filter({ hasText: '新客需求調查附的現況照片（1 張）' })
    await expect(log).toBeVisible()
    await expect(log.getByRole('img', { name: `${taipeiToday()} 施工照片` })).toHaveCount(1)
    const references = page.getByRole('listitem').filter({ hasText: '新客需求調查附的喜歡風格參考照片（1 張）' })
    await expect(references.getByRole('img', { name: `${taipeiToday()} 施工照片` })).toHaveCount(1)
  })

  await test.step('prospect link is locked after the case is created', async () => {
    await prospectPage.reload()
    await expect(prospectPage.getByText(/設計師已經收到並依這份需求建立案件/)).toBeVisible()
    await expect(prospectPage.getByRole('button', { name: '修改內容' })).toHaveCount(0)
  })

  await prospect.close()
  expect(designerFailures).toEqual([])
  expect(prospectFailures).toEqual([])
})
