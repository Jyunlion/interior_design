import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import StandardsField from './StandardsField.tsx'
import { useTradeChoice } from './tradeChoice.ts'

type Props = { trade: string; suggested?: string[]; saved?: { trade: string; lines: string[] } }

function Harness({ trade, suggested = ['留縫 2 mm', '先排磚'], saved }: Props) {
  const standards = useTradeChoice({ trade, suggested, saved })
  return (
    <>
      <StandardsField standards={standards} trade={trade} />
      <output>{JSON.stringify(standards.toSave ?? null)}</output>
    </>
  )
}

const toSave = () => JSON.parse(screen.getByRole('status').textContent ?? '')

describe('StandardsField', () => {
  it('ticks everything of the trade first, and keeps the order when one is ticked again', () => {
    render(<Harness trade="磁磚" />)
    expect(screen.getAllByRole('checkbox', { checked: true })).toHaveLength(2)
    expect(toSave()).toEqual(['留縫 2 mm', '先排磚'])
    fireEvent.click(screen.getByLabelText('留縫 2 mm'))
    expect(toSave()).toEqual(['先排磚'])
    fireEvent.click(screen.getByLabelText('留縫 2 mm'))
    expect(toSave()).toEqual(['留縫 2 mm', '先排磚'])
  })

  it('adds a one-off line, also for a trade without a list', () => {
    render(<Harness trade="燈具" suggested={[]} />)
    expect(toSave()).toBeNull()
    fireEvent.change(screen.getByLabelText('加一條這次的要求'), { target: { value: ' 主燈置中 ' } })
    fireEvent.click(screen.getByRole('button', { name: '加入這條要求' }))
    expect(toSave()).toEqual(['主燈置中'])
  })

  it('leaves a saved visit alone until it is edited or gets another trade', () => {
    const saved = { trade: '磁磚', lines: ['留縫 3 mm'] }
    const { rerender } = render(<Harness trade="磁磚" saved={saved} />)
    expect(screen.getByLabelText('留縫 3 mm')).toBeChecked()
    expect(screen.getByLabelText('留縫 2 mm')).not.toBeChecked()
    expect(toSave()).toBeNull()
    rerender(<Harness trade="油漆" suggested={['先貼保護']} saved={saved} />)
    expect(screen.queryByLabelText('留縫 3 mm')).toBeNull()
    expect(toSave()).toEqual(['先貼保護'])
  })
})
