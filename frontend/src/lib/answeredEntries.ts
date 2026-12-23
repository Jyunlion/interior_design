import type { ClientTodoEntry } from './clientTodoList.ts'

export type AnsweredEntry = { entry: ClientTodoEntry; position: number; text: string }

export type ShownEntry = { entry: ClientTodoEntry; answered?: string }

export function shownEntries(open: ClientTodoEntry[], answered: AnsweredEntry[]): ShownEntry[] {
  const shown: ShownEntry[] = open.map((entry) => ({ entry }))
  const kept = answered.filter(({ entry }) => !open.some(({ key }) => key === entry.key))
  for (const { entry, position, text } of [...kept].sort((a, b) => a.position - b.position)) {
    shown.splice(position, 0, { entry, answered: text })
  }
  return shown
}
