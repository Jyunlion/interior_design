import type { ChangeOrder, ChangeOrderBilling, ChangeOrderInput, LineItem, Quote, QuoteSource, ClientRequest, LeftOutItem, PastQuote, QuoteUsualItems, UnneededItemsInput } from './types.ts'
import { request } from './request.ts'
import { clientRequestReplyInput, leftOutItemInput, unneededItemsInput } from './pageInputs.ts'

export const quotesApi = {
  listQuoteSources: (caseId: number) => request<QuoteSource[]>('GET', `/cases/${caseId}/quote-sources`),
  getPastQuote: (caseId: number, quoteId: number, changes: boolean) => request<PastQuote>('GET', `/cases/${caseId}/quote-sources/${quoteId}${changes ? '?changes=true' : ''}`),
  getQuote: (id: number) => request<Quote>('GET', `/quotes/${id}`),
  updateQuote: (id: number, items: LineItem[], terms: string, discount: number, taxRate: number, applyDesignCredit: boolean, exclusions: string[], leftOut: LeftOutItem[]) =>
    request<Quote>('PUT', `/quotes/${id}`, { items, terms, discount, taxRate, applyDesignCredit, exclusions, leftOut: leftOut.map(leftOutItemInput) }),
  sendQuote: (id: number) => request<Quote>('POST', `/quotes/${id}/send`),
  withdrawQuote: (id: number) => request<Quote>('POST', `/quotes/${id}/withdraw`),
  reviseQuote: (id: number) => request<Quote>('POST', `/quotes/${id}/next-version`),
  dropQuoteRevision: (id: number) => request<Quote>('DELETE', `/quotes/${id}`),
  dismissQuoteAreaCheck: (id: number) => request<Quote>('DELETE', `/quotes/${id}/area-check`),
  quoteUsualItems: (id: number) => request<QuoteUsualItems>('GET', `/quotes/${id}/usual-items`),
  markQuoteItemsUnneeded: (id: number, input: UnneededItemsInput) =>
    request<Pick<QuoteUsualItems, 'unneeded'>>('POST', `/quotes/${id}/unneeded-items`, unneededItemsInput(input)),
  createChangeOrder: (caseId: number, input: ChangeOrderInput) =>
    request<ChangeOrder>('POST', `/cases/${caseId}/change-orders`, input),
  getChangeOrder: (id: number) => request<ChangeOrder>('GET', `/change-orders/${id}`),
  previewChangeOrderBilling: (caseId: number, amount: number, title: string, changeOrderId: number | null) =>
    request<{ billing: ChangeOrderBilling | null }>(
      'GET',
      `/cases/${caseId}/change-order-billing-preview?${new URLSearchParams({ amount: String(amount), title, ...(changeOrderId === null ? {} : { changeOrderId: String(changeOrderId) }) })}`,
    ),
  updateChangeOrder: (id: number, input: ChangeOrderInput) => request<ChangeOrder>('PUT', `/change-orders/${id}`, input),
  sendChangeOrder: (id: number) => request<ChangeOrder>('POST', `/change-orders/${id}/send`),
  deleteChangeOrder: (id: number) => request<void>('DELETE', `/change-orders/${id}`),
  parkChangeOrder: (id: number) => request<ChangeOrder>('POST', `/change-orders/${id}/park`),
  reviseChangeOrder: (id: number) => request<ChangeOrder>('POST', `/change-orders/${id}/revise`),
  settleChangeOrderShift: (id: number) => request<ChangeOrder>('POST', `/change-orders/${id}/shift-settled`),
  withdrawChangeOrder: (id: number) => request<ChangeOrder>('POST', `/change-orders/${id}/withdraw`),
  convertClientRequest: (id: number) => request<ClientRequest>('POST', `/client-requests/${id}/convert`),
  declineClientRequest: (id: number, reply: string) =>
    request<ClientRequest>('POST', `/client-requests/${id}/decline`, clientRequestReplyInput({ reply })),
  reopenClientRequest: (id: number) => request<ClientRequest>('POST', `/client-requests/${id}/reopen`),
}
