import { expect, type Locator, type Page } from '@playwright/test'

export const designerPassword = 'e2e-designer-password'

export async function logIn(page: Page) {
  await page.goto('/login')
  await page.getByLabel('密碼').fill(designerPassword)
  await page.getByRole('button', { name: '登入' }).click()
  await expect(page.getByRole('heading', { name: '案件', level: 1 })).toBeVisible()
}

export async function skipStudioGateIfShown(page: Page, done: Locator) {
  const skip = page.getByRole('button', { name: '先不填，照樣傳' })
  await expect(skip.or(done).first()).toBeVisible()
  if (await skip.isVisible()) {
    await skip.click()
  }
  await expect(done).toBeVisible()
}
