import type { CaseClientTodo } from '../api/types.ts'
import { handoverAnchor } from './handover.ts'
import { quotePath } from './quoteLinks.ts'
import { listPath, itemSizesPath, needsPath, clientItemsAnchor } from './casePlaces.ts'

export function clientTodoPath(caseId: number, todo: CaseClientTodo): string | null {
  switch (todo.kind) {
    case 'quote':
      return quotePath(todo.targetId, caseId)
    case 'change_order':
      return `/change-orders/${todo.targetId}`
    case 'payment':
    case 'design_fee':
    case 'advance':
      return `/cases/${caseId}?tab=payments`
    case 'selections':
      return `/cases/${caseId}?tab=selections`
    case 'meeting':
      return `/cases/${caseId}?tab=meetings`
    case 'proposal':
      return `/proposals/${todo.targetId}`
    case 'needs':
      return needsPath(caseId)
    case 'outlets':
    case 'cabinets':
    case 'lights':
    case 'doors':
    case 'aircons':
      return listPath(todo.kind, caseId)
    case 'design_agreement':
      return `/design-agreements/${todo.targetId}`
    case 'construction_contract':
      return `/construction-contracts/${todo.targetId}`
    case 'acceptance':
    case 'feedback':
      return `/cases/${caseId}?tab=punch`
    case 'handover':
      return `/cases/${caseId}?tab=punch#${handoverAnchor}`
    case 'settlement':
      return `/cases/${caseId}/settlement`
    case 'drawing':
      return `/cases/${caseId}?tab=documents`
    case 'client_item':
      return `/cases/${caseId}?tab=selections#${clientItemsAnchor}`
    case 'item_sizes':
      return itemSizesPath(caseId)
    case 'task':
      return null
  }
}
