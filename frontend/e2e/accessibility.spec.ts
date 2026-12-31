import type { Page } from '@playwright/test'
import { expect, test } from './fixtures.ts'
import { accessibilityChecker } from './accessibility.ts'
import { logIn, openAddItems, openSelection } from './designer.ts'
import { apiCall, designAgreementInput, estimateInput, openClient, openOrder, showAllMaterials, seedConfirmedQuote, seedSentQuote, taipeiDaysFromToday, taipeiToday, uniqueSuffix } from './journey.ts'

const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64')

type Id = { id: number }
type Link = { token: string }
type Shared = { shareToken: string }

const quoteItems = [
  { trade: '水電', name: '廚房專用迴路', unit: '處', quantity: 3, unitPrice: 3600 },
  { trade: '木作', name: '客廳造型天花板', unit: '坪', quantity: 10, unitPrice: 8000 },
]

test.use({ contextOptions: { reducedMotion: 'reduce' } })

async function raiseAQuotedPrice(page: Page, suffix: string) {
  const priced = { trade: '泥作', name: `貼磚${suffix}`, unit: '坪', unitPrice: 5000, brandModel: '', unitCost: 3600 }
  const quoted = await apiCall<Id>(page, 'POST', '/cases', { name: `調價的案子${suffix}` })
  const quote = await apiCall<Id>(page, 'POST', `/cases/${quoted.id}/quotes`)
  await apiCall(page, 'PUT', `/quotes/${quote.id}`, { items: [priced, { ...priced, unitPrice: 5600 }].map((line) => ({ ...line, quantityMilli: 12000 })) })
  const { id } = await apiCall<Id>(page, 'POST', '/catalog', priced)
  await apiCall(page, 'PUT', `/catalog/${id}`, { ...priced, unitPrice: 5800, unitCost: 4200 })
  await page.evaluate((item) => localStorage.setItem('pricesToCheck', JSON.stringify({ items: [item] })), { id, price: 5000, cost: 3600 })
}

