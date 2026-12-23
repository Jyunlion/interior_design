import { afterEach, describe, expect, it } from 'vitest'
import { loadLastClientName, loadSignerName, maxSignerNameLength, saveLastClientName, saveSignerName, signerMemory, signerScope } from './signerName.ts'

describe('signer name memory', () => {
  afterEach(() => localStorage.clear())

  it('remembers the typed name per case on this device', () => {
    const scope = signerScope({ name: '林宅', address: '台中市西區' })
    expect(loadSignerName(scope)).toBe('')
    signerMemory(scope).remember('  林小姐 ')
    expect(loadSignerName(scope)).toBe('林小姐')
    expect(signerMemory(scope).initial).toBe('林小姐')
    expect(localStorage.getItem('shareSignerName:' + signerScope({ name: '林宅', address: '台北市' }))).toBeNull()
  })

  it('prefills the last name typed on this device for other cases and the intake form', () => {
    expect(loadLastClientName()).toBe('')
    saveSignerName(signerScope({ name: '林宅', address: '台中市西區' }), '林小姐')
    expect(loadLastClientName()).toBe('林小姐')
    expect(loadSignerName(signerScope({ name: '陳宅', address: '台北市' }))).toBe('林小姐')
    saveSignerName(signerScope({ name: '陳宅', address: '台北市' }), '林美華')
    expect(loadSignerName(signerScope({ name: '林宅', address: '台中市西區' }))).toBe('林小姐')
    saveLastClientName('  ')
    expect(loadLastClientName()).toBe('林美華')
  })

  it('never prefills a name longer than the server accepts, even one stored earlier', () => {
    localStorage.setItem('shareSignerName:x', '名'.repeat(50))
    expect(loadSignerName('x')).toHaveLength(maxSignerNameLength)
    saveSignerName('y', '名'.repeat(60))
    expect(loadSignerName('y')).toHaveLength(maxSignerNameLength)
  })

  it('ignores blank names', () => {
    saveSignerName('x', '林小姐')
    saveSignerName('x', '   ')
    expect(loadSignerName('x')).toBe('林小姐')
  })

  it('keeps the name while it is being typed, for this case only', () => {
    const scope = signerScope({ name: '林宅', address: '台中市西區' })
    const memory = signerMemory(scope)
    memory.keepTyped?.('林美華')
    expect(signerMemory(scope).initial).toBe('林美華')
    expect(loadLastClientName()).toBe('')
    expect(loadSignerName(signerScope({ name: '陳宅', address: '台北市' }))).toBe('')
  })

  it('goes back to the earlier name when the typed one is erased, and skips unfinished 注音', () => {
    const memory = signerMemory('x')
    memory.keepTyped?.('林')
    memory.keepTyped?.('')
    expect(loadSignerName('x')).toBe('')
    memory.remember('林美華')
    memory.keepTyped?.('林美')
    memory.keepTyped?.('林美ㄏㄨ')
    expect(loadSignerName('x')).toBe('林美')
    memory.keepTyped?.(' ')
    expect(loadSignerName('x')).toBe('林美華')
  })
})
