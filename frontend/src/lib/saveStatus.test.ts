import { describe, expect, it } from 'vitest'
import { shortSaveStatus, saveStatusText } from './saveStatus.ts'

const at = new Date('2026-12-20T06:05:00Z')

describe('saveStatusText', () => {
  it('shows each phase', () => {
    expect(saveStatusText({ phase: 'saving' }, true, at)).toBe('儲存中…')
    expect(saveStatusText({ phase: 'failed' }, true, at)).toContain('儲存失敗')
    expect(saveStatusText({ phase: 'idle' }, true, null)).toBe('有變更尚未儲存')
    expect(saveStatusText({ phase: 'idle' }, true, at)).toBe('有變更尚未儲存（已自動暫存在這支手機 14:05）')
    expect(saveStatusText({ phase: 'saved', at }, false, null)).toBe('已儲存 14:05，沒有未儲存的變更')
    expect(saveStatusText({ phase: 'idle' }, false, null)).toBe('沒有未儲存的變更')
  })

  it('shortens each phase for the bottom bar', () => {
    expect(shortSaveStatus({ phase: 'saving' }, true)).toBe('儲存中…')
    expect(shortSaveStatus({ phase: 'failed' }, false)).toBe('尚未儲存')
    expect(shortSaveStatus({ phase: 'saved', at }, true)).toBe('尚未儲存')
    expect(shortSaveStatus({ phase: 'saved', at }, false)).toBe('已儲存 14:05')
    expect(shortSaveStatus({ phase: 'idle' }, false)).toBe('已儲存')
  })
})
