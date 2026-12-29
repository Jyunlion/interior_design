import type { ReactElement } from 'react'
import { fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { ShareCrew, ShareCrewClaim, ShareView } from '../../api/types.ts'
import CrewClaims, { ClaimOffer, ReturnedClaimsNotice } from './CrewClaims.tsx'
import CrewSignerProvider from './CrewSignerProvider.tsx'

const crew: ShareCrew = {
  trade: '水電',
  crewName: '阿明',
  startsOn: '2026-12-14',
  endsOn: '2026-12-16',
  note: '',
  siteRules: '',
  confirmedAt: null,
  confirmedBy: '',
  doneAt: null,
  doneBy: '',
  doneNote: '',
  unfinished: [],
  photoIds: [],
  drawings: [],
  reschedule: null,
  neighbors: [],
  work: { hasConfirmedQuote: false, items: [] },
}

const claim: ShareCrewClaim = {
  id: 1,
  amount: 36000,
  description: '全室配管第一期',
  claimant: '阿明',
  status: 'pending',
  returnReason: '',
  createdAt: '2026-12-10T02:00:00Z',
  resolvedAt: null,
  photoIds: [],
  resubmitted: false,
  resubmission: false,
}

function json(body: unknown, status = 200) {
  return Promise.resolve(new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } }))
}

type CrewElement = ReactElement<{ token: string; crew: ShareCrew }>

function withSigner(ui: CrewElement) {
  return (
    <CrewSignerProvider token={ui.props.token} crew={ui.props.crew}>
      {ui}
    </CrewSignerProvider>
  )
}

function renderWithSigner(ui: CrewElement) {
  const result = render(withSigner(ui))
  return { ...result, rerender: (next: CrewElement) => result.rerender(withSigner(next)) }
}

