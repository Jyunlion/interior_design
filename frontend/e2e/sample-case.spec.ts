import { logIn } from './designer.ts'
import { expect, test } from './fixtures.ts'

test('one tap opens a sample case that shows what clients and crews see, and removing it leaves nothing', async ({ page, context }) => {
  await logIn(page)
  await page.goto('/studio')
  await page.getByRole('button', { name: '看範例案件' }).click()
  await expect(page.getByRole('heading', { name: '範例・信義區 28 坪老屋翻新' })).toBeVisible()

  const sample = page.getByRole('region', { name: '範例案件' })
  await sample.getByRole('button', { name: '報價' }).click()
  await expect(page.getByRole('article').getByText('NT$ 1,000,000')).toBeVisible()

  const clientPage = context.waitForEvent('page')
  await sample.getByRole('link', { name: '業主頁面' }).click()
  const client = await clientPage
  await expect(client.getByText('範例，內容都是虛構的')).toBeVisible()
  await expect(client.getByText('目前：木作進行中')).toBeVisible()
  await expect.poll(() => client.locator('img').evaluateAll((images) => images.slice(0, 2).every((image) => (image as HTMLImageElement).naturalWidth > 0))).toBe(true)

  const crewPage = context.waitForEvent('page')
  await sample.getByRole('link', { name: '師傅頁面' }).click()
  const crew = await crewPage
  await expect(crew.getByText('範例，內容都是虛構的')).toBeVisible()
  await expect(crew.getByRole('button', { name: '做完了，回報完工' })).toBeVisible()

  await page.goto('/')
  await expect(page.getByRole('region', { name: '案件清單' }).getByRole('listitem').last()).toContainText('範例・信義區 28 坪老屋翻新')
  await page.getByRole('link', { name: /範例・信義區/ }).click()
  await page.getByRole('button', { name: '刪除範例' }).click()
  await page.getByRole('button', { name: '確定刪除' }).click()
  await expect(page.getByRole('heading', { name: '案件', level: 1, exact: true })).toBeVisible()
  await expect(page.getByRole('link', { name: '工作室資料' })).toBeVisible()
  await expect(page.getByRole('link', { name: /範例・信義區/ })).toHaveCount(0)
  await client.reload()
  await expect(client.getByText('範例・信義區')).toHaveCount(0)
})
