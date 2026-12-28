import { fireEvent, render, screen, within } from '@testing-library/react'
import { useState } from 'react'
import { describe, expect, it, vi } from 'vitest'
import type { LeftOutItem } from '../api/types.ts'
import QuoteExclusions from './QuoteExclusions.tsx'

const kitchen = [
  { key: 'a', trade: '廚具', name: '廚具' },
  { key: 'b', trade: '空調', name: '冷氣配管' },
]

function Editor({ start, startTerms = '', startLeftOut = [], onSeeItem }: { start: string[]; startTerms?: string; startLeftOut?: LeftOutItem[]; onSeeItem: (key: string) => void }) {
  const [wording, setWording] = useState({ exclusions: start, terms: startTerms, leftOut: startLeftOut })
  return (
    <>
      <QuoteExclusions
        {...wording}
        items={kitchen}
        sources={{ past: [{ text: '鐵窗', quotes: 2 }] }}
        onChange={(exclusions, terms, leftOut) => setWording({ exclusions, terms, leftOut })}
        onSeeItem={onSeeItem}
      />
      <output aria-label="條款">{wording.terms}</output>
    </>
  )
}

function renderEditor(start: string[] = [], startTerms?: string) {
  const onSeeItem = vi.fn()
  render(<Editor start={start} startTerms={startTerms} onSeeItem={onSeeItem} />)
  return onSeeItem
}

const lines = () => screen.queryAllByRole('textbox', { name: /^不含第/ }).map((field) => (field as HTMLTextAreaElement).value)

function choose(line: string, action: string) {
  fireEvent.click(screen.getByRole('button', { name: `${line}的更多動作` }))
  fireEvent.click(within(screen.getByRole('menu')).getByRole('menuitem', { name: action }))
}

describe('QuoteExclusions', () => {
  it('adds a common one with one tap and stops offering it', () => {
    renderEditor()
    expect(screen.getByRole('button', { name: '加入不含：廚具不含龍頭' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '加入不含：鐵窗' }))
    expect(lines()).toEqual(['鐵窗'])
    expect(screen.queryByRole('button', { name: '加入不含：鐵窗' })).toBeNull()
  })

  it('takes a typed line on Enter without the 不含 in front', () => {
    renderEditor()
    const field = screen.getByRole('textbox', { name: '加一條不含' })
    fireEvent.change(field, { target: { value: '不含 陽台洗衣機' } })
    fireEvent.keyDown(field, { key: 'Enter' })
    expect(lines()).toEqual(['陽台洗衣機'])
    expect(field).toHaveValue('')
  })

  it('splits a pasted list into lines', () => {
    renderEditor()
    fireEvent.paste(screen.getByRole('textbox', { name: '加一條不含' }), { clipboardData: { getData: () => '窗簾\n家電\n' } })
    expect(lines()).toEqual(['窗簾', '家電'])
  })

  it('reorders, and removes with a way back', () => {
    renderEditor(['窗簾', '家電'])
    choose('窗簾', '往下移')
    expect(lines()).toEqual(['家電', '窗簾'])
    choose('家電', '刪除')
    expect(lines()).toEqual(['窗簾'])
    fireEvent.click(screen.getByRole('button', { name: '復原「家電」' }))
    expect(lines()).toEqual(['家電', '窗簾'])
  })

  it('drops a line that was emptied', () => {
    renderEditor(['窗簾', '家電'])
    const field = screen.getByRole('textbox', { name: '不含第 1 條' })
    fireEvent.change(field, { target: { value: '' } })
    expect(lines()).toEqual(['', '家電'])
    fireEvent.blur(field)
    expect(lines()).toEqual(['家電'])
  })

  it('moves lines out of the terms and back', () => {
    const terms = '1. 有效期限 30 天。\n2. 不含鐵窗。\n3. 保固一年。'
    renderEditor([], terms)
    fireEvent.click(screen.getByRole('button', { name: '移到這裡' }))
    expect(lines()).toEqual(['鐵窗'])
    expect(screen.getByLabelText('條款').textContent).toBe('1. 有效期限 30 天。\n2. 保固一年。')
    fireEvent.click(screen.getByRole('button', { name: '復原' }))
    expect(lines()).toEqual([])
    expect(screen.getByLabelText('條款').textContent).toBe(terms)
  })

  it('points at the item an exclusion contradicts', () => {
    const onSeeItem = renderEditor(['冷氣配管'])
    fireEvent.click(screen.getByRole('button', { name: '看項目：冷氣配管' }))
    expect(onSeeItem).toHaveBeenCalledWith('b')
  })

  const wardrobe: LeftOutItem = { trade: '木作', name: '主臥衣櫃', space: '', how: 'later', left: 0, line: '主臥衣櫃（之後再做）', pending: true }
  const wall: LeftOutItem = { ...wardrobe, name: '電視牆', how: 'drop', line: '電視牆（這次不做）' }

  it('asks about each line the trial proposed until it is kept, reworded or taken off', () => {
    render(<Editor start={['窗簾', wardrobe.line, wall.line]} startLeftOut={[wardrobe, wall]} onSeeItem={vi.fn()} />)
    expect(screen.getByText('試算時沒放進報價的 2 條，業主會看到')).toBeInTheDocument()
    fireEvent.change(screen.getByRole('textbox', { name: '不含第 2 條' }), { target: { value: '主臥衣櫃，明年再做' } })
    fireEvent.click(screen.getByRole('button', { name: '這樣寫：主臥衣櫃，明年再做' }))
    expect(screen.queryByRole('button', { name: /^這樣寫：主臥衣櫃/ })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: '不寫：電視牆（這次不做）' }))
    expect(lines()).toEqual(['窗簾', '主臥衣櫃，明年再做'])
    fireEvent.click(screen.getByRole('button', { name: '復原「電視牆（這次不做）」' }))
    expect(screen.getByRole('button', { name: '不寫：電視牆（這次不做）' })).toBeInTheDocument()
  })

  it('offers to take the line off once the item is back in the quote', () => {
    render(<Editor start={['冷氣配管（這次不做）']} startLeftOut={[{ ...wall, name: '冷氣配管', line: '冷氣配管（這次不做）' }]} onSeeItem={vi.fn()} />)
    expect(screen.getByText('報價裡有「冷氣配管」')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '拿掉不含：冷氣配管（這次不做）' }))
    expect(lines()).toEqual([])
  })
})
