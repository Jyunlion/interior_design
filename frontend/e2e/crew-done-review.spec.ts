import { expect, test } from './fixtures.ts'
import { logIn, openCrewForm, openHome } from './designer.ts'
import { failedApiCalls, openClient, seedConfirmedQuote, taipeiDaysFromToday, uniqueSuffix } from './journey.ts'

test('designer asks the crew for rework, the crew reports it done and the designer confirms the work', async ({ page, browser }) => {
  const caseName = `E2E 周宅泥作 ${uniqueSuffix()}`
  const crewName = `阿強${uniqueSuffix()}`
  const privateLine = '收邊細、要提早一週約'
  const designerFailures = failedApiCalls(page)
  await logIn(page)
  const caseId = await seedConfirmedQuote(page, caseName, [{ trade: '泥作', name: '浴室地壁磚', unit: '坪', quantity: 4, unitPrice: 9000 }], '台北市大安區和平東路 20 號')
  const assignment = page.getByRole('listitem').filter({ hasText: `泥作・${crewName}` })
  const review = assignment.getByRole('region', { name: '完工確認' })

  const crewLink = await test.step('designer schedules the tiler and generates the crew link', async () => {
    await page.goto(`/cases/${caseId}?tab=schedule`)
    await openCrewForm(page)
    await page.getByLabel('工種', { exact: true }).fill('泥作')
    await page.getByLabel('師傅', { exact: true }).fill(crewName)
    await page.getByLabel('進場日').fill(taipeiDaysFromToday(0))
    await page.getByRole('button', { name: '加入排程' }).click()
    await assignment.getByRole('button', { name: '傳給師傅' }).click()
    const href = await assignment.getByRole('link', { name: '預覽師傅畫面' }).getAttribute('href')
    return new URL(href ?? '', page.url()).pathname
  })

  const { client: crew, clientPage: crewPage, clientFailures: crewFailures } = await openClient(browser)

  await test.step('crew confirms and reports done', async () => {
    await crewPage.goto(crewLink)
    await crewPage.getByRole('button', { name: '可以進場，確認' }).click()
    await crewPage.getByRole('button', { name: '做完了，回報完工' }).click()
    await crewPage.getByRole('form', { name: '完工回報' }).getByRole('button', { name: '送出完工回報' }).click()
    await crewPage.getByRole('alertdialog', { name: '確認回報完工' }).getByRole('button', { name: '已經封起來了' }).click()
    await crewPage.getByRole('button', { name: '確定回報' }).click()
    await expect(crewPage.getByText(new RegExp(`^${crewName} 已於 .+ 回報完工$`))).toBeVisible()
    await expect(crewPage.getByText('等設計師確認完工、填工錢')).toBeVisible()
  })

  await test.step('home lists the done report waiting for confirmation', async () => {
    await openHome(page)
    await expect(page.getByText(/^師傅完工待確認 \d+ 項$/).first()).toBeVisible()
  })

  await test.step('designer asks for rework with a note', async () => {
    await page.goto(`/cases/${caseId}?tab=schedule`)
    await expect(review.getByText('完工待確認', { exact: true })).toBeVisible()
    await review.getByRole('button', { name: '請師傅補做' }).click()
    await review.getByRole('textbox', { name: '要補做的地方' }).fill('浴室門檻矽利康沒收邊，麻煩重打')
    await review.getByRole('button', { name: '送出補做要求' }).click()
    await expect(review.getByText('已請師傅補做，傳給師傅')).toBeVisible()
    await expect(review.getByText(/^已請師傅補做・/)).toBeVisible()
  })

  await test.step('crew sees the rework request and reports it done', async () => {
    await crewPage.reload()
    const box = crewPage.getByRole('region', { name: '設計師請您補做' })
    await expect(box.getByText('浴室門檻矽利康沒收邊，麻煩重打')).toBeVisible()
    await box.getByRole('button', { name: '補好了，回報補做完成' }).click()
    await box.getByRole('textbox', { name: '說明（選填）' }).fill('門檻已重新收邊')
    await box.getByRole('button', { name: '送出補做完成' }).click()
    await expect(crewPage.getByText(new RegExp(`^${crewName} 已於 .+ 回報補做完成，等設計師確認$`))).toBeVisible()
    await expect(crewPage.getByText('設計師當時要求：浴室門檻矽利康沒收邊，麻煩重打')).toBeVisible()
  })

  await test.step('designer confirms the work', async () => {
    await page.reload()
    await expect(review.getByText(new RegExp(`^${crewName} .+ 回報補做完成$`))).toBeVisible()
    await expect(review.getByText('門檻已重新收邊')).toBeVisible()
    await expect(review.getByText('當時請師傅補做：浴室門檻矽利康沒收邊，麻煩重打')).toBeVisible()
    const confirmDone = async () => {
      await review.getByRole('button', { name: '確認完工' }).click()
      await review.getByRole('alertdialog', { name: '照片還沒拍齊' }).getByRole('button', { name: '仍要確認完工' }).click()
    }
    await confirmDone()
    const pay = review.getByRole('form', { name: `${crewName}的議定工錢` })
    await expect(pay).toBeVisible()
    await openHome(page)
    await page.locator(`a[href^="/cases/${caseId}?tab=schedule#crew-pay-"]`).last().click()
    await expect(pay.getByRole('textbox')).toBeInViewport()
    await review.getByRole('button', { name: '取消確認' }).click()
    await confirmDone()
    await pay.getByRole('textbox').fill('36000')
    await pay.getByRole('button', { name: '存工錢' }).click()
    await expect(review.getByText('已確認完工，告訴師傅')).toBeVisible()
    await expect(review.getByText(/^✓ 已確認完工・/)).toBeVisible()
    await review.getByRole('textbox', { name: new RegExp(`記一句${crewName}`) }).fill(privateLine)
    await review.getByRole('button', { name: '儲存' }).click()
    await expect(review.getByText('✓ 記下了，下次選師傅時會看到')).toBeVisible()
  })

  await test.step('crew link shows the confirmation and the claim', async () => {
    await crewPage.reload()
    await expect(crewPage.getByRole('button', { name: /^請款，還可請 NT\$.36,000$/ })).toBeVisible()
    await expect(crewPage.getByText(/^設計師已確認完工（.+），辛苦了！$/)).toBeVisible()
    await expect(crewPage.getByRole('region', { name: '設計師請您補做' })).toHaveCount(0)
    await expect(crewPage.getByText('設計師當時要求：浴室門檻矽利康沒收邊，麻煩重打')).toBeVisible()
    await expect(crewPage.getByText(privateLine)).toHaveCount(0)
  })

  await crew.close()
  expect(designerFailures).toEqual([])
  expect(crewFailures).toEqual([])
})
