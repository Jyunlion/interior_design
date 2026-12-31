import { renderHook } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { useSendOnce } from './sendOnce.ts'

const lost = new TypeError('Failed to fetch')

function openForm(showSent?: () => unknown) {
  const keys: string[] = []
  const { result, unmount } = renderHook(() => useSendOnce(showSent))
  const send = (failure?: unknown) =>
    result.current
      .sendOnce(async (key) => {
        keys.push(key)
        if (failure) {
          throw failure
        }
      })
      .catch(() => undefined)
  return { keys, send, close: () => result.current.closeForm(), unmount }
}

describe('useSendOnce', () => {
  it('keeps the key until the form is saved, then makes a new one', async () => {
    const { keys, send } = openForm()
    await send(lost)
    await send()
    await send()
    expect(keys[1]).toBe(keys[0])
    expect(keys[2]).not.toBe(keys[0])
  })

  it('starts over when an unsaved form is closed, and shows what may have been saved', async () => {
    const showSent = vi.fn()
    const { keys, send, close, unmount } = openForm(showSent)
    await send(lost)
    await send(lost)
    expect(keys[1]).toBe(keys[0])
    expect(showSent).not.toHaveBeenCalled()
    close()
    await send()
    unmount()
    expect(keys[2]).not.toBe(keys[0])
    expect(showSent).toHaveBeenCalledTimes(1)
  })
})
