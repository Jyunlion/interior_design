import type { SaveState } from './saveStatus.ts'

export type Autosaver<T> = { queue: (value: T) => void; flush: () => Promise<boolean>; stop: () => void }

type Options<T> = {
  save: (value: T) => Promise<unknown>
  onState: (state: SaveState, failure?: unknown) => void
  delayMs?: number
  retryMs?: number
}

export function createAutosaver<T>({ save, onState, delayMs = 1200, retryMs = 5000 }: Options<T>): Autosaver<T> {
  let waiting: { value: T } | null = null
  let running: Promise<boolean> | null = null
  let timer: ReturnType<typeof setTimeout> | undefined
  let stopped = false

  function schedule(ms: number) {
    clearTimeout(timer)
    timer = setTimeout(() => void flush(), ms)
  }

  async function run(): Promise<boolean> {
    while (waiting) {
      const { value } = waiting
      waiting = null
      onState({ phase: 'saving' })
      try {
        await save(value)
      } catch (failure) {
        if (!stopped) {
          waiting ??= { value }
          onState({ phase: 'failed' }, failure)
          schedule(retryMs)
        }
        return false
      }
      onState({ phase: 'saved', at: new Date() })
    }
    return true
  }

  function flush(): Promise<boolean> {
    clearTimeout(timer)
    running ??= run().finally(() => {
      running = null
    })
    return running
  }

  return {
    queue(value) {
      if (!stopped) {
        waiting = { value }
        schedule(delayMs)
      }
    },
    flush,
    stop() {
      stopped = true
      waiting = null
      clearTimeout(timer)
    },
  }
}

const clock = new Intl.DateTimeFormat('zh-TW', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Asia/Taipei' })

export function autosaveStatusText(state: SaveState): string {
  switch (state.phase) {
    case 'idle':
      return '修改會自動儲存'
    case 'saving':
      return '儲存中…'
    case 'saved':
      return `已自動儲存 ${clock.format(state.at)}`
    case 'failed':
      return '還沒存成功，會自動再試；請先不要關閉頁面'
  }
}
