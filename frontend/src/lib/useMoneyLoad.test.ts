import { act, renderHook, waitFor } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import { announceRecorded } from './recorded.ts'
import { useMoneyLoad } from './useMoneyLoad.ts'

it('loads again when anything is recorded in any case', async () => {
  const request = vi.fn().mockResolvedValueOnce('before').mockResolvedValueOnce('after')
  const shown: string[] = []
  renderHook(() => useMoneyLoad('2026-12', request, (value: string) => shown.push(value), vi.fn()))
  await waitFor(() => expect(shown).toEqual(['before']))
  act(() => announceRecorded(4))
  await waitFor(() => expect(shown).toEqual(['before', 'after']))
})
