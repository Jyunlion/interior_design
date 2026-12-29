import { resolve } from 'node:path'

type ModuleInfo = { importedIds: string[]; dynamicallyImportedIds: string[] }
type ModuleGraph = { getModuleInfo: (id: string) => ModuleInfo | null }
type Reach = Record<'entry' | 'routes' | 'share' | 'home' | 'case' | 'sharePage' | 'laterDesigner' | 'commonTools' | 'laterScreens', Set<string>>

const chunkNames = ['core', 'routes', 'shared', 'shared-later', 'designer', 'stage-marks', 'home-tools', 'case-tools', 'case-tabs', 'case-parts', 'home', 'case', 'share', 'anywhere'] as const
type ChunkName = (typeof chunkNames)[number]

const photoSlides = ['components/PhotoMarks.tsx', 'components/present/PhotoViewer.tsx', 'components/present/SwipeTrack.tsx', 'lib/proposalCaptions.ts', 'lib/useWakeLock.ts']

const caseMarks = ['components/PlanTile.tsx', 'components/StageBadge.tsx', 'lib/casePlace.ts']

const photoLinks = 'components/PhotoLinks.tsx'

const photoSizes = 'lib/photoSizes.ts'

const dialogKeys = 'lib/useDialogKeys.ts'

const homePage = 'pages/CaseListPage.tsx'
const casePage = 'pages/CaseDetailPage.tsx'
const sharePage = 'pages/SharePage.tsx'
const manyScreens = 5
const quickSheet = 'components/quick/lazySheet.ts'
const caseTabList = 'components/case/lazyTabs.ts'
const sharePageOwn = [sharePage, 'components/share/shareViews.ts']

function sourceId(path: string): string {
  return resolve(import.meta.dirname, 'src', path).replaceAll('\\', '/')
}

function reachableFrom(graph: ModuleGraph, source: string, followLazyImports = false): Set<string> {
  const root = sourceId(source)
  if (!graph.getModuleInfo(root)) {
    throw new Error(`code splitting root moved, update its path: ${root}`)
  }
  return modulesFrom(graph, root, followLazyImports)
}

function modulesFrom(graph: ModuleGraph, root: string, followLazyImports = false): Set<string> {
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

function modulesOfScreens(graph: ModuleGraph, designer: Set<string>, atLeast: number): Set<string> {
  const firstScreens = [homePage, casePage].map(sourceId)
  const laterScreens = new Set([...designer].flatMap((id) => graph.getModuleInfo(id)?.dynamicallyImportedIds ?? []).filter((id) => !firstScreens.includes(id)))
  const screensUsing = new Map<string, number>()
  for (const screen of laterScreens) {
    for (const id of modulesFrom(graph, screen)) {
      screensUsing.set(id, (screensUsing.get(id) ?? 0) + 1)
    }
  }
  return new Set([...screensUsing].filter(([, screens]) => screens >= atLeast).map(([id]) => id))
}

function laterChunkOf(id: string, reach: Reach): ChunkName | null {
  if (!reach.sharePage.has(id) || sharePageOwn.some((path) => sourceId(path) === id)) {
    return null
  }
  return reach.laterDesigner.has(id) ? 'anywhere' : 'share'
}

function chunkOf(id: string, reach: Reach): ChunkName | null {
  if (reach.entry.has(id)) {
    return 'core'
  }
  if (reach.routes.has(id)) {
    return reach.share.has(id) ? 'core' : 'routes'
  }
  if (id === sourceId(photoSizes)) {
    return 'shared'
  }
  if (id === sourceId(caseTabList)) {
    return 'case-tabs'
  }
  const onHome = reach.home.has(id)
  const onCase = reach.case.has(id)
  if (!onHome && !onCase) {
    return laterChunkOf(id, reach)
  }
  if (reach.share.has(id)) {
    return onHome ? 'shared' : 'shared-later'
  }
  if (caseMarks.some((path) => sourceId(path) === id)) {
    return 'stage-marks'
  }
  if (onHome && onCase) {
    return 'designer'
  }
  if (reach.commonTools.has(id)) {
    return onHome ? 'home-tools' : 'case-tools'
  }
  if (onHome) {
    return 'home'
  }
  return reach.laterScreens.has(id) ? 'case-parts' : 'case'
}

function reachOf(graph: ModuleGraph): Reach {
  const laterDesigner = reachableFrom(graph, 'DesignerShell.tsx', true)
  return {
    entry: reachableFrom(graph, 'main.tsx'),
    routes: new Set(['DesignerShell.tsx', quickSheet].flatMap((source) => [...reachableFrom(graph, source)])),
    share: reachableFrom(graph, 'sharePage.ts', true),
    home: reachableFrom(graph, homePage),
    case: reachableFrom(graph, casePage),
    sharePage: reachableFrom(graph, sharePage),
    laterDesigner,
    commonTools: modulesOfScreens(graph, laterDesigner, manyScreens),
    laterScreens: modulesOfScreens(graph, laterDesigner, 1),
  }
}

export function firstLoadGroups() {
  let reach: Reach | undefined
  const firstLoads = chunkNames.map((name, index) => ({
    name: (id: string, graph: ModuleGraph) => {
      reach ??= reachOf(graph)
      return chunkOf(id, reach) === name ? name : null
    },
    debugName: name,
    priority: chunkNames.length - index + 1,
  }))
  const firstReads = { name: (id: string) => (id === sourceId('api/firstReads.ts') ? 'first-reads' : null), debugName: 'first-reads', priority: chunkNames.length + 2 }
  const everyDialog = { name: (id: string) => (id === sourceId(dialogKeys) ? 'dialog-keys' : null), debugName: 'dialog-keys', priority: 1.5 }
  const photoLinkRow = { name: (id: string) => (id === sourceId(photoLinks) ? 'photo-links' : null), debugName: 'photo-links', priority: 1.2 }
  return [firstReads, ...firstLoads, everyDialog, photoLinkRow, { name: (id: string) => (photoSlides.some((path) => sourceId(path) === id) ? 'photo-slides' : null), debugName: 'photo-slides', priority: 1 }]
}
