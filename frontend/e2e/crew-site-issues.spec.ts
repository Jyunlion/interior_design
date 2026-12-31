import type { Page } from '@playwright/test'
import { expect, test } from './fixtures.ts'
import { addBlankItem, homeTask, logIn, openHome, skipStudioGateIfShown } from './designer.ts'
import { apiCall, failedApiCalls, openClient, seedConfirmedQuote, sendToLine, signOnPad, taipeiDaysFromToday, uniqueSuffix } from './journey.ts'

const photo = {
  name: 'leak.png',
  mimeType: 'image/png',
  buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64'),
}

async function seedPlumber(page: Page, caseName: string, crewName: string) {
  const caseId = await seedConfirmedQuote(page, caseName, [{ trade: '水電', name: '浴室配管', unit: '式', quantity: 1, unitPrice: 20000 }])
  const assignment = await apiCall<{ id: number }>(page, 'POST', `/cases/${caseId}/schedule`, {
    trade: '水電', crewName, crewPhone: '', startsOn: taipeiDaysFromToday(0), endsOn: taipeiDaysFromToday(2), note: '',
  })
  const crewLink = await apiCall<{ token: string }>(page, 'POST', `/schedule/${assignment.id}/link`)
  const progressLink = await apiCall<{ token: string }>(page, 'POST', `/cases/${caseId}/progress-link`)
  return { caseId, crewPath: `/s/${crewLink.token}`, progressToken: progressLink.token }
}

