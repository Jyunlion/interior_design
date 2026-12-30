import { accessibilityChecker } from './accessibility.ts'
import { backToSelections, logIn, openHome, openSelection } from './designer.ts'
import { expect, test } from './fixtures.ts'
import { apiCall, drawnPhotos, expectLinkText, expectNoSidewaysScroll, failedApiCalls, linkText, taipeiDaysFromToday, uniqueSuffix } from './journey.ts'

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
    for (const spec of ['超耐磨', '海島型']) {
      await apiCall(page, 'POST', `/cases/${caseId}/selections`, { location: '客廳', item: '地板', spec, note: '', trade: '木作', photoIds: [], priceDelta: spec === '海島型' ? 12000 : 0 })
    }
    const lines = page.getByRole('group', { name: '這次要談的', exact: true })
    const row = (title: string) => lines.getByRole('listitem').filter({ has: page.getByRole('button', { name: new RegExp(`^${title}`) }) })
    const openRow = (title: string) => row(title).getByRole('button', { name: new RegExp(`^${title}`) }).click()
    const pickRow = (title: string) => page.getByRole('button', { name: new RegExp(`^${title}`) })
    const picked = () => page.waitForResponse((response) => response.url().endsWith('/meeting-agenda/picks') && response.ok())
    const views = page.getByRole('group', { name: '會前與開會時' })
    const saved = () => page.waitForResponse((response) => response.request().method() === 'PUT' && response.url().endsWith('/meeting-agenda/lines') && response.ok())

    await test.step('tomorrow’s appointment on the home page opens the topics with nothing picked for her', async () => {
      await openHome(page)
      await page.getByRole('region', { name: '明天要提醒的人' }).locator('summary').click()
      await page.getByRole('link', { name: `準備這次要談的：${caseName}` }).click()
      await expect(page.getByRole('heading', { name: '這次要談的', level: 1 })).toBeVisible()
      await expect(pickRow('開關插座表')).toHaveAttribute('aria-pressed', 'false')
      await expect(views.getByRole('button', { name: '開會時記（0）' })).toBeVisible()
      await expect(page.getByRole('button', { name: '先傳給業主' })).toBeDisabled()
      await expect(page.getByRole('button', { name: '整理成會議紀錄' })).toBeInViewport({ ratio: 1 })
      await expect(page.getByText('明天')).toContainText('14:00・選材')
      await expectNoSidewaysScroll(page)
    })

    await test.step('she picks a group and two topics, adds her own line and moves it first', async () => {
      await page.getByRole('textbox', { name: '自己加一件' }).fill('追加預算怎麼談')
      await page.getByRole('button', { name: '加入', exact: true }).click()
      await expect(pickRow('追加預算怎麼談')).toHaveAttribute('aria-pressed', 'true')
      const group = picked()
      await page.getByRole('button', { name: '整組加入：清單與尺寸' }).click()
      await group
      const left = picked()
      await pickRow('需求清單').click()
      await left
      const tile = picked()
      await pickRow('主浴 壁磚').click()
      await tile
      const need = picked()
      await pickRow('主臥 更衣室').click()
      await need
      const floor = picked()
      await pickRow('客廳 地板').click()
      await floor
      await accessibilityChecker(page).check('這次要談的（挑）')
      await views.getByRole('button', { name: '開會時記（5）' }).click()
      await expect(lines.getByRole('listitem')).toHaveCount(5)
      await openRow('追加預算怎麼談')
      await page.getByRole('button', { name: '調整：追加預算怎麼談' }).click()
      await page.getByRole('button', { name: '先談', exact: true }).click()
      await expect(lines.getByRole('listitem').first()).toContainText('追加預算怎麼談')
    })

    await test.step('the LINE text leaves out what only she wrote', async () => {
      await page.getByRole('button', { name: '先傳給業主' }).click()
      const line = page.getByRole('link', { name: '傳到 LINE' })
      await expectLinkText(line, '一起看插座和開關夠不夠用')
      await expectLinkText(line, '主浴的壁磚')
      expect(await linkText(line)).not.toContain('追加預算')
      expect(await linkText(line)).not.toContain('開關插座表')
      await page.getByRole('button', { name: '主臥 更衣室', exact: true }).click()
      await expectLinkText(line, '您提過的需求，要怎麼安排：主臥更衣室')
      await page.getByRole('button', { name: '關閉' }).click()
    })

    await test.step('at the meeting she types a decision and puts one off', async () => {
      await openRow('開關插座表')
      const typed = saved()
      const outlets = row('開關插座表')
      await outlets.getByRole('textbox', { name: '決定了什麼' }).fill('主浴多一個單插')
      await typed
      await outlets.getByRole('button', { name: '談過了' }).click()
      await expect(outlets.getByRole('textbox')).toHaveCount(0)
      await expect(outlets).toContainText('主浴多一個單插')
      await openRow('主浴 壁磚')
      await row('主浴 壁磚').getByRole('button', { name: '下次再談' }).click()
      await page.getByRole('textbox', { name: '下次談之前要做什麼' }).fill('林太太帶樣品回去看')
      await accessibilityChecker(page).check('這次要談的（記決定）')
    })

    await test.step('the client chooses a material on the spot and she records it', async () => {
      await openRow('客廳 地板')
      const floor = row('客廳 地板')
      await floor.getByRole('button', { name: /^B 海島型/ }).click()
      await expect(floor.getByRole('button', { name: '業主當面選定 B' })).toBeInViewport({ ratio: 1 })
      await accessibilityChecker(page).check('這次要談的（當面選定）')
      await floor.getByRole('button', { name: '業主當面選定 B' }).click()
      await expect(floor.getByText('✓ 當面選定')).toBeVisible()
      await expectNoSidewaysScroll(page)
      await floor.getByRole('link', { name: '去選材' }).click()
      await expect((await openSelection(page, '客廳・地板')).getByText('已定・當面選定')).toBeVisible()
      await backToSelections(page)
      await page.getByRole('link', { name: '返回' }).click()
      await expect(row('客廳 地板').getByRole('button', { name: '改回還沒選' })).toBeVisible()
    })

    await test.step('a need added on its own page is listed as a change of this meeting', async () => {
      await openRow('主臥 更衣室')
      await row('主臥 更衣室').getByRole('link', { name: '去需求清單' }).click()
      const add = page.getByRole('button', { name: '＋ 加一項需求' })
      const form = page.getByRole('form', { name: '加一項需求' })
      await expect(add.or(form).first()).toBeVisible()
      if (!(await form.isVisible())) {
        await add.click()
      }
      await form.getByRole('textbox', { name: '業主說的需求' }).fill('玄關要穿鞋椅')
      await expect(form.getByRole('button', { name: '玄關' })).toHaveAttribute('aria-pressed', 'true')
      await form.getByRole('button', { name: '加入清單' }).click()
      await expect(form.getByRole('status')).toHaveText('已加入玄關：玄關要穿鞋椅')
      await page.getByRole('link', { name: '返回' }).click()
      await page.getByText('這次改了 1 項').click()
      await expect(page.getByText(/^需求清單：新增「.*玄關要穿鞋椅/)).toBeVisible()
      await expect(page.getByRole('button', { name: '整理成會議紀錄' })).toBeInViewport({ ratio: 1 })
      await page.getByRole('button', { name: '整理成會議紀錄' }).click()
    })

    await test.step('the minutes are a draft to edit and send, and what is left comes back', async () => {
      const note = page.getByRole('listitem').filter({ hasText: '開關插座表：主浴多一個單插' }).first()
      await expect(note).toContainText('這次改了')
      await expect(note).not.toContainText('林太太帶樣品回去看')
      await note.getByRole('button', { name: '看全文' }).click()
      await expect(note).toContainText('1. 開關插座表：主浴多一個單插')
      await expect(note).toContainText('- 主浴 壁磚：林太太帶樣品回去看')
      await expect(note).toContainText('客廳 地板：選定「海島型」，加 NT$12,000')
      await expect(note).toContainText('- 需求清單：新增')
      await expect(note).not.toContainText('主臥 更衣室')
      await expect(note.getByText('會議討論', { exact: true })).toBeInViewport({ ratio: 1 })
      await expect
        .poll(async () => {
          const [title, tabs] = await Promise.all([note.getByText('會議討論', { exact: true }).boundingBox(), page.getByRole('tablist').boundingBox()])
          return title && tabs ? title.y - (tabs.y + tabs.height) : -1
        })
        .toBeGreaterThanOrEqual(0)
      await note.getByRole('button', { name: '傳給業主確認' }).click()
      await expect(note.getByRole('link', { name: '傳到 LINE' })).toBeVisible()
      await page.getByRole('link', { name: '準備這次要談的' }).click()
      await expect(pickRow('主浴 壁磚')).toContainText('上次說下次再談：林太太帶樣品回去看')
      await expect(pickRow('主浴 壁磚')).toHaveAttribute('aria-pressed', 'true')
      const talked = page.getByRole('region', { name: '上次談過，還沒定案' }).getByRole('button', { name: /^開關插座表/ })
      await expect(talked).toHaveAttribute('aria-pressed', 'false')
      const again = picked()
      await talked.click()
      await again
      await views.getByRole('button', { name: /^開會時記/ }).click()
      await openRow('開關插座表')
      await page.getByRole('link', { name: '去開關插座表' }).click()
      await expect(page.getByRole('heading', { name: '開關插座表', level: 1 })).toBeVisible()
      await page.getByRole('link', { name: '返回' }).click()
      await expect(page.getByRole('heading', { name: '這次要談的', level: 1 })).toBeVisible()
    })
    await test.step('searching for 會議 finds the minutes', async () => {
      await page.goto(`/search?q=${encodeURIComponent(`${caseName} 會議`)}`)
      await page.getByRole('region', { name: '會議紀錄' }).getByRole('link').click()
      await expect(page.getByRole('tab', { name: '設計' })).toHaveAttribute('aria-selected', 'true')
      await expect(page.getByRole('heading', { name: '會議紀錄' })).toBeVisible()
      await expect(page.getByRole('listitem').filter({ hasText: '開關插座表：主浴多一個單插' }).first()).toBeVisible()
    })
    expect(failures).toEqual([])
  })
}

