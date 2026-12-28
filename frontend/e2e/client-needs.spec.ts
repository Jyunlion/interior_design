import { expect, test } from './fixtures.ts'
import { createIntakeLink, leadRow, logIn, pickFromMore, skipStudioGateIfShown } from './designer.ts'
import { apiCall, failedApiCalls, markSent, openClient, openFold, sendToLine, uniqueSuffix } from './journey.ts'

type NeedList = { needs: { id: number; text: string }[] }

test('what the client asked for becomes a list they confirm, and unsettled musts are shown before the quote goes out', async ({ page, browser }) => {
  test.slow()
  const name = `需求${uniqueSuffix()}`
  const failures = failedApiCalls(page)
  await logIn(page)
  const intakePath = await createIntakeLink(page, name)
  await apiCall(page, 'PUT', `/share/${intakePath.split('/').at(-1)}/intake`, {
    contactName: name, phone: '0912345678', address: '', areaPing: 28.5, budget: 0, budgetText: '', houseType: 'resale', spaces: '客廳要大收納櫃\n和室可以睡客人', finishBy: '',
    lifestyle: { adults: 2, children: 0, elders: 0, pets: ['cat'], cooking: 'daily', storage: ['clothes'], keepItems: ['piano'], keepNote: '', stylesLiked: [], stylesDisliked: [], styleNote: '' },
    photoIds: [], referencePhotoIds: [],
  })
  await page.goto('/intakes')
  await pickFromMore(leadRow(page, name), '建案抓概算')
  await expect(page.getByLabel('案件名稱')).toHaveValue(name)
  await page.getByRole('button', { name: '建立案件' }).click()
  await expect(page.getByRole('heading', { name: '概算（第 1 版）' })).toBeVisible()
  const caseId = Number(/cases\/(\d+)/.exec(page.url())?.[1])
  await apiCall(page, 'PUT', `/cases/${caseId}/measurements`, { items: [{ name: '和室', lengthCm: 300, widthCm: 300, heightCm: 260, note: '' }] })

  await test.step('designer brings in the intake answers after a preview, once', async () => {
    await page.goto(`/cases/${caseId}?tab=design`)
    await page.getByRole('link', { name: /^需求清單/ }).click()
    await page.getByRole('button', { name: '從需求調查帶入（6 項）' }).click()
    const preview = page.getByRole('region', { name: '從需求調查帶入' })
    await preview.getByRole('checkbox', { name: /收納：衣服鞋包多/ }).uncheck()
    await preview.getByRole('button', { name: '加入 5 項' }).click()
    await expect(page.getByRole('region', { name: '和室', exact: true })).toContainText('可以睡客人')
    await page.getByRole('button', { name: '更多：需求清單' }).click()
    await expect(page.getByRole('menuitem', { name: '從需求調查帶入（1 項）' })).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(page.getByRole('region', { name: '全室', exact: true })).toContainText('家裡有養貓家裡狀況')
    await expect(page.getByRole('checkbox', { name: /家裡有養貓/ })).toHaveCount(0)
  })

  await test.step('designer adds a need by hand and sends the list', async () => {
    const form = page.getByRole('form', { name: '加一項需求' })
    await form.getByRole('button', { name: '廚房' }).click()
    await form.getByLabel('業主說的需求').fill('洗碗機')
    await form.getByRole('button', { name: '一定要' }).click()
    await form.getByLabel('業主說的需求').press('Enter')
    await expect(page.getByRole('region', { name: '廚房', exact: true })).toContainText('洗碗機')
    await expect(form.getByLabel('業主說的需求')).toBeFocused()
    await expect(form.getByLabel('業主說的需求')).toHaveValue('')
    await expect(form.getByRole('button', { name: '想要' })).toHaveAttribute('aria-pressed', 'true')
    await page.getByRole('button', { name: '傳給業主確認' }).click()
    await sendToLine(page.getByRole('link', { name: '傳到 LINE' }))
    await expect(page.getByRole('region', { name: '確認狀態' })).toContainText('等業主確認')
  })

  const needs = (await (await page.request.get(`/api/cases/${caseId}/needs`)).json()) as NeedList
  const idOf = (text: string) => needs.needs.find((need) => need.text === text)?.id ?? 0
  const href = (await page.getByRole('link', { name: '預覽業主畫面' }).getAttribute('href')) ?? ''
  const { client, clientPage } = await openClient(browser)

  await test.step('client writes a note and adds a need, but the designer changed the list meanwhile', async () => {
    await clientPage.goto(new URL(href, page.url()).pathname)
    await expect(clientPage.getByRole('region', { name: '客廳', exact: true })).toContainText('要大收納櫃')
    await clientPage.getByRole('button', { name: '寫備註：客廳：要大收納櫃' }).click()
    await clientPage.getByLabel('備註（要大收納櫃）').fill('要放得下吸塵器')
    await clientPage.getByRole('button', { name: '＋ 補上沒列到的需求' }).click()
    await clientPage.getByRole('button', { name: '陽台' }).click()
    await clientPage.getByLabel('還想要什麼').fill('曬衣桿')
    await clientPage.getByRole('button', { name: '加進清單' }).click()
    await apiCall(page, 'PUT', `/needs/${idOf('洗碗機')}`, { space: '廚房', text: '六人份洗碗機', priority: 'must', sourceKey: '' })
    await markSent(page, href.split('/').at(-1) ?? '')
    await clientPage.getByLabel('您的姓名').fill('林小姐')
    await clientPage.getByRole('button', { name: '照這份做，備註供參考' }).click()
    const refused = clientPage.getByRole('alert').filter({ hasText: '設計師剛改過清單，所以還沒送出' })
    await expect(refused).toBeInViewport()
    await expect(refused).toContainText('「廚房：洗碗機」改成「六人份洗碗機」')
    await clientPage.getByRole('button', { name: '照這份做，備註供參考' }).click()
    await expect(clientPage.getByRole('heading', { name: '需求清單（第 1 版）' })).toBeInViewport()
    await expect(clientPage.getByRole('region', { name: '陽台', exact: true })).toContainText('曬衣桿')
  })

  await test.step('home and the list tell the designer what the client added', async () => {
    await page.goto(`/cases/${caseId}`)
    await page.getByText('業主補充了需求清單 2 項').first().click()
    await expect(page.getByRole('region', { name: '客廳', exact: true })).toContainText('業主備註：要放得下吸塵器')
    await page.getByRole('button', { name: '都看過了' }).click()
    await expect(page.getByText(/項還沒看過/)).toHaveCount(0)
  })

  await test.step('designer settles needs, with a reason for the one left out', async () => {
    const settled = page.getByRole('checkbox', { name: '已排進設計：廚房：六人份洗碗機' })
    await settled.click()
    await expect(settled).toBeChecked()
    await page.getByRole('region', { name: '和室', exact: true }).getByRole('button', { name: /可以睡客人/ }).click()
    await page.getByRole('button', { name: '這次不做' }).click()
    await page.getByLabel('這次不做的原因（業主看得到）').fill('和室改成書房')
    await page.getByRole('button', { name: '存成這次不做' }).click()
    await expect(page.getByText('這次不做：和室改成書房')).toBeVisible()
    await clientPage.reload()
    await expect(clientPage.getByRole('region', { name: '和室', exact: true })).toContainText('這次不做：和室改成書房')
  })

  await test.step('a need is linked to the cabinet that settles it, and opens again when the cabinet goes', async () => {
    const { cabinets } = await apiCall<{ cabinets: { id: number }[] }>(page, 'POST', `/cases/${caseId}/cabinets`, {
      cabinets: [{ space: '客廳', name: '收納高櫃', kind: '系統櫃', form: '高櫃', widthCm: 240, depthCm: 40, heightCm: null, toCeiling: true, door: '', board: '', hardware: '', interior: '', note: '' }],
    })
    const living = page.getByRole('region', { name: '客廳', exact: true })
    await page.goto(`/cases/${caseId}/needs?item=${idOf('要大收納櫃')}`)
    await living.getByRole('button', { name: /＋ 客廳 收納高櫃/ }).click()
    await expect(living).toContainText('做在：客廳 收納高櫃')
    await expect(page.getByRole('checkbox', { name: '已排進設計：客廳：要大收納櫃' })).toBeChecked()
    await apiCall(page, 'DELETE', `/cabinets/${cabinets[0].id}`)
    await page.reload()
    await expect(living).toContainText('接的「客廳 收納高櫃」刪掉了')
    await expect(page.getByRole('checkbox', { name: '已排進設計：客廳：要大收納櫃' })).not.toBeChecked()
  })

  await test.step('sending a quote lists the musts nobody has dealt with, without blocking', async () => {
    const quote = await apiCall<{ id: number }>(page, 'POST', `/cases/${caseId}/quotes`)
    await apiCall(page, 'PUT', `/quotes/${quote.id}`, {
      items: [{ trade: '木作', name: '系統櫃', unit: '式', quantityMilli: 1000, unitPrice: 200000, brandModel: '', note: '' }], terms: '', discount: 0, taxRate: 0,
    })
    await page.goto(`/quotes/${quote.id}`)
    await page.getByRole('button', { name: '送給業主確認' }).click()
    const notice = page.getByRole('alert').filter({ hasText: '業主「一定要」的需求' })
    await skipStudioGateIfShown(page, notice)
    await expect(notice).toBeInViewport()
    await expect(notice).toContainText('保留或沿用鋼琴')
    await expect(notice).not.toContainText('家裡有養貓')
    await expect(notice).not.toContainText('六人份洗碗機')
    await notice.getByRole('button', { name: '已排進設計：客廳：保留或沿用鋼琴' }).click()
    await expect(notice).toHaveCount(0)
    const rest = page.getByRole('alert', { name: '傳之前對一次' })
    await expect(rest).toContainText('還沒設付款分期')
    await rest.getByRole('button', { name: '照樣傳' }).click()
    await expect(page.getByRole('region', { name: '業主連結' })).toBeVisible()
  })

  await test.step('editing a confirmed need asks the client again and shows the change', async () => {
    await page.goto(`/cases/${caseId}/needs`)
    await page.getByRole('region', { name: '廚房', exact: true }).getByRole('button', { name: /六人份洗碗機/ }).click()
    await page.getByRole('button', { name: '修改內容' }).click()
    await page.getByRole('textbox', { name: '需求', exact: true }).fill('嵌入式洗碗機')
    await page.getByRole('button', { name: '儲存' }).click()
    await expect(page.getByRole('region', { name: '確認狀態' })).toContainText('有修改還沒傳')
    await clientPage.reload()
    await expect(clientPage.getByRole('heading', { name: '需求清單（第 1 版）' })).toBeVisible()
    await expect(clientPage.getByText('嵌入式洗碗機')).toHaveCount(0)
    await page.getByRole('button', { name: '把修改傳給業主' }).click()
    await sendToLine(page.getByRole('link', { name: '傳到 LINE' }))
    await expect(page.getByRole('region', { name: '確認狀態' })).toContainText('等業主確認')
    await clientPage.reload()
    await expect(clientPage.getByText('「廚房：六人份洗碗機」改成「嵌入式洗碗機」')).toBeVisible()
    await clientPage.getByLabel('您的姓名').fill('林小姐')
    await clientPage.getByRole('button', { name: '確認這份需求清單' }).click()
    await expect(clientPage.getByRole('heading', { name: '需求清單（第 2 版）' })).toBeVisible()
  })

  await test.step('the progress link lists the confirmed version', async () => {
    const { token } = await apiCall<{ token: string }>(page, 'POST', `/cases/${caseId}/progress-link`)
    await clientPage.goto(`/s/${token}`)
    await openFold(clientPage, '設計、報價與變更紀錄')
    await clientPage.getByRole('link', { name: /需求清單 第 2 版/ }).click()
    await expect(clientPage.getByText('嵌入式洗碗機')).toBeVisible()
  })
  expect(failures).toEqual([])
  await client.close()
})
