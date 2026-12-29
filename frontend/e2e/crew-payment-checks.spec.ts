import { expect, test } from './fixtures.ts'
import { logIn } from './designer.ts'
import { apiCall, failedApiCalls, openClient, openFold, seedConfirmedQuote, taipeiDaysFromToday, taipeiToday, uniqueSuffix } from './journey.ts'

const items = [
  { trade: '水電', name: '全室配線', unit: '式', quantity: 1, unitPrice: 200000, unitCost: 158000 },
  { trade: '木作', name: '天花板', unit: '式', quantity: 1, unitPrice: 100000, unitCost: 60000 },
]

test('a claim above the agreed pay is checked before it is recorded, and the margin says which materials are missing', async ({ page, browser }) => {
  const suffix = uniqueSuffix()
  const caseName = `E2E 核對請款 ${suffix}`
  const crewName = `阿明${suffix}`
  const designerFailures = failedApiCalls(page)
  await logIn(page)
  const caseId = await seedConfirmedQuote(page, caseName, items, '台北市中山區民權東路 96 號')
  const [startsOn, endsOn] = [taipeiToday(), taipeiDaysFromToday(3)]
  const visit = await apiCall<{ id: number }>(page, 'POST', `/cases/${caseId}/schedule`, { trade: '水電', crewName, crewPhone: '', startsOn, endsOn, note: '', sundayWork: true, agreedPay: null, dayRate: null })
  const { token } = await apiCall<{ token: string }>(page, 'POST', `/schedule/${visit.id}/link`)
  const { client, clientPage, clientFailures } = await openClient(browser)
  const claimFold = clientPage.getByRole('region', { name: '請款', exact: true })
  const section = page.getByRole('region', { name: '師傅請款' })
  const check = section.getByRole('group', { name: '和議定工錢核對' })

  await test.step('without an agreed amount the claim says there is nothing to compare', async () => {
    const early = await apiCall<{ crew: { claims: { id: number }[] } }>(page, 'POST', `/share/${token}/crew-claims`, { name: crewName, amount: 3000, description: '材料', photoIds: [], resubmittedFrom: null })
    await page.goto(`/cases/${caseId}#crew-claims`)
    await expect(check).toContainText('還沒議定工錢，沒有金額可以核對。')
    await apiCall(page, 'POST', `/share/${token}/crew-claims/${early.crew.claims[0].id}/withdraw`)
  })

  await test.step('the crew asks for more than agreed', async () => {
    await apiCall(page, 'POST', `/schedule/${visit.id}/work-orders`, {
      extra: false, basedOn: 0, mode: 'lump', lumpSum: 158000, withMaterials: false, startsOn, endsOn, payment: 'on_finish', paymentNote: '', note: '',
      lines: [{ name: '全室配線', space: '', unit: '式', quantityMilli: 1000, unitPrice: 0, sourceKey: '' }],
    })
    await apiCall(page, 'POST', `/share/${token}/crew-claims`, { name: crewName, amount: 160000, description: '水電工錢', photoIds: [], resubmittedFrom: null })
  })

  await test.step('the designer sees the agreed amount and the excess on the card', async () => {
    await page.goto(`/cases/${caseId}?tab=expenses`)
    await page.goto(`/cases/${caseId}#crew-claims`)
    await expect(check).toContainText('議定工錢158,000')
    await expect(check).toContainText(/這筆之前還可請 NT\$.158,000/)
    await expect(check.getByText('這筆超過 NT$ 2,000')).toBeVisible()
    await section.getByRole('button', { name: '記成支出' }).click()
    await expect(section.getByLabel('金額（NT$）')).toHaveValue('')
  })

  await test.step('meanwhile the crew withdraws it, so it can no longer be recorded', async () => {
    await clientPage.goto(`/s/${token}`)
    await openFold(clientPage, '請款')
    await claimFold.getByRole('button', { name: '撤回請款 NT$ 160,000' }).click()
    await claimFold.getByRole('button', { name: '確定撤回' }).click()
    await expect(claimFold.getByRole('listitem').filter({ hasText: '水電工錢' }).getByText('已撤回')).toBeVisible()
    await section.getByRole('button', { name: /照師傅請的記/ }).click()
    await section.getByRole('button', { name: '確定記成支出' }).click()
    await expect(section.getByText('師傅剛撤回或修改了這筆請款，請看最新的請款')).toBeVisible()
    await expect(section.getByRole('button', { name: '記成支出' })).toHaveCount(0)
  })

  await test.step('the crew sends it again and then corrects the description of the waiting claim', async () => {
    const row = claimFold.getByRole('listitem').filter({ hasText: '水電工錢' })
    await row.getByRole('button', { name: '修改後重送' }).click()
    await claimFold.getByRole('button', { name: '送給設計師核對' }).click()
    await claimFold.getByRole('alertdialog', { name: '送出前確認' }).getByRole('button', { name: '還是要送' }).click()
    await claimFold.getByRole('button', { name: '修改請款 NT$ 160,000' }).click()
    const form = claimFold.getByRole('form', { name: '修改請款' })
    await form.getByLabel(/明細/).fill('水電工錢含追加')
    await form.getByRole('button', { name: '送出修改' }).click()
    await expect(form).toHaveCount(0)
    await expect(claimFold.getByRole('listitem').filter({ hasText: '水電工錢含追加' }).getByText('待核對')).toBeVisible()
  })

  await test.step('the designer records the agreed amount on purpose', async () => {
    await page.reload()
    await section.getByRole('button', { name: '記成支出' }).click()
    await section.getByRole('button', { name: /照議定的記/ }).click()
    await expect(section.getByLabel('金額（NT$）')).toHaveValue('158000')
    await section.getByRole('button', { name: '超過議定的工錢' }).click()
    await section.getByRole('button', { name: '確定記成支出' }).click()
    await expect(section.getByText(/記成支出 NT\$.158,000：超過議定的工錢/)).toBeVisible()
    await clientPage.reload()
    await openFold(clientPage, '請款')
    await expect(claimFold.getByText(/設計師核對後記 NT\$.158,000：超過議定的工錢/)).toBeVisible()
    await expect(claimFold.getByRole('row', { name: '議定工錢 158,000 158,000 0 158,000' })).toBeVisible()
    await expect(claimFold.getByRole('button', { name: '回報請款' })).toHaveCount(0)
    await expect(claimFold.getByRole('button', { name: '有額外的工作要請款' })).toBeVisible()
    await page.goto(`/cases/${caseId}?tab=schedule`)
    await expect(page.getByText('議定工錢 NT$ 158,000・師傅已請 NT$ 158,000・還可請 NT$ 0')).toBeVisible()
  })

  await test.step('the margin says the materials are not in it yet', async () => {
    await page.goto(`/cases/${caseId}?tab=expenses`)
    const headline = page.locator('#profit summary')
    await expect(headline).toContainText('預估毛利 最多 NT$ 82,000（27.3%）')
    await expect(headline).toContainText('還缺 1 個工種的材料費')
    await headline.click()
    await expect(page.locator('#profit').getByRole('listitem').filter({ hasText: '水電' })).toContainText('材料費還沒記齊：不含料')
    await apiCall(page, 'POST', `/cases/${caseId}/expenses`, {
      spentOn: taipeiToday(), payee: '大同水電材料行', trade: '水電', amount: 20000, note: '', paid: true, paidOn: taipeiToday(), photoIds: [], reimbursable: false, expectedPayOn: '', invoiceNo: '',
    })
    await page.reload()
    await expect(headline).toContainText('預估毛利 NT$ 62,000（20.7%）')
    await expect(headline).not.toContainText('材料費')
  })

  await client.close()
  expect(designerFailures.filter((failure) => !failure.includes('/record'))).toEqual([])
  expect(clientFailures).toEqual([])
})