describe('CrewClaims', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('shows each claim with its status and the return reason', () => {
    const claims: ShareCrewClaim[] = [
      claim,
      { ...claim, id: 2, amount: 800, status: 'returned', returnReason: '材料已含在第一期' },
      { ...claim, id: 3, amount: 5000, status: 'paid' },
      { ...claim, id: 4, amount: 1200, status: 'recorded' },
    ]
    renderWithSigner(<CrewClaims token="abc" crew={{ ...crew, claims }} onUpdated={() => {}} />)
    const meta = screen.getByText('1 筆被退回，請看原因・1 筆待核對・已記帳 1 筆・已付款 1 筆')
    expect(meta).toHaveClass('share-fold__meta--danger')
    expect(screen.getByRole('group')).not.toHaveAttribute('open')
    expect(screen.getByText('NT$ 36,000')).toBeInTheDocument()
    expect(screen.getByText('待核對')).toBeInTheDocument()
    expect(screen.getByText('退回')).toBeInTheDocument()
    expect(screen.getByText('退回原因：材料已含在第一期')).toBeInTheDocument()
    expect(screen.getByText('已付款')).toBeInTheDocument()
    expect(screen.getByText('已記帳')).toBeInTheDocument()
  })

  it('hides claims when no pay was agreed and nothing was claimed, keeping the statement link', () => {
    const { container, rerender } = renderWithSigner(<CrewClaims token="abc" crew={crew} onUpdated={vi.fn()} />)
    expect(container).toBeEmptyDOMElement()

    rerender(<CrewClaims token="abc" crew={{ ...crew, statementLink: 'stmt' }} onUpdated={vi.fn()} />)
    expect(screen.queryByRole('button', { name: '回報請款' })).toBeNull()
    expect(screen.getByRole('link', { name: '看我的對帳單（各案已付、未付合計）' })).toHaveAttribute('href', '/s/stmt')

    rerender(<CrewClaims token="abc" crew={{ ...crew, claims: [claim] }} onUpdated={vi.fn()} />)
    expect(screen.getByRole('button', { name: '回報請款' })).toBeInTheDocument()
  })

  it('checks the amount and sends the claim', async () => {
    const bodies: unknown[] = []
    const updated: ShareView = { kind: 'crew', case: { name: '林宅', address: '', clientName: '' }, crew: { ...crew, claims: [claim] } }
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        expect(String(input)).toContain('/share/abc/crew-claims')
        bodies.push(JSON.parse(String(init?.body)))
        return json(updated, 201)
      }),
    )
    const onUpdated = vi.fn()
    renderWithSigner(<CrewClaims token="abc" crew={{ ...crew, pay: { agreed: 36000, claimed: 0 } }} onUpdated={onUpdated} />)

    fireEvent.click(screen.getByRole('button', { name: '回報請款' }))
    fireEvent.change(screen.getByLabelText('這次要請多少（NT$）'), { target: { value: '12.5' } })
    fireEvent.change(screen.getByLabelText('明細（選填）'), { target: { value: '配管' } })
    fireEvent.click(screen.getByRole('button', { name: '送給設計師核對' }))
    expect(await screen.findByText('請輸入要請的金額（整數元）')).toBeInTheDocument()

    fireEvent.change(screen.getByLabelText('這次要請多少（NT$）'), { target: { value: '36,000' } })
    fireEvent.change(screen.getByLabelText('明細（選填）'), { target: { value: ' 全室配管第一期 ' } })
    expect(screen.queryByLabelText('您的姓名')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: '送給設計師核對' }))

    await vi.waitFor(() => expect(onUpdated).toHaveBeenCalledWith(updated, '✓ 已告訴設計師，核對後會記帳'))
    expect(bodies).toEqual([{ name: '阿明', amount: 36000, description: '全室配管第一期', photoIds: [], resubmittedFrom: null }])
  })

  it('resubmits a returned claim prefilled with its amount, description and photos', async () => {
    const bodies: unknown[] = []
    const returned: ShareCrewClaim = { ...claim, id: 2, status: 'returned', returnReason: '請扣掉材料', photoIds: [7] }
    const updated: ShareView = {
      kind: 'crew',
      case: { name: '林宅', address: '', clientName: '' },
      crew: { ...crew, claims: [{ ...claim, id: 3, amount: 33000, resubmission: true }, { ...returned, resubmitted: true }] },
    }
    vi.stubGlobal(
      'fetch',
      vi.fn((_input: RequestInfo | URL, init?: RequestInit) => {
        bodies.push(JSON.parse(String(init?.body)))
        return json(updated, 201)
      }),
    )
    const onUpdated = vi.fn()
    const { rerender } = renderWithSigner(<CrewClaims token="abc" crew={{ ...crew, claims: [returned] }} onUpdated={onUpdated} />)

    fireEvent.click(screen.getByRole('button', { name: '修改後重送' }))
    const form = screen.getByRole('form', { name: '修改後重送請款' })
    expect(within(form).getByLabelText('這次要請多少（NT$）')).toHaveValue('36000')
    expect(within(form).getByLabelText('明細（必填）')).toHaveValue('全室配管第一期')
    expect(within(form).getByAltText('請款單據')).toBeInTheDocument()
    expect(within(form).getByText('金額改了的話，記得換成新的單據照片')).toBeInTheDocument()
    fireEvent.change(within(form).getByLabelText('這次要請多少（NT$）'), { target: { value: '33000' } })
    fireEvent.click(within(form).getByRole('button', { name: '送給設計師核對' }))

    await vi.waitFor(() => expect(onUpdated).toHaveBeenCalledWith(updated, '✓ 已告訴設計師，核對後會記帳'))
    expect(bodies).toEqual([{ name: '阿明', amount: 33000, description: '全室配管第一期', photoIds: [7], resubmittedFrom: 2 }])
    rerender(<CrewClaims token="abc" crew={updated.crew!} onUpdated={onUpdated} />)
    expect(screen.queryByRole('form', { name: '修改後重送請款' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '修改後重送' })).not.toBeInTheDocument()
    expect(screen.getByText('已重送')).toBeInTheDocument()
    expect(screen.getByText(/修改後重送$/)).toBeInTheDocument()
  })

  it('withdraws a waiting claim after asking', async () => {
    const urls: string[] = []
    const updated: ShareView = { kind: 'crew', case: { name: '林宅', address: '', clientName: '' }, crew: { ...crew, claims: [{ ...claim, status: 'withdrawn' }] } }
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL) => {
        urls.push(String(input))
        return json(updated)
      }),
    )
    const onUpdated = vi.fn()
    const { rerender } = renderWithSigner(<CrewClaims token="abc" crew={{ ...crew, claims: [claim] }} onUpdated={onUpdated} />)
    fireEvent.click(screen.getByRole('button', { name: '撤回請款 NT$ 36,000' }))
    expect(urls).toEqual([])
    const ask = screen.getByRole('group', { name: '撤回這筆請款' })
    expect(ask).toHaveTextContent('撤回後設計師就不會處理這筆 NT$ 36,000。')
    fireEvent.click(within(ask).getByRole('button', { name: '確定撤回' }))
    await vi.waitFor(() => expect(onUpdated).toHaveBeenCalledWith(updated, '✓ 已撤回'))
    expect(urls).toEqual(['/api/share/abc/crew-claims/1/withdraw'])
    rerender(<CrewClaims token="abc" crew={updated.crew!} onUpdated={onUpdated} />)
    expect(screen.getByText('已撤回')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '修改後重送' })).toBeInTheDocument()
  })

  it('corrects a waiting claim without counting it twice', async () => {
    const bodies: unknown[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn((_input: RequestInfo | URL, init?: RequestInit) => {
        bodies.push(JSON.parse(String(init?.body)))
        return json({ kind: 'crew', case: { name: '林宅', address: '', clientName: '' }, crew }, 201)
      }),
    )
    renderWithSigner(<CrewClaims token="abc" crew={{ ...crew, pay: { agreed: 158000, claimed: 160000 }, claims: [{ ...claim, amount: 160000 }] }} onUpdated={() => {}} />)
    fireEvent.click(screen.getByRole('button', { name: '修改請款 NT$ 160,000' }))
    const form = screen.getByRole('form', { name: '修改請款' })
    expect(within(form).getByText('議定 NT$ 158,000、已請 NT$ 0、還可請 NT$ 158,000')).toBeInTheDocument()
    fireEvent.change(within(form).getByLabelText('這次要請多少（NT$）'), { target: { value: '158000' } })
    expect(within(form).queryByText(/比還可請的/)).toBeNull()
    fireEvent.click(within(form).getByRole('button', { name: '送出修改' }))
    await vi.waitFor(() => expect(bodies).toEqual([{ name: '阿明', amount: 158000, description: '全室配管第一期', photoIds: [], resubmittedFrom: 1 }]))
  })

  it('offers no change once the designer handled the claim', () => {
    renderWithSigner(<CrewClaims token="abc" crew={{ ...crew, claims: [{ ...claim, status: 'recorded' }] }} onUpdated={() => {}} />)
    expect(screen.queryByRole('button', { name: /撤回請款|修改/ })).toBeNull()
  })

  it('keeps the fold closed and the header calm when nothing was returned', () => {
    const claims: ShareCrewClaim[] = [{ ...claim, status: 'paid' }, { ...claim, id: 2, status: 'returned', returnReason: '舊的', resubmitted: true }]
    renderWithSigner(<CrewClaims token="abc" crew={{ ...crew, claims }} onUpdated={() => {}} />)
    const meta = screen.getByText('已付款 1 筆')
    expect(meta).not.toHaveClass('share-fold__meta--danger')
    expect(screen.getByRole('group')).not.toHaveAttribute('open')
  })

  it('surfaces open returned claims with their reasons near the top', () => {
    const claims: ShareCrewClaim[] = [
      { ...claim, id: 2, amount: 800, status: 'returned', returnReason: '材料已含在第一期' },
      { ...claim, id: 3, status: 'returned', returnReason: '已處理', resubmitted: true },
      claim,
    ]
    render(<ReturnedClaimsNotice claims={claims} />)
    const notice = screen.getByRole('region', { name: '請款被退回' })
    expect(notice).toHaveTextContent('請款被退回 1 筆，請看原因')
    expect(notice).toHaveTextContent('NT$ 800：材料已含在第一期')
    expect(notice).not.toHaveTextContent('已處理')
    expect(within(notice).getByRole('link', { name: '到下面「請款」修改後重送' })).toHaveAttribute('href', '#crew-claims-title')
  })

  it('shows no notice without open returned claims', () => {
    const { container } = render(<ReturnedClaimsNotice claims={[claim]} />)
    expect(container).toBeEmptyDOMElement()
  })

  it('links to the crew statement when the designer has shared one', () => {
    const { rerender } = renderWithSigner(<CrewClaims token="abc" crew={crew} onUpdated={() => {}} />)
    expect(screen.queryByRole('link', { name: /對帳單/ })).toBeNull()
    rerender(<CrewClaims token="abc" crew={{ ...crew, statementLink: 'stmt' }} onUpdated={() => {}} />)
    expect(screen.getByRole('link', { name: '看我的對帳單（各案已付、未付合計）' })).toHaveAttribute('href', '/s/stmt')
  })
})

