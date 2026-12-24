import { fireEvent, render, screen, within } from '@testing-library/react'
import { expect, it } from 'vitest'
import type { CaseDocument, SharedPlan } from '../../api/types.ts'
import SharedPlanButton from './SharedPlanButton.tsx'

const drawing = { id: 31, title: '水電配置圖', version: 2 } as CaseDocument
const plan: SharedPlan = {
  documentId: 31,
  image: 'original',
  marks: [{ id: 9, number: 4, kind: 'outlet', itemId: 1, x: 0.5, y: 0.5 }],
  items: [{ kind: 'outlet', id: 1, space: '客廳', title: '雙插 ×2', caution: '業主還沒確認，先不要開槽配線' }],
}

it('is not there for a drawing without pins', () => {
  render(<SharedPlanButton token="t" drawing={drawing} plans={[{ ...plan, documentId: 99 }]} />)
  expect(screen.queryByRole('button')).toBeNull()
})

it('says that a signed drawing does not include the pins', async () => {
  render(<SharedPlanButton token="t" drawing={{ ...drawing, approval: { requestedAt: '', confirmedAt: '2026-12-01T00:00:00Z', confirmedBy: '林小姐', signed: true } as CaseDocument['approval'] }} plans={[plan]} />)
  fireEvent.click(screen.getByRole('button', { name: '看標示的位置（1）：水電配置圖' }))
  expect(await screen.findByText('簽名確認的是圖面，不含圖釘。')).toBeInTheDocument()
})

it('opens the drawing with the pins as a list, and closes with Escape', async () => {
  render(<SharedPlanButton token="t" drawing={drawing} plans={[plan]} />)
  fireEvent.click(screen.getByRole('button', { name: '看標示的位置（1）：水電配置圖' }))
  const viewer = await screen.findByRole('dialog', { name: '水電配置圖標示的位置' })
  fireEvent.click(within(viewer).getByRole('button', { name: '清單（1）' }))
  expect(within(viewer).getByRole('region', { name: '4 號圖釘' })).toHaveTextContent('先不要開槽配線')
  expect(within(viewer).queryByRole('button', { name: /移動|拿掉|標位置/ })).toBeNull()
  fireEvent.keyDown(viewer, { key: 'Escape' })
  expect(screen.queryByRole('dialog')).toBeNull()
})
