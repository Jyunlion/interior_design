import { expect, test } from './fixtures.ts'
import { logIn, openHome } from './designer.ts'
import { apiCall, expectNoSidewaysScroll, failedApiCalls, linkText, openClient, sendToLine, taipeiDaysFromToday, uniqueSuffix } from './journey.ts'

test('a crew who takes over never sees the dates or pay of the previous crew, and deleting the visit asks first', async ({ page, browser }) => {
  const suffix = uniqueSuffix()
  const [first, second, third] = [`阿強${suffix}`, `阿德${suffix}`, `阿土${suffix}`]
  const caseName = `E2E 換師傅 ${suffix}`
  const failures = failedApiCalls(page)
  await logIn(page)
  const { id: caseId } = await apiCall<{ id: number }>(page, 'POST', '/cases', { name: caseName })
  const visit = await apiCall<{ id: number }>(page, 'POST', `/cases/${caseId}/schedule`, {
    trade: '磁磚', crewName: first, crewPhone: '0912345678', startsOn: taipeiDaysFromToday(9), endsOn: taipeiDaysFromToday(9), agreedPay: 36000, dayRate: null, photoList: [],
  })
  const { token } = await apiCall<{ token: string }>(page, 'POST', `/schedule/${visit.id}/link`)
  const { client: crew, clientPage: crewPage } = await openClient(browser)
  await crewPage.goto(`/s/${token}`)
  await expect(crewPage.getByText('36,000').first()).toBeVisible()
  await crewPage.getByRole('button', { name: '可以進場，確認' }).click()
  await expect(crewPage.getByText('已確認進場')).toBeVisible()

  const row = page.locator(`#schedule-${visit.id}`)
  await test.step('the form names what starts over, and leaves the phone and pay behind', async () => {
    await page.goto(`/cases/${caseId}?tab=schedule`)
    await row.getByRole('button', { name: /^更多/ }).click()
    await row.getByRole('menuitem', { name: '改期、編輯' }).click()
    const form = page.locator('form').filter({ has: page.getByRole('button', { name: '儲存' }) })
    await form.getByLabel('師傅', { exact: true }).fill(second)
    await expect(form.getByRole('group', { name: '換師傅' })).toContainText(`換掉${first}：他手上的連結會停用`)
    await expect(form.getByLabel('師傅電話（選填）')).toHaveValue('')
    await expect(form.getByLabel('議定工錢（選填，NT$）')).toHaveValue('')
    await form.getByLabel('進場日').fill(taipeiDaysFromToday(4))
    await form.getByLabel('完成日（選填）').fill(taipeiDaysFromToday(4))
    await form.getByRole('button', { name: '儲存' }).click()
    await expect(row.getByText(second)).toBeVisible()
    await expect(row.getByText('日期改了，告訴師傅')).toHaveCount(0)
  })

  await test.step('the old link is closed and the new one starts clean', async () => {
    await crewPage.goto(`/s/${token}`)
    await expect(crewPage.getByText('連結已失效，請向設計師索取新連結')).toBeVisible()
    const next = await apiCall<{ token: string }>(page, 'POST', `/schedule/${visit.id}/link`)
    await crewPage.goto(`/s/${next.token}`)
    await expect(crewPage.getByRole('button', { name: '可以進場，確認' })).toBeVisible()
    await expect(crewPage.getByText(/日期改了|36,000/)).toHaveCount(0)
    await expect(crewPage.getByText(first)).toHaveCount(0)
  })

  await test.step('when the second crew cannot come either, a crew from the book answers a link and takes over', async () => {
    const contact = await apiCall<{ id: number }>(page, 'POST', '/crew-contacts', { name: third, trades: ['磁磚'], phone: '', lineId: '', note: '', aliases: [] })
    expect(contact.id).toBeGreaterThan(0)
    await row.getByRole('button', { name: /^更多/ }).click()
    await row.getByRole('menuitem', { name: '找別人來做' }).click()
    await expect(page.getByRole('heading', { name: '找別人來做' })).toBeVisible()
    await page.getByRole('button', { name: `就請${third}` }).click()
    await expect(page.getByText(`把進場通知傳給${third}`)).toBeVisible()
    await page.getByRole('button', { name: '復原' }).click()
    const ask = page.getByRole('link', { name: `傳 LINE 問${third}` })
    const question = await linkText(ask)
    expect(question).not.toContain(caseName)
    await sendToLine(ask)
    await expect(page.getByRole('listitem').filter({ hasText: third }).getByText(/問過，還沒回/)).toBeVisible()

    await crewPage.goto(/\/s\/[\w-]+/.exec(question)?.[0] ?? '')
    await expect(crewPage.getByText(caseName)).toHaveCount(0)
    await crewPage.getByRole('button', { name: '可以', exact: true }).click()
    await expect(crewPage.getByText('已回覆設計師「可以」')).toBeVisible()

    await openHome(page)
    await page.getByRole('link', { name: new RegExp(`磁磚 .*${third}可以來`) }).click()
    await page.getByRole('region', { name: '可以來' }).getByRole('button', { name: `就請${third}` }).click()
    await expect(page.getByText(`把進場通知傳給${third}`)).toBeVisible()
    await expect(page.getByRole('button', { name: '復原' })).toBeVisible()
    await expectNoSidewaysScroll(page)
    await sendToLine(page.getByRole('link', { name: '傳到 LINE' }))
    await expect(page.getByRole('button', { name: '復原' })).toHaveCount(0)
    await crewPage.reload()
    await expect(crewPage.getByText(/就麻煩您了/)).toBeVisible()
    await page.getByRole('link', { name: '看排程 ›' }).click()
    await expect(row.getByText(third)).toBeVisible()
  })

  await test.step('a visit the crew already claimed for is handed over in one step, and its claim stays with that crew', async () => {
    const claimed = await apiCall<{ id: number }>(page, 'POST', `/cases/${caseId}/schedule`, { trade: '磁磚', crewName: first, crewPhone: '', startsOn: taipeiDaysFromToday(20), endsOn: taipeiDaysFromToday(20), agreedPay: null, dayRate: null, photoList: [], sundayWork: true })
    const link = await apiCall<{ token: string }>(page, 'POST', `/schedule/${claimed.id}/link`)
    await apiCall(page, 'POST', `/share/${link.token}/crew-claims`, { name: first, amount: 5000, description: '訂金', photoIds: [] })
    await page.goto(`/schedule/${claimed.id}/stand-in`)
    await expect(page.getByRole('region', { name: '交給別人的日子' })).toContainText(`${first}回報過的請款都留在他那筆`)
    await page.getByRole('button', { name: `就請${third}` }).click()
    await expect(page.getByText(`把進場通知傳給${third}`)).toBeVisible()
    expect(page.url()).not.toContain(`/schedule/${claimed.id}/`)
    await page.getByRole('button', { name: `${third}電話確認了` }).click()
    await expect(page.getByText(`✓ 電話確認，${third}會來`)).toBeVisible()
    await expectNoSidewaysScroll(page)
    await page.getByRole('link', { name: `看${first}那筆 ›` }).click()
    await expect(page.getByRole('region', { name: '不用再進場的師傅' })).toContainText(/會留著：請款 NT\$\W*5,000/)
  })

  await test.step('deleting the visit asks first', async () => {
    await row.getByRole('button', { name: /^更多/ }).click()
    await row.getByRole('menuitem', { name: '刪除' }).click()
    const asked = page.getByRole('alertdialog', { name: `刪除磁磚・${third} 的排程` })
    await expect(asked).toContainText('師傅手上的進場連結會失效')
    await asked.getByRole('button', { name: '不刪除' }).click()
    await expect(row).toBeVisible()
    await row.getByRole('button', { name: /^更多/ }).click()
    await row.getByRole('menuitem', { name: '刪除' }).click()
    await asked.getByRole('button', { name: '確定刪除' }).click()
    await expect(row).toHaveCount(0)
  })

  expect(failures).toEqual([])
  await crew.close()
})
