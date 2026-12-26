import { encode } from 'uqr'

const quietZone = 4

export function qrPath(text: string): { size: number; path: string } {
  const { size, data } = encode(text, { ecc: 'M', border: quietZone })
  const path = data
    .flatMap((row, y) => {
      const runs: string[] = []
      for (let x = 0; x < row.length; x++) {
        const start = x
        while (row[x]) {
          x++
        }
        if (x > start) {
          runs.push(`M${start} ${y}h${x - start}v1h-${x - start}z`)
        }
      }
      return runs
    })
    .join('')
  return { size, path }
}
