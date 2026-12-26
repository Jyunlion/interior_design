import { acceptanceApi } from '../api/acceptance.ts'
import { api, cabinetsApi, designStepsApi, estimatesApi, lightsApi, outletsApi, prefetch, surfacesApi } from '../api/client.ts'
import { crewShiftApi } from '../api/crewShift.ts'
import { defectReportsApi } from '../api/defectReports.ts'
import { keptPhotosApi } from '../api/keptPhotos.ts'
import { laterItemsApi } from '../api/laterItems.ts'
import { leftoverVisitsApi } from '../api/leftoverVisits.ts'
import { photoSpotsApi } from '../api/photoSpots.ts'
import { plansApi } from '../api/plans.ts'
import { punchWalkApi } from '../api/punchWalk.ts'
import { resolveCaseTab, type CaseTabState, type DesignView } from './caseTabs.ts'

function designRequests(caseId: number, view: DesignView): void {
  if (view === 'proposals') {
    api.listProposals(caseId)
    api.listLinkOpens(caseId)
  } else if (view === 'design-agreement') {
    api.listDesignAgreements(caseId)
    api.listClientRequests(caseId)
    api.listLinkOpens(caseId)
  } else if (view === 'design-steps') {
    designStepsApi.schedule(caseId)
  } else if (view === 'meetings') {
    api.listMeetings(caseId)
    api.listCaseAppointments(caseId)
  } else if (view === 'selections') {
    api.listSelections(caseId)
    surfacesApi.get(caseId)
    api.listSelectionTakeBacks(caseId)
    api.listFamilyOpinions(caseId)
    api.listClientItems(caseId)
    api.listSelectionOrders(caseId)
    api.listMaterialOrders(caseId)
    plansApi.spots(caseId)
  } else if (view === 'documents') {
    api.listDocuments(caseId)
    api.listDrawingReviews(caseId)
    api.listDrawingViews(caseId)
    plansApi.spots(caseId)
    api.listLinkOpens(caseId)
  } else {
    api.designOverview(caseId)
  }
}

function tabRequests(caseId: number, { tab, designView, siteView, moneyView, quoteView }: CaseTabState): void {
  if (tab === 'design') {
    designRequests(caseId, designView)
  } else if (tab === 'quotes' && quoteView === 'changes') {
    api.listChangeOrders(caseId)
    api.listClientRequests(caseId)
    api.listLinkOpens(caseId)
  } else if (tab === 'quotes') {
    api.listQuotes(caseId)
    api.listClientRequests(caseId)
    api.listLinkOpens(caseId)
    estimatesApi.list(caseId)
    laterItemsApi.list(caseId)
  } else if (tab === 'payments' && moneyView === 'expenses') {
    api.listExpenses(caseId)
    api.getCaseProfit(caseId)
    api.listQuotes(caseId)
    api.listChangeOrders(caseId)
    api.listCrewContacts()
  } else if (tab === 'payments' && moneyView === 'deposits') {
    api.listDeposits(caseId)
  } else if (tab === 'payments') {
    api.listPayments(caseId)
    api.listQuotes(caseId)
    api.listLinkOpens(caseId)
    api.getStudio()
  } else if (tab === 'site' && siteView === 'schedule') {
    api.listCaseSchedule(caseId)
    api.listCrewIssues(caseId)
    api.listCaseAppointments(caseId)
    api.listLinkOpens(caseId)
    api.listCrews()
    api.listCrewContacts()
    api.listCrewNameDismissals()
    api.listPhotoLists()
    api.listWorkStandards()
    crewShiftApi.notices(caseId)
    leftoverVisitsApi.list(caseId)
  } else if (tab === 'site') {
    api.listSiteLogs(caseId)
    api.listCaseSchedule(caseId)
    api.listCaseAppointments(caseId)
    api.listLineDays(caseId)
    photoSpotsApi.list(caseId)
    keptPhotosApi.listOfCase(caseId)
    api.concealedPhotos(caseId)
  } else if (tab === 'punch') {
    api.listPunchItems(caseId)
    acceptanceApi.record(caseId)
    punchWalkApi.rooms(caseId)
    plansApi.spots(caseId)
    keptPhotosApi.listOfCase(caseId)
    defectReportsApi.list(caseId)
    api.listRepairs(caseId)
    api.concealedPhotos(caseId)
    api.listBeforeAfter(caseId)
    api.caseFeedback(caseId)
    api.caseHandover(caseId)
  }
}

export function prefetchCasePage(caseId: number, param: string | null): void {
  prefetch(() => {
    api.listFinishChanges(caseId)
    api.listCaseSchedule(caseId)
    api.listStopDays(caseId)
    api.listTodos(caseId)
    api.listCrewRequests(caseId)
    api.listCrewClaims(caseId)
    api.clientTodos(caseId)
    tabRequests(caseId, resolveCaseTab(param))
    if (param === null) {
      api.designOverview(caseId)
    }
  })
}

export function prefetchQuoteCase(caseId: number): void {
  prefetch(() => {
    api.getCase(caseId)
    api.listClientRequests(caseId)
    api.listMeasurements(caseId)
    api.listLinkOpens(caseId)
    estimatesApi.list(caseId)
    outletsApi.list(caseId)
    cabinetsApi.list(caseId)
    lightsApi.list(caseId)
    surfacesApi.get(caseId)
  })
}
