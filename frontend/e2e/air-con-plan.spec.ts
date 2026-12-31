import { expect, test } from './fixtures.ts'
import { logIn } from './designer.ts'
import { apiCall, chooseMore, failedApiCalls, openClient, sendToLine, taipeiDaysFromToday, uniqueSuffix } from './journey.ts'

test('the air conditioning plan estimates sizes, agrees with the outlet list, goes to the client, then to the air conditioning crew and the electrician, and into the quote', async ({ page, browser }) => {
  test.slow()
  const failures = failedApiCalls(page)
  await logIn(page)
  const { id: caseId } = await apiCall<{ id: number }>(page, 'POST', '/cases', { name: `冷氣 ${uniqueSuffix()}`, clientName: '林小姐' })
  const measured = (name: string, lengthCm: number) => ({ name, lengthCm, widthCm: 400, heightCm: 280, note: '', openings: [] })
  await apiCall(page, 'PUT', `/cases/${caseId}/measurements`, { items: [measured('主臥', 420), measured('客廳', 800)] })
  await apiCall(page, 'POST', `/cases/${caseId}/outlets`, { outlets: [{ space: '主臥', kind: '專用迴路', quantity: 1, heightCm: 220, purpose: '冷氣', note: '' }] })
  const crewLink = async (trade: string, crewName: string) => {
    const visit = await apiCall<{ id: number }>(page, 'POST', `/cases/${caseId}/schedule`, { trade, crewName, startsOn: taipeiDaysFromToday(3), endsOn: taipeiDaysFromToday(5) })
    return (await apiCall<{ token: string }>(page, 'POST', `/schedule/${visit.id}/link`)).token
  }
  const cooling = await openClient(browser)
  const wiring = await openClient(browser)
  const { client, clientPage } = await openClient(browser)
  const crews = [
    { crewPage: cooling.clientPage, token: await crewLink('空調', '阿冷') },
    { crewPage: wiring.clientPage, token: await crewLink('水電', '阿電') },
  ]

  await test.step('sizes are estimated from the measured area', async () => {
    await page.goto(`/cases/${caseId}?tab=design`)
    await page.getByRole('button', { name: /^還有 \d+ 項/ }).click()
    await page.getByRole('link', { name: /^冷氣配置表/ }).click()
    const composer = page.getByRole('region', { name: '加冷氣' })
    await composer.getByRole('group', { name: '空間' }).getByRole('button', { name: '主臥', exact: true }).click()
    await expect(composer.getByText('大約要 2.6–3.3 kW')).toBeVisible()
    await composer.getByRole('button', { name: '西曬' }).click()
    await expect(composer.getByText('大約要 2.9–4.0 kW')).toBeVisible()
    await composer.getByText('怎麼算的').click()
    await expect(composer.getByText(/每坪抓 450–550 kcal\/h。西曬，多抓 10–20%/)).toBeVisible()
    await composer.getByRole('button', { name: '3.6 kW' }).click()
    await composer.getByRole('button', { name: '床尾上方' }).click()
    await composer.getByText(/^室外機、排水/).click()
    await composer.getByRole('button', { name: '後陽台' }).click()
    await composer.getByRole('button', { name: '自然排水' }).click()
    await composer.getByRole('button', { name: '加入清單' }).click()
    await expect(composer.getByText(/^已加入：主臥/)).toBeVisible()
    await composer.getByRole('group', { name: '空間' }).getByRole('button', { name: '客廳', exact: true }).click()
    await composer.getByRole('button', { name: '吊隱式' }).click()
    await composer.getByLabel('冷房能力（kW）').fill('5.6')
    await composer.getByText(/^室外機、排水/).click()
    await composer.getByRole('button', { name: '排水器抽水' }).click()
    await composer.getByRole('button', { name: '加入清單' }).click()
    await expect(page.getByRole('region', { name: '客廳', exact: true })).toContainText('室外機在後陽台・排水器抽水・220V 專用迴路')
  })

  await test.step('the missing dedicated circuit goes into the outlet list', async () => {
    await page.getByText('1 個空間的冷氣專用迴路，兩張表寫的不一樣').click()
    await expect(page.getByText('客廳：冷氣要 1 迴，開關插座表沒有')).toBeVisible()
    await page.getByRole('button', { name: '補進開關插座表' }).click()
    await expect(page.getByText(/冷氣專用迴路，兩張表寫的不一樣/)).toHaveCount(0)
    const { outlets } = (await (await page.request.get(`/api/cases/${caseId}/outlets`)).json()) as { outlets: { space: string; kind: string }[] }
    expect(outlets.map(({ space, kind }) => `${space} ${kind}`).sort()).toEqual(['主臥 專用迴路', '客廳 專用迴路'].sort())
  })

  await test.step('both crews wait until the client confirms', async () => {
    for (const { crewPage, token } of crews) {
      await crewPage.goto(`/s/${token}`)
      await expect(crewPage.getByRole('region', { name: '先不要做' })).toContainText('業主還沒確認冷氣的位置和大小，先不要配管、拉冷氣的電')
      await expect(crewPage.getByText('3.6 kW')).toHaveCount(0)
    }
    await page.getByRole('button', { name: /^傳給業主確認$|^先請業主確認/ }).click()
    await expect(page.getByRole('link', { name: '傳到 LINE' })).toHaveAttribute('href', new RegExp(encodeURIComponent('1 項定好了，還有 1 項沒定')))
    await sendToLine(page.getByRole('link', { name: '傳到 LINE' }))
    const { shareToken } = (await (await page.request.get(`/api/cases/${caseId}/aircons`)).json()) as { shareToken: string }
    await clientPage.goto(`/s/${shareToken}`)
    await expect(clientPage.getByText('室外機在後陽台・自然排水・220V 專用迴路')).toBeVisible()
    await expect(clientPage.getByText('客廳：吊隱式的室內機位置還沒定。')).toBeVisible()
    await clientPage.getByRole('button', { name: '先問設計師' }).click()
    const question = clientPage.getByRole('form', { name: '只是想問' })
    await question.getByLabel('想問什麼').fill('客廳會不會很吵？')
    await question.getByLabel('您的姓名').fill('林小姐')
    await question.getByRole('button', { name: '送給設計師' }).click()
    await expect(clientPage.getByText('設計師已收到，回覆會寫在這裡。')).toBeVisible()
    await clientPage.getByLabel('您的姓名').fill('林小姐')
    await clientPage.getByRole('button', { name: '確認定好的 1 項' }).click()
    await expect(clientPage.getByRole('heading', { name: '冷氣配置表（第 1 版）' })).toBeVisible()
    await page.goto(`/cases/${caseId}/aircons`)
    await expect(page.getByText('業主已確認，還有 1 項沒定')).toBeVisible()
    await expect(page.getByRole('region', { name: '業主的提問' })).toContainText('客廳會不會很吵？')
    for (const { crewPage } of crews) {
      await crewPage.reload()
      await expect(crewPage.locator('#crew-aircons-title')).toBeAttached()
      await expect(crewPage.getByText('室外機在後陽台・自然排水・220V 專用迴路').first()).toBeAttached()
      await crewPage.getByRole('button', { name: '知道改了哪裡' }).click()
      await expect(crewPage.getByRole('button', { name: '知道改了哪裡' })).toHaveCount(0)
    }
  })

  await test.step('counts go into a draft quote', async () => {
    await page.goto(`/cases/${caseId}/aircons`)
    await chooseMore(page, '冷氣配置表', '開報價並加入數量')
    const sheet = page.getByRole('dialog', { name: '從冷氣配置表加入' })
    await expect(sheet.getByLabel('壁掛式 3.6 kW數量')).toHaveValue('1')
    await sheet.getByLabel('壁掛式 3.6 kW單價').fill('32000')
    await sheet.getByLabel('吊隱式 5.6 kW單價').fill('58000')
    await sheet.getByRole('button', { name: '加入 2 項' }).click()
    await page.getByRole('button', { name: '儲存', exact: true }).click()
    await expect(page.getByText(/^已儲存/)).toBeVisible()
  })

  await test.step('an edit asks the client again, stops both crews, tells them what changed, and the quote says it differs', async () => {
    await page.goto(`/cases/${caseId}/aircons`)
    const bedroom = page.getByRole('region', { name: '主臥', exact: true })
    await bedroom.getByRole('button', { name: /^壁掛式/ }).click()
    await bedroom.getByRole('button', { name: '窗戶上方' }).click()
    await bedroom.getByRole('button', { name: '多一台' }).click()
    await bedroom.getByRole('button', { name: '儲存' }).click()
    const livingRoom = page.getByRole('region', { name: '客廳', exact: true })
    await livingRoom.getByRole('button', { name: /^吊隱式/ }).click()
    await livingRoom.getByRole('button', { name: '門上方' }).click()
    await livingRoom.getByRole('button', { name: '儲存' }).click()
    await expect(page.getByRole('region', { name: '和報價的差異' })).toContainText('壁掛式 3.6 kW：原本 1 台（報價寫 1 台），現在 2 台')
    for (const { crewPage } of crews) {
      await crewPage.reload()
      await expect(crewPage.getByRole('region', { name: '先不要做' })).toContainText('設計師正在修改，先不要配管、拉冷氣的電')
      await expect(crewPage.getByText('床尾上方').first()).toBeAttached()
    }
    await page.getByRole('button', { name: '把修改傳給業主' }).click()
    await sendToLine(page.getByRole('link', { name: '傳到 LINE' }))
    await clientPage.reload()
    await clientPage.getByLabel('您的姓名').fill('林小姐')
    await clientPage.getByRole('button', { name: '確認這份冷氣配置表' }).click()
    await expect(clientPage.getByRole('heading', { name: '冷氣配置表（第 2 版）' })).toBeVisible()
    for (const { crewPage } of crews) {
      await crewPage.reload()
      await expect(crewPage.getByText(/數量 1 改成 2，室內機位置 床尾上方 改成 窗戶上方/).first()).toBeVisible()
    }
  })

  await test.step('it shows on the printed site sheet of both trades and in the handbook', async () => {
    await page.goto(`/cases/${caseId}/wall`)
    const sheets = page.getByRole('group', { name: '要印哪幾張' })
    for (const trade of ['空調', '水電']) {
      await sheets.getByRole('button', { name: trade }).click()
      await expect(page.getByRole('article', { name: `${trade}的施工單` })).toContainText('窗戶上方')
    }
    await page.goto(`/cases/${caseId}/handbook`)
    await expect(page.getByText('壁掛式 ×2').first()).toBeVisible()
  })
  expect(failures).toEqual([])
  await client.close()
  await cooling.client.close()
  await wiring.client.close()
})