describe('CrewClaims description', () => {
  afterEach(() => vi.unstubAllGlobals())

  const agreements: [string, Partial<ShareCrew>, string][] = [
    ['agreed pay', { pay: { agreed: 36000, claimed: 0 } }, '水電議定工錢'],
    ['a day rate', { labor: { dayRate: 3000, claimed: 0, days: [{ workOn: '2026-12-14', workers: 2, note: '' }] } }, '水電點工工錢'],
  ]
  it.each(agreements)('is optional with %s and falls back to a default', async (_name, terms, description) => {
    const bodies: { description: string }[] = []
    const updated: ShareView = { kind: 'crew', case: { name: '林宅', address: '', clientName: '' }, crew }
    vi.stubGlobal('fetch', vi.fn((_input: RequestInfo | URL, init?: RequestInit) => {
      bodies.push(JSON.parse(String(init?.body)))
      return json(updated, 201)
    }))
    renderWithSigner(<CrewClaims token="abc" crew={{ ...crew, ...terms }} onUpdated={() => {}} />)
    fireEvent.click(screen.getByRole('button', { name: '回報請款' }))
    expect(screen.getByText(`沒寫就記成「${description}」。`)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '送給設計師核對' }))
    await vi.waitFor(() => expect(bodies.map((body) => body.description)).toEqual([description]))
  })

  it('stays required and says so without agreed pay', () => {
    renderWithSigner(<CrewClaims token="abc" crew={{ ...crew, claims: [claim] }} onUpdated={() => {}} />)
    fireEvent.click(screen.getByRole('button', { name: '回報請款' }))
    fireEvent.change(screen.getByLabelText('這次要請多少（NT$）'), { target: { value: '5000' } })
    expect(screen.getByLabelText('明細（必填）')).toBeRequired()
    fireEvent.click(screen.getByRole('button', { name: '送給設計師核對' }))
    expect(screen.getByText('請寫這次請款的明細')).toBeInTheDocument()
  })
})

