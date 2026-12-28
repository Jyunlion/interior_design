import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { crewPricesApi } from '../../api/crewPrices.ts'
import type { CaseCrewPrices, CrewContact, CrewPricePasteInput, CrewPriceRequest } from '../../api/types.ts'
import { blankItem, type DraftItem } from '../../lib/items.ts'
import PasteIntoQuote from './PasteIntoQuote.tsx'

const socket: DraftItem = { ...blankItem('水電'), key: 'a', name: '插座', unit: '個', quantity: '10', unitPrice: '900' }
const contacts = [{ id: 1, name: '阿明', trades: ['水電'] }, { id: 2, name: '阿木', trades: ['木作'] }] as CrewContact[]

function answered(input: CrewPricePasteInput): CaseCrewPrices {
  const lines = input.lines.map((line, index) => ({ id: index + 1, name: line.name, spec: '', space: line.space, unit: line.unit, quantityMilli: line.quantityMilli, askedUnit: line.unit, askedQuantityMilli: line.quantityMilli }))
  const priced = input.lines.map((line, index) => ({ lineId: index + 1, state: 'priced' as const, unitPrice: line.unitPrice, amount: 0, pricedUnit: line.unit, pricedQuantityMilli: line.pricedQuantityMilli, quantityChanged: false }))
  const request: CrewPriceRequest = {
    id: 5, trade: input.trade, location: '', note: '', lines, createdAt: '2026-12-26T00:00:00Z',
    quotes: [{ id: 9, crewContactId: 1, crewName: '阿明', shareToken: '', sentAt: null, openedAt: null, submittedAt: '2026-12-26T00:00:00Z', revision: 1, unseen: false, used: false, changedAfterUse: false, usedTotal: 0, pasted: true, sourceText: input.sourceText, answer: { mode: input.mode, lines: [], lumpSum: 0, withMaterials: input.withMaterials, validUntil: '', remark: '' }, result: { total: 0, unpriced: 0, outdated: false, lines: priced } }],
  }
  return { location: '', requests: [request] }
}

const paste = vi.spyOn(crewPricesApi, 'paste')
const use = vi.spyOn(crewPricesApi, 'use')
const onSaved = vi.fn()

function read(text: string, drafts = [socket]) {
  render(<PasteIntoQuote caseId={7} drafts={drafts} prices={{ location: '台北市', requests: [] }} contacts={contacts} trade="" onContactAdded={vi.fn()} onSaved={onSaved} onClose={vi.fn()} />, { wrapper: MemoryRouter })
  fireEvent.change(screen.getByLabelText('哪位師傅傳的'), { target: { value: '1' } })
  fireEvent.change(screen.getByLabelText('師傅傳的文字'), { target: { value: text } })
  fireEvent.click(screen.getByRole('button', { name: '一項一項看' }))
}

