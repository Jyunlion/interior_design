import { useState } from 'react'
import { api } from '../api/client.ts'
import type { Case, CaseDocument } from '../api/types.ts'
import { drawingApprovalReminderMessage } from './clientReminders.ts'
import { documentLabel, drawingApprovalMessage } from './documents.ts'
import { type ApprovalStage, approvalStage, waitingDaysOf } from './drawingStatus.ts'
import { todayInTaipei } from './format.ts'
import { shareUrl } from './share.ts'
import { casesApi } from '../api/cases.ts'
import { designApi } from '../api/design.ts'
import { errorMessage } from '../api/request.ts'

export type DrawingApprovalFlow = {
  stage: ApprovalStage
  token: string
  justAsked: boolean
  waitingDays: number
  message: string
  reminder: string
  error: string
  request: () => Promise<void>
  recordSent: () => Promise<void>
  recordReminder: () => Promise<void>
}

export function useDrawingApproval(caseData: Pick<Case, 'name' | 'clientName'>, latest: CaseDocument, onChanged: () => void): DrawingApprovalFlow {
  const [asked, setAsked] = useState({ documentId: 0, token: '' })
  const [error, setError] = useState('')
  const today = todayInTaipei()
  const justAsked = asked.documentId === latest.id
  const token = latest.approval?.shareToken || (justAsked ? asked.token : '')
  const known = approvalStage(latest, today)

  async function run(change: () => Promise<unknown>) {
    try {
      await change()
      setError('')
      onChanged()
    } catch (failure) {
      setError(errorMessage(failure))
    }
  }

  return {
    stage: known === 'none' && token ? 'unsent' : known,
    token,
    justAsked,
    waitingDays: waitingDaysOf(latest, today),
    message: drawingApprovalMessage(caseData, latest),
    reminder: drawingApprovalReminderMessage(caseData, documentLabel(latest), shareUrl(token)),
    error,
    request: () => run(async () => setAsked({ documentId: latest.id, token: (await designApi.requestDocumentApproval(latest.id)).token })),
    recordSent: () => run(() => casesApi.recordShareLinkSent(token)),
    recordReminder: () => run(() => api.recordDocumentApprovalReminder(latest.id)),
  }
}
