import { request } from './client.ts'
import type { SearchAnswers } from './types.ts'

export const searchAnswers = (query: string) => request<SearchAnswers>('GET', `/search/answers?q=${encodeURIComponent(query)}`)
