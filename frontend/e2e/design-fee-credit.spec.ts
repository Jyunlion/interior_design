import { expect, test } from './fixtures.ts'
import { logIn, skipStudioGateIfShown } from './designer.ts'
import { apiCall, designAgreementInput, failedApiCalls, openClient, signOnPad, uniqueSuffix } from './journey.ts'

const items = [{ trade: '木作', name: '全室木作', unit: '式', quantityMilli: 1000, unitPrice: 1000000, brandModel: '', note: '' }]
const milestones = [
  { name: '簽約', amount: 315000 },
  { name: '木作完成', amount: 420000 },
  { name: '完工驗收', amount: 315000 },
]

test('the agreed design fee credit goes from the agreement to the quote, installments and settlement once', async ({ page, browser }) => {
  const designerFailures = failedApiCalls(page)
  await logIn(page)
  const { id: caseId } = await apiCall<{ id: number }>(page, 'POST', '/cases', { name: `E2E 折抵 ${uniqueSuffix()}`, clientName: '周小姐', clientPhone: '', address: '', startOn: '', areaPing: 30 })
  const agreement = await apiCall<{ id: number }>(page, 'POST', `/cases/${caseId}/design-agreements`)
  await apiCall(page, 'PUT', `/design-agreements/${agreement.id}`, { ...designAgreementInput, feeMode: 'lump', lumpSum: 100000 })
  const { client, clientPage, clientFailures } = await openClient(browser)
  const clientLink = async () => {
    const href = (await page.getByRole('link', { name: '預覽業主畫面' }).getAttribute('href')) ?? ''
    return new URL(href, page.url()).pathname
  }

  await test.step('designer promises half of the fee and the client reads it before signing', async () => {
    await page.goto(`/design-agreements/${agreement.id}`)
    await page.getByRole('button', { name: '折幾 %' }).click()
    await page.getByLabel('折抵設計費的 %').fill('50')
    await expect(page.getByText(/工程報價可折抵 NT\$ 50,000/)).toBeVisible()
    await page.getByRole('button', { name: '傳給業主' }).click()
    await skipStudioGateIfShown(page, page.getByRole('region', { name: '業主連結' }))
    await clientPage.goto(await clientLink())
    const credit = clientPage.getByRole('region', { name: '之後簽工程約，設計費可折抵' })
    await expect(credit).toContainText('NT$ 50,000')
    await expect(credit).toContainText('整個案子只折抵一次')
    await clientPage.getByLabel('您的姓名').fill('周小姐')
    await signOnPad(clientPage)
    await clientPage.getByRole('button', { name: '我同意並委託設計' }).click()
    await expect(clientPage.getByText(/周小姐 已於 .+ 簽名/)).toBeVisible()
  })

  await test.step('designer is reminded, then deducts it in one tap', async () => {
    const quote = await apiCall<{ id: number }>(page, 'POST', `/cases/${caseId}/quotes`)
    await apiCall(page, 'PUT', `/quotes/${quote.id}`, { items, terms: '', discount: 0, taxRate: 5 })
    await apiCall(page, 'PUT', `/cases/${caseId}/payments`, { milestones })
    await page.goto(`/quotes/${quote.id}?case=${caseId}`)
    await expect(page.getByText('可折抵設計費 NT$ 50,000')).toBeVisible()
    await page.getByRole('button', { name: '送給業主確認' }).click()
    await skipStudioGateIfShown(page, page.getByText(/這份報價還沒折抵。/))
    await page.getByRole('button', { name: '折抵設計費' }).click()
    await expect(page.getByText('設計費折抵 −NT$ 50,000')).toBeVisible()
    await expect(page.locator('.action-bar__total')).toContainText('NT$ 997,500')
    await page.getByRole('alert', { name: '傳之前對一次' }).getByRole('button', { name: '傳給業主', exact: true }).click()
    await expect(page.getByText('已產生確認連結，傳給業主即可')).toBeVisible()
    const line = (await page.getByRole('link', { name: '傳到 LINE' }).first().getAttribute('href')) ?? ''
    const message = new URL(line).searchParams.get('text') ?? decodeURIComponent(line)
    expect(message).toContain('總計 NT$ 997,500（含 5% 營業稅 NT$ 47,500）')
    expect(message).toContain('這個總計已扣掉設計費折抵 NT$ 50,000，不用再另外扣。')
  })

  await test.step('client sees the credit on its own line and signs', async () => {
    await clientPage.goto(await clientLink())
    await expect(clientPage.getByRole('row', { name: '設計費折抵 -NT$ 50,000' })).toBeVisible()
    await expect(clientPage.getByRole('row', { name: '營業稅 5% NT$ 47,500' })).toBeVisible()
    await expect(clientPage.getByRole('row', { name: '合計（含稅） NT$ 997,500' })).toBeVisible()
    await expect(clientPage.getByText(/還沒付的設計費 NT\$ 105,000 仍照委託單各期付款/)).toBeVisible()
    await clientPage.getByLabel('您的姓名').fill('周小姐')
    await signOnPad(clientPage)
    await clientPage.getByRole('button', { name: '我確認這份報價' }).click()
    await expect(clientPage.getByText(/周小姐 已於 .+ 確認/)).toBeVisible()
  })

  await test.step('installments and the settlement deduct it exactly once', async () => {
    const response = await page.request.get(`/api/cases/${caseId}/payments`)
    const payments = (await response.json()) as { milestones: { amount: number }[] }
    expect(payments.milestones.map((milestone) => milestone.amount)).toEqual([299250, 399000, 299250])
    await page.goto(`/cases/${caseId}/settlement`)
    const row = (label: string) => page.locator('.statement__row').filter({ hasText: label })
    await expect(row('設計費折抵')).toContainText('-NT$ 50,000')
    await expect(row('結算工程總價').first()).toContainText('NT$ 997,500')
    await expect(row('設計費合計')).toContainText('NT$ 105,000')
  })

  await client.close()
  expect(designerFailures).toEqual([])
  expect(clientFailures).toEqual([])
})
