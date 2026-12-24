import { request } from './client.ts'
import { expenseInput, punchItemInput, quickRecordInput, siteLogInput, spotPhotoInput, todoInput } from './inputs.ts'
import type { ExpensePayee, QuickRecord, QuickRecordInput } from './types.ts'

export const quickApi = {
  record: (caseId: number, { key, siteLog, expense, todo, punchItem, spotPhoto }: QuickRecordInput) =>
    request<QuickRecord>(
      'POST',
      `/cases/${caseId}/quick-records`,
      quickRecordInput({
        key,
        siteLog: siteLog && siteLogInput(siteLog),
        expense: expense && expenseInput(expense),
        todo: todo && todoInput(todo),
        punchItem: punchItem && punchItemInput(punchItem),
        spotPhoto: spotPhoto && spotPhotoInput(spotPhoto),
      }),
    ),
  listPayees: () => request<ExpensePayee[]>('GET', '/expense-payees'),
}
