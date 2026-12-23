import { alertOverdue, sortCaseAlerts, type CaseAlert } from './caseAlerts.ts'

const manyLines = 4
const namesShown = 2

type LineAlert = CaseAlert & { line: NonNullable<CaseAlert['line']> }

function hasLine(alert: CaseAlert): alert is LineAlert {
  return alert.line !== undefined
}

function groupBy<T>(items: T[], key: (item: T) => string): T[][] {
  const groups = new Map<string, T[]>()
  for (const item of items) {
    groups.set(key(item), [...(groups.get(key(item)) ?? []), item])
  }
  return [...groups.values()]
}

function joined(texts: string[]): string {
  const names = [...new Set(texts)].filter(Boolean)
  return names.length > namesShown ? `${names.slice(0, namesShown).join('、')}等` : names.join('、')
}

function combined(rows: LineAlert[], key: string, name: string, note: string, today: string, count = rows.length): CaseAlert {
  const sorted = sortCaseAlerts(rows, today)
  const overdue = rows.filter((row) => alertOverdue(row, today)).length
  return {
    ...sorted[0],
    key,
    title: `${name} ${count} 件`,
    note: [overdue > 0 && overdue < rows.length && `${overdue} 件逾期`, note].filter(Boolean).join('・') || undefined,
    onSite: rows.some((row) => row.onSite),
    line: undefined,
  }
}

function combineKind(rows: LineAlert[], today: string): CaseAlert[] {
  const [{ line }] = rows
  const sameName = groupBy(rows, (row) => row.line.name)
  if (sameName.length >= manyLines) {
    return [combined(rows, `lines-${line.kind}`, line.all, joined(sortCaseAlerts(rows, today).map((row) => row.line?.short ?? '')), today, line.total)]
  }
  return sameName.map((same) => {
    const [first] = same
    return same.length === 1 ? first : combined(same, `lines-${line.kind}-${first.line.name}`, first.line.name, joined(same.map((row) => row.line.detail)), today)
  })
}

export function combineLines(alerts: CaseAlert[], today: string): CaseAlert[] {
  const lines = alerts.filter(hasLine)
  return [...alerts.filter((alert) => !hasLine(alert)), ...groupBy(lines, ({ line }) => line.kind).flatMap((rows) => combineKind(rows, today))]
}
