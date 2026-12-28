import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { gzipSync } from 'node:zlib'

const budgetsKB = { js: 92, css: 20 }
const firstLoadBudgetsKB = { home: 164, case: 176 }
const directOpenBudgetsKB = {
  'src/pages/QuotePage.tsx': 332,
  'src/components/case/ScheduleTab.tsx': 304,
  'src/components/case/SelectionsPanel.tsx': 280,
}
const firstScreens = { home: 'src/pages/CaseListPage.tsx', case: 'src/pages/CaseDetailPage.tsx' }
const otherPages = 'src/DesignerApp.tsx'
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

const manifest = JSON.parse(readFileSync(join(distDir, '.vite/manifest.json'), 'utf8'))

function chunkNamed(name) {
  return Object.keys(manifest).find((key) => (key.startsWith('_') || key === firstScreens[name]) && manifest[key].name === name)
}

function filesFrom(starts) {
  if (starts.some((key) => !manifest[key])) return null
  const keys = new Set(['index.html', ...starts])
  for (const key of keys) for (const imported of manifest[key].imports ?? []) keys.add(imported)
  return [...keys].map((key) => manifest[key].file)
}

function checkLoad(name, starts, budget) {
  const files = filesFrom(starts)
  if (!files) {
    failed = true
    console.error(`no chunk for ${name} in the manifest`)
    return
  }
  const total = files.reduce((sum, file) => sum + gzipKB(file), 0)
  const over = total > budget
  failed ||= over
  const line = `${name}, js: ${total.toFixed(2)} kB gzip (budget ${budget} kB)${over ? ' OVER BUDGET' : ''}`
  if (over) console.error(line)
  else console.log(line)
}

for (const [chunkName, budget] of Object.entries(firstLoadBudgetsKB)) {
  checkLoad(`first load of ${chunkName}`, [chunkNamed('routes'), chunkNamed(chunkName)], budget)
}
for (const [source, budget] of Object.entries(directOpenBudgetsKB)) {
  const around = source.includes('/case/') ? [chunkNamed('case')] : [chunkNamed('designer'), otherPages]
  checkLoad(`direct open of ${source}`, [chunkNamed('routes'), ...around, source], budget)
}

const entryPaths = new Set(assets.map((asset) => asset.path))
const lazyChunks = readdirSync(join(distDir, 'assets'))
  .map((name) => `assets/${name}`)
  .filter((path) => path.endsWith('.js') && !entryPaths.has(path))
  .map((path) => ({ path, kB: gzipKB(path) }))
  .sort((a, b) => b.kB - a.kB)
if (lazyChunks.length > 0) {
  const largest = lazyChunks.slice(0, 5).map((chunk) => `${chunk.path} ${chunk.kB.toFixed(2)} kB`)
  console.log(`lazy chunks (not in budget): ${lazyChunks.length}, largest: ${largest.join(', ')}`)
}
process.exit(failed ? 1 : 0)
