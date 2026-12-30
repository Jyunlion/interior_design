import { fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { MemoryRouter } from 'react-router'
import type { CrewAssignment, CrewAssignmentInput } from '../../api/types.ts'
import AssignmentForm, { type AssignmentFormProps } from './AssignmentForm.tsx'

const ready = { phase: 'ready' as const, reload: () => undefined }
const demolition = { id: 3, caseId: 7, caseName: '陳宅', trade: '拆除', crewName: '阿忠', startsOn: '2027-01-04', endsOn: '2027-01-06', doneAt: null, sundayWork: false } as CrewAssignment
const contact = { id: 5, name: '阿明', trades: ['水電'], phone: '0912-345-678', lineId: '', note: '', aliases: [], lastWorkedOn: '2026-11-01', caseCount: 2 }
const booked = { id: 9, caseId: 2, caseName: '林辦公室', trade: '水電', startsOn: '2027-01-11', endsOn: '2027-01-12', confirmed: true }

function show(props: Partial<AssignmentFormProps> = {}, trades = ['拆除', '水電', '油漆'], schedule: CrewAssignment[] = []) {
  const saved: CrewAssignmentInput[] = []
  vi.stubGlobal(
    'fetch',
    vi.fn((input: RequestInfo | URL) => {
      const body = String(input).endsWith('/crew-book') ? [{ contactId: 5, visits: [booked], unpaid: 0, lastCase: '' }] : String(input).includes('crew-last-pay') ? {} : /\/api\/schedule\?/.test(String(input)) ? schedule : []
      return Promise.resolve(new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } }))
    }),
  )
  render(
    <AssignmentForm
      caseId={7}
      inQuote={trades}
      calendar={{ offWeekdays: [0], offDates: [] }}
      crews={[{ name: '阿明', trade: '水電', phone: '0912-345-678', lastSeen: '2026-11-01' }]}
      contacts={[contact]}
      photoLists={[]}
      workStandards={[]}
      listedElsewhere={[]}
      siteVisits={[demolition]}
      needs={[ready]}
      submitLabel="加入排程"
      onSubmit={(input) => {
        saved.push(input)
        return Promise.resolve(true)
      }}
      {...props}
    />,
    { wrapper: MemoryRouter },
  )
  return saved
}

const day = (name: RegExp) => within(screen.getByRole('grid')).getByRole('button', { name })

