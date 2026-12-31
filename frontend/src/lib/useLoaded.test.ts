import { act, renderHook, waitFor } from '@testing-library/react'
import { expect, it } from 'vitest'
import { useLoaded } from './useLoaded.ts'

it('still shows the next key when a change for the previous one lands while it loads', async () => {
  const answers: ((value: string[]) => void)[] = []
  const load = () => new Promise<string[]>((resolve) => answers.push(resolve))
  const { result, rerender } = renderHook(({ key }) => useLoaded(key, load), { initialProps: { key: 'a' } })
  act(() => answers[0](['a']))
  await waitFor(() => expect(result.current.value).toEqual(['a']))
  const changeLate = result.current.change

  rerender({ key: 'b' })
  act(() => changeLate((latest) => [...latest, 'sent']))
  act(() => answers.slice(1).forEach((answer) => answer(['b', 'sent'])))
  await waitFor(() => expect(result.current).toMatchObject({ phase: 'ready', value: ['b', 'sent'] }))
})
