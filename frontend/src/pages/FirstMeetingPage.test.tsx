import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { FirstMeeting, FirstMeetingAnswer } from '../api/types.ts'
import { emptyLifestyle } from '../lib/intakeLifestyle.ts'
import FirstMeetingPage from './FirstMeetingPage.tsx'

const blank: FirstMeeting = { case: { name: '林宅', budget: 0, areaPing: 0, startOn: '', finishOn: '', siteRules: '' }, answers: [], ownQuestions: [], needs: [], rooms: [], intake: null, photos: [], done: false }

type Call = { method: string; path: string; body: Record<string, unknown> }

function show(meeting: Partial<FirstMeeting> = {}, { offline = false, applied = {} as Partial<FirstMeeting>, view = '' } = {}) {
  const calls: Call[] = []
  const network = { offline }
  const stored = { ...blank, ...meeting }
  vi.stubGlobal(
    'fetch',
    vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const path = String(input)
      const method = init?.method ?? 'GET'
      const body = init?.body ? JSON.parse(String(init.body)) : {}
      if (method !== 'GET') {
        calls.push({ method, path, body })
        if (network.offline) {
          return Promise.reject(new TypeError('offline'))
        }
      }
      const reply = path.endsWith('/apply') ? { ...stored, ...applied } : path.includes('/first-meeting-questions') ? { id: 5, text: body.text ?? '有沒有神明桌？', retired: body.retired ?? false } : method === 'PUT' ? body : stored
      return Promise.resolve(new Response(JSON.stringify(reply), { status: 200, headers: { 'Content-Type': 'application/json' } }))
    }),
  )
  const page = render(
    <MemoryRouter initialEntries={[`/cases/1/first-meeting${view && `?view=${view}`}`]}>
      <Routes>
        <Route path="/cases/:caseId/first-meeting" element={<FirstMeetingPage />} />
      </Routes>
    </MemoryRouter>,
  )
  return { calls, network, page }
}

const answerTo = (key: string, change: Partial<FirstMeetingAnswer>): FirstMeetingAnswer => ({ key, picked: [], value: '', note: '', skipped: false, ...change })

beforeEach(() => localStorage.clear())
afterEach(() => {
  vi.unstubAllGlobals()
  Reflect.deleteProperty(Element.prototype, 'scrollIntoView')
})

it('saves a tapped answer without folding the question away', async () => {
  const { calls } = show()
  const pets = await screen.findByRole('listitem', { name: '有養寵物嗎？' })
  fireEvent.click(within(pets).getByRole('button', { name: '貓' }))
  await waitFor(() => expect(calls.map(({ body }) => body)).toEqual([answerTo('pets', { picked: ['cat'] })]))
  expect(within(pets).getByRole('button', { name: '貓' })).toHaveAttribute('aria-pressed', 'true')
  expect(localStorage.getItem('firstMeeting:1')).toBeNull()
})

it('folds what is known and opens it with the known answer picked', async () => {
  show({ intake: { budget: 0, budgetText: '', houseType: '', finishBy: '', spaces: '', lifestyle: { ...emptyLifestyle, pets: ['cat'] } }, answers: [answerTo('decider', { skipped: true })] })
  fireEvent.click(await screen.findByRole('button', { name: /有養寵物嗎？（需求調查）貓/ }))
  expect(within(screen.getByRole('listitem', { name: '有養寵物嗎？' })).getByRole('button', { name: '貓' })).toHaveAttribute('aria-pressed', 'true')
  expect(screen.getByRole('button', { name: /最後誰決定？不用問/ })).toBeInTheDocument()
})

it('keeps an answer on the phone while offline and sends it when the page opens again', async () => {
  const { page } = show({}, { offline: true })
  fireEvent.change(await screen.findByRole('textbox', { name: '室內大概幾坪？' }), { target: { value: '28' } })
  expect(await screen.findByText(/還沒傳上去，先存在這台裝置/)).toBeInTheDocument()
  page.unmount()
  const { calls } = show()
  expect(await screen.findByRole('button', { name: /室內大概幾坪？28 坪/ })).toBeInTheDocument()
  await waitFor(() => expect(calls.map(({ body }) => body)).toEqual([answerTo('area', { value: '28' })]))
  expect(localStorage.getItem('firstMeeting:1')).toBeNull()
})

it('does not put an old answer from this phone over a newer one', async () => {
  localStorage.setItem('firstMeeting:1', JSON.stringify({ area: { basis: JSON.stringify([[], '', '', false]), answer: answerTo('area', { value: '28' }) } }))
  const { calls } = show({ answers: [answerTo('area', { value: '32' })] })
  expect(await screen.findByRole('button', { name: /室內大概幾坪？32 坪/ })).toBeInTheDocument()
  expect(calls).toEqual([])
})

