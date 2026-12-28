import type { HomePlace, HomeTask } from './homeTasks.ts'
import type { SnoozedEntry, SnoozeTarget } from './taskSnooze.ts'

export type Postponed = { key: string; taskKey: string; place: HomePlace; after: string[]; within?: string[]; targets: SnoozeTarget[]; many: string }

export type PostponedNote = Postponed & { name: string; entries: SnoozedEntry[] }

export type TaskRow = { key: string; home?: HomeTask; notes: PostponedNote[] }

type Placed = { key: string }

export const targetKey = ({ taskKey, fingerprint }: SnoozeTarget) => `${taskKey}|${fingerprint}`

export function keysBefore(rows: Placed[], key: string): string[] {
  const keys = rows.map((row) => row.key)
  return keys.slice(0, Math.max(0, keys.indexOf(key)))
}

export function putBack<Row extends Placed>(rows: Row[], row: Row, after: string[]): Row[] {
  const at = rows.reduce((found, { key }, index) => (after.includes(key) ? index + 1 : found), 0)
  return [...rows.slice(0, at), row, ...rows.slice(at)]
}

export function withPostponed(earlier: Postponed[], next: Postponed): Postponed[] {
  const again = new Set(next.targets.map(targetKey))
  return [...earlier.filter(({ targets }) => !targets.some((target) => again.has(targetKey(target)))), next]
}

export function notesOf(postponed: Postponed[], snoozed: SnoozedEntry[]): PostponedNote[] {
  return postponed.flatMap((one) => {
    const own = new Set(one.targets.map(targetKey))
    const entries = snoozed.filter((entry) => own.has(targetKey(entry)))
    return entries.length > 0 ? [{ ...one, entries, name: entries.length > 1 ? one.many : entries[0].name }] : []
  })
}

export function taskRows(tasks: HomeTask[], notes: PostponedNote[], place: HomePlace): TaskRow[] {
  const listed = tasks.filter((home) => home.place === place).map((home): TaskRow => ({ key: home.task.key, home, notes: [] }))
  return notes
    .filter((note) => note.place === place)
    .reduce(
      (rows, note) =>
        rows.some(({ key }) => key === note.taskKey)
          ? rows.map((row) => (row.key === note.taskKey ? { ...row, notes: [...row.notes, note] } : row))
          : putBack(rows, { key: note.taskKey, notes: [note] }, note.after),
      listed,
    )
}
