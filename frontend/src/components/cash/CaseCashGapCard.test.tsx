import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { useState } from 'react'
import { MemoryRouter } from 'react-router'
import { afterEach, expect, it, vi } from 'vitest'
import type { CaseCashGap, CashGapSuggestion } from '../../api/cashGap.ts'
import type { Payments } from '../../api/types.ts'
import CashGapAsk from './CashGapAsk.tsx'

afterEach(() => vi.unstubAllGlobals())

const terms = (name: string, amount: number, percentMilli: number) => ({ name, amount, percentMilli, kind: '' as const, trade: '' })

const earlier: CashGapSuggestion = {
  changes: [{ id: 2, number: 2, before: terms('水電完成', 300000, 30000), after: terms('水電進場', 300000, 30000) }],
  lowest: { on: '2027-03-30', amount: -50000 },
}

const shifted: CashGapSuggestion = {
  changes: [
    { id: 1, number: 1, before: terms('簽約', 200000, 20000), after: terms('簽約', 400000, 40000) },
    { id: 2, number: 2, before: terms('水電完成', 300000, 30000), after: terms('水電完成', 100000, 10000) },
  ],
  lowest: { on: '2027-03-30', amount: 0 },
}

const short: CaseCashGap = {
  today: '2027-03-01',
  days: 40,
  quote: 'draft',
  usualOrder: true,
  opening: 0,
  items: [{ direction: 'out', on: '2027-03-30', amount: 80000, estimated: true, label: '水電' } as unknown as CaseCashGap['items'][number]],
  lowest: { on: '2027-03-30', amount: -80000, before: { number: 2, name: '水電完成', on: '2027-04-07' } },
  missing: [],
  leftOut: [],
  suggestions: [earlier, shifted],
}

const calm: CaseCashGap = { ...short, lowest: { on: '2027-03-02', amount: 20000 }, suggestions: [] }

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

function serve(answers: CaseCashGap[], amounts: number[] = [], refusal?: string) {
  const sent: unknown[] = []
  vi.stubGlobal('fetch', vi.fn((_: RequestInfo | URL, init?: RequestInit) => {
    if (init?.method === 'PUT') {
      sent.push(JSON.parse(String(init.body)))
      return Promise.resolve(refusal ? jsonResponse({ error: 'conflict', message: refusal }, 409) : jsonResponse({ milestones: amounts.map((amount, id) => ({ id, amount })) }))
    }
    return Promise.resolve(jsonResponse(answers.length > 1 ? answers.shift() : answers[0]))
  }))
  return sent
}

function Screen({ unsaved = false, note = '' }: { unsaved?: boolean; note?: string }) {
  const [basis, setBasis] = useState<object>({})
  return (
    <MemoryRouter>
      <CashGapAsk caseId={7} basis={basis} terms={note} unsaved={unsaved} onChanged={(payments: Payments) => setBasis(payments)} />
    </MemoryRouter>
  )
}

async function open(props: { unsaved?: boolean; note?: string } = {}) {
  render(<Screen {...props} />)
  expect(fetch).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button', { name: '這份分期會不會要我先墊錢？' }))
  return screen.findByRole('region', { name: '會不會要先墊錢' })
}

it('answers only when asked, with one picture and one sentence', async () => {
  serve([short])
  const card = await open()

  expect(await within(card).findByText(/3\/30 最多要先墊.*80,000，在第 2 期「水電完成」進來之前。/)).toBeInTheDocument()
  expect(within(card).getByRole('img', { name: /收付結餘.*起要先墊/ })).toBeInTheDocument()
  expect(within(card).getByText(/先照平常的工種順序/)).toBeInTheDocument()
})

it('applies a suggestion in one tap and takes it back in one tap', async () => {
  const sent = serve([short, calm, short], [200000, 300000])
  const card = await open()

  fireEvent.click(await within(card).findByRole('button', { name: '套用：第 2 期「水電完成」改成水電進場就請款' }))
  expect(await within(card).findByText(/業主的錢都比要付的先到/)).toBeInTheDocument()
  expect(within(card).queryByRole('button', { name: /^套用/ })).toBeNull()
  fireEvent.click(within(card).getByRole('button', { name: /^復原/ }))
  expect(await within(card).findByText(/最多要先墊/)).toBeInTheDocument()

  const [{ before, after }] = earlier.changes
  expect(sent).toEqual([{ changes: [{ id: 2, before, after }] }, { changes: [{ id: 2, before: after, after: before }] }])
  expect(within(card).queryByRole('button', { name: /^復原/ })).toBeNull()
})

it('says when the quote terms still tell the old percentages', async () => {
  serve([short, calm], [400000, 100000, 500000])
  const card = await open({ note: '付款方式：簽約 20%、水電完成 30%、完工 50%' })

  fireEvent.click(await within(card).findByRole('button', { name: /^套用：第 1 期/ }))
  expect(await within(card).findByText(/報價條款寫的分期是 20\/30\/50/)).toBeInTheDocument()
})

it('explains a refused change and shows the latest figures', async () => {
  serve([short, calm], [], '付款分期剛改過，請重新看過再套用')
  const card = await open()

  fireEvent.click(await within(card).findByRole('button', { name: /^套用：第 2 期/ }))
  expect(await within(card).findByText('付款分期剛改過，請重新看過再套用')).toBeInTheDocument()
  expect(await within(card).findByText(/業主的錢都比要付的先到/)).toBeInTheDocument()
})

it('does not apply on top of unsaved edits', async () => {
  serve([short])
  const card = await open({ unsaved: true })

  expect(await within(card).findByText(/先儲存才能套用/)).toBeInTheDocument()
  within(card).getAllByRole('button', { name: /^套用/ }).forEach((button) => expect(button).toBeDisabled())
})

it('warns that a signed installment plan needs the client', async () => {
  serve([{ ...short, quote: 'confirmed' }])
  const card = await open()
  expect(await within(card).findByText(/先跟業主說好/)).toBeInTheDocument()
})

it('lists what is missing instead of a figure', async () => {
  serve([{ ...short, items: [], lowest: null, atLeast: 120000, suggestions: [], missing: [{ reason: 'cost', names: ['木作'] }, { reason: 'start_on', names: [] }] }])
  const card = await open()

  expect(await within(card).findByText('還看不準')).toBeInTheDocument()
  expect(within(card).getByText(/至少要先墊/)).toHaveTextContent('至少要先墊 12 萬')
  expect(within(card).getByText(/木作還沒有成本/)).toBeInTheDocument()
  expect(within(card).getByRole('link', { name: /還沒填預計開工日/ })).toHaveAttribute('href', '/cases/7/edit#case-dates')
  expect(within(card).queryByRole('img')).toBeNull()
})

it('says so when nothing can be moved', async () => {
  serve([{ ...short, suggestions: [] }])
  const card = await open()
  await waitFor(() => expect(within(card).getByText(/調分期補不回來/)).toBeInTheDocument())
})
