import { expect, test } from './fixtures.ts'
import { logIn } from './designer.ts'
import { brokenNumbers, collidingText, textUnderToggle } from './unbroken.ts'
import { apiCall, designAgreementInput, estimateInput, openClient, seedSentQuote, taipeiDaysFromToday, taipeiToday, uniqueSuffix } from './journey.ts'

const address = '台北市大安區和平東路二段一百二十三巷四十五弄六號十二樓之三'
const widths = [360, 390]
const quoteTotal = 3 * 3_600 + 10 * 85_333 + 1_234_567 + 12_345_678

test('share pages stay inside the screen and keep numbers whole at 360 and 390', async ({ page, browser }) => {
  test.slow()
  const suffix = uniqueSuffix()
  await logIn(page)
  const { caseId, shareToken: quoteToken } = await seedSentQuote(
    page,
    `E2E 超長名稱的林宅全室裝修工程 ${suffix}`,
    [
      { trade: '水電', name: '廚房專用迴路與插座整體更新含壁面開槽', unit: '處', quantity: 3, unitPrice: 3600 },
      { trade: '木作', name: '客廳造型天花板含間接照明', unit: '坪', quantity: 10, unitPrice: 85333 },
      { trade: '木作', name: '全室系統櫃與收納', unit: '式', quantity: 1, unitPrice: 1234567 },
      { trade: '石材', name: '大理石地坪與電視牆', unit: '式', quantity: 1, unitPrice: 12345678 },
    ],
    { address },
  )
  await apiCall(page, 'POST', `/share/${encodeURIComponent(quoteToken)}/confirm`, { name: '林美華' })
  const progress = await apiCall<{ token: string }>(page, 'POST', `/cases/${caseId}/progress-link`)
  const order = await apiCall<{ id: number }>(page, 'POST', `/cases/${caseId}/change-orders`, {
    title: '拆除後發現給水管老舊需更換',
    reason: '更換給水管，主臥線板取消',
    items: [{ trade: '水電', name: '更換老舊給水管含防水處理', unit: '式', quantityMilli: 1000, unitPrice: 12345678, brandModel: '', note: '' }],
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
    agreedPay: 12345678,
    dayRate: null,
  })
  const crew = await apiCall<{ token: string }>(page, 'POST', `/schedule/${assignment.id}/link`)
  await apiCall(page, 'POST', `/schedule/${assignment.id}/work-orders`, {
    extra: false, basedOn: 0, mode: 'unit', lumpSum: 0, withMaterials: true, startsOn: taipeiToday(), endsOn: taipeiDaysFromToday(3), payment: 'installments', paymentNote: '進場付三成、開槽配管完成付四成、完工驗收付三成', note: '清運另計，面板業主自備',
    lines: [{ name: '廚房專用迴路與插座整體更新含壁面開槽', space: '廚房與後陽台', unit: '處', quantityMilli: 144678, unitPrice: 85333, sourceKey: '', changeOrderNumber: 0 }],
  })
  const contact = await apiCall<{ id: number }>(page, 'POST', '/crew-contacts', { name: `阿川${suffix}`, trades: ['水電'], phone: '', lineId: '', note: '', aliases: [] })
  const schedule = await apiCall<{ token: string }>(page, 'POST', `/crew-contacts/${contact.id}/schedule-link`)
  const asked = await apiCall<{ requests: { quotes: { shareToken: string }[] }[] }>(page, 'POST', `/cases/${caseId}/crew-prices`, {
    trade: '水電', location: '台北市大安區・12樓・沒電梯', note: '停車在後巷，請走側門進場並先通知管理室', crewContactIds: [contact.id],
    lines: [{ name: '廚房專用迴路與插座整體更新含壁面開槽', spec: '國際牌星光系列雙插附接地', space: '廚房與後陽台', unit: '處', quantityMilli: 1234500 }],
  })
  const crewPrice = asked.requests[0].quotes[0].shareToken
  await apiCall(page, 'POST', `/share/${crewPrice}/crew-price`, { mode: 'unit', lines: [{ lineId: 1, unitPrice: 85333, declined: false }], lumpSum: 0, withMaterials: true, validUntil: '', remark: '不含面板', submit: false, seen: [] })

  const agreement = await apiCall<{ id: number }>(page, 'POST', `/cases/${caseId}/design-agreements`)
  await apiCall(page, 'PUT', `/design-agreements/${agreement.id}`, designAgreementInput)
  const sentAgreement = await apiCall<{ shareToken: string }>(page, 'POST', `/design-agreements/${agreement.id}/send`)

  const estimate = await apiCall<{ id: number }>(page, 'POST', `/cases/${caseId}/estimates`)
  await apiCall(page, 'PUT', `/estimates/${estimate.id}`, { ...estimateInput, lines: estimateInput.lines.map((line) => ({ ...line, low: line.low * 25, high: line.high * 25 })) })
  const sentEstimate = await apiCall<{ shareToken: string }>(page, 'POST', `/estimates/${estimate.id}/send`)

  await apiCall(page, 'POST', `/cases/${caseId}/needs`, { needs: [{ space: '客廳', text: '靠窗要放得下 240 公分三人沙發', priority: 'must', sourceKey: '' }, { space: '主臥', text: '更衣室', priority: 'budget', sourceKey: '' }] })
  await apiCall(page, 'POST', `/cases/${caseId}/outlets`, { outlets: [{ space: '客廳', kind: '雙插', quantity: 12, heightCm: 110, purpose: '電視櫃後面與沙發兩側各留一組', note: '面板用黑色' }] })
  const outletsShare = await apiCall<{ shareToken: string }>(page, 'POST', `/cases/${caseId}/outlets/share`)
  await apiCall(page, 'POST', `/cases/${caseId}/cabinets`, { cabinets: [{ space: '玄關', name: '鞋櫃', kind: '系統櫃', form: '高櫃', widthCm: 120, depthCm: 40, heightCm: null, toCeiling: true, door: '進口木紋對花鋼刷面板含溝縫把手', board: 'F1 低甲醛木心板貼波麗', hardware: '緩衝鉸鏈、抽屜', interior: '', note: '避開總開關與對講機，留雨傘瀝水盤', holds: 'shoes' }] })
  const cabinetsShare = await apiCall<{ shareToken: string }>(page, 'POST', `/cases/${caseId}/cabinets/share`)
  const needsShare = await apiCall<{ shareToken: string }>(page, 'POST', `/cases/${caseId}/needs/share`)

  await apiCall(page, 'POST', `/cases/${caseId}/design-steps`, { name: '施工圖', dueOn: taipeiDaysFromToday(5), kind: 'drawings', done: false })
  const planned = await apiCall<{ milestones: { id: number }[] }>(page, 'PUT', `/cases/${caseId}/payments`, {
    milestones: [
      { name: '簽約款', amount: 1234567 },
      { name: '尾款', amount: quoteTotal - 1_234_567 },
    ],
  })
  const [first, last] = planned.milestones
  await apiCall(page, 'POST', `/payments/${first.id}/request`)
  await apiCall(page, 'POST', `/payments/${first.id}/paid`, { paidAmount: 1000000, paidOn: taipeiToday(), receiptNo: '', method: 'transfer', accountLast5: '' })
  const payment = await apiCall<{ shareToken: string }>(page, 'POST', `/payments/${last.id}/request`)
  await apiCall(page, 'POST', `/cases/${caseId}/selections`, { location: '主浴', item: '面盆龍頭', spec: '霧黑', note: '', trade: '水電', photoIds: [], priceDelta: 12345678 })
  const selections = await apiCall<{ token: string }>(page, 'POST', `/cases/${caseId}/selections-link`)
  await apiCall(page, 'POST', `/cases/${caseId}/expenses`, { spentOn: taipeiToday(), payee: `阿川${suffix}`, trade: '水電', amount: 12345678, note: '', photoIds: [], paid: false, paidOn: '' })
  const statement = await apiCall<{ token: string }>(page, 'POST', `/crew-contacts/${contact.id}/statement-link`)
  const settlement = await apiCall<{ shareToken: string }>(page, 'POST', `/cases/${caseId}/settlement`)
  const peer = await apiCall<{ token: string }>(page, 'POST', `/cases/${caseId}/peer-link`)

  const intake = await apiCall<{ token: string }>(page, 'POST', '/client-intakes', { label: `陳小姐與陳先生信義區老屋全室翻新${suffix}`, note: '' })

  const links = { 需求調查: intake.token, 同業唯讀: peer.token, 請款: payment.shareToken, 選材: selections.token, 師傅對帳單: statement.token, 結算單: settlement.shareToken, 進度: progress.token, 報價確認: quoteToken, 變更單簽認: sentOrder.shareToken, 設計委託單: sentAgreement.shareToken, 概算: sentEstimate.shareToken, 需求清單: needsShare.shareToken, 開關插座表: outletsShare.shareToken, 櫃體表: cabinetsShare.shareToken, 師傅連結: crew.token, 我的行程: schedule.token, 師傅詢價: crewPrice }
  const { client, clientPage } = await openClient(browser)
  await clientPage.route('**/api/share/*', async (route) => {
    const response = await route.fetch()
    const view = await response.json()
    await route.fulfill({ response, json: { ...view, studio: { name: '林設計', phone: '0912-345-678', lineId: 'lin.design.studio', bankName: '台灣銀行', bankAccount: '012-345-678-901-23', accountName: '林設計', taxId: '12345678', address } } })
  })

  for (const [name, token] of Object.entries(links)) {
    for (const width of widths) {
      await clientPage.setViewportSize({ width, height: 844 })
      await clientPage.goto(`/s/${token}`)
      await expect(clientPage.locator('.studio-footer')).toBeVisible()
      expect.soft(await brokenNumbers(clientPage), `${name} at ${width}, normal text`).toEqual([])
      expect.soft(await textUnderToggle(clientPage), `${name} at ${width}, normal text, header under the button`).toEqual([])
      const toggle = clientPage.getByRole('button', { name: '字放大' })
      await expect(toggle).toBeVisible()
      if ((await toggle.getAttribute('aria-pressed')) !== 'true') {
        await toggle.click()
      }
      await expect(toggle).toHaveAttribute('aria-pressed', 'true')
      await expect.poll(() => clientPage.evaluate(() => getComputedStyle(document.documentElement).fontSize)).toBe('20px')
      const box = await toggle.boundingBox()
      expect(box?.width ?? 0).toBeGreaterThanOrEqual(44)
      expect(box?.height ?? 0).toBeGreaterThanOrEqual(44)
      expect.soft(await textUnderToggle(clientPage), `${name} at ${width}, header under the button`).toEqual([])
      const overflow = await clientPage.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
      expect.soft(overflow, `${name} at ${width}`).toBeLessThanOrEqual(0)
      await clientPage.locator('details').evaluateAll((folds) => folds.forEach((fold) => fold.setAttribute('open', '')))
      expect.soft(await brokenNumbers(clientPage), `${name} at ${width}`).toEqual([])
      expect.soft(await collidingText(clientPage), `${name} at ${width}`).toEqual([])
      await toggle.click()
    }
  }

  await clientPage.getByRole('button', { name: '字放大' }).click()
  await clientPage.reload()
  await expect(clientPage.getByRole('button', { name: '字放大' })).toHaveAttribute('aria-pressed', 'true')
  await client.close()
})
