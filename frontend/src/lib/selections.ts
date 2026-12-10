import type { Selection } from '../api/types.ts'

export type SelectionGroup = { key: string; title: string; options: Selection[] }

export function selectionTitle(selection: Pick<Selection, 'location' | 'item'>): string {
  return [selection.location, selection.item].filter(Boolean).join('・')
}

export function draftGroups(selections: Selection[]): SelectionGroup[] {
  const groups = new Map<string, SelectionGroup>()
  for (const selection of selections) {
    if (selection.status !== 'draft') {
      continue
    }
    const key = `${selection.location}\u0000${selection.item}`
    const group = groups.get(key) ?? { key, title: selectionTitle(selection), options: [] }
    group.options.push(selection)
    groups.set(key, group)
  }
  return [...groups.values()]
}

export function optionLetter(index: number): string {
  return String.fromCharCode(65 + index)
}

export function optionLabels(selections: Selection[]): Map<number, string> {
  const labels = new Map<number, string>()
  for (const group of draftGroups(selections)) {
    if (group.options.length > 1) {
      group.options.forEach((option, index) => labels.set(option.id, `選項 ${optionLetter(index)}`))
    }
  }
  return labels
}
