import type { Case } from '../api/types.ts'
import { caseStage } from './attention.ts'
import { permitNotice } from './permit.ts'

export function permitWarning(c: Case): string {
  const stage = caseStage(c)
  const { text, warning } = permitNotice(c.permitStage, stage === 'building', stage === 'done')
  return c.needsPermit && warning ? text : ''
}