describe('CrewClaims pay stages', () => {
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  const staged = {
    agreed: 65001,
    claimed: 0,
    stages: [
      { at: 'entry' as const, percent: 30, amount: 19500 },
      { at: 'finish' as const, percent: 70, amount: 45501 },
    ],
  }

  function openForm(on: string, fields: Partial<ShareCrew>) {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date(`${on}T04:00:00Z`) })
    const amounts: number[] = []
    vi.stubGlobal('fetch', vi.fn((_input: RequestInfo | URL, init?: RequestInit) => {
      amounts.push((JSON.parse(String(init?.body)) as { amount: number }).amount)
      return json({ kind: 'crew', case: { name: '林宅', address: '', clientName: '' }, crew }, 201)
    }))
    renderWithSigner(<CrewClaims token="abc" crew={{ ...crew, ...fields }} onUpdated={() => {}} />)
    fireEvent.click(screen.getByRole('button', { name: '回報請款' }))
    return amounts
  }

  it('offers the stage that is due and names it as the amount changes', async () => {
    const amounts = openForm('2026-12-15', { pay: staged })
    const amount = screen.getByLabelText('這次要請多少（NT$）')
    expect(amount).toHaveValue('19500')
    expect(screen.getByText(/^這筆是進場 30%/)).toBeInTheDocument()
    fireEvent.change(amount, { target: { value: '15000' } })
    fireEvent.click(screen.getByRole('button', { name: '送給設計師核對' }))
    await vi.waitFor(() => expect(amounts).toEqual([15000]))
  })

  it('shows every stage, the reason for less, and an explanation that adds up to the offered amount', () => {
    const stages = [{ at: 'entry' as const, percent: 30, amount: 30503 }, { at: 'finish' as const, percent: 70, amount: 71172 }]
    const recorded: ShareCrewClaim = { ...claim, amount: 30503, recordedAmount: 25000, adjustReason: '這期先付一部分', status: 'recorded' }
    openForm('2026-12-20', { doneAt: '2026-12-16T08:00:00Z', pay: { agreed: 101675, claimed: 25000, recorded: 25000, paid: 0, stages }, claims: [recorded] })
    expect(screen.getByLabelText('這次要請多少（NT$）')).toHaveValue('76675')
    expect(screen.getByText('這筆是進場 30% 還差的（NT$ 5,503）＋完工 70%（NT$ 71,172）')).toBeInTheDocument()
    expect(screen.getAllByRole('row').slice(1).map((row) => row.textContent)).toEqual(['進場 30%30,50325,000030,503', '完工 70%71,1720071,172', '合計101,67525,0000101,675'])
    expect(screen.getByText('設計師核對後記 NT$ 25,000：這期先付一部分')).toBeInTheDocument()
  })

  it('counts what the designer recorded and says so on the claim', () => {
    const recorded: ShareCrewClaim = { ...claim, amount: 19500, recordedAmount: 14500, status: 'recorded' }
    openForm('2026-12-15', { pay: { ...staged, claimed: 14500 }, claims: [recorded] })
    expect(screen.getByLabelText('這次要請多少（NT$）')).toHaveValue('5000')
    expect(screen.getByText('設計師核對後記 NT$ 14,500')).toBeInTheDocument()
  })

  it('warns before the entry day and still sends', async () => {
    const amounts = openForm('2026-12-10', { pay: staged })
    fireEvent.click(screen.getByRole('button', { name: '送給設計師核對' }))
    const warning = screen.getByRole('alertdialog', { name: '送出前確認' })
    expect(warning).toHaveTextContent('還沒進場，進場日是 12/14（一）。')
    expect(amounts).toEqual([])
    fireEvent.click(within(warning).getByRole('button', { name: '先不送' }))
    expect(screen.queryByRole('alertdialog')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: '送給設計師核對' }))
    fireEvent.click(screen.getByRole('button', { name: '還是要送' }))
    await vi.waitFor(() => expect(amounts).toEqual([19500]))
  })

  it('warns when the next stage waits for the work to finish, and asks again for another amount', () => {
    const amounts = openForm('2026-12-15', { pay: { ...staged, claimed: 19500 } })
    expect(screen.getByLabelText('這次要請多少（NT$）')).toHaveValue('45501')
    fireEvent.click(screen.getByRole('button', { name: '送給設計師核對' }))
    expect(screen.getByRole('alertdialog')).toHaveTextContent('裡面有完工 70%那期，您還沒回報完工。')
    fireEvent.change(screen.getByLabelText('這次要請多少（NT$）'), { target: { value: '20000' } })
    expect(screen.queryByRole('alertdialog')).toBeNull()
    expect(amounts).toEqual([])
  })

  it('does not warn again when only the words of a waiting claim are corrected', async () => {
    const waiting: ShareCrewClaim = { ...claim, amount: 19500, status: 'pending' }
    const amounts = openForm('2026-12-10', { pay: { ...staged, claimed: 19500 }, claims: [waiting] })
    fireEvent.click(screen.getByRole('button', { name: '取消' }))
    fireEvent.click(screen.getByRole('button', { name: /^修改請款/ }))
    fireEvent.click(screen.getByRole('button', { name: '送出修改' }))
    await vi.waitFor(() => expect(amounts).toEqual([19500]))
  })

  it('leaves the amount blank when only words say how it is split', () => {
    openForm('2026-12-15', { pay: { agreed: 65000, claimed: 0, splitUnknown: true } })
    expect(screen.getByLabelText('這次要請多少（NT$）')).toHaveValue('')
  })
})

