import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { YearGoal } from '../api/types.ts'
import YearGoalPage from './YearGoalPage.tsx'

const year: YearGoal = {
  year: '2026',
  today: '2026-06-15',
  goal: 0,
  issuesInvoices: true,
  earned: 396_000,
  byYearEnd: 596_000,
  studioCostsPaid: 180_000,
  studioCostsAhead: 210_000,
  newCaseWeeks: 12,
  newCaseFinishOn: '2026-09-06',
  designFees: { received: 80_000, asked: 30_000, unasked: 50_000 },
  done: [{ caseId: 1, caseName: '林宅', completed: true, on: '2026-03-02', profit: 496_000, atMost: false }],
  inHand: [{ caseId: 2, caseName: '陳宅', completed: false, on: '2026-10-20', profit: 380_000, atMost: true }],
  nextYear: [{ caseId: 3, caseName: '周宅', completed: false, on: '2027-01-15', profit: 250_000, atMost: false }],
  unsure: [{ caseId: 4, caseName: '王宅', completed: false, on: '2026-08-01', profit: 900_000, atMost: true, unsure: 'no_costs' }],
  usual: { profit: 300_000, cases: 4, finished: true },
}

function show(answers: (init?: RequestInit) => Response) {
  const fetchMock = vi.fn((_url: string, init?: RequestInit) => Promise.resolve(answers(init)))
  vi.stubGlobal('fetch', fetchMock)
  render(
    <MemoryRouter initialEntries={['/money/goal']}>
      <YearGoalPage />
    </MemoryRouter>,
  )
  return fetchMock
}

const saving = (init?: RequestInit) => Response.json(init?.method === 'PUT' ? { ...year, goal: (JSON.parse(String(init.body)) as { amount: number }).amount } : year)

