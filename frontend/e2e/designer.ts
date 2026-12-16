import { expect, type Locator, type Page } from '@playwright/test'

export const designerPassword = 'e2e-designer-password'

export async function logIn(page: Page) {
  await page.goto('/login')
  await page.getByLabel('密碼').fill(designerPassword)
  const loggedIn = page.waitForResponse((response) => response.url().endsWith('/api/auth/login'))
  await page.getByRole('button', { name: '登入' }).click()
  expect((await loggedIn).status()).toBe(200)
  await expect(page.getByRole('heading', { name: '案件', level: 1, exact: true })).toBeVisible()
}

export async function skipStudioGateIfShown(page: Page, done: Locator) {
  const skip = page.getByRole('button', { name: '先不填，照樣傳' })
  await expect(skip.or(done).first()).toBeVisible()
  if (await skip.isVisible()) {
    await skip.click()
  }
  await expect(done).toBeVisible()
}
