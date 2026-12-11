import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { gzipSync } from 'node:zlib'

const budgetsKB = { js: 250, css: 20 }
const distDir = process.argv[2] ?? 'dist'

function entryAssets(html) {
  const refs = [...html.matchAll(/(?:src|href)="\/?(assets\/[^"]+\.(js|css))"/g)]
  return refs.map(([, path, kind]) => ({ path, kind }))
}

function gzipKB(path) {
  return gzipSync(readFileSync(join(distDir, path))).length / 1000
}

const assets = entryAssets(readFileSync(join(distDir, 'index.html'), 'utf8'))
const totals = { js: 0, css: 0 }
for (const asset of assets) totals[asset.kind] += gzipKB(asset.path)

let failed = assets.length === 0
if (failed) console.error(`no JS or CSS assets referenced from ${distDir}/index.html`)
for (const kind of Object.keys(budgetsKB)) {
  const over = totals[kind] > budgetsKB[kind]
  failed ||= over
  const line = `${kind}: ${totals[kind].toFixed(2)} kB gzip (budget ${budgetsKB[kind]} kB)${over ? ' OVER BUDGET' : ''}`
  if (over) console.error(line)
  else console.log(line)
}
process.exit(failed ? 1 : 0)
