import { expect, test } from './fixtures.ts'

const preloadPattern = /<link rel="modulepreload" crossorigin href="\/assets\/SharePage-[^"]+\.js">/

test('share links preload the share page chunk with the entry, designer pages do not', async ({ request }) => {
  const share = await request.get('/s/not-a-real-token')
  expect(share.status()).toBe(200)
  expect(share.headers()['cache-control']).toBe('no-cache')
  const shareHTML = await share.text()
  expect(shareHTML).toMatch(preloadPattern)
  const preloaded = [...shareHTML.matchAll(/rel="modulepreload" crossorigin href="([^"]+)"/g)].map(([, href]) => href)
  for (const href of preloaded) {
    expect((await request.get(href)).status(), href).toBe(200)
  }

  const designer = await request.get('/cases/1')
  expect(await designer.text()).not.toMatch(preloadPattern)

  const missing = await request.get('/assets/SharePage-removed.js')
  expect(missing.status()).toBe(404)
})

test('an unknown share link has a neutral LINE preview with a reachable image', async ({ request }) => {
  const html = await (await request.get('/s/not-a-real-token')).text()
  expect(html.match(/<title>/g)).toHaveLength(1)
  expect(html).toContain('<meta property="og:title" content="室內設計文件">')
  expect(html).toContain('<meta name="robots" content="noindex">')
  const image = html.match(/property="og:image" content="([^"]+)"/)?.[1] ?? ''
  const response = await request.get(image)
  expect(response.headers()['content-type']).toBe('image/png')

  expect(await (await request.get('/cases/1')).text()).not.toContain('og:title')
})