it('reviews the needs and case fields before it saves them', async () => {
  const answers = [answerTo('budget', { value: '150-200 萬' }), answerTo('pets', { picked: ['cat', 'dog'] }), answerTo('keep', { picked: ['piano'] }), answerTo('moveIn', { value: '2027-06-30' })]
  const { calls } = show({ answers }, { view: 'review', applied: { answers, case: { ...blank.case, budget: 2_000_000 }, needs: [{ id: 1, space: '全室', text: '家裡有養貓', priority: 'fact', sourceKey: 'meeting:pets:cat' } as FirstMeeting['needs'][number]] } })
  fireEvent.click(await screen.findByRole('checkbox', { name: '家裡有養狗' }))
  fireEvent.click(screen.getByRole('button', { name: '保留或沿用鋼琴：一定要，改成想要' }))
  fireEvent.click(screen.getByRole('checkbox', { name: '預計完工' }))
  fireEvent.click(screen.getByRole('button', { name: '加入 2 項需求' }))
  expect(await screen.findByText('✓ 加了 1 項需求，填好預算')).toBeInTheDocument()
  expect(calls.map(({ body }) => body)).toEqual([
    {
      budget: 2_000_000, areaPing: 0, startOn: '', finishOn: '',
      needs: [
        { space: '全室', text: '家裡有養貓', priority: 'fact', sourceKey: 'meeting:pets:cat' },
        { space: '客廳', text: '保留或沿用鋼琴', priority: 'want', sourceKey: 'meeting:keep:piano' },
      ],
    },
  ])
  expect(screen.getByRole('checkbox', { name: '家裡有養狗' })).not.toBeChecked()
})

it('does not save a finish before the start', async () => {
  const { calls } = show({ case: { ...blank.case, startOn: '2027-07-01' }, answers: [answerTo('moveIn', { value: '2027-06-30' })] }, { view: 'review' })
  fireEvent.click(await screen.findByRole('button', { name: '填進案件資料' }))
  expect(await screen.findByText(/預計完工不能早於預計開工/)).toBeInTheDocument()
  expect(calls).toEqual([])
})

it('adds a question of her own and stops asking it later', async () => {
  const { calls } = show()
  fireEvent.change(await screen.findByRole('textbox', { name: '自己加一題，以後都會問' }), { target: { value: '有沒有神明桌？' } })
  fireEvent.click(screen.getByRole('button', { name: '加入' }))
  fireEvent.click(await screen.findByRole('button', { name: '以後不問：有沒有神明桌？' }))
  expect(await screen.findByRole('button', { name: '恢復：有沒有神明桌？' })).toBeInTheDocument()
  expect(calls.map(({ method, body }) => [method, body])).toEqual([['POST', { text: '有沒有神明桌？' }], ['PUT', { retired: true }]])
})

it('says which answers stay on this page instead of becoming needs', async () => {
  show({ answers: [answerTo('moveIn', { picked: ['newYear'] }), answerTo('decider', { picked: ['parents'], note: '預算要問爸爸' })] }, { view: 'review' })
  expect(await screen.findByRole('checkbox', { name: '想在過年前搬進去' })).toBeChecked()
  expect(screen.getByRole('button', { name: '加入 1 項需求' })).toBeEnabled()
  const kept = within(screen.getByRole('region', { name: '只留在這裡，不會變成需求' }))
  expect(kept.getAllByRole('listitem').map((item) => item.textContent)).toEqual(['最後誰決定？ 爸媽、預算要問爸爸'])
})

it('changes how much a dislike matters without calling it a wish', async () => {
  const { calls } = show({ answers: [answerTo('stylesDisliked', { picked: ['industrial'] })] }, { view: 'review' })
  fireEvent.click(await screen.findByRole('button', { name: '不要的風格：工業風：一定要做到，改成盡量做到' }))
  expect(screen.getByRole('button', { name: '不要的風格：工業風：盡量做到，改成一定要做到' })).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: '加入 1 項需求' }))
  await waitFor(() => expect(calls.at(-1)?.body).toMatchObject({ needs: [{ text: '不要的風格：工業風', priority: 'want' }] }))
})

it('shows which question she is at, and asks before it offers to sort nothing', async () => {
  const scrolled: string[] = []
  Element.prototype.scrollIntoView = function (this: Element) {
    scrolled.push(this.id)
  }
  show({ answers: [answerTo('household', { skipped: true })] })
  const review = await screen.findByRole('button', { name: '整理成需求' })
  const total = document.querySelectorAll('.question-tape__part').length
  expect(screen.getByRole('img', { name: `${total} 題問了 1 題` })).toBeInTheDocument()
  expect(review).toHaveClass('button--secondary')
  fireEvent.click(screen.getByRole('button', { name: '問到：有養寵物嗎？' }))
  expect(scrolled).toEqual(['ask-pets'])

  fireEvent.click(within(screen.getByRole('listitem', { name: '有養寵物嗎？' })).getByRole('button', { name: '貓' }))
  expect(screen.getByRole('img', { name: `${total} 題問了 2 題` })).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: '問到：有養寵物嗎？' })).not.toBeInTheDocument()
  expect(review).toHaveClass('button--primary')
})
