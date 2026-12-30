import { expect, test } from './fixtures.ts'
import { logIn, skipStudioGateIfShown } from './designer.ts'
import { apiCall, failedApiCalls, linkText, openClient, seedSentQuote, signOnPad, uniqueSuffix } from './journey.ts'

test('a sent quote becomes version 2, and the link the client already has leads there', async ({ page, browser }) => {
  const designerFailures = failedApiCalls(page)
  await logIn(page)
  const { caseId, shareToken } = await seedSentQuote(page, `E2E 改版 ${uniqueSuffix()}`, [
    { trade: '木作', name: '系統櫃', unit: '組', quantity: 1, unitPrice: 200000 },
    { trade: '油漆', name: '乳膠漆', unit: '坪', quantity: 30, unitPrice: 1000 },
  ])
  await apiCall(page, 'PUT', `/cases/${caseId}/payments`, {
    milestones: [{ name: '簽約', amount: 69000 }, { name: '木作完成', amount: 92000 }, { name: '完工驗收', amount: 69000 }],
  })
  const { client, clientPage, clientFailures } = await openClient(browser)
  await clientPage.goto(`/s/${shareToken}`)
  await clientPage.getByRole('button', { name: '先問設計師' }).click()
  await clientPage.getByLabel('想問什麼').fill('櫃子可以小一點嗎？')
  await clientPage.getByLabel('您的姓名').first().fill('陳小姐')
  await clientPage.getByRole('button', { name: '送給設計師' }).click()
  await expect(clientPage.getByText('櫃子可以小一點嗎？')).toBeVisible()

  await test.step('designer turns the sent quote into version 2', async () => {
    await page.goto(`/cases/${caseId}?tab=quotes`)
    await page.getByRole('link', { name: '看第 1 版報價' }).click()
    await page.getByRole('button', { name: '改成第 2 版' }).click()
    await expect(page.getByRole('heading', { name: '第 2 版報價' })).toBeVisible()
    await expect(page.getByText('業主的連結還是第 1 版，現在不能簽')).toBeVisible()
    await expect(page.getByText('櫃子可以小一點嗎？')).toBeVisible()
  })

  await test.step('a signature on the page still open is refused and the client sees why', async () => {
    expect(clientFailures).toEqual([])
    await clientPage.getByLabel('您的姓名').last().fill('陳小姐')
    await signOnPad(clientPage)
    await clientPage.getByRole('button', { name: '我確認這份報價' }).click()
    await expect(clientPage.getByText(/設計師正在修改這份報價，先不用簽/)).toBeVisible()
    await expect(clientPage.getByText(/請看過再決定要不要送出/)).toHaveCount(0)
    await expect(clientPage.getByRole('button', { name: '我確認這份報價' })).toHaveCount(0)
    await expect(clientPage.getByText('NT$ 230,000').first()).toBeVisible()
    expect(clientFailures).toHaveLength(1)
  })

  await test.step('the progress link says the designer is changing the quote', async () => {
    const progress = await apiCall<{ token: string }>(page, 'POST', `/cases/${caseId}/progress-link`)
    await clientPage.goto(`/s/${progress.token}`)
    await expect(clientPage.getByText('目前沒有需要您處理的事。')).toBeVisible()
    await clientPage.getByRole('link', { name: /設計師正在改報價/ }).click()
    await expect(clientPage).toHaveURL(new RegExp(`/s/${shareToken}`))
  })

  await test.step('designer sends version 2 with a message about the difference', async () => {
    const id = Number(/quotes\/(\d+)/.exec(page.url())?.[1])
    await apiCall(page, 'PUT', `/quotes/${id}`, {
      items: [
        { trade: '木作', name: '系統櫃', unit: '組', quantityMilli: 1000, unitPrice: 150000, brandModel: '', note: '' },
        { trade: '水電', name: '配線', unit: '迴', quantityMilli: 1000, unitPrice: 20000, brandModel: '', note: '' },
      ], terms: '', discount: 0, taxRate: 0,
    })
    await page.reload()
    await page.getByRole('link', { name: '到帳務修改' }).click()
    await expect(page.getByText('調整付款節點')).toBeInViewport()
    await page.getByRole('button', { name: '在第 1 期後面加一期' }).click()
    await page.getByRole('button', { name: '儲存節點' }).click()
    await expect(page.getByLabel('第 2 期名稱')).toBeInViewport()
    await expect(page.getByLabel('第 2 期名稱')).toBeFocused()
    await page.getByLabel('第 2 期名稱').fill('拆除')
    const moved = page.getByRole('group', { name: '第 3 期', exact: true })
    await moved.scrollIntoViewIfNeeded()
    const top = (await moved.boundingBox())?.y ?? 0
    await page.getByRole('button', { name: '第 3 期往上移' }).click()
    await expect(page.getByLabel('第 2 期名稱')).toHaveValue('木作完成')
    expect(Math.abs(((await page.getByRole('group', { name: '第 2 期', exact: true }).boundingBox())?.y ?? 0) - top)).toBeLessThan(2)
    await page.getByRole('button', { name: '刪除第 3 期' }).click()
    await page.getByLabel('第 1 期比例').fill('20')
    await page.getByRole('button', { name: '差額補到最後一期' }).click()
    await page.getByRole('button', { name: '儲存節點' }).click()
    await page.getByRole('link', { name: '回第 2 版報價' }).click()
    await page.getByRole('button', { name: '加入不含：窗簾', exact: true }).click()
    await page.getByRole('textbox', { name: '加一條不含' }).fill('不含系統櫃五金')
    await page.keyboard.press('Enter')
    await expect(page.getByRole('textbox', { name: '不含第 2 條' })).toHaveValue('系統櫃五金')
    await page.getByRole('button', { name: '送給業主確認' }).click()
    const card = page.getByRole('region', { name: '業主連結' })
    await skipStudioGateIfShown(page, card.or(page.getByRole('button', { name: '照樣傳' })))
    if (await page.getByRole('button', { name: '照樣傳' }).isVisible()) {
      await page.getByRole('button', { name: '照樣傳' }).click()
    }
    await expect(card).toContainText('還沒傳給業主')
    const message = await linkText(page.getByRole('link', { name: '傳到 LINE' }))
    expect(message).toContain('第 2 版報價（取代第 1 版，請以這份為準）共 NT$ 170,000')
    expect(message).toContain('這版比上一版少 NT$ 60,000')
    expect(message).toContain('也改了不含的項目、付款分期')
  })

  await test.step('the old link leads to version 2, which lists the changes and keeps the question', async () => {
    await clientPage.goto(`/s/${shareToken}`)
    await expect(clientPage.getByText('這是舊版，設計師已傳第 2 版，請看新版再簽。')).toBeVisible()
    await clientPage.getByRole('link', { name: '看第 2 版' }).click()
    await expect(clientPage.getByText('比上一版少 NT$ 60,000').first()).toBeInViewport()
    await expect(clientPage.getByText('單價 NT$ 200,000 → NT$ 150,000')).toBeVisible()
    await expect(clientPage.getByText('新增 1 項')).toBeVisible()
    await expect(clientPage.getByText('移除 1 項')).toBeVisible()
    await expect(clientPage.getByRole('heading', { name: '不含的項目' }).locator('..').getByRole('listitem')).toHaveText(['這版不含窗簾', '這版不含系統櫃五金'])
    await expect(clientPage.getByText('付款分期有調整')).toBeVisible()
    await clientPage.getByRole('button', { name: '不含 窗簾、系統櫃五金' }).click()
    await expect(clientPage.getByRole('region', { name: '不含這些' })).toBeInViewport()
    await expect(clientPage.getByText('比例 30% → 20%')).toBeVisible()
    await expect(clientPage.getByText('另外 1 期，金額照新總計等比例調整')).toBeVisible()
    await expect(clientPage.getByText('櫃子可以小一點嗎？')).toBeVisible()
    await clientPage.getByLabel('您的姓名').last().fill('陳小姐')
    await signOnPad(clientPage)
    await clientPage.getByRole('button', { name: '我確認這份報價' }).click()
    await expect(clientPage.getByText(/陳小姐 已於 .* 確認/)).toBeVisible()
    expect(clientFailures).toHaveLength(1)
  })

  await page.goto(`/cases/${caseId}?tab=quotes`)
  await expect(page.getByText('業主已確認')).toBeVisible()
  await page.getByText('之前 1 版').click()
  await expect(page.getByText('已換新版')).toBeVisible()

  await test.step('the signed quote opens on the share of each trade, with the signature beside the status', async () => {
    await page.getByRole('link', { name: '第 2 版報價', exact: true }).click()
    const spent = page.getByRole('region', { name: '錢花在哪裡' })
    const trade = spent.getByRole('button', { expanded: false }).filter({ hasText: '項' }).first()
    await expect(spent.getByText(/^占 \d+%$/).first()).toBeVisible()
    await expect(spent.getByText(/× NT\$/).first()).toBeHidden()
    await trade.click()
    await expect(spent.getByText(/× NT\$/).first()).toBeVisible()
    await page.getByRole('button', { name: '看大圖：陳小姐 的簽名' }).click()
    await expect(page.getByRole('dialog', { name: '陳小姐 的簽名' }).getByRole('img')).toBeVisible()
    await page.getByRole('button', { name: '關閉', exact: true }).click()
    await page.emulateMedia({ media: 'print' })
    await expect(page.locator('.quote-items .items-table').getByText(/× NT\$/).last()).toBeVisible()
    await expect(page.getByRole('img', { name: '陳小姐 的簽名' })).toBeVisible()
    await page.emulateMedia({ media: 'screen' })
  })
  await client.close()
  expect(designerFailures).toEqual([])
})
