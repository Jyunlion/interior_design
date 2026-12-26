import type { ExpenseInput, ChangeOrder, NewSelectionInput, Selection, SelectionDecision, SelectionInput, SelectionTradeInput, ClientItem, ClientItemInput, SelectionLeadDaysInput, SelectionOrdersInput, MaterialOrder, MaterialOrderInput, OpenMaterialOrders, Material, SelectionSwap } from './types.ts'
import { request } from './request.ts'
import { selectionInput, newSelectionInput, selectionTradeInput, expenseInput, clientItemInput, materialOrderInput, selectionChangeOrderInput, selectionPriceSettledInput, selectionOrdersInput, selectionCrewSuppliedInput, selectionLeadDaysInput, selectionDecideByInput } from './pageInputs.ts'

export const selectionsApi = {
  createSelection: (caseId: number, input: NewSelectionInput) => request<Selection>('POST', `/cases/${caseId}/selections`, newSelectionInput(input)),
  previewSelectionDecision: (caseId: number, planned: Pick<SelectionInput, 'location' | 'item' | 'spec' | 'trade'>, leadDays?: number) =>
    request<SelectionDecision>('GET', `/cases/${caseId}/selection-decision?${new URLSearchParams({ location: planned.location, item: planned.item, spec: planned.spec, trade: planned.trade, leadDays: String(leadDays ?? '') })}`),
  updateSelection: (id: number, input: SelectionInput) => request<Selection>('PUT', `/selections/${id}`, selectionInput(input)),
  setSelectionTrade: (id: number, input: SelectionTradeInput) => request<Selection>('PUT', `/selections/${id}/trade`, selectionTradeInput(input)),
  deleteSelection: (id: number) => request<void>('DELETE', `/selections/${id}`),
  selectionChangeOrder: (caseId: number, selectionIds: number[]) =>
    request<ChangeOrder>('POST', `/cases/${caseId}/selection-change-order`, selectionChangeOrderInput({ selectionIds })),
  settleSelectionPrices: (caseId: number, selectionIds: number[], settled: boolean) =>
    request<Selection[]>('PUT', `/cases/${caseId}/selection-price-settled`, selectionPriceSettledInput({ selectionIds, settled })),
  createSelectionOrders: (caseId: number, input: SelectionOrdersInput) => request<{ orders: MaterialOrder[] }>('POST', `/cases/${caseId}/selection-orders`, selectionOrdersInput(input)),
  setSelectionsCrewSupplied: (caseId: number, selectionIds: number[], supplied: boolean) =>
    request<void>('PUT', `/cases/${caseId}/selection-crew-supplied`, selectionCrewSuppliedInput({ selectionIds, supplied })),
  setSelectionLeadDays: (id: number, input: SelectionLeadDaysInput) => request<Material>('PUT', `/selections/${id}/lead-days`, selectionLeadDaysInput(input)),
  setSelectionDecideBy: (id: number, decideBy: string | null, leadDays?: number) => request<void>('PUT', `/selections/${id}/decide-by`, selectionDecideByInput({ decideBy, leadDays })),
  selectionSwap: (id: number) => request<SelectionSwap>('GET', `/selections/${id}/swap`),
  selectionsLink: (caseId: number) => request<{ token: string }>('POST', `/cases/${caseId}/selections-link`),
  recordSelectionAsked: (id: number) => request<void>('POST', `/selections/${id}/asked`),
  createClientItem: (caseId: number, input: ClientItemInput) => request<ClientItem>('POST', `/cases/${caseId}/client-items`, clientItemInput(input)),
  updateClientItem: (id: number, input: ClientItemInput) => request<ClientItem>('PUT', `/client-items/${id}`, clientItemInput(input)),
  deleteClientItem: (id: number) => request<void>('DELETE', `/client-items/${id}`),
  listOpenMaterialOrders: () => request<OpenMaterialOrders>('GET', '/material-orders'),
  createMaterialOrder: (caseId: number, input: MaterialOrderInput) => request<MaterialOrder>('POST', `/cases/${caseId}/material-orders`, materialOrderInput(input)),
  updateMaterialOrder: (id: number, input: MaterialOrderInput) => request<MaterialOrder>('PUT', `/material-orders/${id}`, materialOrderInput(input)),
  markMaterialOrderArrived: (id: number) => request<MaterialOrder>('POST', `/material-orders/${id}/arrived`),
  reopenMaterialOrder: (id: number) => request<MaterialOrder>('POST', `/material-orders/${id}/reopen`),
  deleteMaterialOrder: (id: number) => request<void>('DELETE', `/material-orders/${id}`),
  createMaterialOrderExpense: (id: number, input: ExpenseInput) => request<MaterialOrder>('POST', `/material-orders/${id}/expense`, expenseInput(input)),
}
