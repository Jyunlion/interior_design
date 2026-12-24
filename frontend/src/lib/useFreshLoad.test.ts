import { act, renderHook } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { useFreshLoad } from './useFreshLoad.ts'

function start(key = 'a') {
  const asked: { answer: (value: string) => Promise<void>; refuse: () => Promise<void> }[] = []
  const request = vi.fn(
    () =>
      new Promise<string>((resolve, reject) => {
        asked.push({ answer: (value) => act(async () => resolve(value)), refuse: () => act(async () => reject(new Error('offline'))) })
      }),
  )
  const show = vi.fn()
  const fail = vi.fn()
  const hook = renderHook((props: { key: string }) => useFreshLoad(props.key, request, show, fail), { initialProps: { key } })
  return { asked, request, show, fail, hook }
}

describe('useFreshLoad', () => {
  it('asks once and shows the answer', async () => {
    const { asked, request, show, hook } = start()
    await asked[0].answer('list')
    hook.rerender({ key: 'a' })
    expect(request).toHaveBeenCalledTimes(1)
    expect(show).toHaveBeenCalledExactlyOnceWith('list')
  })

  it('ignores an older answer or failure that arrives after a newer one', async () => {
    const { asked, show, fail, hook } = start()
    act(() => void hook.result.current.load())
    act(() => void hook.result.current.load())
    await asked[2].answer('new')
    await asked[0].answer('old')
    await asked[1].refuse()
    expect(show).toHaveBeenCalledExactlyOnceWith('new')
    expect(fail).not.toHaveBeenCalled()
  })

  it('asks again when something changed on the screen while an answer was on its way', async () => {
    const { asked, request, show, hook } = start()
    act(() => hook.result.current.changed())
    expect(request).toHaveBeenCalledTimes(2)
    await asked[0].answer('before the change')
    expect(show).not.toHaveBeenCalled()
    await asked[1].answer('after the change')
    expect(show).toHaveBeenCalledExactlyOnceWith('after the change')
  })

  it('asks nothing more when a change finds no answer on its way', async () => {
    const { asked, request, hook } = start()
    await asked[0].answer('list')
    act(() => hook.result.current.changed())
    act(() => void hook.result.current.load())
    await asked[1].refuse()
    act(() => hook.result.current.changed())
    expect(request).toHaveBeenCalledTimes(2)
  })

  it('drops the answer for the case that is no longer open', async () => {
    const { asked, show, hook } = start('case 7')
    hook.rerender({ key: 'case 8' })
    await asked[1].answer('list of 8')
    await asked[0].answer('list of 7')
    expect(show).toHaveBeenCalledExactlyOnceWith('list of 8')
  })
})