test('a hidden leak reported on site becomes a change order the client signs before the crew goes on', async ({ page, browser }) => {
  const suffix = uniqueSuffix()
  const caseName = `E2E 漏水宅 ${suffix}`
  const crewName = `阿明${suffix}`
  const leak = `浴室牆內水管漏水 ${suffix}`
  const designerFailures = failedApiCalls(page)
  await logIn(page)
  const { caseId, crewPath, progressToken } = await seedPlumber(page, caseName, crewName)
  await apiCall(page, 'POST', `/cases/${caseId}/schedule`, { trade: '油漆', crewName: `小陳${suffix}`, crewPhone: '', startsOn: taipeiDaysFromToday(7), endsOn: taipeiDaysFromToday(8), note: '' })
  const { client: crew, clientPage: crewPage, clientFailures: crewFailures } = await openClient(browser)
  const issues = crewPage.getByRole('region', { name: '現場問題', exact: true })
  const openIssues = () => issues.getByRole('heading', { name: '現場問題' }).click()

  await test.step('crew reports the leak with a photo and stops to wait', async () => {
    await crewPage.goto(crewPath)
    await crewPage.getByRole('button', { name: '回報問題' }).click()
    const form = crewPage.getByRole('form', { name: '回報現場問題' })
    await form.getByLabel('發生什麼事').fill(leak)
    await form.locator('input[type="file"]').setInputFiles(photo)
    await expect(form.getByRole('img', { name: '現場問題照片' })).toHaveCount(1)
    await form.getByRole('checkbox', { name: '先停下來等你回覆' }).check()
    await form.getByRole('button', { name: '送給設計師' }).click()
    await expect(form).toHaveCount(0)
    await expect(crewPage.getByRole('region', { name: '先不要做' })).toContainText('停下來等設計師回覆')
    await crewPage.getByRole('group').filter({ has: crewPage.getByRole('heading', { name: '現場問題', exact: true }) }).evaluate((fold: HTMLDetailsElement) => {
      fold.open = true
    })
    await expect(issues.getByText('等設計師回覆')).toBeVisible()
    await expect(issues.getByText('1 件等回覆')).toBeVisible()
    await expect(issues.getByRole('img', { name: '現場問題照片' })).toHaveCount(1)
  })

  await test.step('the client sees nothing of the raw report', async () => {
    const progress = await page.request.get(`/api/share/${progressToken}`)
    expect(progress.ok()).toBe(true)
    expect(await progress.text()).not.toContain(leak)
  })

  const reports = page.getByRole('region', { name: '師傅回報的現場問題' })

  const signPath = await test.step('designer finds it on the home page and sends a change order', async () => {
    await openHome(page)
    await expect(homeTask(page, caseName, '師傅停下來等你回覆 1 件')).toBeVisible()
    await page.goto(`/cases/${caseId}?tab=schedule#crew-issues`)
    await expect(reports.getByText('停下來等你', { exact: true })).toBeVisible()
    await reports.getByRole('button', { name: /^更多/ }).click()
    await reports.getByRole('menuitem', { name: '轉成變更單草稿' }).click()
    await expect(reports.getByText('變更單草稿開好了，先告訴師傅')).toBeVisible()
    await expect(reports.getByText('變更單 #1：草稿還沒傳給業主')).toBeVisible()
    await crewPage.reload()
    await openIssues()
    await expect(issues.getByText('設計師準備變更單')).toBeVisible()
    await openHome(page)
    await expect(homeTask(page, caseName, '草稿還沒傳給業主，師傅停工中 1 張')).toBeVisible()
    await page.goto(`/cases/${caseId}?tab=schedule#crew-issues`)
    await expect(reports.getByText('（1 件待處理）')).toBeVisible()
    await reports.getByRole('link', { name: '看變更單' }).click()
    await expect(page.getByText('師傅停工等這張變更單，還沒傳給業主。')).toBeVisible()
    await expect(page.getByLabel('補充說明')).toHaveValue(new RegExp(leak))
    await addBlankItem(page)
    await page.getByLabel('項目名稱').fill('更換牆內水管')
    await page.getByLabel('單價（元）').fill('6000')
    await page.getByLabel('工期增加（天）').fill('2')
    await page.getByRole('button', { name: '送給業主簽認' }).click()
    await page.getByRole('group', { name: '更換牆內水管的工種' }).getByRole('button', { name: '水電', exact: true }).click()
    await page.getByRole('button', { name: '送出', exact: true }).click()
    const shareCard = page.getByRole('region', { name: '業主連結' })
    await skipStudioGateIfShown(page, shareCard)
    const href = await shareCard.getByRole('link', { name: '預覽業主畫面' }).getAttribute('href')
    return new URL(href ?? '', page.url()).pathname
  })

  await test.step('crew is told to hold until the client decides', async () => {
    await crewPage.reload()
    await expect(crewPage.getByRole('region', { name: '先不要做' })).toContainText('業主同意前先不要做這一項。')
    await openIssues()
    await expect(issues.getByText('等業主決定')).toBeVisible()
    await expect(issues.getByText('變更單已經給業主，業主同意前先不要做這一項。')).toBeVisible()
    await expect(issues.getByRole('button', { name: '撤回' })).toHaveCount(0)
    await expect(issues.getByText('6,000')).toHaveCount(0)
  })

  await test.step('client sees the photo in the change order and signs, then the crew may go on', async () => {
    const { client, clientPage, clientFailures } = await openClient(browser)
    await clientPage.goto(`/s/${progressToken}`)
    await expect(clientPage.getByRole('region', { name: '待您處理' }).getByRole('listitem').first()).toContainText('這一項先停工，等您回覆才能繼續做')
    await clientPage.goto(signPath)
    await expect(clientPage.getByText(leak).first()).toBeVisible()
    await expect(clientPage.locator(`img[src*="/photos/"]`)).toHaveCount(1)
    await clientPage.getByLabel('您的姓名').fill('林美華')
    await signOnPad(clientPage)
    await clientPage.getByRole('button', { name: '我同意這份變更' }).click()
    await expect(clientPage.getByText(/林美華 已於 .+同意/)).toBeVisible()
    expect(clientFailures).toEqual([])
    await client.close()
    await crewPage.reload()
    await expect(crewPage.getByRole('region', { name: '先不要做' })).toHaveCount(0)
    await expect(crewPage.getByText(/：這段工錢還沒談好，先跟設計師確認$/)).toBeVisible()
    await openIssues()
    await expect(issues.getByText('業主同意變更', { exact: true })).toBeVisible()
    await expect(issues.getByText('這段工錢還沒談好，先跟設計師確認')).toBeVisible()
  })

  await test.step('designer is asked to tell the crew until the message is sent', async () => {
    const card = page.locator('.case-card').filter({ hasText: caseName })
    await openHome(page)
    await expect(homeTask(page, caseName, '變更單的結果還沒告訴師傅 1 件')).toBeVisible()
    await page.goto(`/cases/${caseId}?tab=schedule#crew-issues`)
    await expect(reports.getByRole('button', { name: 'LINE 告訴師傅' })).toBeVisible()
    await reports.getByRole('link', { name: '看變更單' }).click()
    const notice = page.getByRole('region', { name: '告訴師傅業主的決定' })
    await notice.getByRole('button', { name: 'LINE 告訴師傅' }).click()
    await sendToLine(notice.getByRole('link', { name: '傳到 LINE' }))
    await expect(notice).toHaveCount(0)
    const shift = page.getByRole('region', { name: '順延排程' })
    await shift.getByRole('button', { name: '看順延後的日期' }).click()
    await page.getByRole('button', { name: '改 2 組的日期' }).click()
    await page.getByRole('dialog', { name: '通知新日期' }).getByRole('button', { name: '關閉', exact: true }).click()
    await expect(shift).toHaveCount(0)
    await openHome(page)
    await expect(card).toBeVisible()
    await expect(homeTask(page, caseName, '變更單的結果還沒告訴師傅')).toHaveCount(0)
  })

  await crew.close()
  expect(designerFailures).toEqual([])
  expect(crewFailures).toEqual([])
})

