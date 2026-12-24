const rowSizes = [3, 1, 2, 1] as const

export function photoRows<T>(photos: T[]): T[][] {
  const rows: T[][] = []
  let rest = photos
  while (rest.length > 0) {
    const size = rest.length <= 3 ? rest.length : rowSizes[rows.length % rowSizes.length]
    rows.push(rest.slice(0, size))
    rest = rest.slice(size)
  }
  return rows
}
