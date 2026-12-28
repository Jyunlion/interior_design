import type { Appointment, Case, CrewAssignment, SiteLog } from '../api/types.ts'
import { todayInTaipei } from '../lib/format.ts'
import { isOnline } from '../lib/network.ts'
import { quickCases } from '../lib/quickCases.ts'
import { onShown, shownQuickPageCase } from '../lib/quickPageCase.ts'
import { currentLogin } from '../lib/sessionHint.ts'
import { keptAnswers } from './names.ts'
import { caseOf, caseParts } from './rules.ts'
import { photoUrl, thumbUrl } from '../api/fileUrls.ts'
import { addDays } from '../lib/dateText.ts'
import { load, store } from '../lib/deviceStore.ts'

const filledKey = 'offlineFilled'
const refillAfterMs = 30 * 60_000
const fetchesAtOnce = 3
const casesToFill = 6
const openedForMs = 4000
const photosPerCase = 6
const workerPath = '/sw.js'
const removal = { tries: 30, retryMs: 2000 }

let switchedOff = false
let removing = false

async function somethingLeft(): Promise<boolean> {
  return (await navigator.serviceWorker.getRegistration()) !== undefined || (await caches.keys()).length > 0
}

async function removeWorker(): Promise<void> {
  const workers = navigator.serviceWorker
  workers.oncontrollerchange = null
  removing = true
  try {
    for (let tries = 0; tries < removal.tries && (await somethingLeft()); tries++) {
      await workers.register(`${workerPath}?removal=${tries}`, { updateViaCache: 'none' }).catch(() => undefined)
      await new Promise((resolve) => setTimeout(resolve, removal.retryMs))
    }
  } finally {
    removing = false
  }
}

async function checkSwitch(): Promise<void> {
  const { headers } = await fetch(workerPath, { method: 'HEAD', cache: 'no-store' })
  switchedOff = headers.get('X-Offline-App') === 'off'
  if (switchedOff && !removing) {
    removeWorker().catch(() => undefined)
  }
}

function checkSwitchWhenBack() {
  if (document.visibilityState === 'visible') {
    checkSwitch().catch(() => undefined)
  }
}

type Filled = { at: number; login: string | null }

async function keptCaseIds(): Promise<number[]> {
  const paths = (await (await caches.open(keptAnswers)).keys()).map(({ url }) => new URL(url).pathname).reverse()
  return [...new Set(paths.map(caseOf).filter((id) => id !== undefined))].map(Number)
}

async function readOnline(path: string): Promise<Response> {
  const response = await fetch(`/api${path}`, { credentials: 'same-origin', priority: 'low' })
  if (response.status === 401) {
    throw new Error('signed out')
  }
  return response
}

async function list<T>(path: string): Promise<T[]> {
  return (await (await readOnline(path)).json()) as T[]
}

async function read(paths: string[]): Promise<void> {
  const waiting = [...paths]
  const next = async () => {
    for (let path = waiting.shift(); path !== undefined && isOnline(); path = waiting.shift()) {
      await (await readOnline(path)).arrayBuffer()
    }
  }
  await Promise.all(Array.from({ length: fetchesAtOnce }, next))
}

const readCases = new Set<number>()

async function readCase(caseId: number): Promise<void> {
  readCases.add(caseId)
  await read(['', ...caseParts.map((part) => `/${part}`)].map((part) => `/cases/${caseId}${part}`))
  const logs = await list<SiteLog>(`/cases/${caseId}/site-logs`)
  await read(logs.flatMap(({ photoIds }) => photoIds).slice(0, photosPerCase).map((id) => thumbUrl(photoUrl(id)).replace('/api', '')))
}

const onDay = (day: string) => `from=${day}&to=${day}`

async function fill(earlierCases: number[]): Promise<void> {
  await checkSwitch()
  if (switchedOff) {
    return
  }
  const login = currentLogin()
  const today = todayInTaipei()
  const tomorrow = addDays(today, 1)
  const [cases, visits, crews] = await Promise.all([list<Case>('/cases'), list<Appointment>(`/appointments?${onDay(today)}`), list<CrewAssignment>(`/schedule?${onDay(today)}`)])
  await read(['/todos/due', '/task-snoozes', '/stop-notices', '/crew-contacts', '/site-log-phrases', `/appointments?${onDay(tomorrow)}`, `/schedule?${onDay(tomorrow)}`])
  const open = quickCases(cases, visits, crews, today)
  const wanted = [...open.filter((c) => c.today).map(({ id }) => id), ...earlierCases.filter((id) => open.some((c) => c.id === id))]
  for (const id of [...new Set(wanted)].slice(0, casesToFill)) {
    await readCase(id)
  }
  store(filledKey, { at: Date.now(), login } satisfies Filled)
}

let opened: ReturnType<typeof setTimeout> | undefined

function readOpenedCase() {
  clearTimeout(opened)
  opened = setTimeout(() => {
    const id = shownQuickPageCase()?.id
    if (id && !switchedOff && navigator.serviceWorker.controller && isOnline() && !readCases.has(id)) {
      readCase(id).catch(() => readCases.delete(id))
    }
  }, openedForMs)
}

function filledLately(): boolean {
  const filled = load<Filled>(filledKey, (value) => typeof value.at === 'number')
  return filled !== null && filled.login === currentLogin() && Date.now() - filled.at < refillAfterMs
}

export async function setUpOffline(): Promise<void> {
  const workers = navigator.serviceWorker
  if (!import.meta.env.PROD || !workers || !('caches' in window)) {
    return
  }
  const earlierCases = await keptCaseIds()
  const fillNow = () => {
    readCases.clear()
    fill(earlierCases).then(readOpenedCase, () => undefined)
  }
  workers.oncontrollerchange = fillNow
  if (workers.controller && isOnline() && !filledLately()) {
    fillNow()
  } else {
    checkSwitchWhenBack()
    readOpenedCase()
  }
  onShown(readOpenedCase)
  document.addEventListener('visibilitychange', checkSwitchWhenBack)
  window.addEventListener('online', checkSwitchWhenBack)
  await workers.register(workerPath, { updateViaCache: 'none' })
}