test('main designer pages and share pages have no serious or critical WCAG 2.2 AA violations', async ({ page, browser }) => {
  test.slow()
  const suffix = uniqueSuffix()
  const crewName = `阿川${suffix}`
  const designer = accessibilityChecker(page)
  await page.route('**/api/health', (route) => route.fulfill({ json: { siteLabel: '測試站' } }))
  await page.goto('/login')
  await expect(page.getByText('測試站：資料僅供測試，不是正式資料')).toBeVisible()
  await designer.check('登入頁與測試站橫幅')
  await page.unroute('**/api/health')
  await logIn(page)
  const { client, clientPage } = await openClient(browser)
  const shared = accessibilityChecker(clientPage)
  const openShared = (name: string, token: string) => shared.open(name, `/s/${token}`)
  const { caseId, shareToken: quoteToken } = await seedSentQuote(page, `E2E 無障礙 ${suffix}`, quoteItems, { address: '台北市大安區和平東路一段 1 號' })

  await test.step('quote waiting for the client', async () => {
    await openShared('報價分享頁', quoteToken)
  })
  await apiCall(page, 'POST', `/share/${encodeURIComponent(quoteToken)}/confirm`, { name: '林美華' })

  const orderInput = {
    title: '拆除後發現給水管老舊需更換',
    reason: '拆除後才看到',
    items: [{ trade: '水電', name: '更換給水管', unit: '式', quantityMilli: 1000, unitPrice: 12000, brandModel: '', note: '' }],
    photoIds: [],
    extraDays: 2,
    replyDays: 3,
  }
  const sentOrder = await apiCall<Id>(page, 'POST', `/cases/${caseId}/change-orders`, orderInput)
  const { shareToken: orderToken } = await apiCall<Shared>(page, 'POST', `/change-orders/${sentOrder.id}/send`)
  const draftOrder = await apiCall<Id>(page, 'POST', `/cases/${caseId}/change-orders`, { ...orderInput, title: '主臥加插座' })
  const draftQuote = await apiCall<Id>(page, 'POST', `/cases/${caseId}/quotes`, { copyFromQuoteId: null, includeApprovedChanges: false })
  await apiCall(page, 'PUT', `/quotes/${draftQuote.id}`, { items: quoteItems.map(({ quantity, ...item }) => ({ ...item, quantityMilli: quantity * 1000, brandModel: '', note: '' })), terms: '', discount: 0 })
  const { milestones } = await apiCall<{ milestones: Id[] }>(page, 'PUT', `/cases/${caseId}/payments`, { milestones: [{ name: '簽約', amount: 60000 }, { name: '尾款', amount: 30800 }] })
  const { shareToken: paymentToken } = await apiCall<Shared>(page, 'POST', `/payments/${milestones[0].id}/request`)
  const assignment = await apiCall<Id>(page, 'POST', `/cases/${caseId}/schedule`, { trade: '水電', crewName, crewPhone: '', startsOn: taipeiToday(), endsOn: taipeiDaysFromToday(3), note: '請走側門', sundayWork: true, agreedPay: 65000, dayRate: null })
  const { token: crewToken } = await apiCall<Link>(page, 'POST', `/schedule/${assignment.id}/link`)
  const contact = await apiCall<Id>(page, 'POST', '/crew-contacts', { name: crewName, trades: ['水電'], phone: '', lineId: '', note: '', aliases: [] })
  const { token: scheduleToken } = await apiCall<Link>(page, 'POST', `/crew-contacts/${contact.id}/schedule-link`)
  const { token: statementToken } = await apiCall<Link>(page, 'POST', `/crew-contacts/${contact.id}/statement-link`)
  const asked = await apiCall<{ requests: { quotes: Shared[] }[] }>(page, 'POST', `/cases/${caseId}/crew-prices`, { trade: '水電', location: '台北市大安區', note: '請先看現場', lines: [{ name: '廚房專用迴路', spec: '', space: '', unit: '處', quantityMilli: 3000 }], crewContactIds: [contact.id] })
  const crewPriceToken = asked.requests[0].quotes[0].shareToken
  const uploaded = await page.request.post(`/api/cases/${caseId}/photos`, { multipart: { photo: { name: 'pipes.png', mimeType: 'image/png', buffer: png } } })
  expect(uploaded.ok()).toBe(true)
  const photo = (await uploaded.json()) as Id
  await apiCall(page, 'POST', `/cases/${caseId}/site-logs`, { logDate: taipeiToday(), summary: '水電配管完成', concealedWork: true, photoIds: [photo.id] })
  const { id: inspirationId } = await apiCall<Id>(page, 'POST', `/photos/${photo.id}/inspiration`, { room: 'kitchen' })
  await apiCall(page, 'PUT', `/cases/${caseId}/measurements`, { items: [{ name: '客廳', lengthCm: 420, widthCm: 360, heightCm: 280, note: '' }] })
  await apiCall(page, 'POST', `/cases/${caseId}/punch-items`, { location: '廚房', description: '插座蓋板歪斜', trade: '水電', photoIds: [] })
  await apiCall(page, 'POST', `/cases/${caseId}/selections`, { location: '浴室', item: '壁磚', spec: '霧面灰', note: '', photoIds: [] })
  await apiCall(page, 'POST', `/cases/${caseId}/todos`, { title: '確認插座位置', dueOn: taipeiToday(), forClient: false })
  await apiCall(page, 'POST', '/catalog', { trade: '水電', name: `插座迴路${suffix}`, unit: '處', unitPrice: 1800, brandModel: '', unitCost: null })
  await apiCall(page, 'POST', `/cases/${caseId}/material-orders`, { item: `水龍頭${suffix}`, vendor: '大同建材', note: '', trade: '', orderedOn: taipeiDaysFromToday(-9), expectedOn: taipeiDaysFromToday(-2) })
  const material = await apiCall<Id>(page, 'POST', '/materials', { trade: '泥作', name: `地磚${suffix}`, spec: '霧面灰', vendor: '大同建材', vendorContact: '0912-345-678', price: 1800, unit: '坪', note: '', photoIds: [] })
  await apiCall(page, 'POST', '/borrowed-samples', { vendor: `冠軍建材${suffix}`, returnOn: taipeiToday(), caseId, selectionId: 0, materialId: material.id, samples: [{ name: '灰色霧面磚', photoId: 0 }, { name: '米色亮面磚', photoId: 0 }] })
  const [bare, finish] = await Promise.all(['bare.png', 'finish.png'].map(async (name) => (await (await page.request.post(`/api/cases/${caseId}/photos`, { multipart: { photo: { name, mimeType: 'image/png', buffer: png } } })).json()) as Id))
  await apiCall(page, 'POST', `/cases/${caseId}/site-logs`, { logDate: taipeiToday(), summary: '廚房完成', concealedWork: false, photoIds: [bare.id, finish.id] })
  const work = await apiCall<Id>(page, 'POST', '/portfolio/works', {
    caseId, title: `留給餐桌的光${suffix}`, styles: ['nordic'], areaPing: 28, district: '台北市大安區', story: '餐桌有了窗。',
    items: [{ photo: { id: 0, casePhotoId: finish.id, inspirationId: 0 }, before: { id: 0, casePhotoId: bare.id, inspirationId: 0 }, space: '廚房', cover: true }],
  })
  await apiCall(page, 'POST', `/portfolio/works/${work.id}/publish`, { agreedBy: '林小姐', agreedOn: taipeiToday(), agreedHow: 'line' })
  const { token: portfolioToken } = await apiCall<Link>(page, 'POST', '/portfolio/link')
  const { token: progressToken } = await apiCall<Link>(page, 'POST', `/cases/${caseId}/progress-link`)
  const { token: selectionsToken } = await apiCall<Link>(page, 'POST', `/cases/${caseId}/selections-link`)
  const { token: acceptanceToken } = await apiCall<Link>(page, 'POST', `/cases/${caseId}/acceptance-link`)
  const { token: intakeToken } = await apiCall<Link>(page, 'POST', '/client-intakes', { label: `陳小姐${suffix}`, note: '' })

  const agreement = await apiCall<Id>(page, 'POST', `/cases/${caseId}/design-agreements`)
  await apiCall(page, 'PUT', `/design-agreements/${agreement.id}`, designAgreementInput)
  await test.step('design agreement draft', async () => {
    await designer.open('設計委託單編輯', `/design-agreements/${agreement.id}`)
  })
  const { shareToken: agreementToken } = await apiCall<Shared>(page, 'POST', `/design-agreements/${agreement.id}/send`)

  const estimate = await apiCall<Id>(page, 'POST', `/cases/${caseId}/estimates`)
  await apiCall(page, 'PUT', `/estimates/${estimate.id}`, estimateInput)
  await test.step('estimate draft', async () => {
    await designer.open('概算編輯', `/cases/${caseId}/estimate`)
  })
  const { shareToken: estimateToken } = await apiCall<Shared>(page, 'POST', `/estimates/${estimate.id}/send`)

  await apiCall(page, 'POST', `/cases/${caseId}/needs`, { needs: [{ space: '客廳', text: '大收納櫃', priority: 'must', sourceKey: '' }, { space: '主臥', text: '更衣室', priority: 'want', sourceKey: '' }, { space: '主臥', text: '投影機', priority: 'budget', sourceKey: '' }] })
  const { shareToken: needsToken } = await apiCall<Shared>(page, 'POST', `/cases/${caseId}/needs/share`)

  await apiCall(page, 'POST', `/cases/${caseId}/outlets`, { outlets: [{ space: '廚房', kind: '專用迴路', quantity: 1, heightCm: 110, purpose: '電鍋', note: '靠窗側' }, { space: '主臥', kind: '雙插', quantity: 2, heightCm: null, purpose: '床頭', note: '' }] })
  const { shareToken: outletsToken } = await apiCall<Shared>(page, 'POST', `/cases/${caseId}/outlets/share`)

  await apiCall(page, 'POST', `/cases/${caseId}/cabinets`, { cabinets: [{ space: '玄關', name: '鞋櫃', kind: '系統櫃', form: '高櫃', widthCm: 120, depthCm: 40, heightCm: null, toCeiling: true, door: '平光白', board: 'E1 塑合板', hardware: '緩衝鉸鏈、抽屜', interior: '', note: '避開總開關', holds: 'shoes' }] })
  const { shareToken: cabinetsToken } = await apiCall<Shared>(page, 'POST', `/cases/${caseId}/cabinets/share`)
  await apiCall(page, 'POST', `/cases/${caseId}/lights`, { lights: [{ space: '主臥', kind: '嵌燈', quantity: 4, lengthCm: null, watts: 9, kelvin: 3000, purpose: '天花', model: '', hole: '9.5 公分', note: '' }, { space: '客廳', kind: '燈條', quantity: 1, lengthCm: 320, watts: 10, kelvin: 3000, purpose: '間接光', model: '', hole: '', note: '可調光' }] })
  const { shareToken: lightsToken } = await apiCall<Shared>(page, 'POST', `/cases/${caseId}/lights/share`)
  await apiCall(page, 'POST', `/cases/${caseId}/doors`, { doors: [{ space: '主臥', kind: '房間門', place: '', quantity: 1, widthCm: 90, heightCm: 210, opening: '單開', swing: '往內推，鉸鏈在左', finish: '木紋美耐板', lock: '水平鎖', stopper: '地上門止', note: '' }, { space: '廚房', kind: '推拉門', place: '', quantity: 1, widthCm: 160, heightCm: 210, opening: '推拉', swing: '', finish: '', lock: '', stopper: '', note: '' }] })
  const { shareToken: doorsToken } = await apiCall<Shared>(page, 'POST', `/cases/${caseId}/doors/share`)
  await apiCall(page, 'POST', `/cases/${caseId}/aircons`, { aircons: [{ space: '主臥', kind: '壁掛式', place: '床尾上方', quantity: 1, coolingW: 3600, outdoor: '後陽台', drain: '自然排水', power: '220V 專用迴路', alsoCools: '', westSun: true, topFloor: false, note: '' }, { space: '廚房', kind: '吊隱式', place: '', quantity: 1, coolingW: null, outdoor: '', drain: '', power: '', alsoCools: '餐廳', westSun: false, topFloor: false, note: '' }] })
  const { shareToken: airconsToken } = await apiCall<Shared>(page, 'POST', `/cases/${caseId}/aircons/share`)
  await apiCall(page, 'POST', `/cases/${caseId}/client-items/ask-sizes`, { names: ['冰箱', '床'] })

  await test.step('outlet list', async () => {
    await designer.open('開關插座表', `/cases/${caseId}/outlets`)
  })

  await test.step('light list', async () => {
    await designer.open('燈具表', `/cases/${caseId}/lights`)
    await page.getByRole('button', { name: /^燈條/ }).click()
    await designer.check('燈具表展開一項')
  })

  await test.step('door schedule', async () => {
    await designer.open('室內門表', `/cases/${caseId}/doors`)
    await page.getByRole('button', { name: /^推拉門/ }).click()
    await designer.check('室內門表展開一項')
  })

  await test.step('air conditioning plan', async () => {
    await designer.open('冷氣配置表', `/cases/${caseId}/aircons`)
    await page.getByRole('button', { name: /^吊隱式/ }).click()
    await designer.check('冷氣配置表展開一項')
  })

  await test.step('cabinet table', async () => {
    await designer.open('櫃體表', `/cases/${caseId}/cabinets`)
    await page.getByRole('button', { name: /鞋櫃/ }).click()
    await designer.check('櫃體表展開一座')
    await page.getByRole('button', { name: '更多：櫃體表' }).click()
    await designer.check('櫃體表的更多選單')
    await designer.open('收納夠不夠', `/cases/${caseId}/storage`)
    await page.getByRole('button', { name: '大人多一位' }).click()
    await designer.check('收納夠不夠算出結果')
  })

  await test.step('finish schedule', async () => {
    await designer.open('面材表', `/cases/${caseId}/surfaces`)
    await page.getByRole('button', { name: /^牆面/ }).click()
    await designer.check('面材表展開一面')
  })

  await apiCall(page, 'POST', `/cases/${caseId}/furnishings`, { space: '客廳', names: ['沙發', '地毯'], clientBuys: false })
  await test.step('soft furnishings', async () => {
    await designer.open('軟裝採購', `/cases/${caseId}/furnishings`)
    await page.getByRole('button', { name: /^沙發/ }).click()
    await designer.check('軟裝採購展開一件')
    await page.getByRole('button', { name: '＋ 列要買的' }).click()
    await designer.check('軟裝採購列要買的')
  })

  await test.step('needs list', async () => {
    await designer.open('需求清單', `/cases/${caseId}/needs`)
    await page.getByRole('button', { name: /大收納櫃/ }).click()
    await designer.check('需求清單展開一項')
  })

  await test.step('designer pages', async () => {
    await designer.open('概算已傳', `/cases/${caseId}/estimate`)
    await designer.open('確認紀錄', `/cases/${caseId}/history`)
    await page.getByRole('button', { name: /第 1 版報價/ }).first().click()
    await designer.check('確認紀錄看一筆內容')
    await designer.open('首頁', '/')
    await page.getByRole('button', { name: '快速新增' }).click()
    await expect(page.getByRole('button', { name: '寫日誌' })).toBeEnabled()
    await designer.check('快速新增')
    await page.getByRole('button', { name: '寫日誌' }).click()
    await designer.check('快速新增記日誌')
    await page.getByRole('button', { name: '回到快速新增' }).click()
    await page.getByRole('button', { name: '記支出' }).click()
    await designer.check('快速新增記支出')
    for (const tab of ['design', 'quotes', 'design-agreement', 'design-steps', 'proposals', 'changes', 'meetings', 'payments', 'expenses', 'deposits', 'logs', 'schedule', 'selections', 'documents', 'punch']) {
      await designer.open(`案件頁 ${tab}`, `/cases/${caseId}?tab=${tab}`)
    }
    await designer.open('一項選材', `/cases/${caseId}?tab=selections`)
    await openSelection(page, '浴室・壁磚')
    await designer.check('一項選材')
    const colors = [{ name: '橡木', hex: '#c8a27a' }]
    const scheme = (name: string) => ({ name, description: '', sections: [{ name: '客廳', description: '採光留給沙發區', colors, items: [{ photoId: photo.id, title: '布沙發', spec: '', reaction: 'like' }] }] })
    const board = await apiCall<{ id: number }>(page, 'POST', `/cases/${caseId}/proposals`, { title: '客廳風格', designerNote: '', options: [scheme('木質'), scheme('純白')] })
    await designer.open('設計提案簡報', `/proposals/${board.id}/present`)
    for (const [name, steps] of [['照片', 1], ['比較', 2], ['選方案', 1]] as const) {
      for (let step = 0; step < steps; step++) {
        await page.keyboard.press('ArrowRight')
      }
      await designer.check(`設計提案簡報的${name}`)
    }
    await page.getByRole('button', { name: '選這個：純白' }).click()
    await designer.check('設計提案簡報的當面選定')
    await page.getByRole('button', { name: '確定選定' }).click()
    await expect(page.getByText('當面選定', { exact: true })).toBeVisible()
    await designer.open('設計提案當面選定', `/proposals/${board.id}`)
    const { shareToken: proposalToken } = (await (await page.request.get(`/api/proposals/${board.id}`)).json()) as Shared
    await openShared('設計提案分享頁', proposalToken)
    await clientPage.getByRole('button', { name: '看大圖：布沙發' }).first().click()
    await shared.check('設計提案分享頁看大圖')
    await designer.open('新增案件', '/cases/new')
    await designer.open('報價編輯', `/quotes/${draftQuote.id}`)
    await page.getByText('師傅報價', { exact: true }).click()
    await page.getByRole('button', { name: '貼上師傅傳的' }).click()
    const pasted = page.getByRole('region', { name: '貼上師傅傳的報價' })
    await pasted.getByLabel('哪位師傅傳的').selectOption(String(contact.id))
    await pasted.getByLabel('師傅傳的文字').fill('專用迴路 3處 3500\n弱電箱 5000\n窗框另計\n老闆好')
    await designer.check('貼上師傅傳的報價')
    await pasted.getByRole('button', { name: '一項一項看' }).click()
    await designer.check('一項一項看師傅傳的報價')
    await pasted.getByRole('button', { name: '改原文' }).click()
    await pasted.getByRole('button', { name: '取消' }).click()
    await page.getByRole('button', { name: '再問別的工種' }).click()
    await designer.check('報價編輯的師傅報價與詢價表單')
    await openAddItems(page)
    await designer.check('報價編輯的加項目面板')
    await designer.open('試算到預算內先問總價', `/quotes/${draftQuote.id}/trial`)
    await page.getByLabel(/業主說最多多少/).fill('8')
    await page.getByRole('button', { name: '開始試算' }).click()
    await page.getByRole('button', { name: /^客廳造型天花板/ }).click()
    await page.getByRole('button', { name: /^改便宜/ }).click()
    await page.getByRole('button', { name: '9 折' }).click()
    await designer.check('試算到預算內展開一項和毛利')
    await designer.open('變更單編輯', `/change-orders/${draftOrder.id}`)
    await designer.open('新增變更單', `/cases/${caseId}/change-orders/new`)
    await designer.open('丈量', `/cases/${caseId}/measurements`)
    await page.getByRole('button', { name: /^客廳/ }).click()
    await page.getByRole('button', { name: '＋ 加空間' }).click()
    await designer.check('丈量展開一個空間')
    await designer.open('空間總覽', `/cases/${caseId}/spaces`)
    await page.getByRole('link', { name: /^客廳/ }).click()
    await designer.check('一個空間')
    await page.getByRole('button', { name: '＋ 加一項' }).click()
    await page.getByRole('button', { name: '開關插座', exact: true }).click()
    await designer.check('一個空間的加一項')
    await designer.open('材質板', `/cases/${caseId}/board`)
    await designer.open('到場清單', `/cases/${caseId}/site-visit`)
    await designer.open('排一趟去挑', `/cases/${caseId}/showroom?plan`)
    await apiCall(page, 'PUT', `/cases/${caseId}/showroom-trip`, { day: taipeiToday(), stops: ['磁磚行'], items: [{ location: '客浴', item: '壁磚', stop: '磁磚行' }] })
    await designer.open('今天去挑', `/cases/${caseId}/showroom`)
    await designer.open('施工日誌表單', `/cases/${caseId}/site-logs/new`)
    await designer.open('報價項目庫', '/catalog')
    await page.getByRole('button', { name: '批次調價' }).click()
    await page.getByRole('button', { name: '廠商漲價（調成本）' }).click()
    await page.getByLabel(/調整幅度/).fill('8')
    await expect(page.getByRole('list', { name: '要調的項目' }).getByRole('checkbox').first()).toBeChecked()
    await designer.check('項目庫批次調價')
    await page.getByRole('region', { name: '批次調價' }).getByRole('button', { name: '取消' }).click()
    await raiseAQuotedPrice(page, suffix)
    await designer.open('調價後的報價', '/catalog/price-check')
    await expect(page.getByText(`調價的案子${suffix}`)).toBeVisible()
    await designer.open('還沒到場的料', '/materials')
    await showAllMaterials(page)
    await openOrder(page.getByRole('listitem'), `水龍頭${suffix}`)
    await designer.check('還沒到場的料展開動作')
    await designer.open('材料庫', '/catalog/materials')
    await designer.open('借來的樣品', '/catalog/materials/samples')
    await designer.open('記借來的樣品', '/catalog/materials/samples?item=new')
    await designer.open('材料編輯', `/catalog/materials/${material.id}`)
    await designer.open('靈感圖庫', '/catalog/inspiration')
    await designer.open('靈感照片', `/catalog/inspiration?photo=${inspirationId}`)
    await page.getByRole('button', { name: '編輯標籤' }).click()
    await designer.check('靈感照片編輯標籤')
    await designer.open('靈感圖庫加照片', '/catalog/inspiration/new')
    await designer.open('作品集', '/catalog/portfolio')
    await designer.open('傳作品集', '/catalog/portfolio?send=new')
    await designer.open('作品編輯', `/catalog/portfolio/${work.id}`)
    await designer.open('新作品', '/catalog/portfolio/new')
    await designer.open('搜尋', `/search?q=${suffix}`)
    await designer.open('洽談中的客人', '/intakes')
    await designer.open('設計中的案件', '/design-board')
  })

  await test.step('share pages', async () => {
    await openShared('變更單分享頁', orderToken)
    await openShared('設計委託單分享頁', agreementToken)
    await openShared('概算分享頁', estimateToken)
    await openShared('需求清單分享頁', needsToken)
    await clientPage.getByRole('button', { name: '＋ 補上沒列到的需求' }).click()
    await shared.check('需求清單補充')
    await openShared('開關插座表分享頁', outletsToken)
    await clientPage.getByRole('button', { name: '寫備註：廚房：專用迴路（電鍋）' }).click()
    await shared.check('開關插座表寫備註')
    await openShared('燈具表分享頁', lightsToken)
    await openShared('室內門表分享頁', doorsToken)
    await openShared('冷氣配置表分享頁', airconsToken)
    await openShared('櫃體表分享頁', cabinetsToken)
    await openShared('師傅詢價分享頁', crewPriceToken)
    await openShared('請款分享頁', paymentToken)
    await clientPage.getByRole('button', { name: '我已匯款' }).click()
    await shared.check('請款分享頁的匯款回報')
    await openShared('進度分享頁', progressToken)
    await clientPage.locator('details').evaluateAll((folds) => folds.forEach((fold) => fold.setAttribute('open', '')))
    await shared.check('進度分享頁全部展開')
    await clientPage.getByRole('button', { name: '填寫：冰箱' }).click()
    await shared.check('進度分享頁填家電尺寸')
    await openShared('師傅進場', crewToken)
    await clientPage.getByRole('button', { name: /回報完工/ }).click()
    await shared.check('師傅進場的完工回報')
    await openShared('師傅行程', scheduleToken)
    await openShared('師傅對帳單', statementToken)
    await openShared('選材分享頁', selectionsToken)
    await openShared('驗收分享頁', acceptanceToken)
    await clientPage.getByRole('button', { name: '拍照圈給設計師' }).click()
    await shared.check('驗收分享頁加一處要修的')
    await openShared('作品集分享頁', portfolioToken)
    await shared.open('作品分享頁', `/s/${portfolioToken}?w=${work.id}`)
    await openShared('需求調查', intakeToken)
    await clientPage.getByText('生活習慣與喜歡的風格（選填）').click()
    await clientPage.getByRole('button', { name: '北歐' }).first().click()
    await shared.check('需求調查的選填部分')
    await openShared('已確認的報價分享頁', quoteToken)
  })

  await client.close()
})

