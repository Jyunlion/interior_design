import { payNoticesInput } from './pageInputs.ts'
import { request } from './request.ts'
import type { Payable, PayNoticeState } from './types.ts'

export const setPayNotices = (items: Pick<Payable, 'expenseId'>[], state: PayNoticeState) =>
  request<void>('PUT', '/pay-notices', payNoticesInput({ expenseIds: items.map(({ expenseId }) => expenseId), state }))
