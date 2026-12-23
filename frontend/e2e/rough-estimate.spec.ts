import { expect, test } from './fixtures.ts'
import { createIntakeLink, leadRow, logIn, skipStudioGateIfShown } from './designer.ts'
import { apiCall, failedApiCalls, openClient, uniqueSuffix } from './journey.ts'

test('a new client gets a price range at the first meeting, and the quote is compared with it before it is sent', async ({ page, browser }) => {
  const name = `概算${uniqueSuffix()}`
  const failures = failedApiCalls(page)
  await logIn(page)
  const intakePath = await createIntakeLink(page, name)
  await apiCall(page, 'PUT', `/share/${intakePath.split('/').at(-1)}/intake`, {
    contactName: name, phone: '0912345678', address: '', areaPing: 28.5, budget: 900000, budgetText: '', houseType: 'resale', spaces: '', finishBy: '',
    lifestyle: { adults: 0, children: 0, elders: 0, pets: [], cooking: '', storage: [], keepItems: [], keepNote: '', stylesLiked: [], stylesDisliked: [], styleNote: '' },
    photoIds: [], referencePhotoIds: [],
  })

  await test.step('designer goes from the filled intake straight to the estimate', async () => {
    await page.goto('/intakes')
    await leadRow(page, name).getByRole('link', { name: `建案抓概算：${name}` }).click()
    await expect(page.getByLabel('案件名稱')).toHaveValue(name)
    await page.getByRole('button', { name: '建立案件' }).click()
    await expect(page.getByRole('heading', { name: '概算（第 1 版）' })).toBeVisible()
    await expect(page.getByLabel('坪數')).toHaveValue('28.5')
    await expect(page.getByRole('button', { name: '中古屋' })).toHaveAttribute('aria-pressed', 'true')
  })
  const caseId = Number(/cases\/(\d+)/.exec(page.url())?.[1])

  await test.step('designer fills the range and sends it', async () => {
    const lines = page.locator('.estimate-line')
    for (let left = await lines.count(); left > 1; left -= 1) {
      await lines.last().getByRole('button', { name: /改成不包含$/ }).click()
      await expect(lines).toHaveCount(left - 1)
    }
    await page.getByLabel(/最低金額$/).fill('700000')
    await page.getByLabel(/最高金額$/).fill('70000')
    await expect(page.getByRole('alert').filter({ hasText: '最高金額不能比最低少' })).toBeInViewport()
    await expect(page.locator('.estimate-bar')).toContainText('0～0')
    await page.getByLabel(/最高金額$/).fill('1000000')
    if (await page.getByLabel(/加 5% 營業稅/).isChecked()) {
      await page.getByLabel(/加 5% 營業稅/).uncheck()
    }
    await expect(page.getByRole('region', { name: '概算範圍與業主預算' })).toContainText('最高會超出預算 NT$ 100,000')
    await page.getByRole('button', { name: '傳給業主' }).click()
    await skipStudioGateIfShown(page, page.getByRole('region', { name: '業主連結' }))
  })

  const href = (await page.getByRole('link', { name: '預覽業主畫面' }).getAttribute('href')) ?? ''
  const { client, clientPage, clientFailures } = await openClient(browser)

  await test.step('client reads what it covers and that it is not a quote', async () => {
    await clientPage.goto(new URL(href, page.url()).pathname)
    await expect(clientPage.getByText('這是概算，不是報價')).toBeInViewport()
    await expect(clientPage.getByText('NT$ 700,000～1,000,000').first()).toBeVisible()
    await expect(clientPage.getByRole('region', { name: '不包含哪些' })).toContainText('家電')
    await expect(clientPage.getByRole('region', { name: '什麼會讓費用改變' })).toBeVisible()
    await expect(clientPage.getByLabel('您的姓名')).toHaveCount(0)
    await expect(clientPage.getByText('900,000')).toHaveCount(0)
    await page.goto('/intakes')
    await expect(leadRow(page, name)).toContainText('概算已傳')
    await expect(leadRow(page, name)).toContainText('概算 NT$ 700,000～1,000,000')
  })

  await test.step('a quote above the range warns before it goes out', async () => {
    const quote = await apiCall<{ id: number }>(page, 'POST', `/cases/${caseId}/quotes`)
    await apiCall(page, 'PUT', `/quotes/${quote.id}`, {
      items: [{ trade: '木作', name: '系統櫃', unit: '組', quantityMilli: 1000, unitPrice: 1200000, brandModel: '', note: '' }], terms: '', discount: 0, taxRate: 0,
    })
    await page.goto(`/quotes/${quote.id}`)
    await expect(page.getByRole('region', { name: '和概算比較' })).toContainText('超出最高 NT$ 200,000（20%）')
    await page.getByRole('button', { name: '送給業主確認' }).click()
    const notice = page.getByRole('alert').filter({ hasText: '這份報價比第 1 版概算的最高' })
    await skipStudioGateIfShown(page, notice)
    await expect(notice).toBeInViewport()
    await notice.getByRole('button', { name: '照樣傳' }).click()
    await page.getByRole('button', { name: '照樣傳' }).click()
    const note = page.getByLabel(/LINE 訊息會附這段說明/)
    await expect(note).toHaveValue(/^這份報價 NT\$ 1,200,000（未稅），比先前概算的最高 NT\$ 1,000,000 多 NT\$ 200,000。/)
    await note.fill('多了系統櫃，差 20 萬')
    await expect(page.getByRole('link', { name: '傳到 LINE' }).first()).toHaveAttribute('href', new RegExp(encodeURIComponent('多了系統櫃，差 20 萬')))
    const quoteHref = (await page.getByRole('link', { name: '預覽業主畫面' }).getAttribute('href')) ?? ''
    await clientPage.goto(new URL(quoteHref, page.url()).pathname)
    await expect(clientPage.getByText('先前傳給您的概算是 NT$ 700,000～1,000,000（未稅），金額以這份報價為準。')).toBeVisible()
    await clientPage.getByRole('link', { name: '看當時的概算' }).click()
    await expect(clientPage.getByText('這是概算，不是報價')).toBeVisible()
  })

  await test.step('withdrawing closes the client link', async () => {
    await page.goto(`/cases/${caseId}/estimate`)
    await page.getByRole('button', { name: '撤回修改' }).click()
    await page.getByRole('button', { name: '確定撤回' }).click()
    await expect(page.getByRole('button', { name: '傳給業主' })).toBeVisible()
    expect(clientFailures).toEqual([])
    await clientPage.reload()
    await expect(clientPage.getByText('這是概算，不是報價')).toHaveCount(0)
  })
  expect(failures).toEqual([])
  await client.close()
})