describe('CrewClaims agreed pay', () => {
  it('shows what is left of the agreed pay and warns without blocking a bigger claim', () => {
    renderWithSigner(<CrewClaims token="abc" crew={{ ...crew, pay: { agreed: 65000, claimed: 30000 }, claims: [] }} onUpdated={() => {}} />)
    expect(screen.getByRole('row', { name: '議定工錢 65,000 0 0 65,000' })).toBeInTheDocument()
    expect(screen.getByText('等設計師核對 NT$ 30,000・還可請 NT$ 35,000')).toBeInTheDocument()
    expect(screen.getByRole('group')).not.toHaveAttribute('open')
    expect(screen.getByText('還可請 NT$ 35,000')).toHaveClass('share-fold__meta')
    fireEvent.click(screen.getByRole('button', { name: '回報請款' }))
    fireEvent.change(screen.getByLabelText('這次要請多少（NT$）'), { target: { value: '35000' } })
    expect(screen.queryByText(/比還可請的/)).not.toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('這次要請多少（NT$）'), { target: { value: '40000' } })
    expect(screen.getByText(/這筆比還可請的 NT\$ 35,000 多/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '送給設計師核對' })).toBeEnabled()
  })

  it('shows the day-labor amount still claimable in the collapsed header', () => {
    const days = [{ workOn: '2026-12-19', workers: 5, note: '' }]
    renderWithSigner(<CrewClaims token="abc" crew={{ ...crew, labor: { dayRate: 2800, claimed: 0, days }, claims: [claim] }} onUpdated={() => {}} />)
    expect(screen.getByText('還可請 NT$ 14,000・1 筆待核對')).toHaveClass('share-fold__meta')
  })

  it('shows no pay line when the designer set no agreed pay', () => {
    renderWithSigner(<CrewClaims token="abc" crew={{ ...crew, pay: null, claims: [] }} onUpdated={() => {}} />)
    expect(screen.queryByText(/議定/)).not.toBeInTheDocument()
  })

  describe('finish-and-claim offer', () => {
    const done = { ...crew, doneAt: '2026-12-16T08:00:00Z', doneBy: '阿明' }

    it('offers the remaining agreed amount, prefilled and editable, for 包工', async () => {
      const bodies: unknown[] = []
      const updated: ShareView = { kind: 'crew', case: { name: '林宅', address: '', clientName: '' }, crew: { ...done, claims: [claim] } }
      vi.stubGlobal(
        'fetch',
        vi.fn((_input: RequestInfo | URL, init?: RequestInit) => {
          bodies.push(JSON.parse(String(init?.body)))
          return json(updated, 201)
        }),
      )
      const onUpdated = vi.fn()
      const onDismiss = vi.fn()
      renderWithSigner(<ClaimOffer token="abc" crew={{ ...done, pay: { agreed: 65000, claimed: 20000 } }} onUpdated={onUpdated} onDismiss={onDismiss} />)

      expect(screen.getByText('要一起請款嗎？還可請 NT$ 45,000')).toBeInTheDocument()
      fireEvent.click(screen.getByRole('button', { name: '一起請款' }))
      const amount = screen.getByLabelText('這次要請多少（NT$）')
      expect(amount).toHaveValue('45000')
      fireEvent.change(amount, { target: { value: '40000' } })
      fireEvent.change(screen.getByLabelText('明細（選填）'), { target: { value: '完工尾款' } })
      fireEvent.click(screen.getByRole('button', { name: '送給設計師核對' }))

      await vi.waitFor(() => expect(onDismiss).toHaveBeenCalled())
      expect(bodies).toEqual([{ name: '阿明', amount: 40000, description: '完工尾款', photoIds: [], resubmittedFrom: null }])
    })

    it('offers accrued minus claimed for 點工', () => {
      const labor = { dayRate: 3000, claimed: 3000, days: [{ workOn: '2026-12-14', workers: 2, note: '' }, { workOn: '2026-12-15', workers: 1, note: '' }] }
      renderWithSigner(<ClaimOffer token="abc" crew={{ ...done, labor }} onUpdated={() => {}} onDismiss={() => {}} />)
      expect(screen.getByText('要一起請款嗎？還可請 NT$ 6,000')).toBeInTheDocument()
      fireEvent.click(screen.getByRole('button', { name: '一起請款' }))
      expect(screen.getByLabelText('這次要請多少（NT$）')).toHaveValue('6000')
    })

    it('skips in one tap', () => {
      const onDismiss = vi.fn()
      renderWithSigner(<ClaimOffer token="abc" crew={{ ...done, pay: { agreed: 65000, claimed: 0 } }} onUpdated={() => {}} onDismiss={onDismiss} />)
      fireEvent.click(screen.getByRole('button', { name: '先不用' }))
      expect(onDismiss).toHaveBeenCalled()
    })

    it('stays hidden when unfinished items remain or nothing is claimable', () => {
      const unfinished = [{ key: 'quote:1:0', name: '插座', changeOrderNumber: 0 }] as ShareCrew['unfinished']
      const { rerender } = renderWithSigner(<ClaimOffer token="abc" crew={{ ...done, unfinished, pay: { agreed: 65000, claimed: 0 } }} onUpdated={() => {}} onDismiss={() => {}} />)
      expect(screen.queryByText(/要一起請款嗎/)).toBeNull()
      rerender(<ClaimOffer token="abc" crew={{ ...done, pay: { agreed: 65000, claimed: 65000 } }} onUpdated={() => {}} onDismiss={() => {}} />)
      expect(screen.queryByText(/要一起請款嗎/)).toBeNull()
      rerender(<ClaimOffer token="abc" crew={done} onUpdated={() => {}} onDismiss={() => {}} />)
      expect(screen.queryByText(/要一起請款嗎/)).toBeNull()
    })
  })

  it('prefills the claim form with the remaining amount and keeps it editable', () => {
    const withPay = { ...crew, pay: { agreed: 65000, claimed: 20000 } }
    renderWithSigner(<CrewClaims token="abc" crew={withPay} onUpdated={vi.fn()} />)
    fireEvent.click(screen.getByRole('button', { name: '回報請款' }))
    const amount = screen.getByLabelText('這次要請多少（NT$）')
    expect(amount).toHaveValue('45000')
    fireEvent.change(amount, { target: { value: '30000' } })
    expect(amount).toHaveValue('30000')
  })

  it('leaves the claim form empty when nothing is claimable', () => {
    renderWithSigner(<CrewClaims token="abc" crew={{ ...crew, pay: { agreed: 30000, claimed: 30000 } }} onUpdated={vi.fn()} />)
    expect(screen.queryByRole('button', { name: '回報請款' })).toBeNull()
    const extra = screen.getByRole('button', { name: '有額外的工作要請款' })
    expect(extra).toHaveClass('button--quiet')
    fireEvent.click(extra)
    expect(screen.getByLabelText('這次要請多少（NT$）')).toHaveValue('')
    expect(screen.getByLabelText('明細（必填）')).toBeRequired()
  })
})
