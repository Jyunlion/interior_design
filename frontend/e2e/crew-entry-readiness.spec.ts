import { expect, test } from './fixtures.ts'
import { homeTask, logIn, openDrawing, openHome, pickFromMore } from './designer.ts'
import { apiCall, failedApiCalls, openClient, sendToLine, taipeiDaysFromToday, uniqueSuffix, worksEveryDay } from './journey.ts'

const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64')

test('designer sees days ahead what a tiler still lacks, chases it from the schedule, and the list clears as things arrive', async ({ page, browser }) => {
  const suffix = uniqueSuffix()
  const caseName = `E2E 進場檢查 ${suffix}`
  const otherCase = `E2E 進場檢查二 ${suffix}`
  const failures = failedApiCalls(page)
  await logIn(page)
  const created = await apiCall<{ id: number }>(page, 'POST', '/cases', { ...worksEveryDay, name: caseName, clientName: '簡小姐' })
  const other = await apiCall<{ id: number }>(page, 'POST', '/cases', { ...worksEveryDay, name: otherCase })
  const tiler = await apiCall<{ id: number }>(page, 'POST', `/cases/${created.id}/schedule`, { trade: '泥作', crewName: '阿泥', startsOn: taipeiDaysFromToday(3), endsOn: taipeiDaysFromToday(5), agreedPay: 60000 })
  await apiCall(page, 'POST', `/cases/${other.id}/schedule`, { trade: '油漆', startsOn: taipeiDaysFromToday(5), endsOn: taipeiDaysFromToday(6) })
  await apiCall(page, 'POST', `/cases/${created.id}/selections`, { location: '浴室', item: '壁磚', spec: '30x60 灰', note: '', trade: '泥作工程', photoIds: [] })
  await apiCall(page, 'POST', `/cases/${other.id}/selections`, { location: '客廳', item: '乳膠漆', spec: '白', note: '', trade: '油漆', photoIds: [] })
  const order = await apiCall<{ id: number }>(page, 'POST', `/cases/${created.id}/material-orders`, {
    item: '地磚', vendor: '大同建材', note: '', trade: '泥作', orderedOn: taipeiDaysFromToday(-1), expectedOn: taipeiDaysFromToday(4),
  })
  const gaps = page.locator(`#schedule-${tiler.id}`).getByRole('region', { name: '泥作進場前還缺' })

  await test.step('home names both cases under one kind of reminder', async () => {
    await openHome(page)
    await expect(homeTask(page, caseName, '進場前還缺東西')).toBeVisible()
    await expect(homeTask(page, caseName, '還缺 地坪磁磚計畫圖')).toBeVisible()
    await expect(homeTask(page, otherCase, '進場前還缺東西')).toBeVisible()
  })

  await test.step('the schedule row names what is missing and offers the message that settles it', async () => {
    await page.goto(`/cases/${created.id}?tab=schedule#schedule-${tiler.id}`)
    await expect(gaps.getByText('進場前還缺 3 項')).toBeVisible()
    await expect(gaps.getByText('還沒有圖：地坪磁磚計畫圖')).toBeVisible()
    await gaps.getByRole('button', { name: '圖用 LINE 傳，這案不提醒' }).click()
    await expect(page.getByRole('button', { name: '復原「缺的圖」' })).toBeVisible()
    await expect(gaps.getByText('進場前還缺 2 項')).toBeVisible()
    await expect(gaps.getByText('1 項選材還沒傳給業主確認：浴室 壁磚')).toBeVisible()
    await gaps.getByRole('button', { name: /^LINE 問廠商：地磚/ }).click()
    await expect(gaps.getByText('問廠商什麼時候到')).toBeVisible()
    await expect(gaps.getByRole('link', { name: '傳到 LINE' })).toHaveAttribute('href', new RegExp(encodeURIComponent('大同建材您好')))
    await expect(page.locator(`#schedule-${tiler.id}`).getByRole('button', { name: '傳給師傅' })).toBeVisible()
  })

  await test.step('the client confirms the selection from the link sent there', async () => {
    await gaps.getByRole('button', { name: /^LINE 傳給業主：/ }).click()
    const link = await gaps.getByRole('link', { name: '預覽業主畫面' }).getAttribute('href')
    await page.reload()
    await gaps.getByRole('button', { name: /^LINE 傳給業主：1 項選材還沒傳給業主確認/ }).click()
    await sendToLine(gaps.getByRole('link', { name: '傳到 LINE' }))
    await expect(gaps.getByText('業主還沒確認 1 項選材：浴室 壁磚')).toBeVisible()
    const { client, clientPage, clientFailures } = await openClient(browser)
    await clientPage.goto(link ?? '')
    await clientPage.getByRole('radio', { name: /就用這個/ }).check()
    await clientPage.getByLabel(/姓名|名字/).first().fill('簡小姐')
    await clientPage.getByRole('button', { name: /確認/ }).last().click()
    await expect(clientPage.getByText(/已確認/).first()).toBeVisible()
    expect(clientFailures).toEqual([])
    await client.close()
  })

  await test.step('arrived tiles and a confirmed crew leave nothing on the row', async () => {
    await apiCall(page, 'POST', `/material-orders/${order.id}/arrived`)
    await page.reload()
    await page.locator(`#schedule-${tiler.id}`).getByRole('button', { name: '傳給師傅' }).click()
    await expect(gaps).toHaveCount(0)
    const crewLink = await page.locator(`#schedule-${tiler.id}`).getByRole('link', { name: '預覽師傅畫面' }).getAttribute('href')
    const token = (crewLink ?? '').split('/s/')[1]
    await apiCall(page, 'POST', `/share/${token}/confirm`, { name: '阿泥' })
    await page.reload()
    await expect(page.locator(`#schedule-${tiler.id}`)).toBeVisible()
    await expect(gaps).toHaveCount(0)
  })

  expect(failures).toEqual([])
})

