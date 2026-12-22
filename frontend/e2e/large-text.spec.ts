import { expect, test } from './fixtures.ts'
import { logIn } from './designer.ts'
import { apiCall, designAgreementInput, openClient, seedSentQuote, taipeiDaysFromToday, taipeiToday, uniqueSuffix } from './journey.ts'

const address = '台北市大安區和平東路二段一百二十三巷四十五弄六號十二樓之三'
const widths = [360, 390]

test('share pages stay inside the screen with large text on at 360 and 390', async ({ page, browser }) => {
  const suffix = uniqueSuffix()
  await logIn(page)
  const { caseId, shareToken: quoteToken } = await seedSentQuote(
    page,
    `E2E 超長名稱的林宅全室裝修工程 ${suffix}`,
    [
      { trade: '水電', name: '廚房專用迴路與插座整體更新含壁面開槽', unit: '處', quantity: 3, unitPrice: 3600 },
      { trade: '木作', name: '客廳造型天花板含間接照明', unit: '坪', quantity: 10, unitPrice: 8000 },
    ],
    { address },
  )
  await apiCall(page, 'POST', `/share/${encodeURIComponent(quoteToken)}/confirm`, { name: '林美華' })
  const progress = await apiCall<{ token: string }>(page, 'POST', `/cases/${caseId}/progress-link`)
  const order = await apiCall<{ id: number }>(page, 'POST', `/cases/${caseId}/change-orders`, {
    title: '拆除後發現給水管老舊需更換',
    reason: '更換給水管，主臥線板取消',
    items: [{ trade: '水電', name: '更換老舊給水管含防水處理', unit: '式', quantityMilli: 1000, unitPrice: 12000, brandModel: '', note: '' }],
    photoIds: [],
    extraDays: 2,
    replyDays: 3,
  })
  const sentOrder = await apiCall<{ shareToken: string }>(page, 'POST', `/change-orders/${order.id}/send`)
  const assignment = await apiCall<{ id: number }>(page, 'POST', `/cases/${caseId}/schedule`, {
    trade: '水電',
    crewName: `阿川${suffix}`,
    crewPhone: '',
    startsOn: taipeiToday(),
    endsOn: taipeiDaysFromToday(3),
    note: '停車在後巷，請走側門進場並先通知管理室',
    sundayWork: true,
    agreedPay: 65000,
    dayRate: null,
  })
  const crew = await apiCall<{ token: string }>(page, 'POST', `/schedule/${assignment.id}/link`)
  const contact = await apiCall<{ id: number }>(page, 'POST', '/crew-contacts', { name: `阿川${suffix}`, trades: ['水電'], phone: '', lineId: '', note: '', aliases: [] })
  const schedule = await apiCall<{ token: string }>(page, 'POST', `/crew-contacts/${contact.id}/schedule-link`)

  const agreement = await apiCall<{ id: number }>(page, 'POST', `/cases/${caseId}/design-agreements`)
  await apiCall(page, 'PUT', `/design-agreements/${agreement.id}`, designAgreementInput)
  const sentAgreement = await apiCall<{ shareToken: string }>(page, 'POST', `/design-agreements/${agreement.id}/send`)

  const links = { 進度: progress.token, 報價確認: quoteToken, 變更單簽認: sentOrder.shareToken, 設計委託單: sentAgreement.shareToken, 師傅連結: crew.token, 我的行程: schedule.token }
  const { client, clientPage } = await openClient(browser)

  for (const [name, token] of Object.entries(links)) {
    for (const width of widths) {
      await clientPage.setViewportSize({ width, height: 844 })
      await clientPage.goto(`/s/${token}`)
      const toggle = clientPage.getByRole('button', { name: '字放大' })
      await expect(toggle).toBeVisible()
      if ((await toggle.getAttribute('aria-pressed')) !== 'true') {
        await toggle.click()
      }
      await expect(toggle).toHaveAttribute('aria-pressed', 'true')
      expect(await clientPage.evaluate(() => getComputedStyle(document.documentElement).fontSize)).toBe('20px')
      const box = await toggle.boundingBox()
      expect(box?.width ?? 0).toBeGreaterThanOrEqual(44)
      expect(box?.height ?? 0).toBeGreaterThanOrEqual(44)
      const overflow = await clientPage.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
      expect(overflow, `${name} at ${width}`).toBeLessThanOrEqual(0)
    }
  }

  await clientPage.reload()
  await expect(clientPage.getByRole('button', { name: '字放大' })).toHaveAttribute('aria-pressed', 'true')
  await client.close()
})
