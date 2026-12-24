import { request } from './client.ts'
import { expenseInput, punchItemInput, quickRecordInput, siteLogInput, todoInput } from './inputs.ts'
import type { ExpensePayee, QuickRecord, QuickRecordInput } from './types.ts'

export const quickApi = {
  record: (caseId: number, { key, siteLog, expense, todo, punchItem }: QuickRecordInput) =>
    request<QuickRecord>(
      'POST',
      `/cases/${caseId}/quick-records`,
      quickRecordInput({
        key,
        siteLog: siteLog && siteLogInput(siteLog),
        expense: expense && expenseInput(expense),
        todo: todo && todoInput(todo),
        punchItem: punchItem && punchItemInput(punchItem),
      }),
    ),
  listPayees: () => request<ExpensePayee[]>('GET', '/expense-payees'),
}
