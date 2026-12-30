import { render } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import type { CabinetInput, DoorInput } from '../../api/types.ts'
import { doorOpenings } from '../../lib/doors.ts'
import { CabinetPicture, DoorPictures } from './ItemPictures.tsx'

const door: DoorInput = { space: '主臥', kind: '房間門', place: '', quantity: 1, widthCm: 90, heightCm: 210, opening: '單開', swing: '往內推，鉸鏈在左', finish: '', lock: '', stopper: '', note: '' }
const cabinet: CabinetInput = { space: '玄關', name: '鞋櫃', kind: '系統櫃', form: '高櫃', widthCm: 120, depthCm: 40, heightCm: 200, toCeiling: false, door: '', board: '', hardware: '', interior: '', note: '' }

const boxOf = (container: HTMLElement) => {
  const box = container.querySelector('rect.spec-picture__box')!
  const [x, y, width, height] = ['x', 'y', 'width', 'height'].map((name) => Number(box.getAttribute(name)))
  return { x, y, width, height, bottom: y + height }
}
const undecided = (container: HTMLElement) => [...container.querySelectorAll<SVGElement>('[data-undecided]')].map(({ dataset }) => dataset.undecided)
const drawDoor = (change: Partial<DoorInput>) => render(<DoorPictures door={{ ...door, ...change }} />).container
const drawCabinet = (change: Partial<CabinetInput>) => render(<CabinetPicture cabinet={{ ...cabinet, ...change }} />).container

describe('DoorPictures', () => {
  it.each([
    [90, 210],
    [180, 210],
    [300, 240],
  ])('keeps a doorway of %i × %i in proportion and inside the picture', (widthCm, heightCm) => {
    const { x, y, width, height } = boxOf(drawDoor({ widthCm, heightCm }))
    expect(width / height).toBeCloseTo(widthCm / heightCm, 1)
    expect(Math.min(x, y)).toBeGreaterThanOrEqual(0)
    expect(x + width).toBeLessThanOrEqual(64)
  })

  it.each(doorOpenings.flatMap(({ opening, swings }) => swings.map((swing) => [opening, swing])))('draws which way a %s door that goes %s opens', (opening, swing) => {
    const container = drawDoor({ opening, swing })
    expect(undecided(container)).toEqual([])
    expect(container.querySelector('.spec-picture__you')).not.toBeNull()
  })

  it('puts the handle across from the hinge, as seen from outside', () => {
    const handleAt = (swing: string) => Number(/M([\d.]+)/.exec(drawDoor({ swing }).querySelector('svg')!.querySelector('.spec-picture__part')!.getAttribute('d')!)?.[1])
    expect(handleAt('往外拉，鉸鏈在左')).toBeGreaterThan(32)
    expect(handleAt('往外拉，鉸鏈在右')).toBeLessThan(32)
  })

  it('stays neutral about whatever is not decided', () => {
    expect(undecided(drawDoor({ widthCm: null }))).toEqual(['size'])
    expect(undecided(drawDoor({ swing: '' }))).toEqual(['swing'])
    expect(undecided(drawDoor({ swing: '往天上開' }))).toEqual(['swing'])
    expect(undecided(drawDoor({ heightCm: null, opening: '', swing: '' }))).toEqual(['size', 'swing'])
    expect(undecided(drawDoor({ kind: '業主想加', widthCm: null, heightCm: null, opening: '', swing: '' }))).toEqual(['size'])
  })
})

describe('CabinetPicture', () => {
  it.each([
    ['高櫃' as const, 120, 200],
    ['矮櫃' as const, 360, 85],
    ['吊櫃' as const, 90, 70],
  ])('keeps a %s of %i × %i in proportion, standing or hung', (form, widthCm, heightCm) => {
    const { y, width, height, bottom } = boxOf(drawCabinet({ form, widthCm, heightCm }))
    expect(width / height).toBeCloseTo(widthCm / heightCm, 1)
    expect(y).toBeGreaterThanOrEqual(0)
    expect(bottom === 52).toBe(form !== '吊櫃')
  })

  it('reaches the ceiling only when it is made to', () => {
    const ceiling = (container: HTMLElement) => Number(/M2 ([\d.]+)/.exec(container.querySelector('.spec-picture__path')!.getAttribute('d')!)?.[1])
    const full = drawCabinet({ heightCm: null, toCeiling: true })
    expect(boxOf(full).y).toBeCloseTo(ceiling(full))
    const short = drawCabinet({})
    expect(boxOf(short).y).toBeGreaterThan(ceiling(short))
  })

  it.each<[string, Partial<CabinetInput>]>([
    ['the width', { widthCm: null }],
    ['the height', { heightCm: null }],
    ['how far a cabinet hung from the ceiling comes down', { form: '吊櫃', heightCm: null, toCeiling: true }],
    ['the form', { form: '' }],
    ['anything about a wish', { kind: '業主想加', form: '', widthCm: null, heightCm: null }],
  ])('stays neutral when nobody decided %s', (_, change) => {
    const container = drawCabinet(change)
    expect(undecided(container)).toEqual(['cabinet'])
    expect(container.querySelector('.spec-picture__box')).toBeNull()
  })
})
