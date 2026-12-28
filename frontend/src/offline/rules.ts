export const shellPrefix = 'shell-'
export const shellPage = '/index.html'
export const limits = { days: 7, cases: 8, photos: 120 }

const day = '\\d{4}-\\d{2}-\\d{2}'
const shared = `cases|todos/due|task-snoozes|stop-notices|away-periods|crew-contacts|site-log-phrases|(?:appointments|schedule)\\?from=${day}&to=${day}`

export const caseParts = [
  'schedule',
  'todos',
  'client-todos',
  'crew-requests',
  'crew-issues',
  'finish-changes',
  'stop-days',
  'appointments',
  'design-overview',
  'site-logs',
  'site-visit',
  'showroom-trip',
  'photo-spots',
  'plan-spots',
  'inspirations',
  'concealed-photos',
  'punch-items',
  'punch-rooms',
  'repairs',
  'defect-reports',
  'outlets',
  'cabinets',
  'lights',
  'doors',
  'aircons',
  'surfaces',
  'measurements',
  'photo-dimensions',
  'rooms',
  'client-items',
]

const answerPath = new RegExp(`^/api/(?:${shared}|cases/\\d+(?:/(?:${caseParts.join('|')}))?)$`)
const photoPath = /^\/api\/photos\/\d+\?size=thumb$/
const casePath = /^\/api\/cases\/(\d+)(?:\/|$)/

export function isKeptAnswer(path: string): boolean {
  return answerPath.test(path)
}

export function isKeptPhoto(path: string): boolean {
  return photoPath.test(path)
}

export function isAppPage(pathname: string): boolean {
  return !/^\/(?:s|api|assets)(?:\/|$)/.test(pathname) && !/\.\w+$/.test(pathname)
}

export function endsLogin(pathname: string): boolean {
  return pathname.startsWith('/api/auth/log')
}

const costs = new Set(['expenseTotal', 'profitDrop', 'unpaidLabor', 'unpaidLaborAmount', 'unpaidLaborScheduleId', 'payablesDue', 'payablesDueAmount', 'payablesDueOn', 'invoiceInfo', 'seenAtShop', 'orderedFrom'])

export function withoutCosts(json: string): string {
  return JSON.stringify(JSON.parse(json, (key, value: unknown) => (costs.has(key) ? undefined : value)))
}

type AnyCase = { id?: number; sample?: boolean }

const onlyCases = /^\/api\/cases(?:\/\d+)?$/

export function withoutSample(path: string, json: string): { json: string | null; sample?: string } {
  if (!onlyCases.test(path)) {
    return { json }
  }
  const answer = JSON.parse(json) as AnyCase | AnyCase[]
  if (!Array.isArray(answer)) {
    return answer.sample ? { json: null, sample: caseOf(path) } : { json }
  }
  const sample = answer.find((c) => c.sample)
  return sample ? { json: JSON.stringify(answer.filter((c) => c !== sample)), sample: String(sample.id) } : { json }
}

export function taipeiMinute(at: number): string {
  return new Date(at + 8 * 3_600_000).toISOString().slice(0, 16)
}

export type KeptEntry = { path: string; at: string }

export function tooOld({ at }: Pick<KeptEntry, 'at'>, now: number): boolean {
  return at < taipeiMinute(now - limits.days * 86_400_000)
}

export function caseOf(path: string): string | undefined {
  return casePath.exec(path)?.[1]
}

export function answersToDrop(entries: KeptEntry[], now: number): string[] {
  const latest = new Map<string, string>()
  for (const { path, at } of entries) {
    const id = caseOf(path)
    if (id && at > (latest.get(id) ?? '')) {
      latest.set(id, at)
    }
  }
  const recent = new Set([...latest].sort(([, a], [, b]) => b.localeCompare(a)).slice(0, limits.cases).map(([id]) => id))
  const forgotten = (id: string | undefined) => id !== undefined && !recent.has(id)
  return entries.filter((entry) => tooOld(entry, now) || forgotten(caseOf(entry.path))).map(({ path }) => path)
}

export function photosToDrop(entries: KeptEntry[], now: number): string[] {
  const fresh = entries.filter((entry) => !tooOld(entry, now)).sort((a, b) => b.at.localeCompare(a.at))
  const keep = new Set(fresh.slice(0, limits.photos).map(({ path }) => path))
  return entries.filter(({ path }) => !keep.has(path)).map(({ path }) => path)
}
