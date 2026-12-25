import { screen } from '@testing-library/react'
import { expect, it } from 'vitest'
import type { CaseClientTodo } from '../../api/types.ts'
import { renderInRouter as render } from '../../test/router.tsx'
import NeverConfirmed from './NeverConfirmed.tsx'

const meeting: CaseClientTodo = { kind: 'meeting', title: '2026-12-01 廚房討論', overdue: false, targetId: 3, waitingDays: 9 }

it('keeps one line about what the client never confirmed, each leading to its page', () => {
  const { container, unmount } = render(<NeverConfirmed caseId={7} />)
  expect(container).toBeEmptyDOMElement()
  unmount()
  render(<NeverConfirmed caseId={7} todos={[meeting, { ...meeting, kind: 'drawing', title: '平面圖 第 2 版', targetId: 4, unsent: true }]} />)
  expect(screen.getByText('業主到驗收都沒確認的 2 件')).toBeInTheDocument()
  expect(screen.getByText('確認會議紀錄').closest('a')).toHaveAttribute('href', '/cases/7?tab=meetings')
  expect(screen.getByText('平面圖 第 2 版・沒傳給業主')).toBeInTheDocument()
})
