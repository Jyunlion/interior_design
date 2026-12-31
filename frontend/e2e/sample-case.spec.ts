import { logIn } from './designer.ts'
import { expect, test } from './fixtures.ts'
import { uniqueSuffix } from './journey.ts'

test('one tap opens a sample case that shows what clients and crews see, and removing it leaves nothing', async ({ page, context }) => {
  await logIn(page)
  await page.goto('/studio')
  await expect(page.getByRole('button', { name: '看範例案件' })).toBeVisible()
  await page.goto('/search?q=範例')
  const offer = page.getByRole('button', { name: '看範例案件' })
  await expect(offer).toBeVisible()
  await offer.click()
  await expect(page.getByRole('heading', { name: '範例・信義區 28 坪老屋翻新' })).toBeVisible()

  const sample = page.getByRole('region', { name: '範例案件' })
  await sample.getByRole('button', { name: '報價' }).click()
  await expect(page.getByRole('region', { name: '目前合約' }).getByText('NT$ 1,000,000')).toBeVisible()

  await page.getByRole('tab', { name: '設計', exact: true }).click()
  await page.getByRole('link', { name: /空間總覽/ }).click()
  await expect(page.getByRole('link', { name: /客廳/ })).toContainText('都定了')
  await expect(page.getByRole('link', { name: /廚房/ })).toContainText('還差 中島檯面')
  await page.goBack()

  const stuck = `看不懂還差什麼 ${uniqueSuffix()}`
  await page.getByRole('button', { name: '卡住了，回報這一頁' }).click()
  await page.getByLabel('想做什麼、卡在哪裡').fill(stuck)
  await page.getByLabel('＋ 加截圖或照片').setInputFiles({ name: 'stuck.png', mimeType: 'image/png', buffer: await page.screenshot() })
  await expect.poll(() => page.getByRole('img', { name: '要附的圖' }).evaluate((canvas: HTMLCanvasElement) => canvas.getContext('2d')?.getImageData(canvas.width / 2, canvas.height / 2, 1, 1).data[3])).toBe(255)
  await page.getByRole('button', { name: '送出' }).click()
  await expect(page.getByRole('status').filter({ hasText: '開發者看得到' })).toBeVisible()
  await page.getByRole('button', { name: '關閉', exact: true }).click()
  await page.goto('/studio')
  await page.getByRole('link', { name: /^回報的問題/ }).click()
  const report = page.getByRole('article').filter({ hasText: stuck })
  await report.getByRole('link', { name: /範例・信義區/ }).click()
  await expect(page.getByRole('tab', { name: '設計', exact: true })).toHaveAttribute('aria-selected', 'true')

  const clientPage = context.waitForEvent('page')
  await sample.getByRole('link', { name: '業主頁面' }).click()
  const client = await clientPage
  await expect(client.getByText('範例，內容都是虛構的')).toBeVisible()
  await expect(client.getByText('目前：木作進行中')).toBeVisible()
  await expect(client.getByText('廚房・中島檯面')).toBeVisible()
  await expect.poll(() => client.locator('img').evaluateAll((images) => images.slice(0, 2).every((image) => (image as HTMLImageElement).naturalWidth > 0))).toBe(true)

  const crewPage = context.waitForEvent('page')
  await sample.getByRole('link', { name: '師傅頁面' }).click()
  const crew = await crewPage
  await expect(crew.getByText('範例，內容都是虛構的')).toBeVisible()
  await expect(crew.getByRole('button', { name: '做完了，回報完工' })).toBeVisible()
  await expect(crew.getByText('設計師改了內容')).toHaveCount(0)
  await crew.getByRole('heading', { name: '施工圖' }).click()
  await expect(crew.getByText('平面配置圖', { exact: true }).first()).toBeVisible()

  await page.goto('/')
  await expect(page.getByRole('region', { name: '案件清單' }).getByRole('listitem').last()).toContainText('範例・信義區 28 坪老屋翻新')
  await page.getByRole('link', { name: /範例・信義區/ }).click()
  await page.getByRole('button', { name: '更多：範例案件' }).click()
  await page.getByRole('menuitem', { name: '刪除範例' }).click()
  await page.getByRole('button', { name: '確定刪除' }).click()
  await expect(page.getByRole('heading', { name: '案件', level: 1, exact: true })).toBeVisible()
  await expect(page.getByRole('link', { name: '工作室資料' })).toBeVisible()
  await expect(page.getByRole('link', { name: /範例・信義區/ })).toHaveCount(0)
  await client.reload()
  await expect(client.getByText('範例・信義區')).toHaveCount(0)
})