test('a new case leads from booking the first meeting to the questions, and the answers become needs once', async ({ page }) => {
  const failures = failedApiCalls(page)
  await page.setViewportSize({ width: 390, height: 844 })
  await logIn(page)
  const { id: caseId } = await apiCall<{ id: number }>(page, 'POST', '/cases', { name: `E2E 第一次見面 ${uniqueSuffix()}`, clientName: '林太太', clientPhone: '', address: '', startOn: '' })
  const asked = (name: string) => page.getByRole('listitem', { name, exact: true })
  const saved = (key: string) => page.waitForResponse((response) => response.request().method() === 'PUT' && response.url().endsWith('/first-meeting/answers') && response.request().postDataJSON().key === key && response.ok())

  await test.step('booking opens with the purpose chosen, and then the next step is what to ask', async () => {
    await page.goto(`/cases/${caseId}`)
    await page.getByRole('link', { name: /下一步：約見面/ }).click()
    const visits = page.getByRole('region', { name: '業主到場' })
    await expect(visits.getByRole('button', { name: '見面', exact: true })).toHaveAttribute('aria-pressed', 'true')
    await expect
      .poll(async () => {
        const [choice, tabs] = await Promise.all([visits.getByRole('button', { name: '見面', exact: true }).boundingBox(), page.getByRole('tablist').boundingBox()])
        return choice && tabs ? choice.y - (tabs.y + tabs.height) : -1
      })
      .toBeGreaterThanOrEqual(0)
    await visits.getByRole('button', { name: '明天', exact: true }).click()
    await page.getByRole('tab', { name: '帳務' }).click()
    await page.getByRole('button', { name: '留下' }).click()
    const bar = page.locator('.action-bar')
    await expect(page.getByRole('button', { name: '新增會議紀錄' })).toHaveCount(0)
    await expect(bar.getByRole('button', { name: '加入行程' })).toBeInViewport({ ratio: 1 })
    await bar.getByRole('button', { name: '加入行程' }).click()
    await expect(visits.getByRole('button', { name: /^更多：行程/ })).toBeVisible()
    await expect(bar.getByRole('button', { name: '新增會議紀錄' })).toBeVisible()
    await page.goto(`/cases/${caseId}/agenda`)
    await expect(page.getByRole('link', { name: /第一次見面要問的/ })).toBeVisible()
    await page.goto(`/cases/${caseId}`)
    await page.getByRole('link', { name: /^下一步：.*見面，看要問的問題/ }).click()
    await expect(page.getByRole('heading', { name: '第一次見面要問的', level: 1 })).toBeVisible()
  })

  await test.step('she taps and types answers, and they are still there after a reload', async () => {
    const people = saved('household')
    await asked('幾個人住？').getByRole('button', { name: '大人多一位' }).click()
    await asked('幾個人住？').getByRole('button', { name: '長輩多一位' }).click()
    await people
    await asked('長輩要注意什麼？').getByRole('button', { name: '浴室裝扶手' }).click()
    await asked('裝潢預算大概多少？').getByRole('button', { name: '100-150 萬' }).click()
    await asked('現在有什麼問題？').getByRole('button', { name: '漏水' }).click()
    await asked('最後誰決定？').getByRole('button', { name: '不用問：最後誰決定？' }).click()
    const spaces = saved('spaces')
    await asked('想改哪些地方？').getByRole('textbox').fill('廚房要中島')
    await spaces
    await expectNoSidewaysScroll(page)
    await accessibilityChecker(page).check('第一次見面要問的')
    await page.waitForLoadState('networkidle')
    await page.reload()
    await expect(page.getByRole('button', { name: /^裝潢預算大概多少？\s*100-150 萬/ })).toBeVisible()
    await expect(page.getByRole('button', { name: /^最後誰決定？\s*不用問/ })).toBeVisible()
  })

  await test.step('one tap turns them into needs in the right space and fills the budget', async () => {
    await page.getByRole('button', { name: '整理成需求' }).click()
    await expect(page.getByRole('checkbox', { name: /^預算/ })).toBeChecked()
    await expect(page.getByRole('group', { name: '廚房', exact: true }).getByRole('checkbox', { name: /要中島/ })).toBeChecked()
    await expectNoSidewaysScroll(page)
    await accessibilityChecker(page).check('整理成需求')
    await page.getByRole('button', { name: /^加入 \d+ 項需求$/ }).click()
    await expect(page.getByRole('status')).toContainText('填好預算')
    await expect(page.getByRole('button', { name: /^加入 \d+ 項需求$/ })).toHaveCount(0)
    await page.getByRole('link', { name: '看需求清單' }).click()
    await expect(page.getByRole('region', { name: '浴室', exact: true })).toContainText('浴室裝扶手')
    await expect(page.getByRole('region', { name: '廚房', exact: true })).toContainText('要中島')
  })

  await test.step('they look at library photos together, and what the client likes becomes style needs', async () => {
    const tags = [
      { room: 'living', styles: ['cream'] },
      { room: 'kitchen', styles: ['industrial'] },
      { room: 'bath', styles: ['cream'] },
      { room: 'study', styles: ['industrial'] },
      { room: 'master', styles: ['nordic'] },
      { room: 'entry', styles: [] },
    ]
    const own: number[] = []
    for (const [index, photo] of (await drawnPhotos(page, tags.length)).entries()) {
      const uploaded = await page.request.post('/api/inspiration-photos', { multipart: { photo } })
      const { id } = (await uploaded.json()) as { id: number }
      await apiCall(page, 'POST', '/inspirations', { photoIds: [id], ...tags[index], note: '', source: '' })
      own.push(id)
    }
    await page.route('**/api/inspirations', async (route) => {
      const response = await route.fetch()
      const library = (await response.json()) as { photos: { id: number }[]; limit: number }
      await route.fulfill({ response, json: { ...library, photos: library.photos.filter(({ id }) => own.includes(id)) } })
    })
    const place = page.getByRole('status').filter({ hasText: '／' })
    const answers = page.getByRole('group', { name: '這張喜歡嗎' })
    const stylesInDeck = async () => {
      const src = (await page.getByRole('img', { name: /^第 \d 張/ }).getAttribute('src')) ?? ''
      return tags[own.indexOf(Number(/inspiration-photos\/(\d+)/.exec(src)?.[1]))].styles
    }
    await page.goto(`/cases/${caseId}/first-meeting`)
    await page.getByRole('link', { name: /^一起看照片/ }).click()
    await accessibilityChecker(page).check('挑要一起看的照片')
    await page.getByRole('button', { name: '開始看 6 張' }).click()
    await expect(place).toHaveText('1／6')
    await accessibilityChecker(page).check('一起看照片')
    for (let at = 1; at <= tags.length; at++) {
      await expect(place).toHaveText(`${at}／6`)
      await expect(answers.getByRole('button', { name: '略過' })).toBeEnabled()
      const [style] = await stylesInDeck()
      if (style === 'cream') {
        await page.mouse.move(120, 380)
        await page.mouse.down()
        await page.mouse.move(290, 384, { steps: 5 })
        await page.mouse.up()
      } else {
        await answers.getByRole('button', { name: style === 'industrial' ? '不喜歡' : '略過', exact: true }).click()
      }
      if (at === 3) {
        await expect(place).toHaveText('4／6')
        await answers.getByRole('button', { name: '回上一張' }).click()
        await expect(place).toHaveText('3／6')
        await page.reload()
        await expect(place).toHaveText('3／6')
        const again = await stylesInDeck()
        await answers.getByRole('button', { name: { cream: '喜歡', industrial: '不喜歡' }[again[0]] ?? '略過', exact: true }).click()
      }
    }
    await expect(page.getByRole('heading', { name: '喜歡 2 張' })).toBeVisible()
    await expect(page.getByRole('group', { name: '奶油風' }).getByRole('button', { name: '喜歡', exact: true })).toHaveAttribute('aria-pressed', 'true')
    await expect(page.getByRole('group', { name: '工業風' }).getByRole('button', { name: '不喜歡' })).toHaveAttribute('aria-pressed', 'true')
    await expectNoSidewaysScroll(page)
    await accessibilityChecker(page).check('一起看照片的結果')
    await page.getByRole('button', { name: /^存到「/ }).click()
    await expect(page.getByRole('status')).toContainText('業主喜歡奶油風；不喜歡工業風')
    await page.getByRole('link', { name: '看需求清單' }).click()
    await expect(page.getByText('喜歡的風格：奶油風')).toBeVisible()
    await expect(page.getByText('不要的風格：工業風')).toBeVisible()
  })

  await test.step('the liked photos become a proposal draft, arranged with the mouse at the desk', async () => {
    await page.goto(`/cases/${caseId}?tab=proposals`)
    await page.getByRole('button', { name: '新增設計提案' }).click()
    await page.getByRole('button', { name: '放入業主喜歡的 2 張' }).click()
    await expect(page.getByRole('button', { name: '復原「業主喜歡的 2 張」' })).toBeVisible()
    for (const space of ['客廳', '浴室']) {
      await expect(page.getByRole('button', { name: `${space}照片 1：加說明` })).toBeVisible()
      await expect(page.getByRole('list', { name: `${space}配色` }).getByRole('listitem')).toHaveCount(4)
    }
    await expectNoSidewaysScroll(page)
    await accessibilityChecker(page).check('提案草稿')
    await page.getByRole('button', { name: '浴室照片 1：加說明' }).click()
    await accessibilityChecker(page).check('提案草稿的照片')
    await page.getByLabel('品名（選填）').fill('暖色磚')
    await page.getByRole('button', { name: '完成' }).click()
    await page.setViewportSize({ width: 1280, height: 1400 })
    await page.getByRole('button', { name: '客廳照片 1：加說明' }).scrollIntoViewIfNeeded()
    await page.getByRole('button', { name: '浴室照片 1：暖色磚' }).dragTo(page.getByRole('button', { name: '客廳照片 1：加說明' }), { targetPosition: { x: 10, y: 60 }, steps: 12 })
    await expect(page.getByRole('button', { name: '客廳照片 1：暖色磚' })).toBeVisible()
    await expect(page.getByRole('button', { name: '客廳照片 2：加說明' })).toBeVisible()
    await expect(page.getByRole('complementary', { name: '業主看到的畫面' }).getByText('暖色磚')).toBeVisible()
    await expectNoSidewaysScroll(page)
    await accessibilityChecker(page).check('提案草稿與預覽')
    await expect(page.getByText(/已自動儲存/)).toBeVisible()
  })
  expect(failures).toEqual([])
})
