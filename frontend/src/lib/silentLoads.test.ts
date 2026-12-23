import { describe, expect, it } from 'vitest'

const sources = import.meta.glob<string>(['../components/**/*.{ts,tsx}', '../pages/**/*.tsx', '../lib/**/*.ts', '!../**/*.test.*'], { query: '?raw', import: 'default', eager: true })

const swallowed = /\.catch\(\(\) => (?:[^\n]*&& )?(?:undefined|null|\[\]|set[A-Z]\w*\((?:null|\[\]|0|''|undefined)\))/g
const loads = /\b\w*[aA]pi\s*\.((?:get|list|crew[LS]|quoteU|concealed|clientT|holiday|suggest)\w*|list|get)\(/g

const nothingDependsOnThese: readonly string[] = [
  'components/ClientListPage.tsx: clientTodos',
  'components/CrewPayQuickEdit.tsx: crewLastPay',
  'components/IntakeNotice.tsx: list',
  'components/IntakeNotice.tsx: listAppointments',
  'components/ItemNameField.tsx: listCatalog',
  'components/LineItemsEditor.tsx: listCatalog',
  'components/PhrasePicker.tsx: listSiteLogPhrases',
  'components/RecentActivity.tsx: listActivity',
  'components/UpcomingAppointments.tsx: listAppointments',
  'components/UpcomingCrews.tsx: listSchedule',
  'components/case/CaseDelayRisks.tsx: listFinishChanges',
  'components/case/CaseFinishChanges.tsx: listFinishChanges',
  'components/case/CaseMaterialOrders.tsx: listSelections',
  'components/case/CaseStopDays.tsx: listCaseSchedule',
  'components/case/DocumentsTab.tsx: listCaseSchedule',
  'components/case/PunchTab.tsx: clientTodos',
  'components/case/QuotesTab.tsx: list',
  'components/case/QuotesTab.tsx: listMeasurements',
  'components/case/ScheduleTab.tsx: crewLastPay',
  'components/case/ScheduleTab.tsx: listCrewNameDismissals',
  'components/case/ScheduleTab.tsx: listCrews',
  'components/case/ScheduleTab.tsx: listSchedule',
  'components/case/SelectionsTab.tsx: clientTodos',
  'components/case/SelectionsTab.tsx: listSelectionTakeBacks',
  'components/case/SiteLogsTab.tsx: clientTodos',
  'components/case/SiteLogsTab.tsx: listCaseSchedule',
  'components/case/SiteLogsTab.tsx: listLineDays',
  'components/case/WaitingOnClient.tsx: listCaseAppointments',
  'components/case/useConcealedPhotos.ts: concealedPhotos',
  'components/share/DesignDateChanges.tsx: getShare',
  'components/useListCrews.ts: listCaseSchedule',
  'linkOpens.ts: listLinkOpens',
  'pages/CaseFormPage.tsx: holidayCoverage',
  'pages/CaseFormPage.tsx: listMeasurements',
  'pages/CaseListPage.tsx: listCases',
  'pages/ChangeOrderPage.tsx: getCase',
  'pages/ChangeOrderPage.tsx: listMeasurements',
  'pages/ChangeOrderPage.tsx: listSelectionTakeBacks',
  'pages/ChangeOrderPage.tsx: listSelections',
  'pages/MaterialPage.tsx: list',
  'pages/QuotePage.tsx: listMeasurements',
  'pages/QuotePage.tsx: listPayments',
  'pages/ReceivablesPage.tsx: listCases',
  'pages/ReceivablesPage.tsx: listCrewContacts',
  'pages/ReceivablesPage.tsx: listOpenOverpayments',
  'pages/ReceivablesPage.tsx: listStopNotices',
  'pages/SchedulePage.tsx: listAppointments',
  'pages/SiteLogFormPage.tsx: getCase',
  'pages/SiteLogFormPage.tsx: listCaseSchedule',
  'pages/StudioPage.tsx: getStudio',
  'receiptNo.ts: getStudio',
  'targetMargin.ts: getStudio',
  'useCaseNextStep.ts: listCaseSchedule',
  'useFirstDay.ts: getStudio',
  'useFirstDay.ts: listDesignAgreements',
  'useMissingItems.ts: quoteUsualItems',
  'useNeedSpaces.ts: list',
  'useNeedsGate.ts: list',
]

function silentLoads(path: string, source: string): string[] {
  return [...source.matchAll(swallowed)].flatMap((found) => {
    const before = source.slice(Math.max(0, found.index - 400), found.index)
    const call = [...before.matchAll(loads)].at(-1)
    return call ? [`${path.replace(/^(?:\.\.?\/)+/, '')}: ${call[1]}`] : []
  })
}

describe('loads that fail without a word', () => {
  it('only covers what no action, message or warning depends on; otherwise use useLoaded with useWhenLoaded or LineShareLink', () => {
    const found = Object.entries(sources).flatMap(([path, source]) => silentLoads(path, source))
    expect([...new Set(found)].sort()).toEqual([...nothingDependsOnThese].sort())
  })
})
