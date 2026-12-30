import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { blankLight, lightKinds } from '../../lib/lights.ts'
import { blankOutlet, outletKinds } from '../../lib/outlets.ts'
import { KelvinSwatch, LightSymbol, LightTotals, OutletSymbol, OutletTotals } from './EquipmentSymbols.tsx'

const symbols = () => [...document.querySelectorAll('[data-symbol]')].map((symbol) => symbol.getAttribute('data-symbol'))

describe('equipment symbols', () => {
  it('has its own symbol for every kind the app offers', () => {
    render(
      <>
        {outletKinds.map(({ kind }) => (
          <OutletSymbol key={kind} kind={kind} />
        ))}
        {lightKinds.map(({ kind }) => (
          <LightSymbol key={kind} kind={kind} />
        ))}
      </>,
    )
    expect(symbols()).toEqual([...outletKinds, ...lightKinds].map(({ kind }) => kind))
    expect(new Set([...document.querySelectorAll('svg')].map(({ innerHTML }) => innerHTML)).size).toBe(outletKinds.length + lightKinds.length)
  })

  it('gives custom kinds a neutral symbol, and any strip the strip', () => {
    render(
      <>
        <OutletSymbol kind="地板插座" />
        <LightSymbol kind="落地燈" />
        <LightSymbol kind="鋁槽線燈" />
        <OutletSymbol kind="toString" />
      </>,
    )
    expect(symbols()).toEqual(['other', 'other', '燈條', 'other'])
  })

  it('keeps the number beside the colour of the light', () => {
    const { container } = render(
      <>
        <KelvinSwatch kelvin={2700} />
        <KelvinSwatch kelvin={6500} />
      </>,
    )
    expect(container).toHaveTextContent('2700K6500K')
    const [warm, cold] = [...container.querySelectorAll<HTMLElement>('.kelvin__swatch')].map(({ style }) => style.background)
    expect(warm).not.toBe(cold)
  })

  it('counts by symbol and still reads the whole sentence aloud', () => {
    render(<OutletTotals lines={[blankOutlet('客廳'), { ...blankOutlet('主臥'), quantity: 3 }, { ...blankOutlet('客廳'), kind: '網路' }]} />)
    expect(screen.getByRole('img', { name: '共 5 個：雙插 4、網路 1' })).toBeInTheDocument()
    expect(symbols()).toEqual(['雙插', '網路'])
    expect([...document.querySelectorAll('.symbol-totals__part')].map((part) => part.textContent)).toEqual(['4', '1'])
  })

  it('counts lamps and measures strips', () => {
    render(<LightTotals lines={[{ ...blankLight('客廳'), quantity: 6 }, { ...blankLight('客廳'), kind: '燈條', lengthCm: 320 }]} />)
    expect(screen.getByRole('img', { name: '共 6 盞：嵌燈 6；燈條共 320 cm' })).toBeInTheDocument()
    expect([...document.querySelectorAll('.symbol-totals__part')].map((part) => part.textContent)).toEqual(['6', '320 cm'])
  })
})
