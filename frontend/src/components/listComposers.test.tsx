import { act, fireEvent, render, screen, within } from '@testing-library/react'
import type { ReactElement } from 'react'
import { MemoryRouter } from 'react-router'
import { describe, expect, it, vi } from 'vitest'
import CabinetComposer from './CabinetComposer.tsx'
import DoorComposer from './DoorComposer.tsx'
import LightComposer from './LightComposer.tsx'
import NeedComposer from './NeedComposer.tsx'
import OutletComposer from './OutletComposer.tsx'

const spaces = ['客廳', '主臥', '廚房']

type OnAdd = () => Promise<boolean>

const composers: { name: string; text?: string; ready: string[]; show: (onAdd: OnAdd) => ReactElement }[] = [
  { name: '燈具表', text: '位置', ready: ['嵌燈'], show: (onAdd) => <LightComposer lights={[]} spaces={spaces} areaOf={() => 0} onAdd={onAdd} /> },
  { name: '開關插座表', text: '用途或位置', ready: [], show: (onAdd) => <OutletComposer outlets={[]} spaces={spaces} onAdd={onAdd} /> },
  { name: '櫃體表', text: '櫃子名稱', ready: [], show: (onAdd) => <CabinetComposer cabinets={[]} spaces={spaces} onAdd={onAdd} /> },
  { name: '需求清單', text: '業主說的需求', ready: [], show: (onAdd) => <NeedComposer needs={[]} spaces={spaces} onAdd={onAdd} /> },
  { name: '室內門表', ready: [], show: (onAdd) => <DoorComposer doors={[]} doorways={[]} spaces={spaces} onAdd={onAdd} /> },
]

function open({ text, ready, show }: (typeof composers)[number]) {
  let finish: (saved: boolean) => void = () => undefined
  const onAdd = vi.fn(() => new Promise<boolean>((resolve) => { finish = resolve }))
  render(<MemoryRouter>{show(onAdd)}</MemoryRouter>)
  const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }))
  const field = () => screen.getByLabelText(text ?? '')
  const type = (value: string) => fireEvent.change(field(), { target: { value } })
  press('客廳')
  ready.forEach(press)
  if (text) {
    type('第一項')
  }
  press('加入清單')
  expect(onAdd).toHaveBeenCalledTimes(1)
  return { press, field, type, finish: () => act(async () => finish(true)) }
}

const pressed = (name: string) => within(screen.getByRole('group', { name: '空間' })).getByRole('button', { name }).getAttribute('aria-pressed')

describe('adding to a list while the previous item is still being saved', () => {
  it.each(composers)('$name keeps the room picked meanwhile', async (composer) => {
    const { press, finish } = open(composer)
    press('主臥')
    await finish()
    expect(pressed('主臥')).toBe('true')
    expect(pressed('客廳')).toBe('false')
  })

  it.each(composers.filter(({ text }) => text))('$name keeps the next item typed meanwhile, and starts clean otherwise', async (composer) => {
    const { press, type, field, finish } = open(composer)
    type('第二項')
    await finish()
    expect(field()).toHaveValue('第二項')
    press('加入清單')
    await finish()
    expect(field()).toHaveValue('')
    expect(pressed('客廳')).toBe('true')
  })
})
