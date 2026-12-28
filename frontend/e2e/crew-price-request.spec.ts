import { expect, test } from './fixtures.ts'
import { homeTask, logIn, openHome } from './designer.ts'
import { answerSelections, apiCall, expectNoSidewaysScroll, failedApiCalls, openClient, uniqueSuffix } from './journey.ts'

type Id = { id: number }

test('crews price draft quote lines from their own links and the chosen price becomes the cost', async ({ page, browser }) => {
  const failures = failedApiCalls(page)
  const suffix = uniqueSuffix()
  const [ming, tu] = [`阿明${suffix}`, `阿土${suffix}`]
  await logIn(page)
  const { id: caseId } = await apiCall<Id>(page, 'POST', '/cases', { name: `詢價 ${suffix}`, clientName: '林美麗', clientPhone: '0912-345-678', address: '台北市信義區松仁路100號5樓' })
  const quote = await apiCall<Id>(page, 'POST', `/cases/${caseId}/quotes`)
  const line = (trade: string, name: string, quantity: number, unitPrice: number) => ({ trade, name, unit: '個', quantityMilli: quantity * 1000, unitPrice, brandModel: '', note: '這是只給自己看的', space: '客廳' })
  await apiCall(page, 'PUT', `/quotes/${quote.id}`, { items: [line('水電', '電鈴配線', 12, 900), line('水電', '燈具出線', 8, 1200), line('木作', '窗簾盒', 2, 5000)], terms: '', discount: 0, taxRate: 0 })
  for (const name of [ming, tu]) {
    await apiCall(page, 'POST', '/crew-contacts', { name, trades: ['水電'], phone: '', lineId: '', note: '', aliases: [] })
  }
  const doorbell = await apiCall<Id>(page, 'POST', `/cases/${caseId}/selections`, { location: '客廳', item: '電鈴', spec: '國際牌 EBG888', note: '給業主的說明', trade: '水電', photoIds: [], priceDelta: 7770 })
  const selections = await apiCall<{ token: string }>(page, 'POST', `/cases/${caseId}/selections-link`)
  await answerSelections(page, selections.token, '陳小姐', [doorbell.id])
  const panel = page.locator('#crew-prices')
  const card = (name: string) => panel.locator('.crew-price-quote').filter({ hasText: name })
  const links: Record<string, string> = {}

  await test.step('the designer asks two crews about one trade', async () => {
    await page.goto(`/quotes/${quote.id}`)
    await page.getByRole('button', { name: '向師傅詢價' }).click()
    const form = page.getByRole('region', { name: '向師傅詢價' })
    await form.getByRole('button', { name: '水電', exact: true }).click()
    await expect(form.getByText('要報價的項目（2）')).toBeVisible()
    await expect(form.getByLabel('工地位置')).toHaveValue('台北市信義區・5樓')
    await expect(form.getByLabel('客廳・電鈴配線用業主選的材料').locator('option:checked')).toHaveText('客廳・電鈴：國際牌 EBG888')
    await form.getByLabel(ming).check()
    await form.getByLabel(tu).check()
    await form.getByRole('button', { name: '產生 2 個連結' }).click()
    for (const name of [ming, tu]) {
      await card(name).getByRole('button', { name: `傳給師傅：${name}` }).click()
      links[name] = new URL((await card(name).getByRole('link', { name: '預覽師傅畫面' }).getAttribute('href')) ?? '', page.url()).pathname
      await card(name).getByRole('button', { name: '關閉' }).click()
    }
    expect(links[ming]).not.toBe(links[tu])
  })

  const { client, clientPage, clientFailures } = await openClient(browser)

  await test.step('a crew saves part of it and sends the rest later, seeing nothing it should not', async () => {
    await clientPage.goto(links[ming])
    await expect(clientPage.getByRole('heading', { name: ming })).toBeVisible()
    await expect(clientPage.getByText('電鈴：國際牌 EBG888')).toBeVisible()
    for (const hidden of ['林美麗', '陳小姐', '松仁路', '900', '7,770', '給業主的說明', '這是只給自己看的', '窗簾盒', tu]) {
      await expect(clientPage.locator('body')).not.toContainText(hidden)
    }
    await clientPage.getByLabel('客廳・電鈴配線單價').fill('450')
    await clientPage.getByRole('button', { name: '先存著，晚點再填' }).click()
    await expect(clientPage.getByText('已經存好，還沒送給設計師')).toBeVisible()
    await clientPage.reload()
    await expect(clientPage.getByLabel('客廳・電鈴配線單價')).toHaveValue('450')
    await clientPage.getByRole('button', { name: '含料', exact: true }).click()
    await clientPage.getByRole('button', { name: '送出報價' }).click()
    await clientPage.getByRole('button', { name: '先送這樣' }).click()
    await expect(clientPage.getByText('已送給設計師，謝謝。')).toBeVisible()
  })

  await test.step('another crew prices everything', async () => {
    await clientPage.goto(links[tu])
    await clientPage.getByLabel('客廳・電鈴配線單價').fill('500')
    await clientPage.getByLabel('客廳・燈具出線單價').fill('700')
    await clientPage.getByRole('button', { name: '含料', exact: true }).click()
    await clientPage.getByRole('button', { name: '送出報價' }).click()
    await expect(clientPage.getByText('已送給設計師，謝謝。')).toBeVisible()
  })

  await test.step('home says the prices are back and opens the comparison', async () => {
    await openHome(page)
    await homeTask(page, suffix, '師傅報價回來了 2 份').click()
    await expect(panel.locator('.crew-price-quote').first()).toContainText(tu)
    await expect(card(ming)).toContainText('少 1 項沒有價錢')
    await expect(panel.getByText('最低')).toHaveCount(0)
  })

  await test.step('one tap fills the cost and leaves the client price alone', async () => {
    const total = await page.locator('.action-bar__total').textContent()
    await card(tu).getByRole('button', { name: `帶入成本：${tu}` }).click()
    await expect(panel.getByText(/帶入 2 項成本/)).toBeVisible()
    await expect(page.locator('.action-bar__total')).toHaveText(total ?? '')
    await page.getByRole('button', { name: '儲存', exact: true }).click()
    await expect(page.getByText(/^已儲存/)).toBeVisible()
    const saved = (await (await page.request.get(`/api/quotes/${quote.id}`)).json()) as { items: { unitCost?: number; unitPrice: number }[] }
    expect(saved.items.map((item) => [item.unitPrice, item.unitCost ?? 0])).toEqual([[900, 500], [1200, 700], [5000, 0]])
  })

  await test.step('a later quantity change and a later price change are both pointed out', async () => {
    await apiCall(page, 'PUT', `/quotes/${quote.id}`, { items: [{ ...line('水電', '電鈴配線', 15, 900), unitCost: 500 }, { ...line('水電', '燈具出線', 8, 1200), unitCost: 700 }, line('木作', '窗簾盒', 2, 5000)], terms: '', discount: 0, taxRate: 0 })
    await page.goto(`/quotes/${quote.id}#crew-prices`)
    await expect(panel.getByText('客廳・電鈴配線 12 個 → 15 個')).toBeVisible()
    await panel.getByRole('button', { name: '更新師傅看到的數量' }).click()
    await expect(panel.getByText(/師傅的連結已經是新的/)).toBeVisible()
    await clientPage.goto(links[tu])
    await expect(clientPage.getByText('數量改了：原本 12 個，現在 15 個')).toBeVisible()
    await expect(clientPage.getByText(/設計師已經在用了/)).toBeVisible()
    await clientPage.getByLabel('客廳・電鈴配線單價').fill('480')
    await clientPage.getByRole('button', { name: '重新送出報價' }).click()
    await expect(clientPage.getByText('已送給設計師，謝謝。')).toBeVisible()
    await page.reload()
    await expect(card(tu)).toContainText('帶入後改價')
    await expect(card(tu).getByRole('button', { name: `帶入新的價錢：${tu}` })).toBeVisible()
  })

  await test.step('a price typed in LINE joins the same comparison', async () => {
    const typed = `阿木${suffix}`
    await apiCall<Id>(page, 'POST', '/crew-contacts', { name: typed, trades: ['水電'], phone: '', lineId: '', note: '', aliases: [] })
    await page.goto(`/quotes/${quote.id}#crew-prices`)
    await panel.getByRole('button', { name: '貼上師傅傳的' }).click()
    const form = page.getByRole('region', { name: '貼上師傅傳的報價' })
    await expect.poll(() => form.evaluate((box) => {
      const { top, bottom } = box.getBoundingClientRect()
      return top >= (document.querySelector('header')?.getBoundingClientRect().bottom ?? 0) && bottom <= (document.querySelector('.action-bar')?.getBoundingClientRect().top ?? window.innerHeight)
    })).toBe(true)
    await form.getByLabel('哪位師傅傳的').selectOption({ label: `${typed}（水電）` })
    await form.getByLabel('師傅傳的文字').fill(`下午2:05\t${typed}\t電鈴配線 15個 420、燈具出線 8個 650，燈具另計\n下午2:07\t${typed}\t連工帶料 總共11,500`)
    await form.getByRole('button', { name: '一項一項看' }).click()
    await expect(form.getByText('和師傅寫的總共一樣')).toBeVisible()
    await form.getByRole('checkbox', { name: /業主.*燈具（另計）/ }).check()
    await expectNoSidewaysScroll(page)
    await form.getByRole('button', { name: '先放進比較' }).click()
    await expect(panel.locator('.crew-price-quote').first()).toContainText(typed)
    await expect(card(typed)).toContainText('最低')
    await card(typed).getByText('看師傅傳的原文').click()
    await expect(card(typed)).toContainText('燈具出線 8個 650')
    await expect(page.getByLabel('不含第 1 條')).toHaveValue('燈具（另計）')
    await clientPage.goto(links[tu])
    await expect(clientPage.getByText(typed)).toHaveCount(0)
  })

  await expectNoSidewaysScroll(page)
  expect(failures).toEqual([])
  expect(clientFailures).toEqual([])
  await client.close()
})
