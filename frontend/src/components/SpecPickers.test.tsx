import { fireEvent, render, screen } from '@testing-library/react'
import { useState } from 'react'
import { describe, expect, it } from 'vitest'
import { CommonText } from './SpecPickers.tsx'

function Harness({ start = '' }: { start?: string }) {
  const [value, setValue] = useState(start)
  return <CommonText name="材質" label="材質" options={['實木貼皮', '美耐板']} value={value} placeholder="例：塑鋼" max={40} onChange={setValue} />
}

describe('CommonText', () => {
  it('asks for typing only after 其他 is picked', () => {
    render(<Harness />)
    expect(screen.queryByRole('textbox')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: '美耐板' }))
    expect(screen.getByRole('button', { name: '美耐板' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.queryByRole('textbox')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: /其他/ }))
    expect(screen.getByRole('textbox')).toHaveValue('')
  })

  it('keeps showing a written answer that is not a usual one', () => {
    render(<Harness start="鋁框玻璃" />)
    expect(screen.getByRole('textbox')).toHaveValue('鋁框玻璃')
  })
})
