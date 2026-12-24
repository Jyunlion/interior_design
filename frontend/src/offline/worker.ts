import { keptAnswers, keptAtHeader, keptPhotos, mayBeKeptHeader } from './names.ts'
import { answersToDrop, caseOf, endsLogin, isAppPage, isKeptAnswer, isKeptPhoto, photosToDrop, shellPage, shellPrefix, taipeiMinute, tooOld, withoutCosts, withoutSample, type KeptEntry } from './rules.ts'

export type Shell = { id: string; entry: string; files: string[] }

export type WorkerParts = {
  shell: Shell
  origin: string
  caches: CacheStorage
  fetch: typeof fetch
  now: () => number
}

type Later = (work: Promise<unknown>) => void

export const waits = { page: 5000, answer: 8000, answerWhenHanging: 2000, trim: 3000 }

const hangingForMs = 60_000
const downloadsAtOnce = 6
const late = Symbol('late')
const failed = Symbol('failed')

function pause(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

export function createWorker({ shell, origin, caches, fetch, now }: WorkerParts) {
  const shellName = shellPrefix + shell.id
  const shellFiles = new Set(shell.files)
  let session = 0
  let lastWrite = ''
  let trimming = false
  let hungAt = 0
  let sampleCase: string | undefined

  async function saveShellFile(cache: Cache, file: string) {
    if (await cache.match(file)) {
      return
    }
    const response = (await caches.match(file, { ignoreVary: true })) ?? (await fetch(file))
    if (!response.ok) {
      throw new Error(`${file} answered ${response.status}`)
    }
    await cache.put(file, response)
  }

  async function install() {
    const cache = await caches.open(shellName)
    const page = await fetch(shellPage, { cache: 'no-store' })
    if (!page.ok || !(await page.clone().text()).includes(shell.entry)) {
      throw new Error('the server is between two versions')
    }
    const waiting = [...shell.files]
    const download = async () => {
      for (let file = waiting.shift(); file !== undefined; file = waiting.shift()) {
        await saveShellFile(cache, file)
      }
    }
    await Promise.all(Array.from({ length: downloadsAtOnce }, download))
    await cache.put(shellPage, page)
  }

  async function forget() {
    session++
    await Promise.all([caches.delete(keptAnswers), caches.delete(keptPhotos)])
  }

  async function activate() {
    const names = await caches.keys()
    await Promise.all(names.filter((name) => name.startsWith(shellPrefix) && name !== shellName).map((name) => caches.delete(name)))
    await caches.delete(keptAnswers)
  }

  async function entriesOf(cache: Cache): Promise<KeptEntry[]> {
    const requests = await cache.keys()
    return Promise.all(
      requests.map(async (request) => {
        const { pathname, search } = new URL(request.url)
        return { path: pathname + search, at: (await cache.match(request))?.headers.get(keptAtHeader) ?? '' }
      }),
    )
  }

  async function trim() {
    if (trimming) {
      return
    }
    trimming = true
    const startedIn = session
    await pause(waits.trim)
    trimming = false
    for (const [name, toDrop] of [
      [keptAnswers, answersToDrop],
      [keptPhotos, photosToDrop],
    ] as const) {
      if (startedIn !== session) {
        return
      }
      const cache = await caches.open(name)
      if (startedIn !== session) {
        await caches.delete(name)
        return
      }
      await Promise.all(toDrop(await entriesOf(cache), now()).map((path) => cache.delete(path)))
    }
  }

  async function keep(name: string, path: string, body: BodyInit, type: string, startedIn: number) {
    if (startedIn !== session) {
      return
    }
    const cache = await caches.open(name)
    await cache.put(path, new Response(body, { headers: { 'Content-Type': type, [keptAtHeader]: taipeiMinute(now()) } }))
    if (startedIn !== session) {
      await caches.delete(name)
      return
    }
    await trim()
  }

  async function dropCase(id: string | undefined) {
    const cache = await caches.open(keptAnswers)
    const gone = (await entriesOf(cache)).filter((entry) => caseOf(entry.path) === id)
    await Promise.all(gone.map((entry) => cache.delete(entry.path)))
  }

  async function keepAnswer(path: string, response: Response, startedIn: number) {
    if (response.status === 401) {
      await forget()
    } else if (response.ok) {
      const { json, sample = sampleCase } = withoutSample(path, await response.text())
      if (sample !== sampleCase) {
        sampleCase = sample
        await dropCase(sample)
      }
      if (json !== null && (sample === undefined || caseOf(path) !== sample)) {
        await keep(keptAnswers, path, withoutCosts(json), 'application/json; charset=utf-8', startedIn)
      }
    } else if (response.status === 403 || response.status === 404 || response.status === 410) {
      await (await caches.open(keptAnswers)).delete(path)
    }
  }

  async function keepPhoto(path: string, response: Response, startedIn: number) {
    if (response.ok) {
      await keep(keptPhotos, path, await response.blob(), response.headers.get('Content-Type') ?? 'image/jpeg', startedIn)
    }
  }

  async function kept(name: string, path: string): Promise<Response | undefined> {
    const copy = await (await caches.open(name)).match(path)
    return copy && !tooOld({ at: copy.headers.get(keptAtHeader) ?? '' }, now()) ? copy : undefined
  }

  async function freshOr(fresh: Promise<Response>, wait: number | null, copyOf: (reason: symbol) => Promise<Response | undefined>): Promise<Response> {
    const settled = fresh.catch(() => failed)
    const first = await Promise.race(wait === null ? [settled] : [settled, pause(wait).then(() => late)])
    if (first instanceof Response) {
      hungAt = 0
      return first
    }
    hungAt = first === late ? now() : hungAt
    return (await copyOf(first as symbol).catch(() => undefined)) ?? fresh
  }

  function answer(request: Request, later: Later): Promise<Response> | null {
    const { origin: host, pathname, search } = new URL(request.url)
    const path = pathname + search
    if (host !== origin || request.method !== 'GET') {
      return null
    }
    if (request.mode === 'navigate') {
      return isAppPage(pathname) ? freshOr(fetch(request), waits.page, () => caches.open(shellName).then((cache) => cache.match(shellPage))) : null
    }
    if (shellFiles.has(path)) {
      return caches.match(path, { ignoreVary: true }).then((copy) => copy ?? fetch(request))
    }
    const startedIn = session
    const fetchAndKeep = (save: typeof keepAnswer) => {
      const fresh = fetch(request)
      later(fresh.then((response) => save(path, response.clone(), startedIn)).catch(() => undefined))
      return fresh
    }
    if (isKeptAnswer(path)) {
      return freshOr(fetchAndKeep(keepAnswer), now() - hungAt < hangingForMs ? waits.answerWhenHanging : waits.answer, async (reason) => {
        const copy = request.headers.has(mayBeKeptHeader) ? await kept(keptAnswers, path) : undefined
        return reason === late && (copy?.headers.get(keptAtHeader) ?? '') <= lastWrite ? undefined : copy
      })
    }
    return isKeptPhoto(path) ? freshOr(fetchAndKeep(keepPhoto), null, () => kept(keptPhotos, path)) : null
  }

  async function wrote(request: Request) {
    const { origin: host, pathname } = new URL(request.url)
    if (host !== origin || !pathname.startsWith('/api/')) {
      return
    }
    if (endsLogin(pathname)) {
      await forget()
      return
    }
    lastWrite = taipeiMinute(now())
    if (request.method === 'DELETE' && /^\/api\/cases\/\d+$/.test(pathname)) {
      await dropCase(caseOf(pathname))
    }
  }

  return { install, activate, answer, wrote }
}
