const readsOfCaseTab = new Map(Object.entries({
  selections: 'selections',
  documents: 'documents',
  quotes: 'quotes',
  changes: 'change-orders',
  payments: 'payments',
  expenses: 'expenses',
  logs: 'site-logs',
  schedule: 'schedule',
}))

export function firstReads(pathname: string, search: string): string[] {
  const params = new URLSearchParams(search)
  if (pathname === '/') {
    return [params.get('archived') === 'true' ? '/cases?archived=true' : '/cases']
  }
  const [, kind, id] = /^\/(cases|quotes)\/(\d+)\/?$/.exec(pathname) ?? []
  if (!id) {
    return []
  }
  if (kind === 'quotes') {
    const caseId = params.get('case')
    return [`/quotes/${id}`, ...(caseId && /^\d+$/.test(caseId) ? [`/cases/${caseId}`] : [])]
  }
  const shown = readsOfCaseTab.get(params.get('tab') ?? '')
  return [`/cases/${id}`, ...(shown ? [`/cases/${id}/${shown}`] : [])]
}

const started = new Map<string, Promise<Response>>()

export function takeStarted(path: string): Promise<Response> | undefined {
  const response = started.get(path)
  started.delete(path)
  return response
}

function signedInBefore(): boolean {
  try {
    return localStorage.getItem('signed-in') !== null
  } catch {
    return false
  }
}

export function startFirstReads({ pathname, search }: { pathname: string; search: string }): void {
  if (!signedInBefore()) {
    return
  }
  for (const path of firstReads(pathname, search)) {
    const response = fetch(`/api${path}`, { method: 'GET', credentials: 'same-origin', headers: { 'X-May-Be-Kept': '1' } })
    response.catch(() => undefined)
    started.set(path, response)
  }
}

startFirstReads(window.location)
