import { act, renderHook } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import type { CrewPhotoItem } from '../../api/types.ts'
import { usePhotoChoice } from './photoChoice.ts'

const lists = [
  { trade: '水電', names: ['給水管走向', '試壓表'] },
  { trade: '木作', names: ['天花板內管線'] },
]
const item = (id: number, name: string, photoIds: number[] = []): CrewPhotoItem => ({ id, name, photoIds, waived: false })

describe('usePhotoChoice', () => {
  it('prefills a new assignment, leaves out names already listed in the case and starts over for another trade', () => {
    const { result, rerender } = renderHook(({ trade }) => usePhotoChoice({ lists, listedElsewhere: ['試壓表'], trade }), { initialProps: { trade: '水電' } })
    expect(result.current.options).toEqual(['給水管走向', '試壓表'])
    expect(result.current.toSave).toEqual(['給水管走向'])
    act(() => result.current.choose([]))
    expect(result.current.toSave).toEqual([])
    rerender({ trade: '木作' })
    expect(result.current.toSave).toEqual(['天花板內管線'])
    rerender({ trade: '油漆' })
    expect(result.current.options).toEqual([])
    expect(result.current.toSave).toBeUndefined()
  })

  it('still lists a name the designer typed after it is switched off', () => {
    const { result } = renderHook(() => usePhotoChoice({ lists, listedElsewhere: [], trade: '水電' }))
    act(() => result.current.choose([...result.current.chosen, '糞管接頭']))
    act(() => result.current.choose(result.current.chosen.filter((name) => name !== '糞管接頭')))
    expect(result.current.options).toContain('糞管接頭')
    expect(result.current.toSave).not.toContain('糞管接頭')
  })

  it('leaves an existing assignment alone until the designer changes the list', () => {
    const saved = { trade: '水電', items: [] }
    const { result } = renderHook(() => usePhotoChoice({ lists, listedElsewhere: [], trade: '水電', saved }))
    expect(result.current.chosen).toEqual([])
    expect(result.current.toSave).toBeUndefined()
    act(() => result.current.choose(['試壓表']))
    expect(result.current.toSave).toEqual(['試壓表'])
  })

  it('replaces an empty checklist when the trade is corrected, but keeps items that already have photos', () => {
    const corrected = renderHook(() => usePhotoChoice({ lists, listedElsewhere: [], trade: '木作', saved: { trade: '水電', items: [item(1, '試壓表')] } }))
    expect(corrected.result.current.toSave).toEqual(['天花板內管線'])
    const noneForTrade = renderHook(() => usePhotoChoice({ lists, listedElsewhere: [], trade: '油漆', saved: { trade: '水電', items: [item(1, '試壓表')] } }))
    expect(noneForTrade.result.current.toSave).toEqual([])
    const photographed = renderHook(() => usePhotoChoice({ lists, listedElsewhere: [], trade: '木作', saved: { trade: '水電', items: [item(1, '試壓表', [9])] } }))
    expect(photographed.result.current.locked).toEqual(['試壓表'])
    expect(photographed.result.current.toSave).toBeUndefined()
  })
})
