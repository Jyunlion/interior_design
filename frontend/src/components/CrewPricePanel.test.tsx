import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { useState } from 'react'
import { MemoryRouter } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { CaseCrewPrices, CrewContact, CrewPriceQuote } from '../api/types.ts'
import type { DraftItem } from '../lib/items.ts'
import CrewPricePanel from './CrewPricePanel.tsx'
import { casePageApi } from '../api/casePage.ts'
import { crewsApi } from '../api/crews.ts'
import { crewPricesApi } from '../api/crewPrices.ts'
import { ApiError } from '../api/request.ts'

const draft: DraftItem = { key: 'a', trade: '水電', name: '插座', unit: '個', quantity: '12', unitPrice: '', brandModel: '國際牌', note: '自己看的備註', deduction: false, unitCost: '999' }

function quote(id: number, crewName: string, unitPrice: number, fields: Partial<CrewPriceQuote> = {}): CrewPriceQuote {
  const answered = unitPrice > 0
  return {
    id, crewContactId: id, crewName, shareToken: `token-${id}`, sentAt: null, openedAt: null, submittedAt: answered ? '2026-12-20T00:00:00Z' : null, revision: answered ? 1 : 0, unseen: answered, used: false, changedAfterUse: false, usedTotal: 0,
    answer: answered ? { mode: 'unit', lines: [], lumpSum: 0, withMaterials: true, validUntil: '', remark: '' } : null,
    result: answered ? { total: unitPrice * 12, unpriced: 0, outdated: false, lines: [{ lineId: 1, state: 'priced', unitPrice, amount: unitPrice * 12, pricedUnit: '個', pricedQuantityMilli: 12_000, quantityChanged: false }] } : null,
    ...fields,
  }
}

function prices(...quotes: CrewPriceQuote[]): CaseCrewPrices {
  const line = { id: 1, name: '插座', spec: '', space: '', unit: '個', quantityMilli: 12_000, askedUnit: '個', askedQuantityMilli: 12_000 }
  return { location: '台北市信義區・5樓', requests: quotes.length > 0 ? [{ id: 5, trade: '水電', location: '', note: '', lines: [line], quotes, createdAt: '2026-12-20T00:00:00Z' }] : [] }
}

const list = vi.spyOn(crewPricesApi, 'list')
const ask = vi.spyOn(crewPricesApi, 'ask')
const use = vi.spyOn(crewPricesApi, 'use')
const markSeen = vi.spyOn(crewPricesApi, 'markSeen')
const updateQuantities = vi.spyOn(crewPricesApi, 'updateQuantities')
const contacts = vi.spyOn(casePageApi, 'listCrewContacts')

const onChange = vi.fn()

function Page({ items, editable, compact }: { items: DraftItem[]; editable: boolean; compact?: boolean }) {
  const [drafts, setDrafts] = useState(items)
  const [asking, setAsking] = useState(false)
  onChange.mockImplementation(setDrafts)
  return <CrewPricePanel caseId={7} drafts={drafts} editable={editable} compact={compact} asking={asking} onAskingChange={setAsking} onChange={onChange} onExclude={vi.fn()} />
}

function show(items = [draft], editable = true) {
  return render(<Page items={items} editable={editable} />, { wrapper: MemoryRouter })
}

