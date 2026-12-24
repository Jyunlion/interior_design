import { createHash } from 'node:crypto'
import { resolve } from 'node:path'
import { build, type Plugin, type Rollup } from 'vite'

const src = resolve(import.meta.dirname, 'src').replaceAll('\\', '/')
const notOffline = ['pages/SharePage.tsx', 'pages/AgreedDesignPage.tsx', 'pages/ClosingPackPage.tsx', 'lib/pdfPage.ts'].map((path) => `${src}/${path}`)

type Bundle = Rollup.OutputBundle

function chunkAt(bundle: Bundle, file: string): Rollup.OutputChunk | null {
  const chunk = bundle[file]
  return chunk?.type === 'chunk' ? chunk : null
}

function designerFiles(bundle: Bundle, entry: Rollup.OutputChunk): string[] {
  const files = new Set<string>()
  const pending = [entry.fileName]
  for (let file = pending.pop(); file !== undefined; file = pending.pop()) {
    const chunk = chunkAt(bundle, file)
    if (!chunk || files.has(file) || notOffline.includes(chunk.facadeModuleId ?? '')) {
      continue
    }
    files.add(file)
    chunk.viteMetadata?.importedCss.forEach((css) => files.add(css))
    pending.push(...chunk.imports, ...chunk.dynamicImports)
  }
  return [...files].sort().map((file) => `/${file}`)
}

export function offlineShell(): Plugin {
  let outDir = ''
  return {
    name: 'offline-shell',
    apply: 'build',
    configResolved: (config) => {
      outDir = resolve(config.root, config.build.outDir)
    },
    async writeBundle(_, bundle) {
      const page = bundle['index.html']
      const entry = Object.values(bundle).find((output) => output.type === 'chunk' && output.isEntry)
      if (page?.type !== 'asset' || entry?.type !== 'chunk') {
        throw new Error('the build has no index.html or no entry chunk')
      }
      const files = designerFiles(bundle, entry)
      const id = createHash('sha256').update([page.source, ...files].join('\n')).digest('hex').slice(0, 12)
      await build({
        configFile: false,
        publicDir: false,
        logLevel: 'warn',
        define: { __SHELL__: JSON.stringify({ id, entry: `/${entry.fileName}`, files }) },
        build: {
          outDir,
          emptyOutDir: false,
          rolldownOptions: { input: `${src}/offline/sw.ts`, output: { format: 'iife', entryFileNames: 'sw.js' } },
        },
      })
    },
  }
}
