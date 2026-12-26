import { request } from './client.ts'
import type { NextQuoteTerms } from './types.ts'

export const nextQuoteApi = {
  terms: () => request<NextQuoteTerms>('GET', '/studio/next-quote'),
}
