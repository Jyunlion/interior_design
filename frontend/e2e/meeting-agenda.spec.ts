import { accessibilityChecker } from './accessibility.ts'
import { logIn, openHome } from './designer.ts'
import { expect, test } from './fixtures.ts'
import { apiCall, failedApiCalls, taipeiDaysFromToday, uniqueSuffix } from './journey.ts'

for (const viewport of [
  { width: 390, height: 844 },
  { width: 360, height: 640 },
]) {
  test(`the designer prepares a meeting, notes what was decided and sends the minutes at ${viewport.width}`, async ({ page }) => {
    const failures = failedApiCalls(page)
    await page.setViewportSize(viewport)
    await logIn(page)
    const caseName = `E2E 開會宅 ${uniqueSuffix()}`
    const { id: caseId } = await apiCall<{ id: number }>(page, 'POST', '/cases', { name: caseName, clientName: '林太太', clientPhone: '', address: '', startOn: '' })
    await apiCall(page, 'POST', `/cases/${caseId}/schedule`, { trade: '水電', crewName: '阿明', startsOn: taipeiDaysFromToday(6), endsOn: taipeiDaysFromToday(8) })
    await apiCall(page, 'POST', `/cases/${caseId}/appointments`, { startsOn: taipeiDaysFromToday(1), startsAt: '14:00', title: '選材', place: '工作室', note: '', agreed: true })
    await apiCall(page, 'POST', `/cases/${caseId}/outlets`, { outlets: [{ space: '主浴', kind: '單插', quantity: 1, heightCm: 110, purpose: '免治馬桶', note: '' }] })
    await apiCall(page, 'POST', `/cases/${caseId}/needs`, { needs: [{ space: '主臥', text: '更衣室', priority: 'must', sourceKey: '' }] })
    await apiCall(page, 'POST', `/cases/${caseId}/selections`, { location: '主浴', item: '壁磚', spec: '灰色 60×60', note: '', trade: '泥作', photoIds: [], priceDelta: 0 })
    const lines = page.getByRole('list', { name: '這次要談的' })
    const saved = () => page.waitForResponse((response) => response.request().method() === 'PUT' && response.url().endsWith('/meeting-agenda/lines') && response.ok())

    await test.step('tomorrow’s appointment on the home page opens the list, sorted by the first trade', async () => {
      await openHome(page)
      await page.getByRole('link', { name: `準備這次要談的：${caseName}` }).click()
      await expect(page.getByRole('heading', { name: '這次要談的', level: 1 })).toBeVisible()
      await expect(lines.getByRole('listitem')).toHaveCount(4)
      await expect(lines.getByRole('listitem').nth(1)).toContainText('開關插座表')
      await expect(page.getByText('明天')).toContainText('14:00・選材')
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0)
    })

    await test.step('she adds her own line, moves it first and leaves one out', async () => {
      await page.getByRole('textbox', { name: '自己加一件' }).fill('追加預算怎麼談')
      await page.getByRole('button', { name: '加入', exact: true }).click()
      await expect(lines.getByRole('listitem')).toHaveCount(5)
      await lines.getByRole('button', { name: /追加預算怎麼談/ }).click()
      await page.getByRole('button', { name: '先談', exact: true }).click()
      await expect(lines.getByRole('listitem').first()).toContainText('追加預算怎麼談')
      await lines.getByRole('button', { name: /^需求清單/ }).click()
      await page.getByRole('button', { name: '這次不談' }).click()
      await expect(page.getByText('這次不談 1 件')).toBeVisible()
      await accessibilityChecker(page).check('這次要談的')
    })

    await test.step('the LINE text leaves out what only she wrote', async () => {
      await page.getByRole('button', { name: '先傳給業主' }).click()
      const line = page.getByRole('link', { name: '傳到 LINE' })
      const text = async () => decodeURIComponent((await line.getAttribute('href')) ?? '')
      expect(await text()).toContain('1. 開關插座表')
      expect(await text()).not.toContain('追加預算')
      await page.getByRole('button', { name: '主臥 更衣室', exact: true }).click()
      await expect.poll(text).toContain('主臥 更衣室')
      await page.getByRole('button', { name: '關閉' }).click()
    })

    await test.step('at the meeting she types a decision, ticks one and puts one off', async () => {
      await lines.getByRole('checkbox', { name: '談過了：開關插座表' }).check()
      const typed = saved()
      await page.getByRole('textbox', { name: '決定了什麼' }).fill('主浴多一個單插')
      await typed
      await lines.getByRole('button', { name: /^主浴 壁磚/ }).click()
      await page.getByRole('button', { name: '下次再談' }).click()
      await page.getByRole('textbox', { name: '下次談之前要做什麼' }).fill('林太太帶樣品回去看')
      await accessibilityChecker(page).check('這次要談的（記決定）')
      await expect(page.getByRole('button', { name: '整理成會議紀錄' })).toBeInViewport({ ratio: 1 })
      await page.getByRole('button', { name: '整理成會議紀錄' }).click()
    })

    await test.step('the minutes are a draft to edit and send, and what is left comes back', async () => {
      const note = page.getByRole('listitem').filter({ hasText: '下次再談' })
      await expect(note).toContainText('1. 開關插座表：主浴多一個單插')
      await expect(note).toContainText('- 主浴 壁磚：林太太帶樣品回去看')
      await expect(note).toBeInViewport()
      await note.getByRole('button', { name: '傳給業主確認' }).click()
      await expect(note.getByRole('link', { name: '傳到 LINE' })).toBeVisible()
      await page.getByRole('link', { name: '準備這次要談的' }).click()
      await expect(lines.getByRole('button', { name: /^主浴 壁磚/ })).toContainText('上次說下次再談：林太太帶樣品回去看')
      await expect(page.getByRole('region', { name: '上次談過，還沒定案' })).toContainText('開關插座表')
      await page.getByRole('link', { name: '去開關插座表' }).click()
      await expect(page.getByRole('heading', { name: '開關插座表', level: 1 })).toBeVisible()
      await page.getByRole('link', { name: '返回' }).click()
      await expect(page.getByRole('heading', { name: '這次要談的', level: 1 })).toBeVisible()
    })
    expect(failures).toEqual([])
  })
}
