export type SaveState = { phase: 'idle' } | { phase: 'saving' } | { phase: 'saved'; at: Date } | { phase: 'failed' }

export const clock = new Intl.DateTimeFormat('zh-TW', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Asia/Taipei' })

export function saveStatusText(state: SaveState, dirty: boolean, stashedAt: Date | null): string {
  if (state.phase === 'saving') {
    return '儲存中…'
  }
  if (state.phase === 'failed') {
    return '儲存失敗，修改還在，請再按儲存'
  }
  if (dirty) {
    return stashedAt ? `有變更尚未儲存（已自動暫存在這台裝置 ${clock.format(stashedAt)}）` : '有變更尚未儲存'
  }
  return state.phase === 'saved' ? `已儲存 ${clock.format(state.at)}，沒有未儲存的變更` : '沒有未儲存的變更'
}

export function keptOnPhoneText(stashedAt: Date | null): string {
  return stashedAt ? `還沒存（已自動暫存在這台裝置 ${clock.format(stashedAt)}）` : '還沒存'
}

export function shortSaveStatus(state: SaveState, dirty: boolean): string {
  if (state.phase === 'saving') {
    return '儲存中…'
  }
  if (dirty || state.phase === 'failed') {
    return '尚未儲存'
  }
  return state.phase === 'saved' ? `已儲存 ${clock.format(state.at)}` : '已儲存'
}
