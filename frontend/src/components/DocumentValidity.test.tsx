import { fireEvent, render, screen } from '@testing-library/react'
import { useState } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { todayInTaipei } from '../lib/format.ts'
import { addDays } from '../lib/schedule.ts'
import DocumentValidity from './DocumentValidity.tsx'

function Expired() {
  const [document, setDocument] = useState({ validUntil: addDays(todayInTaipei(), -1), expired: true })
  return (
    <DocumentValidity
      name="報價"
      document={document}
      expiredHint="業主現在不能簽這份報價。"
      reminderMessage={`有效到 ${document.validUntil}`}
      onSave={async (validUntil) => setDocument({ validUntil, expired: false })}
      onRemind={vi.fn()}
      onError={vi.fn()}
    />
  )
}

describe('DocumentValidity', () => {
  it('offers extending an expired document first, then the reminder with the new date', async () => {
    render(<Expired />)
    const extend = screen.getByRole('button', { name: '延長 30 天' })
    const reminder = screen.getByRole('link', { name: 'LINE 提醒業主' })
    expect(extend).toHaveClass('button--primary')
    expect(reminder).toHaveClass('button--secondary')
    expect(extend.compareDocumentPosition(reminder)).toBe(Node.DOCUMENT_POSITION_FOLLOWING)
    fireEvent.click(extend)
    expect(await screen.findByRole('status')).toHaveTextContent('期限已延長，原本的連結又能簽了')
    const after = screen.getByRole('link', { name: 'LINE 提醒業主' })
    expect(after).toHaveClass('button--line')
    expect(decodeURIComponent(after.getAttribute('href') ?? '')).toContain(`有效到 ${addDays(todayInTaipei(), 30)}`)
    expect(screen.getByRole('button', { name: '延長 30 天' })).toHaveClass('button--secondary')
  })
})