test('the crew withdraws a mistaken report, and a reply reaches the next one', async ({ page, browser }) => {
  const suffix = uniqueSuffix()
  const caseName = `E2E 尺寸宅 ${suffix}`
  const mistake = `看錯圖 ${suffix}`
  const mismatch = `門洞比圖小 3 公分 ${suffix}`
  const designerFailures = failedApiCalls(page)
  await logIn(page)
  const { caseId, crewPath } = await seedPlumber(page, caseName, `阿德${suffix}`)
  const { client: crew, clientPage: crewPage, clientFailures: crewFailures } = await openClient(browser)
  const issues = crewPage.getByRole('region', { name: '現場問題', exact: true })
  const openIssues = () => issues.getByRole('heading', { name: '現場問題' }).click()

  async function report(description: string, button: string, extra = '') {
    await crewPage.getByRole('button', { name: button }).click()
    await crewPage.getByLabel('發生什麼事').fill(description)
    await crewPage.getByLabel('要加多少錢（選填）').fill(extra)
    await crewPage.getByRole('button', { name: '送給設計師' }).click()
    await crewPage.getByRole('group').filter({ has: crewPage.getByRole('heading', { name: '現場問題', exact: true }) }).evaluate((fold: HTMLDetailsElement) => {
      fold.open = true
    })
    await expect(issues.getByRole('listitem').filter({ hasText: description })).toBeVisible()
  }

  await test.step('crew sends two reports and withdraws the first', async () => {
    await crewPage.goto(crewPath)
    await report(mistake, '回報問題')
    await report(mismatch, '回報問題')
    const wrong = issues.getByRole('listitem').filter({ hasText: mistake })
    await wrong.getByRole('button', { name: '撤回' }).click()
    await wrong.getByRole('button', { name: '確定撤回' }).click()
    await expect(wrong).toHaveCount(0)
  })

  await test.step('designer replies and adds a todo', async () => {
    await page.goto(`/cases/${caseId}?tab=schedule`)
    const reports = page.getByRole('region', { name: '師傅回報的現場問題' })
    await expect(reports.getByText('（1 件待處理）')).toBeVisible()
    const item = reports.getByRole('listitem').filter({ hasText: mismatch })
    const reply = item.getByRole('button', { name: '回覆師傅' })
    await reply.evaluate((button) => button.scrollIntoView({ block: 'end' }))
    await reply.click()
    const save = item.getByRole('button', { name: '存回覆' })
    await expect.poll(() => save.evaluate((button) => {
      const { x, y, width, height } = button.getBoundingClientRect()
      return button.contains(document.elementFromPoint(x + width / 2, y + height - 2))
    })).toBe(true)
    await item.getByLabel('回覆師傅').fill('照現場尺寸做')
    await save.click()
    await expect(item.getByText('傳 LINE 告訴師傅')).toBeVisible()
    await item.getByRole('button', { name: '完成' }).click()
    await item.getByRole('button', { name: /^更多/ }).click()
    await item.getByRole('menuitem', { name: '轉成待辦' }).click()
    await expect(item.getByText('已加入待辦')).toBeVisible()
    await item.getByRole('link', { name: '看待辦' }).click()
    await expect(page.locator('#case-todos')).toContainText(mismatch)
    await expect(page.locator('#case-todos')).toBeInViewport()
  })

  await test.step('crew reads the reply', async () => {
    await crewPage.reload()
    await expect(issues.getByText('1 件有回覆')).toBeVisible()
    await openIssues()
    await expect(issues.getByText('設計師回覆：照現場尺寸做')).toBeVisible()
  })

  await test.step('an extra the crew asks for waits under the change orders until the designer opens one', async () => {
    const extra = `要多拉一條管 ${suffix}`
    await report(extra, '回報問題', '3500')
    await expect(issues.getByRole('listitem').filter({ hasText: extra })).toContainText(/要加 NT\$.3,500/)
    await page.reload()
    const item = page.getByRole('region', { name: '師傅回報的現場問題' }).getByRole('listitem').filter({ hasText: extra })
    await item.getByRole('button', { name: '回覆師傅' }).click()
    await item.getByLabel('回覆師傅').fill('可以拉')
    await item.getByRole('button', { name: '存回覆' }).click()
    await expect(item.getByText(/要加 NT\$.3,500，要請業主簽變更單嗎？/)).toBeVisible()
    await item.getByRole('button', { name: '先不開' }).click()
    await expect(item.getByText('傳 LINE 告訴師傅')).toBeVisible()
    await page.goto(`/cases/${caseId}?tab=changes`)
    await page.getByRole('region', { name: '換你處理' }).getByRole('button', { name: /^開變更單：/ }).click()
    await expect(page.getByLabel('補充說明')).toHaveValue(new RegExp(extra))
    await expect(page.getByLabel('補充說明')).not.toHaveValue(/3500/)
    await expect(page.getByText(/成本填了師傅報的 NT\$.3,500/)).toBeVisible()
  })

  await crew.close()
  expect(designerFailures).toEqual([])
  expect(crewFailures).toEqual([])
})
