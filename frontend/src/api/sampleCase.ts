import { request } from './request.ts'

export type SampleLinks = { client: string; crew: string }

export const sampleCaseApi = {
  create: () => request<{ id: number }>('POST', '/sample-case'),
  links: () => request<SampleLinks>('GET', '/sample-case/links'),
  remove: () => request<void>('DELETE', '/sample-case'),
}