test('drawings tagged for a trade come first on that crew link and only hold up that crew', async ({ page, browser }) => {
  const failures = failedApiCalls(page)
  await logIn(page)
  const created = await apiCall<{ id: number }>(page, 'POST', '/cases', { ...worksEveryDay, name: `E2E 圖面工種 ${uniqueSuffix()}`, clientName: '簡小姐' })
  const electrician = await apiCall<{ id: number }>(page, 'POST', `/cases/${created.id}/schedule`, { trade: '水電', crewName: '阿明', startsOn: taipeiDaysFromToday(3), endsOn: taipeiDaysFromToday(5) })
  const cabinet = `/cases/${created.id}?tab=documents`

  async function upload(title: string, trades: string[]) {
    await page.getByRole('button', { name: '上傳圖面或合約' }).click()
    await page.locator('input[type="file"]').setInputFiles({ name: `${title}.png`, mimeType: 'image/png', buffer: png })
    for (const trade of ['木作', '水電']) {
      const chip = page.getByRole('button', { name: trade, exact: true })
      if (((await chip.getAttribute('aria-pressed')) === 'true') !== trades.includes(trade)) {
        await chip.click()
      }
    }
    await page.getByRole('button', { name: '上傳', exact: true }).click()
    await expect(page.getByRole('link', { name: new RegExp(`^${title}`) })).toBeVisible()
  }

  await test.step('tags are picked while uploading or added later, and stay on a new version', async () => {
    await page.goto(cabinet)
    await upload('木作立面圖', ['木作'])
    await upload('平面配置圖', [])
    await upload('配電圖', [])
    await openDrawing(page, '配電圖')
    await pickFromMore(page, '標工種')
    await page.getByRole('button', { name: '水電', exact: true }).click()
    await page.getByRole('button', { name: '儲存工種' }).click()
    await expect(page.getByText('給水電看')).toBeVisible()
    await page.getByRole('button', { name: '上傳新版本', exact: true }).click()
    await page.locator('input[type="file"]').setInputFiles({ name: 'v2.png', mimeType: 'image/png', buffer: png })
    await page.getByRole('button', { name: '上傳', exact: true }).click()
    await expect(page.getByRole('button', { name: '第 2 版', exact: true })).toBeVisible()
    await expect(page.getByText('給水電看')).toBeVisible()
    for (const title of ['木作立面圖', '配電圖']) {
      await page.goto(cabinet)
      await openDrawing(page, title)
      await page.getByRole('button', { name: '請業主確認這一版' }).click()
      await expect(page.getByText('還沒傳給業主')).toBeVisible()
    }
  })

  await page.goto(`/cases/${created.id}?tab=schedule#schedule-${electrician.id}`)
  const row = page.locator(`#schedule-${electrician.id}`)
  await test.step('only the drawing for this crew is missing, and the message names it', async () => {
    await expect(row.getByText('圖面還沒傳給業主簽：配電圖 第 2 版')).toBeVisible()
    await row.getByRole('button', { name: /^LINE 傳給業主：/ }).click()
    await sendToLine(row.getByRole('link', { name: '傳到 LINE' }))
    await expect(row.getByText('業主還沒簽圖面：配電圖 第 2 版')).toBeVisible()
    await page.reload()
    await expect(row.getByText(/木作立面圖/)).toHaveCount(0)
    await row.getByRole('button', { name: '傳給師傅' }).click()
    await expect(row.getByRole('link', { name: '傳到 LINE' })).toHaveAttribute('href', new RegExp(encodeURIComponent('施工圖請先看：配電圖')))
  })

  await test.step('the crew sees its drawing first and can still open the others', async () => {
    const link = await row.getByRole('link', { name: '預覽師傅畫面' }).getAttribute('href')
    const { client, clientPage, clientFailures } = await openClient(browser)
    await clientPage.goto(link ?? '')
    const own = clientPage.getByRole('region', { name: '你要看的施工圖' })
    await expect(own.getByRole('link')).toHaveText([/配電圖/])
    await expect(own.getByRole('link')).toBeInViewport()
    const drawings = clientPage.getByRole('region', { name: '其他施工圖（最新版）' })
    await drawings.getByRole('heading', { name: '其他施工圖（最新版）' }).click()
    await expect(drawings.getByRole('link')).toHaveText(['平面配置圖'])
    await drawings.getByText('其他工種的圖（1 份）').click()
    await expect(drawings.getByRole('link', { name: '木作立面圖' })).toBeVisible()
    expect(clientFailures).toEqual([])
    await client.close()
  })

  await test.step('a drawing nobody made yet is asked for before the crew comes, and one upload settles it', async () => {
    await page.reload()
    await expect(row.getByText('還沒有圖：天花燈具圖')).toBeVisible()
    await row.getByRole('link', { name: '補圖' }).click()
    const needed = page.getByRole('region', { name: '師傅進場前要有的圖' })
    await expect(needed.getByText('還缺 1 張')).toBeVisible()
    await needed.getByLabel('上傳天花燈具圖').setInputFiles({ name: 'IMG_0412.png', mimeType: 'image/png', buffer: png })
    await expect(needed.getByText('都有了 2 張')).toBeVisible()
    await page.goto(`/cases/${created.id}?tab=schedule#schedule-${electrician.id}`)
    await expect(row.getByText('業主還沒簽圖面：配電圖 第 2 版')).toBeVisible()
    await expect(row.getByText(/還沒有圖/)).toHaveCount(0)
  })

  expect(failures).toEqual([])
})