describe('AssignmentForm', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-30T02:00:00Z') })
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it('schedules a known trade and crew for a range of days in five taps', async () => {
    const saved = show()
    expect(screen.queryByRole('grid')).toBeNull()
    const trades = screen.getByRole('group', { name: '哪個工種' })
    expect(within(trades).getAllByRole('button').slice(0, 3).map((button) => button.textContent)).toEqual(['水電', '油漆', '拆除'])
    fireEvent.click(within(trades).getByRole('button', { name: '水電' }))
    expect(screen.getByRole('group', { name: '哪位師傅' })).toHaveFocus()
    fireEvent.click(await screen.findByRole('button', { name: '阿明1/11（一）進 林辦公室' }))
    expect(screen.getByRole('group', { name: '師傅：阿明' })).toHaveFocus()
    fireEvent.click(day(/^1\/7（四）/))
    expect(screen.getByRole('heading', { name: '做到哪天？' })).toBeInTheDocument()
    fireEvent.click(day(/^1\/9（六）/))
    fireEvent.click(screen.getByRole('button', { name: '加入排程' }))
    await vi.waitFor(() => expect(saved).toHaveLength(1))
    expect(saved[0]).toMatchObject({ trade: '水電', crewName: '阿明', crewPhone: '0912-345-678', startsOn: '2027-01-07', endsOn: '2027-01-09', agreedPay: null, dayRate: null })
    expect(await screen.findByRole('group', { name: '哪個工種' })).toBeInTheDocument()
  })

  it('shows on the calendar who else is on site, where the crew is booked and the days off', async () => {
    show({ startWith: { trade: '水電', crewName: '阿明', crewPhone: '' } })
    expect(day(/^1\/4（一）/)).toHaveAccessibleName('1/4（一），拆除在場')
    expect(day(/^1\/10（日）/)).toHaveAccessibleName(/不能施工/)
    await vi.waitFor(() => expect(day(/^1\/11（一）/)).toHaveAccessibleName('1/11（一），阿明在林辦公室'))
    expect(within(screen.getByRole('list', { name: '日曆上的標記' })).getAllByRole('listitem').map((item) => item.textContent)).toEqual(['拆除', '阿明在別案', '不能施工'])
    fireEvent.click(screen.getByRole('checkbox', { name: '週日也上工' }))
    expect(day(/^1\/10（日）/)).toHaveAccessibleName('1/10（日）')
  })

  it('marks the days a crew outside the contacts is booked elsewhere', async () => {
    const visit = { ...demolition, id: 20, caseId: 2, caseName: '王宅', trade: '木作', crewName: '小張 ', startsOn: '2027-01-11', endsOn: '2027-01-13', offDays: [{ date: '2027-01-12', reason: '週日' }] }
    show({ startWith: { trade: '木作', crewName: '小張', startsOn: '2027-01-04', endsOn: '' } }, undefined, [visit, { ...visit, id: 21, crewName: '小陳', startsOn: '2027-01-14', endsOn: '2027-01-14' }, { ...visit, id: 22, caseId: 7, startsOn: '2027-01-15', endsOn: '2027-01-15' }, { ...visit, id: 23, startsOn: '2027-01-18', endsOn: '2027-01-18', doneAt: '2027-01-02T02:00:00Z' }])
    await vi.waitFor(() => expect(day(/^1\/11（一）/)).toHaveAccessibleName('1/11（一），小張在王宅'))
    expect(day(/^1\/13（三）/)).toHaveAccessibleName('1/13（三），小張在王宅')
    for (const free of ['1/12（二）', '1/14（四）', '1/15（五）', '1/18（一）']) {
      expect(day(new RegExp(`^${free}`))).toHaveAccessibleName(free)
    }
    expect(screen.getByText('小張在別案')).toBeInTheDocument()
  })

  it('takes an earlier second tap as a new first day, and asks only for the last day when the first is given', () => {
    show({ startWith: { trade: '水電', startsOn: '2027-01-07', endsOn: '' } })
    expect(screen.getByRole('heading', { name: '做到哪天？' })).toBeInTheDocument()
    fireEvent.click(day(/^1\/5（二）/))
    expect(screen.getByLabelText('進場日')).toHaveValue('2027-01-05')
    expect(screen.getByLabelText('完成日（選填）')).toHaveValue('')
    fireEvent.click(day(/^1\/8（五）/))
    expect(screen.getByLabelText('完成日（選填）')).toHaveValue('2027-01-08')
    fireEvent.click(day(/^1\/13（三）/))
    expect(screen.getByLabelText('進場日')).toHaveValue('2027-01-13')
    expect(screen.getByLabelText('完成日（選填）')).toHaveValue('')
  })

  it('keeps the length of a saved visit when its first day moves', () => {
    show({ editingId: 4, initial: { trade: '水電', crewName: '阿明', crewPhone: '', startsOn: '2027-01-04', endsOn: '2027-01-06', note: '', agreedPay: null, dayRate: null, sundayWork: false } })
    fireEvent.click(day(/^1\/7（四）/))
    expect(screen.getByLabelText('完成日（選填）')).toHaveValue('2027-01-09')
    fireEvent.click(day(/^1\/8（五）/))
    expect(screen.getByLabelText('進場日')).toHaveValue('2027-01-07')
    expect(screen.getByLabelText('完成日（選填）')).toHaveValue('2027-01-08')
  })

  it('moves over the days with the keyboard, also past the weeks in view', () => {
    show({ startWith: { trade: '水電', startsOn: '2027-01-07', endsOn: '' } })
    const start = day(/^1\/7（四）/)
    expect(start).toHaveAttribute('tabindex', '0')
    start.focus()
    fireEvent.keyDown(start, { key: 'ArrowDown' })
    expect(day(/^1\/14（四）/)).toHaveFocus()
    fireEvent.keyDown(document.activeElement!, { key: 'PageDown' })
    expect(day(/^2\/11（四）/)).toHaveFocus()
    fireEvent.click(screen.getByRole('button', { name: '往前四週' }))
    expect(within(screen.getByRole('grid')).getAllByRole('button').filter((button) => button.tabIndex === 0)).toHaveLength(1)
  })

  it('still takes a trade and a crew that are not in the contacts, with a phone', async () => {
    const saved = show()
    fireEvent.click(screen.getByRole('button', { name: '＋ 其他工種' }))
    fireEvent.change(screen.getByLabelText('工種'), { target: { value: '水電' } })
    fireEvent.click(await screen.findByRole('button', { name: '＋ 其他師傅' }))
    fireEvent.change(screen.getByLabelText('師傅'), { target: { value: '阿新' } })
    fireEvent.change(screen.getByLabelText('師傅電話（選填）'), { target: { value: '0987-654-321' } })
    fireEvent.click(day(/^1\/7（四）/))
    fireEvent.click(screen.getByRole('button', { name: '加入排程' }))
    await vi.waitFor(() => expect(saved[0]).toMatchObject({ trade: '水電', crewName: '阿新', crewPhone: '0987-654-321', startsOn: '2027-01-07', endsOn: '' }))
  })

  it('folds pay and notes away, says what is set and opens for a pay that cannot be saved', () => {
    show({ startWith: { trade: '水電', crewName: '阿明', crewPhone: '' } })
    const fold = screen.getByText('工錢與備註').closest('details')!
    expect(fold).not.toHaveAttribute('open')
    expect(fold).toHaveTextContent('還沒填')
    fireEvent.change(screen.getByLabelText('備註（會一起傳給師傅）'), { target: { value: '停後巷' } })
    fireEvent.change(screen.getByLabelText('議定工錢（選填，NT$）'), { target: { value: '六萬五' } })
    expect(fold).toHaveAttribute('open')
    fireEvent.change(screen.getByLabelText('議定工錢（選填，NT$）'), { target: { value: '65000' } })
    expect(fold.querySelector('summary')).toHaveTextContent(/包工 NT\$\s65,000・停後巷/)
  })
})