test('money, crew and studio pages have no serious or critical WCAG 2.2 AA violations', async ({ page }) => {
  test.slow()
  const suffix = uniqueSuffix()
  const crewName = `阿川${suffix}`
  const designer = accessibilityChecker(page)
  await logIn(page)
  const caseId = await seedConfirmedQuote(page, `E2E 無障礙收支 ${suffix}`, quoteItems)
  await apiCall(page, 'POST', `/cases/${caseId}/schedule`, { trade: '木作', crewName: `阿木${suffix}`, crewPhone: '', startsOn: taipeiToday(), endsOn: taipeiDaysFromToday(3), note: '', sundayWork: true, agreedPay: null, dayRate: null })
  const contact = await apiCall<Id>(page, 'POST', '/crew-contacts', { name: crewName, trades: ['水電'], phone: '', lineId: '', note: '', aliases: [] })

  await test.step('looking back at a finished case', async () => {
    const finishedId = await seedConfirmedQuote(page, `E2E 結案 ${suffix}`, [{ trade: '泥作', name: `貼磚${suffix}`, unit: '坪', quantity: 10, unitPrice: 5000, unitCost: 3000 }])
    await apiCall(page, 'POST', `/cases/${finishedId}/expenses`, {
      spentOn: taipeiToday(), payee: '阿土', trade: '泥作', amount: 33600, note: '', paid: true, paidOn: taipeiToday(), photoIds: [], reimbursable: false, expectedPayOn: '', invoiceNo: '',
    })
    await apiCall(page, 'POST', `/cases/${finishedId}/archive`)
    await designer.open('結案檢討', `/cases/${finishedId}/lookback`)
    await page.locator('summary').filter({ hasText: '泥作' }).click()
    await page.getByRole('button', { name: '看 1 項成本要改成多少：泥作' }).click()
    await designer.check('結案檢討看新成本')
  })

  await test.step('money pages', async () => {
    await designer.open('收支', '/money')
    const shop = `磁磚行${suffix}`
    await apiCall(page, 'POST', `/cases/${caseId}/expenses`, { spentOn: taipeiToday(), payee: shop, trade: '泥作', amount: 1200, note: '地磚', paid: false, paidOn: '', photoIds: [], reimbursable: false, expectedPayOn: '', invoiceNo: '' })
    await designer.open('材料行月結對帳', `/money/vendors?month=${taipeiToday().slice(0, 7)}`)
    await page.getByRole('link', { name: new RegExp(shop) }).click()
    await page.getByLabel('帳單合計').fill('1500')
    await page.getByRole('button', { name: /不同？地磚/ }).click()
    await designer.check('材料行對帳單')
    const { savedId: rentId } = await apiCall<{ savedId: number }>(page, 'POST', '/studio-costs', { name: `房租${suffix}`, amount: 1, day: 31, everyMonths: 1, fromMonth: taipeiToday().slice(0, 7), lastMonth: '' })
    await designer.open('工作室開銷', `/money/studio-costs#studio-cost-${rentId}`)
    await page.getByRole('button', { name: `編輯：房租${suffix}` }).click()
    await designer.check('編輯工作室開銷')
    await apiCall(page, 'DELETE', `/studio-costs/${rentId}`)
    await designer.open('今年賺到哪了', '/money/goal')
    await designer.open('師傅通訊錄', '/crews')
    await designer.open('一位師傅', `/crews/${contact.id}`)
  })

  await test.step('crew pages', async () => {
    await designer.open('工班行程看板', '/schedule')
    await page.getByRole('button', { name: '逐日清單' }).click()
    await designer.check('工班行程逐日清單')
    await page.getByRole('button', { name: '看板' }).click()
    const phone = page.viewportSize() ?? { width: 390, height: 844 }
    await page.setViewportSize({ width: 1280, height: 800 })
    await page.getByRole('button', { name: new RegExp(`^木作，阿木${suffix}`) }).click()
    await designer.check('工班行程四週看板與旁邊的面板')
    await page.setViewportSize(phone)
    await designer.open('傳下週行程', '/schedule/week')
    await designer.open('今天收尾', '/wrap-up')
    await designer.open('接下來半年', '/schedule/half-year')
    await designer.open('還沒排的工班', `/cases/${await seedConfirmedQuote(page, `E2E 初稿 ${suffix}`, quoteItems)}?tab=schedule`)
    await page.getByRole('button', { name: '依報價排初稿' }).click()
    await page.getByRole('list', { name: '工種和日期' }).getByRole('button', { expanded: false }).first().click()
    await designer.check('依報價排初稿')
  })

  await test.step('studio pages', async () => {
    await designer.open('工作室資料', '/studio')
    await designer.open('工作室資料的品牌', '/studio/brand')
    await designer.open('訊息口氣', '/studio/wording')
    await page.getByRole('button', { name: '卡住了，回報這一頁' }).click()
    await page.getByRole('dialog', { name: '回報卡住的地方' }).waitFor()
    await designer.check('回報卡住的地方')
    await designer.open('回報的問題', '/studio/problem-reports')
    await designer.open('保養須知', '/studio/care-guides')
    await page.getByRole('button', { expanded: false }).first().click()
    await designer.check('保養須知打開一個工種')
    await designer.open('待辦範本', '/studio/todo-templates')
  })
})
