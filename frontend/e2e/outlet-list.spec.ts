import { expect, test } from './fixtures.ts'
import { logIn } from './designer.ts'
import { apiCall, failedApiCalls, openClient, openFold, sendToLine, taipeiDaysFromToday, uniqueSuffix } from './journey.ts'

type OutletList = { outlets: { id: number; purpose: string; kind: string }[] }

test('the outlet list goes from presets to the client to the electrician, and later changes reach both', async ({ page, browser }) => {
  test.slow()
  const suffix = uniqueSuffix()
  const caseName = `插座 ${suffix}`
  const pastName = `舊案 ${suffix}`
  const failures = failedApiCalls(page)
  await logIn(page)
  const past = await apiCall<{ id: number }>(page, 'POST', '/cases', { name: pastName, clientName: '陳先生' })
  await apiCall(page, 'POST', `/cases/${past.id}/outlets`, { outlets: [{ space: '客廳', kind: '雙插', quantity: 3, heightCm: 30, purpose: '電視櫃', note: '' }, { space: '玄關', kind: '單插', quantity: 1, heightCm: 30, purpose: '吸塵器', note: '' }] })
  const { id: caseId } = await apiCall<{ id: number }>(page, 'POST', '/cases', { name: caseName, clientName: '林小姐' })
  await apiCall(page, 'PUT', `/cases/${caseId}/measurements`, { items: [{ name: '孝親房', lengthCm: 300, widthCm: 300, heightCm: 260, note: '' }] })
  const electrician = await apiCall<{ id: number }>(page, 'POST', `/cases/${caseId}/schedule`, { trade: '水電工程', crewName: '阿明', startsOn: taipeiDaysFromToday(3), endsOn: taipeiDaysFromToday(5) })
  const painter = await apiCall<{ id: number }>(page, 'POST', `/cases/${caseId}/schedule`, { trade: '油漆', crewName: '阿漆', startsOn: taipeiDaysFromToday(20), endsOn: taipeiDaysFromToday(22) })
  const kitchen = page.getByRole('region', { name: '廚房', exact: true })
  const status = page.getByRole('region', { name: '確認狀態' })

  await test.step('designer adds presets after a preview, one by hand and some from a past case', async () => {
    await page.goto(`/cases/${caseId}?tab=proposals`)
    await page.getByRole('link', { name: /^開關插座表/ }).click()
    const composer = page.getByRole('region', { name: '加開關插座' })
    await expect(composer.getByRole('button', { name: '孝親房', exact: true })).toBeVisible()
    await composer.getByRole('button', { name: '廚房', exact: true }).click()
    await composer.getByRole('button', { name: '帶入廚房常用（8 項）' }).click()
    await composer.getByRole('checkbox', { name: /洗碗機/ }).uncheck()
    await composer.getByRole('button', { name: '加入 7 項' }).click()
    await expect(kitchen.getByRole('button', { name: /專用迴路\s*電鍋\s*×1\s*離地 110 cm/ })).toBeVisible()
    await composer.getByRole('button', { name: '孝親房', exact: true }).click()
    await composer.getByRole('button', { name: '單插', exact: true }).click()
    await composer.getByRole('button', { name: '多一個' }).click()
    await composer.getByRole('button', { name: '離地 60 cm' }).click()
    await composer.getByLabel('用途或位置').fill('床頭')
    await composer.getByLabel('用途或位置').press('Enter')
    await expect(composer.getByText('已加入：孝親房：單插（床頭） ×2')).toBeVisible()
    await expect(composer.getByLabel('用途或位置')).toBeFocused()
    await page.getByRole('button', { name: '從過去案件帶入' }).click()
    await page.getByRole('button', { name: new RegExp(pastName) }).click()
    await page.getByRole('checkbox', { name: /吸塵器/ }).uncheck()
    await page.getByRole('button', { name: '加入 1 項' }).click()
    await expect(page.getByRole('region', { name: '客廳', exact: true })).toContainText('電視櫃')
  })

  await test.step('the schedule warns that the list is not confirmed, and sends it from there', async () => {
    await page.goto(`/cases/${caseId}?tab=schedule#schedule-${electrician.id}`)
    const gaps = page.locator(`#schedule-${electrician.id}`).getByRole('region', { name: /進場前還缺/ })
    await gaps.getByRole('button', { name: /^LINE 傳給業主：開關插座表還沒傳給業主確認/ }).click()
    await sendToLine(gaps.getByRole('link', { name: '傳到 LINE' }))
    await expect(gaps.getByText('業主還沒確認開關插座表')).toBeVisible()
  })

  const crewToken = (await apiCall<{ token: string }>(page, 'POST', `/schedule/${electrician.id}/link`)).token
  const { client: crew, clientPage: crewPage } = await openClient(browser)
  await test.step('the electrician sees heights per space, no client name, and that it is not confirmed yet', async () => {
    await crewPage.goto(`/s/${crewToken}`)
    await expect(crewPage.getByRole('region', { name: '先不要做' })).toContainText('開關插座')
    await crewPage.getByRole('heading', { name: '開關插座', exact: true }).click()
    await expect(crewPage.getByRole('region', { name: '廚房', exact: true })).toContainText('離地 110 cm')
    await expect(crewPage.getByText('林小姐')).toHaveCount(0)
  })

  await page.goto(`/cases/${caseId}/outlets`)
  const list = (await (await page.request.get(`/api/cases/${caseId}/outlets`)).json()) as OutletList & { shareToken: string }
  const cooker = list.outlets.find(({ purpose }) => purpose === '電鍋')?.id ?? 0
  const { client, clientPage } = await openClient(browser)

  await test.step('client asks for one more, but the designer changed a height meanwhile', async () => {
    await clientPage.goto(`/s/${list.shareToken}`)
    await clientPage.getByRole('button', { name: '寫備註：孝親房：單插（床頭）' }).click()
    await clientPage.getByLabel('備註（床頭）').fill('要接電動床')
    await clientPage.getByRole('button', { name: '＋ 想多裝一個' }).click()
    await clientPage.getByRole('button', { name: '廚房', exact: true }).click()
    await clientPage.getByLabel('想在哪裡多裝、用來做什麼').fill('中島充電')
    await apiCall(page, 'PUT', `/outlets/${cooker}`, { space: '廚房', kind: '專用迴路', quantity: 1, heightCm: 95, purpose: '電鍋', note: '' })
    await clientPage.getByLabel('您的姓名').fill('林小姐')
    await clientPage.getByRole('button', { name: '確認清單，並送出補充 2 項' }).click()
    const refused = clientPage.getByRole('alert').filter({ hasText: '設計師剛改過清單，所以還沒送出' })
    await expect(refused).toContainText('高度 110 cm 改成 95 cm')
    await clientPage.getByRole('button', { name: '確認清單，並送出補充 2 項' }).click()
    await expect(clientPage.getByRole('heading', { name: '開關插座表（第 1 版）' })).toBeInViewport()
  })

  await test.step('designer fills in what the client asked for, which needs another confirmation', async () => {
    await page.goto(`/cases/${caseId}`)
    await page.getByText('業主補充了開關插座表 2 項').first().click()
    await expect(page.getByRole('region', { name: '孝親房', exact: true })).toContainText('業主備註：要接電動床')
    await kitchen.getByRole('button', { name: /中島充電/ }).click()
    await kitchen.getByRole('button', { name: 'USB 插座' }).click()
    await kitchen.getByRole('button', { name: '儲存' }).click()
    await page.getByRole('button', { name: '都看過了' }).click()
    await expect(status).toContainText('還沒傳給業主')
    await clientPage.reload()
    await expect(clientPage.getByRole('region', { name: '廚房', exact: true })).toContainText('USB 插座 ×1')
    await clientPage.getByLabel('您的姓名').fill('林小姐')
    await clientPage.getByRole('button', { name: '確認這份開關插座表' }).click()
    await expect(clientPage.getByRole('heading', { name: '開關插座表（第 2 版）' })).toBeVisible()
  })

  await test.step('the designer tells the electrician from the list page, who then sees what changed since the last look, once', async () => {
    await page.reload()
    await expect(page.getByText('水電工程 阿明：改了開關插座，師傅還沒看過')).toBeVisible()
    await page.getByRole('button', { name: '告訴水電改了' }).click()
    const text = decodeURIComponent((await page.getByRole('link', { name: '傳到 LINE' }).getAttribute('href')) ?? '')
    expect(text).toContain('高度 110 cm 改成 95 cm')
    await crewPage.reload()
    const update = crewPage.getByRole('region', { name: '設計師改了內容，和你上次看的不同' })
    await expect(update).toContainText('高度 110 cm 改成 95 cm')
    await expect(update).toContainText('新增「廚房：USB 插座（中島充電） ×1」')
    await expect(crewPage.getByText('要接電動床')).toHaveCount(0)
    await update.getByRole('button', { name: '知道改了哪裡' }).click()
    await expect(update).toHaveCount(0)
    await crewPage.reload()
    await expect(crewPage.getByRole('heading', { name: '開關插座', exact: true })).toBeVisible()
    await expect(update).toHaveCount(0)
    await page.reload()
    await expect(kitchen).toBeVisible()
    await expect(page.getByText(/師傅還沒看過/)).toHaveCount(0)
  })

  await test.step('another trade does not see it, and the progress link lists the confirmed version', async () => {
    const painterLink = await apiCall<{ token: string }>(page, 'POST', `/schedule/${painter.id}/link`)
    await crewPage.goto(`/s/${painterLink.token}`)
    await expect(crewPage.getByRole('region', { name: '進場資訊' })).toContainText('油漆')
    await expect(crewPage.getByText('開關插座')).toHaveCount(0)
    const { token } = await apiCall<{ token: string }>(page, 'POST', `/cases/${caseId}/progress-link`)
    await clientPage.goto(`/s/${token}`)
    await openFold(clientPage, '設計、報價與變更紀錄')
    await clientPage.getByRole('link', { name: /開關插座表 第 2 版/ }).click()
    await expect(clientPage.getByRole('heading', { name: '開關插座表（第 2 版）' })).toBeVisible()
  })
  expect(failures).toEqual([])
  await client.close()
  await crew.close()
})
