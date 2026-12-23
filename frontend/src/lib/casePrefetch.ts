import { api, cabinetsApi, designStepsApi, estimatesApi, finalDesignApi, needsApi, outletsApi, prefetch, surfacesApi } from '../api/client.ts'
import type { CaseTabState } from './caseTabs.ts'

function tabRequests(caseId: number, { tab, siteView, moneyView, changeView, quoteView }: CaseTabState): void {
  if (tab === 'quotes' && quoteView === 'proposals') {
    api.listProposals(caseId)
    needsApi.list(caseId)
    finalDesignApi.get(caseId)
    api.listLinkOpens(caseId)
  } else if (tab === 'quotes' && quoteView === 'design-agreement') {
    api.listDesignAgreements(caseId)
    api.listClientRequests(caseId)
    api.listLinkOpens(caseId)
  } else if (tab === 'quotes' && quoteView === 'design-steps') {
    designStepsApi.schedule(caseId)
  } else if (tab === 'quotes') {
    api.listQuotes(caseId)
    api.listClientRequests(caseId)
    api.listMeasurements(caseId)
    surfacesApi.get(caseId)
    api.listLinkOpens(caseId)
    estimatesApi.list(caseId)
  } else if (tab === 'changes' && changeView === 'meetings') {
    api.listMeetings(caseId)
  } else if (tab === 'changes') {
    api.listChangeOrders(caseId)
    api.listClientRequests(caseId)
    api.listLinkOpens(caseId)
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
    finalDesignApi.get(caseId)
    api.listCrewIssues(caseId)
    api.listCaseAppointments(caseId)
    api.listLinkOpens(caseId)
    api.listCrews()
    api.listCrewContacts()
    api.listCrewNameDismissals()
    api.listPhotoLists()
    api.listWorkStandards()
  } else if (tab === 'site' && siteView === 'selections') {
    api.listSelections(caseId)
    surfacesApi.get(caseId)
    api.listSelectionTakeBacks(caseId)
    finalDesignApi.get(caseId)
    api.listClientItems(caseId)
    api.listSelectionOrders(caseId)
    api.listMaterialOrders(caseId)
  } else if (tab === 'site' && siteView === 'documents') {
    api.listDocuments(caseId)
    finalDesignApi.get(caseId)
    api.listDrawingReviews(caseId)
    api.listDrawingViews(caseId)
    api.listLinkOpens(caseId)
  } else if (tab === 'site') {
    api.listSiteLogs(caseId)
    finalDesignApi.get(caseId)
    api.listCaseSchedule(caseId)
    api.listLineDays(caseId)
    api.concealedPhotos(caseId)
  } else if (tab === 'punch') {
    api.listPunchItems(caseId)
    api.listRepairs(caseId)
    api.concealedPhotos(caseId)
    api.listBeforeAfter(caseId)
    api.caseFeedback(caseId)
    api.caseHandover(caseId)
  }
}

export function prefetchCasePage(caseId: number, view: CaseTabState): void {
  prefetch(() => {
    api.listFinishChanges(caseId)
    api.listCaseSchedule(caseId)
    api.listStopDays(caseId)
    api.listTodos(caseId)
    api.listCrewRequests(caseId)
    api.listCrewClaims(caseId)
    api.clientTodos(caseId)
    tabRequests(caseId, view)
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
    surfacesApi.get(caseId)
  })
}
