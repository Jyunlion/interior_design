import { api } from '../api/client.ts'
import type { Case } from '../api/types.ts'

export function realCases(cases: Case[]): Case[] {
  return cases.filter((c) => !c.sample)
}

export const listRealCases = () => api.listCases().then(realCases)
