import type { CaseSpaces, SpaceSheet } from '../api/types.ts'

export function choicesHere({ surfaces, choices }: Pick<SpaceSheet, 'surfaces' | 'choices'>): Set<number> {
  return new Set([...choices, ...surfaces.filter(({ skipped }) => !skipped).map(({ selectionId }) => selectionId)])
}

export function hasBoardPieces({ choices, spaces }: Pick<CaseSpaces, 'choices' | 'spaces'>): boolean {
  const withPhoto = new Set(choices.filter(({ photoIds, status }) => photoIds.length > 0 && status !== 'rejected').map(({ id }) => id))
  return spaces.some((sheet) => sheet.boards.some(({ colors, items }) => colors.length + items.length > 0) || [...choicesHere(sheet)].some((id) => withPhoto.has(id)))
}
