export const wholeSpec = '規格'

export type OpenRow = { title: string; missing: string[] }

export function openRowsOf<L>(lines: L[], title: (line: L) => string, missing: (line: L) => string[]): OpenRow[] {
  return lines.map((line) => ({ title: title(line), missing: missing(line) })).filter((row) => row.missing.length > 0)
}
