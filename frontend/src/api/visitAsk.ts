import { request } from './request.ts'
import type { ShareView, VisitAnswerInput } from './types.ts'
import { visitAnswerInput } from './shareInputs.ts'

export function answerVisitAsk(token: string, input: VisitAnswerInput): Promise<ShareView> {
  return request<ShareView>('POST', `/share/${encodeURIComponent(token)}/crew-ask`, visitAnswerInput(input))
}
