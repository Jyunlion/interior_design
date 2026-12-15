import { expect, test } from './fixtures.ts'
import { designerPassword } from './designer.ts'

test('a page chunk removed by a new deploy reloads the app once and the page opens', async ({ page }) => {
  const loggedIn = await page.request.post('/api/auth/login', { data: { password: designerPassword } })
  expect(loggedIn.status()).toBe(200)
  let staleServed = 0
  await page.route('**/assets/CatalogPage-*.js', async (route) => {
    if (staleServed > 0) {
      await route.continue()
      return
    }
    staleServed += 1
    await route.fulfill({ status: 200, contentType: 'text/html', body: '<!doctype html><html></html>' })
  })
  let loads = 0
  page.on('load', () => {
    loads += 1
  })

  await page.goto('/catalog')
  await expect(page.getByRole('heading', { name: '項目庫', level: 1 })).toBeVisible()
  expect(staleServed).toBe(1)
  expect(loads).toBe(2)
})
