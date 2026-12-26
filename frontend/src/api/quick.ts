import { todoInput } from './inputs.ts'
import { photoDimensionsInput, photoItemShotInput, punchRecheckInput, punchRoomInput, quickRecordInput, selectionCandidateInput, siteLogInput, spotPhotoInput, punchItemInput, expenseInput } from './pageInputs.ts'
import type { ExpensePayee, QuickRecord, QuickRecordInput } from './types.ts'
import { request } from './request.ts'

export const quickApi = {
  record: (caseId: number, { key, siteLog, expense, todo, punchItem, spotPhoto, punchRoom, punchRecheck, photoDimensions, photoItem, candidate }: QuickRecordInput) =>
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
        photoItem: photoItem && photoItemShotInput(photoItem),
        candidate: candidate && selectionCandidateInput(candidate),
      }),
    ),
  listPayees: () => request<ExpensePayee[]>('GET', '/expense-payees'),
}
