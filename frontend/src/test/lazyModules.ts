import { beforeAll, vi } from 'vitest'

type Importer = () => Promise<unknown>

const loadLimitMs = 60_000
const { unloaded } = vi.hoisted(() => ({ unloaded: new Set<Importer>() }))

vi.mock('../lib/lazyPage.ts', async (importOriginal) => {
  const original = await importOriginal<typeof import('../lib/lazyPage.ts')>()
  return {
    ...original,
    lazyPage: (importer: Parameters<typeof original.lazyPage>[0]) => {
      const page = original.lazyPage(importer)
      unloaded.add(() => importer().then(page.preload))
      return page
    },
  }
})

vi.mock('../lib/deskPart.ts', async (importOriginal) => {
  const original = await importOriginal<typeof import('../lib/deskPart.ts')>()
  return {
    ...original,
    deskPart: (importer: Parameters<typeof original.deskPart>[0]) => {
      unloaded.add(importer)
      return original.deskPart(importer)
    },
  }
})

vi.mock('../lib/lazyExtra.ts', async (importOriginal) => {
  const original = await importOriginal<typeof import('../lib/lazyExtra.ts')>()
  return {
    ...original,
    lazyExtra: (...[importer, instead]: Parameters<typeof original.lazyExtra>) => {
      unloaded.add(importer)
      return original.lazyExtra(importer, instead)
    },
  }
})

beforeAll(async () => {
  while (unloaded.size > 0) {
    const importers = [...unloaded]
    unloaded.clear()
    await Promise.all(importers.map((load) => load()))
  }
}, loadLimitMs)
