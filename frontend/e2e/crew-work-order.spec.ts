import { expect, test } from './fixtures.ts'
import { homeTask, logIn, openHome } from './designer.ts'
import { apiCall, expectNoSidewaysScroll, failedApiCalls, openClient, openFold, seedConfirmedQuote, taipeiDaysFromToday, uniqueSuffix } from './journey.ts'

type Id = { id: number }

const items = [
  { trade: '水電', name: '電鈴配線', unit: '個', quantity: 12, unitPrice: 987 },
  { trade: '水電', name: '燈具出線', unit: '個', quantity: 8, unitPrice: 1234 },
]

test('the agreed price becomes a work order the crew confirms, questions and extends', async ({ page, browser }) => {
  test.slow()
  const failures = failedApiCalls(page)
  const suffix = uniqueSuffix()
  const crewName = `阿明WMWM${suffix}`
  await logIn(page)
  const caseId = await seedConfirmedQuote(page, `發包 ${suffix}`, items, '台北市信義區松仁路 100 號')
  const contact = await apiCall<Id>(page, 'POST', '/crew-contacts', { name: crewName, trades: ['水電'], phone: '', lineId: '', note: '', aliases: [] })
  const asked = await apiCall<{ requests: { quotes: (Id & { shareToken: string })[] }[] }>(page, 'POST', `/cases/${caseId}/crew-prices`, {
    trade: '水電', location: '信義區', note: '', crewContactIds: [contact.id],
    lines: items.map(({ name, unit, quantity }) => ({ name, spec: '', space: '', unit, quantityMilli: quantity * 1000 })),
  })
  const priced = asked.requests[0].quotes[0]
  const { fingerprint } = (await (await page.request.get(`/api/share/${priced.shareToken}`)).json()) as { fingerprint: string }
  await apiCall(page, 'POST', `/share/${priced.shareToken}/crew-price`, { mode: 'unit', lines: [{ lineId: 1, unitPrice: 450, declined: false }, { lineId: 2, unitPrice: 700, declined: false }], lumpSum: 0, withMaterials: true, validUntil: '', remark: '不含面板', submit: true, seen: [fingerprint] })
  await apiCall(page, 'POST', `/crew-price-quotes/${priced.id}/use`, { revision: 1, used: true })

  const card = page.getByRole('listitem').filter({ hasText: `水電・${crewName}` })
  const orders = page.getByRole('region', { name: `${crewName}的發包單` })
  let link = ''

  await test.step('from the chosen price she adds the visit and the order is already filled in', async () => {
    const quotes = (await (await page.request.get(`/api/cases/${caseId}/quotes`)).json()) as Id[]
    await page.goto(`/quotes/${quotes[0].id}#crew-prices`)
    await page.getByRole('link', { name: `做發包單：${crewName}` }).click()
    await expect(page.getByText(`先把${crewName}排進日期`)).toBeVisible()
    await expect(page.getByRole('group', { name: `師傅：${crewName}` })).toBeVisible()
    await expect(page.getByRole('group', { name: '工種：水電' })).toBeInViewport()
    await page.getByLabel('進場日').fill(taipeiDaysFromToday(5))
    await page.getByLabel('完成日（選填）').fill(taipeiDaysFromToday(7))
    await page.getByRole('button', { name: '加入排程' }).click()
    const form = card.getByRole('form', { name: '發包單' })
    await expect(form.getByText(/已帶入.*的報價，可以改/)).toBeVisible()
    await expect(form.getByLabel('電鈴配線單價')).toHaveValue('450')
    await expect(form.getByText('NT$ 11,000')).toBeVisible()
    await form.getByRole('button', { name: '分次付' }).click()
    await form.getByLabel('進場付幾 %').fill('30')
    await expect(form.getByText('還差 70%')).toBeVisible()
    await form.getByLabel('完工付幾 %').fill('70')
    await form.getByRole('button', { name: '存發包單' }).click()
    await expect(orders.getByText('師傅還沒確認')).toBeVisible()
    await expect(card.getByText('訊息附上發包單')).toBeVisible()
    link = new URL((await card.getByRole('link', { name: '預覽師傅畫面' }).getAttribute('href')) ?? '', page.url()).pathname
  })

  const { client, clientPage, clientFailures } = await openClient(browser)
  const order = clientPage.getByRole('region', { name: '發包單', exact: true })

  await test.step('the crew sees what was agreed, never the client price, and says what is wrong', async () => {
    await clientPage.goto(link)
    await expect(order.getByText('NT$ 11,000').first()).toBeVisible()
    await expect(order.getByText(/進場 30%：NT\$.3,300\s完工 70%：NT\$.7,700/)).toBeVisible()
    for (const hidden of ['987', '1,234']) {
      await expect(clientPage.locator('body')).not.toContainText(hidden)
    }
    await order.getByRole('button', { name: '內容不對，跟設計師說' }).click()
    await order.getByLabel('哪裡不對？').fill('燈具出線講好 800')
    await order.getByRole('button', { name: '送給設計師' }).click()
    await expect(order.getByText('「燈具出線講好 800」')).toBeVisible()
    await expect(order.getByText('✓ 已告訴設計師')).toBeInViewport()
  })

  await test.step('home points her at it and she fixes the price', async () => {
    await openHome(page)
    await homeTask(page, suffix, '師傅說發包單不對').click()
    await expect(orders.getByText('燈具出線講好 800')).toBeVisible()
    await orders.getByRole('button', { name: '改發包單' }).click()
    const form = card.getByRole('form', { name: '修改發包單' })
    await form.getByLabel('燈具出線單價').fill('800')
    await form.getByRole('button', { name: '存發包單' }).click()
    await expect(orders.getByText('發包單 NT$ 11,800')).toBeVisible()
  })

  await test.step('the crew confirms and the content is frozen', async () => {
    await clientPage.reload()
    const answer = order.getByRole('region', { name: '設計師的修改' })
    await expect(answer).toContainText('已照您說的修改，請再確認')
    await expect(answer).toContainText('您說：「燈具出線講好 800」')
    await expect(answer).toContainText(/燈具出線單價：NT\$.700 改成 NT\$.800/)
    await order.getByRole('button', { name: '發包單我確認' }).click()
    await expect(order.getByRole('status')).toContainText('✓ 已確認，設計師會看到')
    await expect(order.getByRole('status')).toBeInViewport()
    await clientPage.reload()
    await expect(clientPage.getByRole('heading', { name: /^發包單 NT\$.11,800$/ })).toBeVisible()
    await expect(clientPage.getByText(/已確認/).first()).toBeVisible()
    await page.reload()
    await expect(orders.getByText(new RegExp(`✓ ${crewName} .* 確認`))).toBeVisible()
    await expect(card.getByText(/議定工錢 NT\$ 11,800・師傅已請 NT\$ 0・還可請 NT\$ 11,800/)).toBeVisible()
  })

  await test.step('a signed change order that is not in the order is pointed out and added in one tap', async () => {
    const change = await apiCall<Id>(page, 'POST', `/cases/${caseId}/change-orders`, { title: '加開關', reason: '', items: [{ trade: '水電', name: '單切開關', unit: '個', quantityMilli: 2000, unitPrice: 999, brandModel: '', note: '' }], photoIds: [], extraDays: 0, replyDays: 3 })
    const sent = await apiCall<{ shareToken: string }>(page, 'POST', `/change-orders/${change.id}/send`)
    await apiCall(page, 'POST', `/share/${encodeURIComponent(sent.shareToken)}/confirm`, { name: '林美麗' })
    await page.reload()
    await expect(orders.getByText('這項追加還沒加進發包單')).toBeVisible()
    await clientPage.reload()
    await openFold(clientPage, /^發包單/)
    await expect(clientPage.getByRole('list', { name: '不在這張發包單' })).toContainText('單切開關 2 個：工錢另議')
    await card.getByRole('button', { name: '傳給師傅' }).click()
    await expect(orders.getByText('先決定怎麼算，再傳給師傅。')).toBeInViewport()
    await expect(card.getByRole('link', { name: '傳到 LINE' })).toHaveCount(0)
    await orders.getByRole('button', { name: '加進發包單' }).click()
    const form = card.getByRole('form', { name: '追加發包單' })
    await form.getByLabel('單切開關單價').fill('500')
    await form.getByRole('button', { name: '存發包單' }).click()
    await expect(orders.getByText('追加發包單 NT$ 1,000')).toBeVisible()
    await expect(orders.getByText('這項追加還沒加進發包單')).toHaveCount(0)
    await expect(card.getByText(/議定工錢 NT\$ 11,800/)).toBeVisible()
  })

  await test.step('the crew confirms the extra on its own and can claim the new total', async () => {
    await clientPage.reload()
    const extra = clientPage.getByRole('region', { name: '追加發包單' })
    await extra.getByRole('button', { name: '發包單我確認' }).click()
    await expect(extra.getByRole('status')).toContainText('✓ 已確認')
    await clientPage.reload()
    await expect(clientPage.getByRole('heading', { name: /^追加發包單 NT\$.1,000$/ })).toBeVisible()
    await openFold(clientPage, /^發包單/)
    await expect(clientPage.locator('.pay-table tfoot').filter({ hasText: '12,800' })).toBeAttached()
    await page.reload()
    await expect(card.getByText(/議定工錢 NT\$ 12,800/)).toBeVisible()
  })

  await test.step('the claim starts from the entry share, warns before the entry day and tells her which share it is', async () => {
    const claims = clientPage.getByRole('region', { name: '請款', exact: true })
    await openFold(clientPage, '請款')
    await claims.getByRole('button', { name: '回報請款' }).click()
    const form = claims.getByRole('form', { name: '回報請款' })
    await expect(form.getByLabel('這次要請多少（NT$）')).toHaveValue('3840')
    await expect(form.getByText(/這筆是進場 30%（NT\$.3,840）/)).toBeVisible()
    await form.getByRole('button', { name: '送給設計師核對' }).click()
    await expect(form.getByText(/還沒進場，進場日是/)).toBeVisible()
    await form.getByRole('button', { name: '還是要送' }).click()
    await expect(form).toHaveCount(0)
    await page.goto(`/cases/${caseId}#crew-claims`)
    await expect(page.getByRole('group', { name: '和議定工錢核對' })).toContainText(/這筆是進場 30%（NT\$.3,840）/)
  })

  for (const viewed of [page, clientPage]) {
    await expectNoSidewaysScroll(viewed)
  }
  expect(failures).toEqual([])
  expect(clientFailures).toEqual([])
  await client.close()
})