describe('pasting a crew message into a quote', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    paste.mockImplementation(async (_, input) => answered(input))
    use.mockImplementation(async () => answered(paste.mock.calls[0][1]))
  })

  it('asks for what it cannot tell, then fills the cost and adds the new item', async () => {
    read('插座 12個 350\n弱電箱整理 3500\n以上不含料')
    fireEvent.click(screen.getByRole('button', { name: '還有 2 項要確認' }))
    fireEvent.click(within(screen.getByRole('group', { name: '插座的價錢是' })).getByRole('button', { name: /^每個/ }))
    fireEvent.change(screen.getByLabelText('弱電箱整理是報價的哪一項'), { target: { value: 'new' } })
    expect(screen.getByText('師傅算 12 個，報價是 10 個')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '帶進成本' }))
    await waitFor(() => expect(onSaved).toHaveBeenCalledTimes(1))
    expect(paste).toHaveBeenCalledWith(7, expect.objectContaining({ trade: '水電', crewContactId: 1, withMaterials: false, sourceText: '插座 12個 350\n弱電箱整理 3500\n以上不含料' }))
    const [, drafts, used] = onSaved.mock.calls[0] as [CaseCrewPrices, DraftItem[], { before: DraftItem[] }]
    expect(drafts.map(({ name, unitPrice, unitCost }) => [name, unitPrice, unitCost])).toEqual([['插座', '900', '350'], ['弱電箱整理', '', '3500']])
    expect(used.before).toEqual([socket])
  })

  it('only compares when asked to, and leaves the quote alone', async () => {
    read('插座 12個 @350 連工帶料')
    fireEvent.click(screen.getByRole('button', { name: '先放進比較' }))
    await waitFor(() => expect(onSaved).toHaveBeenCalledWith(expect.anything(), [socket], null, []))
    expect(use).not.toHaveBeenCalled()
  })

  it('says when the total does not add up and lets the designer take it', async () => {
    read('插座 10個 @350\n不含料\n總共 3000')
    expect(screen.getByText(/對不起來/)).toHaveTextContent(/多算了 NT\$\s?500/)
    fireEvent.click(screen.getByRole('button', { name: /^照總價/ }))
    fireEvent.click(screen.getByRole('button', { name: '先放進比較' }))
    await waitFor(() => expect(paste).toHaveBeenCalledWith(7, expect.objectContaining({ mode: 'lump', lumpSum: 3000 })))
  })

  it('will not save before materials are chosen, and shows every line it left out', () => {
    read('插座 10個 @350\n工期3天')
    expect(screen.getByRole('button', { name: '還缺：含不含料' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '當成項目：工期3天' }))
    expect(screen.getByRole('button', { name: '還有 1 項要確認' })).toBeInTheDocument()
  })

  it('splits prices written on one line, and tells the client what costs extra only when asked to', async () => {
    read('插座 @350 共 10 個、配電箱一式8500、燈具另計、窗簾盒另計\n不含料')
    expect(screen.getByRole('heading', { name: '阿明報了 4 項' })).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('配電箱是報價的哪一項'), { target: { value: 'new' } })
    expect(screen.getAllByRole('checkbox', { name: /業主/ }).map((box) => (box as HTMLInputElement).checked)).toEqual([false, false])
    fireEvent.click(screen.getByRole('checkbox', { name: /業主.*燈具（另計）/ }))
    fireEvent.click(screen.getByRole('button', { name: '先放進比較' }))
    await waitFor(() => expect(onSaved).toHaveBeenCalledWith(expect.anything(), expect.anything(), null, ['燈具（另計）']))
    expect(paste).toHaveBeenCalledWith(7, expect.objectContaining({ remark: '燈具另計\n窗簾盒另計' }))
  })

  it('says when a line looks like several items and splits it by hand', async () => {
    read('插座10個@350 專用迴路2迴3500 燈具另計\n不含料')
    expect(screen.getByText(/這行像有好幾項/)).toHaveTextContent('師傅寫：「插座10個@350 專用迴路2迴3500 燈具另計」')
    fireEvent.click(screen.getByRole('button', { name: /^拆開：/ }))
    const box = screen.getByRole('textbox', { name: /拆成一行一項$/ })
    expect(box).toHaveValue('插座10個@350\n專用迴路2迴3500\n燈具另計')
    fireEvent.change(box, { target: { value: '插座10個@350\n專用迴路2迴 每迴3500\n燈具另計' } })
    fireEvent.click(screen.getByRole('button', { name: '拆成 3 項' }))
    expect(screen.getByRole('heading', { name: '阿明報了 3 項' })).toBeInTheDocument()
    expect(screen.queryByText(/這行像有好幾項/)).not.toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('專用迴路是報價的哪一項'), { target: { value: 'new' } })
    fireEvent.click(screen.getByRole('button', { name: '先放進比較' }))
    await waitFor(() => expect(paste).toHaveBeenCalledWith(7, expect.objectContaining({ remark: '燈具另計' })))
    expect(paste.mock.calls[0][1].lines.map(({ name, unitPrice }) => [name, unitPrice])).toEqual([['插座', 350], ['專用迴路', 3500]])
  })

  it('does not say the crew wrote a total when only a deduction is written', () => {
    read('插座 10個 @350\n不含料\n算你便宜500')
    expect(screen.getByText(/師傅沒有寫總共/)).toHaveTextContent(/是 NT\$\s?3,000/)
    expect(screen.queryByText(/師傅寫總共|照總價/)).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: /^扣掉折讓/ })).toHaveAttribute('aria-pressed', 'true')
  })

  it('keeps the message when it cannot be read', () => {
    render(<PasteIntoQuote caseId={7} drafts={[socket]} prices={{ location: '', requests: [] }} contacts={contacts} trade="水電" onContactAdded={vi.fn()} onSaved={onSaved} onClose={vi.fn()} />, { wrapper: MemoryRouter })
    fireEvent.change(screen.getByLabelText('哪位師傅傳的'), { target: { value: '1' } })
    fireEvent.change(screen.getByLabelText('師傅傳的文字'), { target: { value: '老闆好' } })
    expect(screen.getByRole('button', { name: '找不到項目和價錢' })).toBeDisabled()
  })
})
