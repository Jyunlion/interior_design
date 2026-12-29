import { describe, expect, it } from 'vitest'
import type { SurfaceChoice, SurfaceFinish } from '../api/types.ts'
import { hiddenFromCrew } from './surfaceVisibility.ts'
import { viewSurface } from './surfaces.ts'

const wood: SurfaceChoice = { id: 4, location: '全室', item: '木地板', spec: '橡木', trade: '木作', options: 1, status: 'confirmed' }
const own: SurfaceFinish = { id: 1, space: '客廳', surface: 'wall', part: '', widthCm: 0, heightCm: 0, selectionId: 0, material: '得利 A123', wastePercent: 0, skipped: false }
const linked: SurfaceFinish = { ...own, material: '', selectionId: 4 }

const hidden = (finishes: SurfaceFinish[], choice = wood) => hiddenFromCrew(7, viewSurface({ rooms: [], choices: [choice], finishes }, '客廳', 'wall'))

describe('hiddenFromCrew', () => {
  it('leads a material she wrote herself to a new selection for that place', () => {
    const [found] = hidden([own])
    expect(found.label).toBe('加到選材給師傅看')
    expect(new URLSearchParams(found.to.split('?')[1]).get('add')).toBe('客廳')
    expect(new URLSearchParams(found.to.split('?')[1]).get('item')).toBe('牆面')
  })

  it.each(['waiting', 'rejected', 'unsigned'] as const)('leads a %s material to its selection', (status) => {
    expect(hidden([linked], { ...wood, status })).toEqual([{ to: '/cases/7?tab=selections&open=4', label: '師傅還看不到，去選材' }])
  })

  it('stays quiet once the crew can see it, and when nothing is chosen or done', () => {
    expect(hidden([linked])).toEqual([])
    expect(hidden([])).toEqual([])
    expect(hidden([{ ...own, material: '', skipped: true }])).toEqual([])
  })

  it('points out a confirmed material without a trade, which no crew is shown', () => {
    expect(hidden([linked], { ...wood, trade: '' })[0].label).toBe('沒選工種，師傅看不到，去選材')
  })

  it('offers one link when two parts use the same selection', () => {
    expect(hidden([linked, { ...linked, id: 2, part: '主牆' }], { ...wood, status: 'waiting' })).toHaveLength(1)
  })
})
