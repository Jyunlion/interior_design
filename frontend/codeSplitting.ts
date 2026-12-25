import { resolve } from 'node:path'

type ModuleInfo = { importedIds: string[]; dynamicallyImportedIds: string[] }
type ModuleGraph = { getModuleInfo: (id: string) => ModuleInfo | null }
type Reach = Record<'entry' | 'routes' | 'share' | 'home' | 'case', Set<string>>

const chunkNames = ['core', 'routes', 'shared', 'designer', 'home', 'case'] as const
type ChunkName = (typeof chunkNames)[number]

const photoSlides = ['components/PhotoMarks.tsx', 'components/present/PhotoViewer.tsx', 'components/present/SwipeTrack.tsx', 'lib/proposalCaptions.ts', 'lib/useWakeLock.ts']

function sourceId(path: string): string {
  return resolve(import.meta.dirname, 'src', path).replaceAll('\\', '/')
}

function reachableFrom(graph: ModuleGraph, source: string, followLazyImports = false): Set<string> {
  const root = sourceId(source)
  if (!graph.getModuleInfo(root)) {
    throw new Error(`code splitting root moved, update its path: ${root}`)
  }
  const reached = new Set<string>()
  const pending = [root]
  for (let id = pending.pop(); id !== undefined; id = pending.pop()) {
    const info = graph.getModuleInfo(id)
    if (reached.has(id) || !info) {
      continue
    }
    reached.add(id)
    pending.push(...info.importedIds, ...(followLazyImports ? info.dynamicallyImportedIds : []))
  }
  return reached
}

function chunkOf(id: string, reach: Reach): ChunkName | null {
  if (reach.entry.has(id)) {
    return 'core'
  }
  if (reach.routes.has(id)) {
    return reach.share.has(id) ? 'core' : 'routes'
  }
  const onHome = reach.home.has(id)
  const onCase = reach.case.has(id)
  if (!onHome && !onCase) {
    return null
  }
  if (reach.share.has(id)) {
    return 'shared'
  }
  if (onHome && onCase) {
    return 'designer'
  }
  return onHome ? 'home' : 'case'
}

export function firstLoadGroups() {
  let reach: Reach | undefined
  const firstLoads = chunkNames.map((name, index) => ({
    name: (id: string, graph: ModuleGraph) => {
      reach ??= {
        entry: reachableFrom(graph, 'main.tsx'),
        routes: reachableFrom(graph, 'DesignerApp.tsx'),
        share: reachableFrom(graph, 'sharePage.ts', true),
        home: reachableFrom(graph, 'pages/CaseListPage.tsx'),
        case: reachableFrom(graph, 'pages/CaseDetailPage.tsx'),
      }
      return chunkOf(id, reach) === name ? name : null
    },
    debugName: name,
    priority: chunkNames.length - index + 1,
  }))
  return [...firstLoads, { name: (id: string) => (photoSlides.some((path) => sourceId(path) === id) ? 'photo-slides' : null), debugName: 'photo-slides', priority: 1 }]
}