describe('CrewPricePanel', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    contacts.mockResolvedValue([{ id: 1, name: '阿明', trades: ['水電工程'] }, { id: 2, name: '阿木', trades: ['木作'] }] as CrewContact[])
    markSeen.mockResolvedValue(prices(quote(1, '阿明', 450, { unseen: false }), quote(2, '阿土', 400, { unseen: false })))
  })

  it('says how many items still lack a cost when it sits above them', async () => {
    list.mockResolvedValue(prices())
    render(<Page items={[draft, { ...draft, key: 'b', name: '迴路', unitCost: '' }]} editable compact />, { wrapper: MemoryRouter })
    expect(await screen.findByText('1 項還不知道成本，先問師傅再報給業主')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '向師傅詢價' }))
    expect(screen.getByRole('region', { name: '向師傅詢價' })).toBeInTheDocument()
  })

  it('sends only what a crew needs', async () => {
    list.mockResolvedValue(prices())
    ask.mockResolvedValue(prices(quote(1, '阿明', 0)))
    show()
    fireEvent.click(await screen.findByRole('button', { name: '向師傅詢價' }))
    fireEvent.click(await screen.findByLabelText(/阿明/))
    fireEvent.click(screen.getByRole('button', { name: '沒電梯' }))
    fireEvent.click(screen.getByRole('button', { name: '產生 1 個連結' }))
    await waitFor(() => expect(ask).toHaveBeenCalledWith(7, {
      trade: '水電', location: '台北市信義區・5樓・沒電梯', note: '', crewContactIds: [1],
      lines: [{ name: '插座', spec: '國際牌', space: '', unit: '個', quantityMilli: 12_000, selectionId: 0 }],
    }))
    fireEvent.click(await screen.findByRole('button', { name: '傳給師傅：阿明' }))
    expect(decodeURIComponent(screen.getByRole('link', { name: '傳到 LINE' }).getAttribute('href') ?? '')).toContain('/s/token-1')
  })

  it('adds a crew to the contacts without leaving the request and picks them', async () => {
    list.mockResolvedValue(prices())
    const create = vi.spyOn(crewsApi, 'createCrewContact').mockRejectedValueOnce(new ApiError(409, 'conflict', '通訊錄已經有阿土')).mockResolvedValueOnce({ id: 9, name: '阿土師', trades: ['水電'], phone: '' } as unknown as CrewContact)
    show()
    fireEvent.click(await screen.findByRole('button', { name: '向師傅詢價' }))
    fireEvent.change(screen.getByLabelText('工地位置'), { target: { value: '信義區' } })
    fireEvent.click(await screen.findByRole('button', { name: '新增師傅到通訊錄' }))
    const form = within(screen.getByRole('form', { name: '新增師傅' }))
    expect(form.getByLabelText('工種')).toHaveValue('水電')
    fireEvent.change(form.getByLabelText('師傅'), { target: { value: '阿土' } })
    fireEvent.click(form.getByRole('button', { name: '加入並選取' }))
    expect(await form.findByText('通訊錄已經有阿土')).toBeInTheDocument()
    fireEvent.change(form.getByLabelText('師傅'), { target: { value: '阿土師' } })
    fireEvent.click(form.getByRole('button', { name: '加入並選取' }))
    expect(await screen.findByRole('checkbox', { name: /阿土師/ })).toBeChecked()
    expect(create).toHaveBeenLastCalledWith({ name: '阿土師', trades: ['水電'], phone: '', lineId: '', note: '', aliases: [] })
    expect(screen.getByRole('button', { name: '產生 1 個連結' })).toBeEnabled()
    expect(screen.getByLabelText('工地位置')).toHaveValue('信義區')
  })

  it('compares, puts the chosen price into the cost and undoes it', async () => {
    list.mockResolvedValue(prices(quote(1, '阿明', 450), quote(2, '阿土', 400)))
    use.mockResolvedValue(prices(quote(1, '阿明', 450, { unseen: false, used: true }), quote(2, '阿土', 400, { unseen: false })))
    show()
    fireEvent.click(await screen.findByText('師傅報價'))
    await waitFor(() => expect(markSeen).toHaveBeenCalledTimes(1))
    const rows = within(screen.getByRole('region', { name: '水電詢價' })).getAllByRole('listitem').filter((row) => row.classList.contains('crew-price-quote'))
    expect(rows[0]).toHaveTextContent(/阿土最低/)
    fireEvent.click(screen.getByRole('button', { name: '帶入成本：阿明' }))
    await waitFor(() => expect(onChange).toHaveBeenCalledWith([{ ...draft, unitCost: '450' }]))
    expect(use).toHaveBeenCalledWith(1, 1, true)
    fireEvent.click(await screen.findByRole('button', { name: '復原' }))
    await waitFor(() => expect(onChange).toHaveBeenLastCalledWith([draft]))
    expect(use).toHaveBeenLastCalledWith(1, 1, false)
  })

  it('changes no cost when the crew has just changed the price', async () => {
    list.mockResolvedValue(prices(quote(1, '阿明', 450, { unseen: false })))
    use.mockRejectedValue(new ApiError(409, 'content_changed', '師傅剛改了報價，請看過新的價錢再帶入'))
    show()
    fireEvent.click(await screen.findByText('師傅報價'))
    fireEvent.click(screen.getByRole('button', { name: '帶入成本：阿明' }))
    expect(await screen.findByText('師傅剛改了報價，請看過新的價錢再帶入')).toBeInTheDocument()
    expect(onChange).not.toHaveBeenCalled()
  })

  it('offers to update the quantity the crew sees', async () => {
    list.mockResolvedValue(prices(quote(1, '阿明', 0)))
    updateQuantities.mockResolvedValue(prices(quote(1, '阿明', 0)))
    show([{ ...draft, quantity: '15' }])
    fireEvent.click(await screen.findByText('師傅報價'))
    expect(screen.getByText(/插座 12 個 → 15 個/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '更新師傅看到的數量' }))
    await waitFor(() => expect(updateQuantities).toHaveBeenCalledWith(5, [{ id: 1, unit: '個', quantityMilli: 15_000, selectionId: null }]))
  })

  it('carries the material the client chose, which the designer can leave out', async () => {
    const socket = { selectionId: 3, location: '', item: '插座', trade: '水電', text: '插座：國際牌 GLATIMA', confirmedAt: '2026-12-10T00:00:00Z', replacedIds: [] }
    list.mockResolvedValue({ ...prices(), materials: [socket] })
    ask.mockResolvedValue(prices(quote(1, '阿明', 0)))
    show()
    fireEvent.click(await screen.findByRole('button', { name: '向師傅詢價' }))
    const choice = screen.getByRole('combobox', { name: '插座用業主選的材料' })
    expect(choice).toHaveDisplayValue('插座：國際牌 GLATIMA')
    fireEvent.click(await screen.findByLabelText(/阿明/))
    fireEvent.click(screen.getByRole('button', { name: '產生 1 個連結' }))
    await waitFor(() => expect(ask.mock.calls[0][1].lines[0].selectionId).toBe(3))
  })

  it('points out a material the client changed, even when the quote is sent', async () => {
    const asked = prices(quote(1, '阿明', 450, { unseen: false }))
    Object.assign(asked.requests[0].lines[0], { selectionId: 3, material: '插座：舊款', askedMaterial: '插座：舊款' })
    asked.materials = [{ selectionId: 8, location: '', item: '插座', trade: '水電', text: '插座：新款', confirmedAt: '2026-12-21T00:00:00Z', replacedIds: [3] }]
    list.mockResolvedValue(asked)
    updateQuantities.mockResolvedValue(prices(quote(1, '阿明', 450, { unseen: false })))
    show([draft], false)
    fireEvent.click(await screen.findByText('師傅報價'))
    expect(screen.getByText('插座：插座：舊款 → 插座：新款')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '更新師傅看到的材料' }))
    await waitFor(() => expect(updateQuantities).toHaveBeenCalledWith(5, [{ id: 1, unit: '個', quantityMilli: 12_000, selectionId: 8 }]))
  })

  it('says a price was given for the old material', async () => {
    const asked = prices(quote(1, '阿明', 450, { unseen: false }))
    const [answered] = asked.requests[0].quotes
    answered.result = { ...answered.result!, outdated: true, lines: [{ ...answered.result!.lines[0], materialChanged: true, pricedMaterial: '插座：舊款' }] }
    list.mockResolvedValue(asked)
    show()
    fireEvent.click(await screen.findByText('師傅報價'))
    expect(screen.getByText('這個價錢是照舊的材料報的。')).toBeInTheDocument()
    expect(screen.getByText('報價時是 插座：舊款')).toBeInTheDocument()
    expect(screen.getByText(/材料更新過，師傅的連結已經是新的/)).toBeInTheDocument()
  })

  it('keeps a new quantity when the answer to an earlier opening arrives after it', async () => {
    let arrive: (seen: CaseCrewPrices) => void = () => undefined
    markSeen.mockReturnValueOnce(new Promise((done) => (arrive = done)))
    list.mockResolvedValue(prices(quote(1, '阿明', 450)))
    updateQuantities.mockResolvedValue(prices(quote(1, '阿明', 450, { unseen: false }), quote(2, '阿土', 400, { unseen: false })))
    show([{ ...draft, quantity: '15' }])
    fireEvent.click(await screen.findByText('師傅報價'))
    await waitFor(() => expect(markSeen).toHaveBeenCalled())
    fireEvent.click(screen.getByRole('button', { name: '更新師傅看到的數量' }))
    expect(await screen.findByRole('button', { name: '帶入成本：阿土' })).toBeInTheDocument()
    await act(async () => arrive(prices(quote(1, '阿明', 450, { unseen: false }))))
    expect(screen.getByRole('button', { name: '帶入成本：阿土' })).toBeInTheDocument()
  })

  it('only shows prices once the quote is sent', async () => {
    list.mockResolvedValue(prices(quote(1, '阿明', 450, { unseen: false })))
    show([draft], false)
    fireEvent.click(await screen.findByText('師傅報價'))
    expect(screen.queryByRole('button', { name: /帶入成本/ })).toBeNull()
    expect(screen.queryByRole('button', { name: /再問/ })).toBeNull()
  })
})
