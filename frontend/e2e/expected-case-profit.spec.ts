import { expect, test } from './fixtures.ts'
import { homeTask, logIn, openHome } from './designer.ts'
import { apiCall, failedApiCalls, seedConfirmedQuote, taipeiToday, uniqueSuffix } from './journey.ts'

const items = [
  { trade: '水電', name: '全室配線', unit: '式', quantity: 1, unitPrice: 200000, unitCost: 120000 },
  { trade: '木作', name: '天花板', unit: '式', quantity: 1, unitPrice: 100000, unitCost: 60000 },
  { trade: '油漆', name: '全室粉刷', unit: '式', quantity: 1, unitPrice: 50000, unitCost: 30000 },
]

function crew(trade: string, crewName: string, agreedPay: number) {
  return { trade, crewName, crewPhone: '', startsOn: taipeiToday(), endsOn: taipeiToday(), note: '', sundayWork: true, agreedPay, dayRate: null }
}

test('the designer sees what a case will still earn, is warned once when it drops below target, and reads why', async ({ page }) => {
  const suffix = uniqueSuffix()
  const caseName = `E2E 毛利宅 ${suffix}`
  const electrician = `阿明${suffix}`
  const designerFailures = failedApiCalls(page)
  await logIn(page)
  const caseId = await seedConfirmedQuote(page, caseName, items, '台北市中山區民權東路 93 號')
  const fold = page.locator('#profit')
  const headline = fold.locator('summary')

  await test.step('right after signing the margin follows the quoted costs', async () => {
    await page.goto(`/cases/${caseId}?tab=expenses`)
    await expect(headline).toContainText('預估毛利 NT$ 140,000（40%）')
    await expect(headline).toContainText('現在一樣')
  })

  await test.step('agreed pay above the quoted cost lowers it before anything is paid', async () => {
    await apiCall(page, 'POST', `/cases/${caseId}/schedule`, crew('水電工程', electrician, 210000))
    await page.reload()
    await expect(headline).toContainText('預估毛利 NT$ 50,000（14.3%）')
    await expect(headline).toContainText('水電超出預算 NT$ 90,000')
  })

  await test.step('paying part of the agreed amount does not count it twice', async () => {
    await apiCall(page, 'POST', `/cases/${caseId}/expenses`, {
      spentOn: taipeiToday(), payee: electrician, trade: '水電', amount: 80000, note: '', paid: true, paidOn: taipeiToday(), photoIds: [], reimbursable: false, expectedPayOn: '', invoiceNo: '',
    })
    await page.reload()
    await expect(headline).toContainText('預估毛利 NT$ 50,000（14.3%）')
  })

  await test.step('home warns once and opens the breakdown', async () => {
    await openHome(page)
    await homeTask(page, caseName, '預估毛利剩 14.3%，低於目標 20%').click()
    await expect(fold).toHaveAttribute('open', '')
    const trades = fold.getByRole('region', { name: '各工種成本' })
    await expect(trades.getByRole('listitem').filter({ hasText: '水電' })).toContainText('已記支出 NT$ 80,000、談好還沒請款 NT$ 130,000')
    await expect(trades.getByRole('listitem').filter({ hasText: '木作' })).toContainText('先用報價成本 NT$ 60,000')
    await expect(fold.getByRole('region', { name: '和簽約時比' })).toContainText('成本比預估多')
    await openHome(page)
    await expect(homeTask(page, caseName, '預估毛利')).toHaveCount(0)
  })

  expect(designerFailures).toEqual([])
})
