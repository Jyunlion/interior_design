import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { CrewPriceSheet, ShareView } from '../../api/types.ts'
import CrewPriceView from './CrewPriceView.tsx'
import { crewShareApi } from '../../api/crewShare.ts'

const line = (id: number, name: string) => ({ id, name, spec: '', space: '', unit: '個', quantityMilli: 12_000, askedUnit: '個', askedQuantityMilli: 12_000 })

const sheet: CrewPriceSheet = { trade: '水電', crewName: '阿明', location: '台北市信義區・5樓', note: '', lines: [line(1, '插座'), line(2, '燈具出線')], answer: null, unsent: false, submittedAt: null, used: false }

const reply = vi.spyOn(crewShareApi, 'replyCrewPrice')

function show(fields: Partial<CrewPriceSheet> = {}) {
  render(<CrewPriceView token="t" sheet={{ ...sheet, ...fields }} onUpdated={vi.fn()} />)
}

const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }))
const fill = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } })

describe('CrewPriceView', () => {
  beforeEach(() => {
    reply.mockReset()
    reply.mockResolvedValue({} as ShareView)
  })

  it('saves what is filled without asking for the rest', async () => {
    show()
    fill('插座單價', '450')
    press('先存著，晚點再填')
    await waitFor(() => expect(reply).toHaveBeenCalledTimes(1))
    expect(reply.mock.calls[0][1]).toMatchObject({ submit: false, withMaterials: null, lines: [{ lineId: 1, unitPrice: 450, declined: false }, { lineId: 2, unitPrice: 0, declined: false }] })
    expect(await screen.findByText(/還沒送給設計師/)).toBeInTheDocument()
  })

  it('asks before sending with blank lines, and needs the materials answer', async () => {
    show()
    fill('插座單價', '450')
    press('送出報價')
    expect(screen.getByText('請選「含料」或「不含料」')).toBeInTheDocument()
    press('不含料')
    press('送出報價')
    expect(screen.getByRole('alertdialog')).toHaveTextContent('還有 1 項沒填：燈具出線')
    expect(reply).not.toHaveBeenCalled()
    press('先送這樣')
    await waitFor(() => expect(reply.mock.calls[0][1]).toMatchObject({ submit: true, withMaterials: false }))
  })

  it('takes one lump sum and lines the crew does not do', async () => {
    show()
    press('報一個總價')
    fireEvent.click(screen.getByLabelText('燈具出線這項不做'))
    fill('總價（有做的項目全部加起來）', '24000')
    press('含料')
    press('送出報價')
    await waitFor(() => expect(reply.mock.calls[0][1]).toMatchObject({ mode: 'lump', lumpSum: 24000, lines: [{ declined: false }, { declined: true }] }))
  })

  it('shows the chosen material and what it was before', () => {
    show({ lines: [{ ...line(1, '地磚鋪貼'), material: '地磚：新款', askedMaterial: '地磚：舊款' }, { ...line(2, '壁磚鋪貼'), material: '壁磚：白', askedMaterial: '壁磚：白' }] })
    expect(screen.getByText(/材料改了：原本 地磚：舊款，現在 地磚：新款/)).toBeInTheDocument()
    expect(screen.getAllByText(/材料改了/)).toHaveLength(1)
    expect(screen.getAllByText('業主選了')).toHaveLength(2)
  })

  it('keeps earlier prices, marks a changed quantity and clears a price for another unit', () => {
    const answered = (lineId: number, pricedUnit: string) => ({ lineId, unitPrice: 300, declined: false, pricedUnit, pricedQuantityMilli: 12_000 })
    show({
      lines: [{ ...line(1, '插座'), quantityMilli: 14_000 }, { ...line(2, '燈具出線'), unit: '式' }],
      answer: { mode: 'unit', lines: [answered(1, '個'), answered(2, '個')], lumpSum: 0, withMaterials: true, validUntil: '', remark: '' },
      submittedAt: '2026-12-20T00:00:00Z',
      used: true,
    })
    expect(screen.getByLabelText('插座單價')).toHaveValue('300')
    expect(screen.getByLabelText('燈具出線單價')).toHaveValue('')
    expect(screen.getByText(/數量改了：原本 12 個，現在 14 個/)).toBeInTheDocument()
    expect(screen.getByText(/設計師已經在用了/)).toBeInTheDocument()
  })
})
