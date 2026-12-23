export function foldRows<T>(rows: T[], shown: number): { first: T[]; hidden: number } {
  return rows.length > shown + 1 ? { first: rows.slice(0, shown), hidden: rows.length - shown } : { first: rows, hidden: 0 }
}
