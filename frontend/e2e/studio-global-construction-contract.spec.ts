import { expect, test } from './fixtures.ts'
import { accessibilityChecker } from './accessibility.ts'
import { logIn } from './designer.ts'
import { brokenNumbers, collidingText, textUnderToggle } from './unbroken.ts'
import { apiCall, expectNoSidewaysScroll, failedApiCalls, openClient, openFold, seedConfirmedQuote, signOnPad, uniqueSuffix } from './journey.ts'

const items = [
  { trade: '水電', name: '廚房專用迴路', unit: '處', quantity: 3, unitPrice: 3600 },
  { trade: '木作', name: '全室系統櫃與收納', unit: '式', quantity: 1, unitPrice: 989200 },
]
const total = 1_000_000

test.use({ contextOptions: { reducedMotion: 'reduce' } })

test('the signed quote becomes a contract the client reads during the review period, signs and prints', async ({ page, browser }) => {
  test.slow()
  const caseName = `E2E 林宅合約 ${uniqueSuffix()}`
  const failures = failedApiCalls(page)
  await logIn(page)
  const originalStudio = await (await page.request.get('/api/studio')).json()
  const { client, clientPage, clientFailures } = await openClient(browser)

  try {
    await apiCall(page, 'PUT', '/studio', { ...originalStudio, name: '木與光設計', phone: '0912-000-111', taxId: '', address: '台北市信義區松仁路 1 號' })
    const caseId = await seedConfirmedQuote(page, caseName, items, '台北市大安區和平東路二段一百二十三巷四十五弄六號十二樓之三')
    const { token: progressToken } = await apiCall<{ token: string }>(page, 'POST', `/cases/${caseId}/progress-link`)

    await test.step('the contract starts from the signed quote and lists what is missing', async () => {
      await page.goto(`/cases/${caseId}?tab=quotes`)
      await expect(page.getByRole('button', { name: '做工程合約書' })).toBeVisible()
      await page.getByRole('button', { name: '做工程合約書' }).click()
      await expect(page.getByRole('heading', { name: '工程合約書（第 1 版）' })).toBeVisible()
      await expect(page.getByRole('button', { name: /格沒填/ })).toBeVisible()
      await expect(page.getByRole('region', { name: '立約雙方' }).getByRole('link', { name: '填統一編號' })).toBeVisible()
      await page.getByRole('link', { name: '填預計開工日' }).click()
      await page.getByLabel('預計開工', { exact: true }).fill('2027-01-04')
      await page.getByLabel(/^預計完工/).fill('2027-04-05')
      await page.getByRole('button', { name: '儲存' }).click()
      await expect(page.getByRole('heading', { name: '工程合約書（第 1 版）' })).toBeVisible()
      await expect(page.getByRole('region', { name: '合約重點' })).toContainText('2027/4/5')
      await expect(page.getByRole('link', { name: '填預計完工日' })).toHaveCount(0)
    })

    await apiCall(page, 'PUT', `/cases/${caseId}/payments`, {
      milestones: [
        { name: '開工前', amount: 200000 },
        { name: '木作進場', amount: 300000 },
        { name: '油漆進場', amount: 300000 },
        { name: '驗收', amount: 200000 },
      ],
    })

    await test.step('the designer changes a number and a clause, which are kept', async () => {
      await page.reload()
      await page.getByRole('button', { name: '和施工地址相同' }).click()
      await page.getByLabel('審閱期（天）').fill('3')
      await expect(page.getByText('審閱期 3 天，範本至少 7 天')).toBeVisible()
      await page.getByLabel('審閱期（天）').fill('7')
      await page.getByRole('button', { name: '改第 1 條工程範圍' }).click()
      await page.getByLabel('第 1 條內容').fill('依附件的報價單施工，窗簾和家具不在合約內。')
      await expect(page.getByText(/已自動儲存/)).toBeVisible()
      await page.reload()
      await expect(page.getByRole('region', { name: '第 1 條 工程範圍' })).toContainText('依附件的報價單施工，窗簾和家具不在合約內。')
      await accessibilityChecker(page).check('工程合約書編輯')
      await expectNoSidewaysScroll(page, 'contract editor')
      await page.setViewportSize({ width: 360, height: 640 })
      await page.getByRole('button', { name: '改第 1 條工程範圍' }).click()
      await expectNoSidewaysScroll(page, 'contract editor at 360')
      await page.setViewportSize({ width: 390, height: 844 })
      await page.getByRole('button', { name: '傳給業主' }).click()
      await expect(page.getByRole('region', { name: '業主連結' })).toBeVisible()
      await expect(page.getByText(/^業主 .+起可以簽名。$/)).toBeVisible()
    })

    const href = (await page.getByRole('link', { name: '預覽業主畫面' }).getAttribute('href')) ?? ''
    const contractPath = new URL(href, page.url()).pathname
    const sign = clientPage.getByRole('button', { name: '我同意並簽約' })

    await test.step('during the review period the client reads and asks but cannot sign yet', async () => {
      await clientPage.goto(`/s/${progressToken}`)
      await clientPage.getByRole('link', { name: /工程合約書/ }).first().click()
      await expect(clientPage).toHaveURL(new RegExp(`${contractPath}$`))
      await expect(clientPage.getByText(/^審閱期到 .+起在這裡簽名。$/)).toBeVisible()
      await expect(clientPage.getByRole('region', { name: '合約重點' })).toContainText('NT$ 1,000,000')
      await expect(clientPage.getByText('依附件的報價單施工，窗簾和家具不在合約內。')).toBeVisible()
      await expect(sign).toHaveCount(0)
      await accessibilityChecker(clientPage).check('工程合約書業主頁')
    })

    await test.step('the designer takes it back, drops the review period and sends the same version again', async () => {
      await page.getByRole('button', { name: '收回來改' }).click()
      await page.getByRole('button', { name: '確定收回' }).click()
      await page.getByLabel('審閱期（天）').fill('0')
      await page.getByRole('button', { name: '傳給業主' }).click()
      await expect(page.getByRole('region', { name: '業主連結' })).toBeVisible()
    })

    await test.step('the page stays readable with large text, then the client signs by hand', async () => {
      await clientPage.goto((await page.getByRole('link', { name: '預覽業主畫面' }).getAttribute('href')) ?? '')
      await expect(sign).toBeVisible()
      for (const width of [360, 390]) {
        await clientPage.setViewportSize({ width, height: 640 })
        for (const pressed of ['false', 'true']) {
          await expect(clientPage.getByRole('button', { name: '字放大' })).toHaveAttribute('aria-pressed', pressed)
          await expectNoSidewaysScroll(clientPage, `contract at ${width}, large text ${pressed}`)
          expect.soft(await brokenNumbers(clientPage), `numbers at ${width}, large text ${pressed}`).toEqual([])
          expect.soft(await collidingText(clientPage), `text at ${width}, large text ${pressed}`).toEqual([])
          expect.soft(await textUnderToggle(clientPage), `header at ${width}, large text ${pressed}`).toEqual([])
          await clientPage.getByRole('button', { name: '字放大' }).click()
        }
      }
      await clientPage.setViewportSize({ width: 390, height: 844 })
      await clientPage.getByLabel('您的姓名').fill('林小姐')
      await signOnPad(clientPage)
      await sign.click()
      await expect(clientPage.getByText(/林小姐 已於 .+ 簽名/)).toBeInViewport()
    })

    await test.step('the signed contract is locked, printable and kept with the other documents', async () => {
      await page.reload()
      await expect(page.getByRole('img', { name: '林小姐 的簽名' })).toBeVisible()
      await expect(page.getByRole('button', { name: '收回來改' })).toHaveCount(0)
      await page.emulateMedia({ media: 'print' })
      await expect(page.getByRole('button', { name: '列印／存成 PDF' })).toBeHidden()
      await expect(page.getByText('木與光設計').last()).toBeVisible()
      await expect(page.getByText('依附件的報價單施工，窗簾和家具不在合約內。')).toBeVisible()
      await page.emulateMedia({ media: null })
      await page.goto(`/cases/${caseId}?tab=quotes`)
      await expect(page.getByRole('link', { name: /^工程合約書 業主已簽名/ })).toBeVisible()
      await page.goto(`/search?q=${encodeURIComponent(`${caseName} 合約`)}`)
      await expect(page.getByRole('region', { name: '工程合約書' }).getByRole('link')).toContainText('NT$ 1,000,000')
      await clientPage.goto(`/s/${progressToken}`)
      await openFold(clientPage, '報價與變更紀錄')
      await expect(clientPage.getByRole('link', { name: /工程合約書（第 1 版）/ })).toBeVisible()
    })

    await test.step('the next case starts from the wording of this one', async () => {
      const nextCase = await seedConfirmedQuote(page, `E2E 下一案 ${uniqueSuffix()}`, items)
      const next = await apiCall<{ facts: { total: number }; clientAddress: string; clauses: { body: string }[] }>(page, 'POST', `/cases/${nextCase}/construction-contracts`)
      expect(next.clauses[0].body).toBe('依附件的報價單施工，窗簾和家具不在合約內。')
      expect([next.facts.total, next.clientAddress]).toEqual([total, ''])
    })
  } finally {
    await apiCall(page, 'PUT', '/studio', originalStudio)
  }

  await client.close()
  expect(failures).toEqual([])
  expect(clientFailures).toEqual([])
})