describe('YearGoalPage', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('answers without a goal, keeps finished and expected apart, and names what is not sure', async () => {
    show(saving)
    expect(await screen.findByRole('heading', { name: /今年已經留下 40\s萬，手上的案子做完大概到 60\s萬。/ })).toBeInTheDocument()
    expect(screen.getByRole('img')).toHaveAccessibleName(/今年已經留下 40\s萬/)

    const earned = within(screen.getByRole('region', { name: '已經留下的' }))
    expect(earned.getByRole('link', { name: /林宅.*3\/2 驗收.*NT\$ 496,000/ })).toHaveAttribute('href', '/cases/1/lookback')
    expect(earned.getByText('今年收到的設計費').closest('li')).toHaveTextContent('NT$ 80,000')
    expect(earned.getByText('工作室開銷，到今天').closest('li')).toHaveTextContent('-NT$ 180,000')
    expect(earned.getByText('合計').closest('li')).toHaveTextContent('NT$ 396,000')

    const open = within(screen.getByRole('region', { name: '手上的，今年會做完的' }))
    expect(open.getByRole('link', { name: /陳宅.*成本還看不準.*最多 38\s萬/ })).toHaveAttribute('href', '/cases/2?tab=expenses#profit')
    const unsure = screen.getByText('還看不準，沒算進去').closest('details')
    expect(unsure).not.toHaveAttribute('open')
    expect(unsure).toHaveTextContent('還看不準，沒算進去1 案')
    expect(unsure).toHaveTextContent('王宅簽了，但還沒有成本')
    expect(screen.queryByText(/90\s萬/)).not.toBeInTheDocument()
    expect(screen.getByRole('region', { name: '明年才做完，算明年的' })).toHaveTextContent(/周宅.*約 25\s萬/)
    expect(screen.getByRole('link', { name: '再接一案看看' })).toHaveAttribute('href', '/money/cash-flow?try=new')
  })

  it('says about for a finished case whose costs are not all recorded, in its row and in the total', async () => {
    show(() => Response.json({ ...year, done: [...year.done, { caseId: 8, caseName: '高宅', completed: true, on: '2026-04-01', profit: 200_000, atMost: false, costsIncomplete: true }], earned: 596_000 }))
    const earned = within(await screen.findByRole('region', { name: '已經留下的' }))
    expect(earned.getByRole('link', { name: /林宅.*NT\$ 496,000/ })).toBeInTheDocument()
    expect(earned.getByRole('link', { name: /高宅.*4\/1 驗收・支出還沒記齊.*約 20\s萬/ })).toHaveAttribute('href', '/cases/8/lookback')
    expect(earned.getByText('合計').closest('li')).toHaveTextContent(/約 60\s萬/)
    expect(screen.getByRole('heading', { name: /今年到現在大約留下 60\s萬/ })).toBeInTheDocument()
    expect(screen.getByText('已經留下').parentElement).toHaveTextContent(/約 60\s萬/)
  })

  it('names the cases one usual case is worked out from, the middle ones marked', async () => {
    const from = (caseId: number, caseName: string, earned: number, more = {}) => ({ caseId, caseName, acceptedOn: '2025-11-02', completed: true, earned, designFees: 0, atMost: false, ...more })
    show(() => Response.json({ ...year, usual: { profit: 300_000, cases: 4, finished: false }, usualFrom: [from(5, '高宅', 500_000), from(1, '林宅', 320_000, { acceptedOn: '2026-03-02', designFees: 80_000 }), from(6, '何宅', 280_000, { acceptedOn: '', completed: false }), from(7, '江宅', 90_000, { costsIncomplete: true })] }))
    const fold = (await screen.findByText(/平常一案賺 30\s萬/)).closest('details') as HTMLElement
    expect(fold).not.toHaveAttribute('open')
    expect(fold).toHaveTextContent('4 案')
    const rows = within(fold).getAllByRole('listitem', { hidden: true }).map((row) => row.textContent?.replaceAll('\u00a0', ' '))
    expect(rows).toEqual(['高宅2025/11/2 驗收約 50 萬›', '林宅3/2 驗收・含設計費 8 萬取中間約 32 萬›', '何宅手上的，還沒驗收取中間約 28 萬›', '江宅2025/11/2 驗收・支出還沒記齊約 9 萬›'])
    expect(within(fold).getByRole('link', { name: /林宅/, hidden: true })).toHaveAttribute('href', '/cases/1/lookback')
  })

  it('sets one number, changes it and clears it again', async () => {
    const fetchMock = show(saving)
    const field = await screen.findByLabelText('今年想留下多少')
    fireEvent.click(screen.getByRole('button', { name: '儲存' }))
    expect(screen.getByText(/請填整數金額/)).toBeInTheDocument()
    fireEvent.change(field, { target: { value: '120萬' } })
    fireEvent.click(screen.getByRole('button', { name: '儲存' }))
    expect(await screen.findByRole('heading', { name: /離目標還差 60\s萬，大約再 2 案。/ })).toBeInTheDocument()
    expect(screen.getByText('還差，一格一案')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: '改目標' }))
    expect(screen.getByLabelText('今年想留下多少')).toHaveValue('1200000')
    fireEvent.click(screen.getByRole('button', { name: '不設目標' }))
    expect(await screen.findByRole('heading', { name: /大概到 60\s萬。/ })).toBeInTheDocument()
    expect(fetchMock.mock.calls.filter(([, init]) => init?.method === 'PUT').map(([, init]) => init?.body)).toEqual(['{"amount":1200000}', '{"amount":0}'])
  })

  it('starts with an empty tape when nothing is known, and draws the goal as soon as one is picked', async () => {
    const blank: YearGoal = { ...year, earned: 0, byYearEnd: 0, studioCostsPaid: 0, studioCostsAhead: 0, designFees: { received: 0, asked: 0, unasked: 0 }, done: [], inHand: [] }
    const fetchMock = vi.fn((_url: string, init?: RequestInit) => Promise.resolve(Response.json(init?.method === 'PUT' ? { ...blank, goal: 1_000_000 } : blank)))
    vi.stubGlobal('fetch', fetchMock)
    render(
      <MemoryRouter initialEntries={['/money/goal']}>
        <YearGoalPage />
      </MemoryRouter>,
    )
    expect(await screen.findByRole('img', { name: '還沒設目標' })).toBeInTheDocument()
    const choice = screen.getByRole('button', { name: '100 萬' })
    fireEvent.click(choice)
    expect(choice).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByLabelText('今年想留下多少')).toHaveValue('100萬')
    expect(screen.getByRole('img', { name: /目標 100\s萬/ })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '儲存' }))
    expect(await screen.findByRole('button', { name: '改目標' })).toBeInTheDocument()
    expect(fetchMock.mock.calls.at(-1)?.[1]?.body).toBe('{"amount":1000000}')
  })

  it('says when the numbers cannot be read, and keeps what was typed when saving fails', async () => {
    show(() => Response.json({ error: '伺服器忙碌' }, { status: 500 }))
    expect(await screen.findByText(/今年的數字沒載入/)).toBeInTheDocument()
    cleanup()
    show((init) => (init?.method === 'PUT' ? Response.json({ error: '伺服器忙碌' }, { status: 500 }) : Response.json(year)))
    fireEvent.change(await screen.findByLabelText('今年想留下多少'), { target: { value: '900000' } })
    fireEvent.click(screen.getByRole('button', { name: '儲存' }))
    expect(await screen.findByRole('alert')).toBeInTheDocument()
    expect(screen.getByLabelText('今年想留下多少')).toHaveValue('900000')
  })
})
