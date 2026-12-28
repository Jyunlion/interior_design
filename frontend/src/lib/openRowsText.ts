import type { OpenRow } from './openRows.ts'

const namedRows = 3

function openRowText({ title, missing }: OpenRow): string {
  return `${title}的${missing.join('、')}`
}

export function openRowsText(rows: OpenRow[]): string {
  const named = rows.slice(0, namedRows).map(openRowText).join('；')
  return rows.length > namedRows ? `${named}等` : named
}
