import { request } from './client.ts'
import { expenseInput, photoDimensionsInput, punchItemInput, punchRecheckInput, punchRoomInput, quickRecordInput, siteLogInput, spotPhotoInput, todoInput } from './inputs.ts'
import type { ExpensePayee, QuickRecord, QuickRecordInput } from './types.ts'

export const quickApi = {
  record: (caseId: number, { key, siteLog, expense, todo, punchItem, spotPhoto, punchRoom, punchRecheck, photoDimensions }: QuickRecordInput) =>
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
        punchRoom: punchRoom && punchRoomInput(punchRoom),
        punchRecheck: punchRecheck && punchRecheckInput(punchRecheck),
        photoDimensions: photoDimensions && photoDimensionsInput(photoDimensions),
      }),
    ),
  listPayees: () => request<ExpensePayee[]>('GET', '/expense-payees'),
}
