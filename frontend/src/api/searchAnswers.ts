import type { SearchAnswers } from './types.ts'
import { request } from './request.ts'

export const searchAnswers = (query: string) => request<SearchAnswers>('GET', `/search/answers?q=${encodeURIComponent(query)}`)
