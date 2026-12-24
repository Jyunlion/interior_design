import { describe, expect, it } from 'vitest'

const sources = import.meta.glob<string>(['../components/**/*.{ts,tsx}', '../pages/**/*.tsx', '../lib/**/*.ts', '!../**/*.test.*'], { query: '?raw', import: 'default', eager: true })

const reloads = /^ {2}(?:const (\w*(?:[lL]oad|[rR]efresh)\w*) = useCallback\(|function (\w*(?:[lL]oad|[rR]efresh)\w*)\()[\s\S]*?^ {2}\}/gm

const askedOnceOrOnlySuggestions: readonly string[] = [
  'components/case/CaseCrewClaims.tsx: load',
  'components/case/DesignScheduleTab.tsx: load',
  'components/case/ScheduleTab.tsx: loadNames',
  'pages/StopNoticesPage.tsx: load',
]

function unguardedReloads(path: string, source: string): string[] {
  return [...source.matchAll(reloads)]
    .filter(([body]) => /\.then\(/.test(body) && !/isLatest\(\)/.test(body))
    .map(([, constant, declared]) => `${path.replace(/^(?:\.\.?\/)+/, '')}: ${constant ?? declared}`)
}

describe('lists that are asked for again', () => {
  it('go through useFreshLoad, so an older answer cannot put old content back', () => {
    const found = Object.entries(sources).flatMap(([path, source]) => unguardedReloads(path, source))
    expect(found.sort()).toEqual([...askedOnceOrOnlySuggestions].sort())
  })

  it('are recognised in the shape that used to lose edits', () => {
    const old = "  const load = useCallback(() => {\n    api\n      .listMeetings(caseId)\n      .then(setNotes)\n  }, [caseId])\n"
    expect(unguardedReloads('../pages/Old.tsx', old)).toEqual(['pages/Old.tsx: load'])
  })
})
