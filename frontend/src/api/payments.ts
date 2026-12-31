import type { MilestoneInput, PaymentMilestone, SettlementRecord, Payments, AdvanceBillInput, MilestoneTriggerInput, ClientRefund, ClientRefundInput, ClientRefundInvoiceInput, TransferBatchDismissal, TransferBatchInput, TransferBatchResult, PaymentInput, PaymentRecordUpdateInput } from './types.ts'
import { postOnce, request } from './request.ts'
import { retentionInput, advanceBillInput, milestoneTriggerInput, paymentInput, paymentDueInput, paymentRecordUpdateInput, transferReportDismissInput, paymentRecordDeleteInput, extraRevisionInput, clientRefundInput, clientRefundDeleteInput, clientRefundInvoiceInput, paymentOutlookInput, milestoneInput, transferBatchInput } from './pageInputs.ts'

export const paymentsApi = {
  setPaymentOutlook: (caseId: number, hidden: boolean) => request<Payments>('PUT', `/cases/${caseId}/payment-outlook`, paymentOutlookInput({ hidden })),
  addDesignFee: (caseId: number, input: MilestoneInput, key: string) =>
    postOnce<PaymentMilestone>(key, `/cases/${caseId}/design-fees`, { name: input.name, amount: input.amount }),
  addExtraRevision: (caseId: number, number: number) =>
    request<PaymentMilestone>('POST', `/cases/${caseId}/design-fees/extra-revision`, extraRevisionInput({ number })),
  deleteDesignFee: (id: number) => request<void>('DELETE', `/payments/${id}`),
  billAdvances: (caseId: number, input: AdvanceBillInput) => request<PaymentMilestone>('POST', `/cases/${caseId}/advances`, advanceBillInput(input)),
  deleteAdvance: (id: number) => request<void>('DELETE', `/payments/${id}`),
  replacePayments: (caseId: number, milestones: MilestoneInput[]) =>
    request<Payments>('PUT', `/cases/${caseId}/payments`, { milestones: milestones.map(milestoneInput) }),
  requestPayment: (id: number, dueOn = '') => request<PaymentMilestone>('POST', `/payments/${id}/request`, paymentDueInput({ dueOn })),
  setPaymentDue: (id: number, dueOn: string) => request<PaymentMilestone>('PUT', `/payments/${id}/due-on`, paymentDueInput({ dueOn })),
  withdrawPaymentRequest: (id: number) => request<PaymentMilestone>('POST', `/payments/${id}/withdraw`),
  recordPaymentReminder: (id: number) => request<PaymentMilestone>('POST', `/payments/${id}/reminded`),
  markPaid: (id: number, input: PaymentInput, key: string) =>
    postOnce<PaymentMilestone>(key, `/payments/${id}/paid`, paymentInput(input)),
  waiveShortfall: (id: number) => request<PaymentMilestone>('POST', `/payments/${id}/waive-shortfall`),
  recordTransferReport: (id: number, input: PaymentInput, key: string) =>
    postOnce<PaymentMilestone>(key, `/transfer-reports/${id}/record`, paymentInput(input)),
  dismissTransferReport: (id: number, reason: string) =>
    request<PaymentMilestone>('POST', `/transfer-reports/${id}/dismiss`, transferReportDismissInput({ reason })),
  recordTransferBatch: (batchId: number, input: TransferBatchInput) => request<TransferBatchResult>('POST', `/transfer-batches/${batchId}/record`, transferBatchInput(input)),
  dismissTransferBatch: (batchId: number, reason: string) => request<TransferBatchDismissal>('POST', `/transfer-batches/${batchId}/dismiss`, transferReportDismissInput({ reason })),
  setReceiptNo: (id: number, receiptNo: string) => request<PaymentMilestone>('PUT', `/payments/${id}/receipt-no`, { receiptNo }),
  updatePaymentRecord: (id: number, input: PaymentRecordUpdateInput) =>
    request<PaymentMilestone>('PUT', `/payment-records/${id}`, paymentRecordUpdateInput(input)),
  deletePaymentRecord: (id: number, reason: string) =>
    request<PaymentMilestone>('POST', `/payment-records/${id}/delete`, paymentRecordDeleteInput({ reason })),
  receiptLink: (id: number) => request<PaymentMilestone>('POST', `/payments/${id}/receipt-link`),
  setRetention: (id: number, retentionMonths: number) =>
    request<PaymentMilestone>('PUT', `/payments/${id}/retention`, retentionInput({ retentionMonths })),
  setMilestoneTrigger: (id: number, input: MilestoneTriggerInput) =>
    request<PaymentMilestone>('PUT', `/payments/${id}/trigger`, milestoneTriggerInput(input)),
  issueSettlement: (caseId: number, leaveOutReported = false) => request<SettlementRecord>('POST', `/cases/${caseId}/settlement${leaveOutReported ? '?leaveOutReported=true' : ''}`),
  addSettlementRest: (caseId: number) => request<PaymentMilestone>('POST', `/cases/${caseId}/settlement/rest`),
  createClientRefund: (caseId: number, input: ClientRefundInput, key: string) =>
    postOnce<ClientRefund>(key, `/cases/${caseId}/refunds`, clientRefundInput(input)),
  updateClientRefundInvoice: (id: number, input: ClientRefundInvoiceInput) => request<ClientRefund>('PATCH', `/refunds/${id}`, clientRefundInvoiceInput(input)),
  deleteClientRefund: (id: number, reason: string) => request<void>('POST', `/refunds/${id}/delete`, clientRefundDeleteInput({ reason })),
}
