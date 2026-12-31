import { fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { expect, it } from 'vitest'
import type { Activity } from '../api/types.ts'
import FreshReplies from './FreshReplies.tsx'

const question: Activity = { kind: 'client_request', caseId: 3, caseName: '王宅', title: '想調整：主臥', by: '王太太', at: '2026-12-20T01:00:00Z', detail: '多一個插座', nextTrade: null }

function show(replies: Activity[]) {
  return render(
    <MemoryRouter>
      <FreshReplies replies={replies} />
    </MemoryRouter>,
  )
}

it('opens the only new reply straight away', () => {
  show([question])
  expect(screen.getByRole('link', { name: /剛回你的.*王宅/ })).toHaveAttribute('href', expect.stringContaining('/cases/3'))
  expect(screen.queryByRole('button')).toBeNull()
})

it('counts several and lists them in place', () => {
  show([question, { ...question, caseId: 4, caseName: '林宅' }])
  const toggle = screen.getByRole('button', { name: /剛回你的.*2 則/ })
  expect(toggle).toHaveAttribute('aria-expanded', 'false')
  fireEvent.click(toggle)
  expect(within(screen.getByRole('list', { name: '剛回你的' })).getAllByRole('listitem')).toHaveLength(2)
})

it('folds a long list', () => {
  show(Array.from({ length: 9 }, (_, index) => ({ ...question, caseId: index + 1 })))
  fireEvent.click(screen.getByRole('button', { name: /9 則/ }))
  expect(screen.getAllByRole('link')).toHaveLength(6)
  fireEvent.click(screen.getByRole('button', { name: /還有 3 則/ }))
  expect(screen.getAllByRole('link')).toHaveLength(9)
})

it('shows nothing without new replies', () => {
  expect(show([]).container).toBeEmptyDOMElement()
})

it('keeps an amount in one piece', () => {
  show([{ ...question, title: '水電 NT$ 6,000' }])
  expect(screen.getByRole('link').textContent).toContain('NT$\u00a06,000')
})
