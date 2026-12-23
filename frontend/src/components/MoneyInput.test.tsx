import { act, fireEvent, render, screen } from '@testing-library/react'
import { useState } from 'react'
import { expect, it } from 'vitest'
import { parseMoney } from '../lib/format.ts'
import { inWan } from '../lib/moneyInWan.ts'
import MoneyField from './MoneyField.tsx'

function Price() {
  const [text, setText] = useState('')
  return <MoneyField label="單價（元）" value={text} onChange={setText} />
}

it('turns a typed number into 萬 and keeps the keypad open', () => {
  render(<Price />)
  const input = screen.getByRole('textbox', { name: '單價（元）' })
  act(() => input.focus())
  expect(screen.queryByRole('button')).toBeNull()
  fireEvent.change(input, { target: { value: '30' } })
  const wan = screen.getByRole('button', { name: '萬：改成 30萬' })
  expect(screen.getByRole('textbox', { name: '單價（元）' })).toBe(input)
  expect(fireEvent.pointerDown(wan)).toBe(false)
  fireEvent.click(wan)
  expect(input).toHaveValue('30萬')
  expect(input).toHaveFocus()
  expect(screen.queryByRole('button')).toBeNull()
})

it('stays while the focus moves to the button and leaves with it', () => {
  render(<Price />)
  const input = screen.getByRole('textbox', { name: '單價（元）' })
  act(() => input.focus())
  fireEvent.change(input, { target: { value: '1.5' } })
  const wan = screen.getByRole('button', { name: '萬：改成 1.5萬' })
  act(() => wan.focus())
  expect(wan).toHaveFocus()
  act(() => wan.blur())
  expect(screen.queryByRole('button')).toBeNull()
})

it('only offers 萬 for a number that is not already an amount in 萬 or too large', () => {
  expect(['30', '１２', '1.5', '1200'].map((text) => parseMoney(inWan(text)))).toEqual([300000, 120000, 15000, 12000000])
  expect(['', '0', '30萬', '30000', '-3', '3k'].map(inWan)).toEqual(['', '', '', '', '', ''])
})
