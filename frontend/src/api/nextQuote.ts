import type { NextQuoteTerms } from './types.ts'
import { request } from './request.ts'

export const nextQuoteApi = {
  terms: () => request<NextQuoteTerms>('GET', '/studio/next-quote'),
}
