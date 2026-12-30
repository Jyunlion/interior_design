import { acceptanceApi } from '../api/acceptance.ts'
import { api } from '../api/client.ts'
import { crewShiftApi } from '../api/crewShift.ts'
import { defectReportsApi } from '../api/defectReports.ts'
import { keptPhotosApi } from '../api/keptPhotos.ts'
import { laterItemsApi } from '../api/laterItems.ts'
import { leftoverVisitsApi } from '../api/leftoverVisits.ts'
import { photoSpotsApi } from '../api/photoSpots.ts'
import { plansApi } from '../api/plans.ts'
import { punchWalkApi } from '../api/punchWalk.ts'
import { resolveCaseTab, type CaseTabState, type DesignView } from './caseTabs.ts'
import { casePageApi } from '../api/casePage.ts'
import { prefetch } from '../api/request.ts'

function designRequests(caseId: number, view: DesignView): void {
  if (view === 'proposals') {
    casePageApi.listProposals(caseId)
    casePageApi.listLinkStates(caseId)
  } else if (view === 'design-agreement') {
    api.listDesignAgreements(caseId)
    casePageApi.listClientRequests(caseId)
    casePageApi.listLinkStates(caseId)
  } else if (view === 'design-steps') {
    casePageApi.getDesignSchedule(caseId)
  } else if (view === 'meetings') {
    casePageApi.listMeetings(caseId)
    casePageApi.listClientRequests(caseId)
    casePageApi.listCaseAppointments(caseId)
  } else if (view === 'selections') {
    casePageApi.listSelections(caseId)
    casePageApi.listClientRequests(caseId)
    casePageApi.getSurfaces(caseId)
    casePageApi.listSelectionTakeBacks(caseId)
    casePageApi.listFamilyOpinions(caseId)
    casePageApi.listClientItems(caseId)
    casePageApi.listSelectionOrders(caseId)
    casePageApi.listMaterialOrders(caseId)
    plansApi.spots(caseId)
  } else if (view === 'documents') {
    casePageApi.listDocuments(caseId)
    casePageApi.listClientRequests(caseId)
    casePageApi.listDrawingReviews(caseId)
    casePageApi.listDrawingViews(caseId)
    casePageApi.drawingSet(caseId)
    plansApi.spots(caseId)
    casePageApi.listLinkStates(caseId)
  } else {
    casePageApi.designOverview(caseId)
  }
}

function tabRequests(caseId: number, { tab, designView, siteView, moneyView, quoteView }: CaseTabState): void {
  if (tab === 'design') {
    designRequests(caseId, designView)
  } else if (tab === 'quotes' && quoteView === 'changes') {
    casePageApi.listChangeOrders(caseId)
    casePageApi.listCrewIssues(caseId)
    casePageApi.listClientRequests(caseId)
    casePageApi.listLinkStates(caseId)
  } else if (tab === 'quotes') {
    api.listQuotes(caseId)
    casePageApi.listClientRequests(caseId)
    casePageApi.listLinkStates(caseId)
    casePageApi.listEstimates(caseId)
    laterItemsApi.list(caseId)
  } else if (tab === 'payments' && moneyView === 'expenses') {
    casePageApi.listExpenses(caseId)
    casePageApi.getCaseProfit(caseId)
    api.listQuotes(caseId)
    casePageApi.listChangeOrders(caseId)
    casePageApi.listCrewContacts()
  } else if (tab === 'payments' && moneyView === 'deposits') {
    casePageApi.listDeposits(caseId)
  } else if (tab === 'payments') {
    casePageApi.listPayments(caseId)
    api.listQuotes(caseId)
    casePageApi.listLinkStates(caseId)
    api.getStudio()
  } else if (tab === 'site' && siteView === 'schedule') {
    casePageApi.listCaseSchedule(caseId)
    casePageApi.listCrewIssues(caseId)
    casePageApi.listCaseAppointments(caseId)
    casePageApi.listLinkStates(caseId)
    casePageApi.listCrews()
    casePageApi.listCrewContacts()
    casePageApi.listCrewNameDismissals()
    casePageApi.listPhotoLists()
    casePageApi.listWorkStandards()
    crewShiftApi.notices(caseId)
    leftoverVisitsApi.list(caseId)
    casePageApi.listCaseKeys(caseId)
    casePageApi.moveIn(caseId)
    casePageApi.listLineDays(caseId)
  } else if (tab === 'site') {
    casePageApi.listSiteLogs(caseId)
    casePageApi.listCaseSchedule(caseId)
    casePageApi.listCaseAppointments(caseId)
    casePageApi.listLineDays(caseId)
    photoSpotsApi.list(caseId)
    keptPhotosApi.listOfCase(caseId)
  } else if (tab === 'punch') {
    casePageApi.listPunchItems(caseId)
    acceptanceApi.record(caseId)
    punchWalkApi.rooms(caseId)
    plansApi.spots(caseId)
    keptPhotosApi.listOfCase(caseId)
    defectReportsApi.list(caseId)
    casePageApi.listRepairs(caseId)
    casePageApi.concealedPhotos(caseId)
    casePageApi.listBeforeAfter(caseId)
    casePageApi.caseFeedback(caseId)
    casePageApi.caseHandover(caseId)
    casePageApi.listCaseKeys(caseId)
  }
}

export function prefetchCasePage(caseId: number, param: string | null): void {
  prefetch(() => {
    casePageApi.listFinishChanges(caseId)
    casePageApi.listCaseSchedule(caseId)
    casePageApi.listStopDays(caseId)
    casePageApi.listTodos(caseId)
    casePageApi.listCrewRequests(caseId)
    casePageApi.listCrewClaims(caseId)
    api.clientTodos(caseId)
    tabRequests(caseId, resolveCaseTab(param))
    if (param === null) {
      casePageApi.designOverview(caseId)
    }
  })
}

export function prefetchQuoteCase(caseId: number): void {
  prefetch(() => {
    casePageApi.getCase(caseId)
    casePageApi.listClientRequests(caseId)
    casePageApi.listMeasurements(caseId)
    casePageApi.listLinkStates(caseId)
    casePageApi.listEstimates(caseId)
    casePageApi.listOutlets(caseId)
    casePageApi.listCabinets(caseId)
    casePageApi.listLights(caseId)
    casePageApi.listDoors(caseId)
    casePageApi.listAircons(caseId)
    casePageApi.getSurfaces(caseId)
  })
}

export function prefetchCaseTab(caseId: number, param: string): void {
  prefetch(() => tabRequests(caseId, resolveCaseTab(param)))
}
