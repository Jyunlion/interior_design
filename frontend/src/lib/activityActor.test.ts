import { describe, expect, it } from 'vitest'
import { activityActor } from './activityActor.ts'

describe('activityActor', () => {
  it('names the case client first and the signer in parentheses when they differ', () => {
    expect(activityActor({ by: '陳先生', clientName: '陳大文' })).toBe('陳大文（陳先生）')
  })

  it('shows one name when the signer is the case client or either is missing', () => {
    expect(activityActor({ by: '陳大文', clientName: '陳大文' })).toBe('陳大文')
    expect(activityActor({ by: '', clientName: '陳大文' })).toBe('陳大文')
    expect(activityActor({ by: '阿明' })).toBe('阿明')
  })
})
