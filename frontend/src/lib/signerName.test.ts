import { afterEach, describe, expect, it } from 'vitest'
import { loadSignerName, saveSignerName, signerMemory, signerScope } from './signerName.ts'

describe('signer name memory', () => {
  afterEach(() => localStorage.clear())

  it('remembers the typed name per case on this device', () => {
    const scope = signerScope({ name: '林宅', address: '台中市西區' })
    expect(loadSignerName(scope)).toBe('')
    signerMemory(scope).remember('  林小姐 ')
    expect(loadSignerName(scope)).toBe('林小姐')
    expect(signerMemory(scope).initial).toBe('林小姐')
    expect(loadSignerName(signerScope({ name: '林宅', address: '台北市' }))).toBe('')
  })

  it('ignores blank names', () => {
    saveSignerName('x', '林小姐')
    saveSignerName('x', '   ')
    expect(loadSignerName('x')).toBe('林小姐')
  })
})
