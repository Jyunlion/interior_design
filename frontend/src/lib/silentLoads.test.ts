import { describe, expect, it } from 'vitest'

const sources = import.meta.glob<string>(['../components/**/*.{ts,tsx}', '../pages/**/*.tsx', '../lib/**/*.ts', '!../**/*.test.*'], { query: '?raw', import: 'default', eager: true })

const swallowed = /\.catch\(\(\) => (?:[^\n]*&& )?(?:undefined|null|\[\]|set[A-Z]\w*\((?:null|\[\]|0|''|undefined)\))/g
const swallowedByFreshLoad = /useFreshLoad\((?:(?!useFreshLoad\(|\n\n)[\s\S])*?,\s*\(\) => (?:undefined|null|set[A-Z]\w*\((?:null|\[\]|0|''|undefined)\)),?\s*\)/g
const loads = /\b\w*[aA]pi\s*\.((?:get|list|crew[LS]|quoteU|concealed|clientT|holiday|suggest)\w*|list|get)\(/g

const nothingDependsOnThese: readonly string[] = [
  'components/ClientListPage.tsx: clientTodos',
  'components/ItemNameField.tsx: listCatalog',
  'components/LineItemsEditor.tsx: listCatalog',
  'components/PhrasePicker.tsx: listSiteLogPhrases',
  'useActivity.ts: listActivity',
  'components/case/CaseDelayRisks.tsx: listFinishChanges',
  'components/case/CaseFinishChanges.tsx: listFinishChanges',
  'components/case/CaseStopDays.tsx: listCaseSchedule',
  'components/case/PunchTab.tsx: clientTodos',
  'components/case/QuotesTab.tsx: listEstimates',
  'components/case/ScheduleTab.tsx: listCrewNameDismissals',
  'components/case/ScheduleTab.tsx: listCrews',
  'components/case/SelectionTools.tsx: getSurfaces',
  'components/case/SelectionsTab.tsx: clientTodos',
  'components/case/SelectionsTab.tsx: listFamilyOpinions',
  'components/case/SelectionsTab.tsx: listSelectionTakeBacks',
  'components/case/SiteTools.tsx: listLineDays',
  'components/case/WaitingOnClientList.tsx: listCaseAppointments',
  'components/case/useConcealedPhotos.ts: concealedPhotos',
  'components/share/DesignDateChanges.tsx: getShare',
  'components/useListCrews.ts: listCaseSchedule',
  'useLinkOpens.ts: listLinkStates',
  'pages/CaseFormPage.tsx: holidayCoverage',
  'pages/CaseFormPage.tsx: listMeasurements',
  'pages/CaseListPage.tsx: listCases',
  'components/StudioLookPreview.tsx: get',
  'pages/ChangeOrderPage.tsx: listMeasurements',
  'pages/ChangeOrderPage.tsx: listSelectionTakeBacks',
  'pages/ChangeOrderPage.tsx: listSelections',
  'components/MaterialEditor.tsx: list',
  'pages/QuotePage.tsx: getQuote',
  'pages/QuotePage.tsx: listMeasurements',
  'pages/QuotePage.tsx: listPayments',
  'pages/ReceivablesPage.tsx: listCrewContacts',
  'pages/ReceivablesPage.tsx: listOpenOverpayments',
  'pages/ReceivablesPage.tsx: listStopNotices',
  'pages/SchedulePage.tsx: listAppointments',
  'pages/StudioPage.tsx: get',
  'targetMargin.ts: getStudio',
  'useCaseDrawings.ts: listCaseSchedule',
  'useCaseNextStep.ts: listCaseSchedule',
  'useFirstDay.ts: getStudio',
  'useFirstDay.ts: listDesignAgreements',
  'useMissingItems.ts: quoteUsualItems',
  'useNeedSpaces.ts: list',
  'useNeedsGate.ts: list',
]

function silentLoads(path: string, source: string): string[] {
  const beforeCatch = [...source.matchAll(swallowed)].map((found) => source.slice(Math.max(0, found.index - 400), found.index))
  const inFreshLoad = [...source.matchAll(swallowedByFreshLoad)].map(([call]) => call)
  return [...beforeCatch, ...inFreshLoad].flatMap((text) => {
    const call = [...text.matchAll(loads)].at(-1)
    return call ? [`${path.replace(/^(?:\.\.?\/)+/, '')}: ${call[1]}`] : []
  })
}

describe('loads that fail without a word', () => {
  it('only covers what no action, message or warning depends on; otherwise use useLoaded with useWhenLoaded or LineShareLink', () => {
    const found = Object.entries(sources).flatMap(([path, source]) => silentLoads(path, source))
    expect([...new Set(found)].sort()).toEqual([...nothingDependsOnThese].sort())
  })
})
