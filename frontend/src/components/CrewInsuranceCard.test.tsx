import { fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { CrewContact } from '../api/types.ts'
import CrewInsuranceCard from './CrewInsuranceCard.tsx'

const contact: CrewContact = {
  id: 3,
  name: '阿明',
  trades: ['水電'],
  phone: '',
  lineId: '',
  note: '',
  aliases: [],
  lastWorkedOn: '',
  caseCount: 0,
  insurance: { expiresOn: '2020-01-31', note: '富邦產險', updatedAt: '2019-12-01T02:00:00Z', updatedBy: 'crew' },
}

describe('CrewInsuranceCard', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('shows who filled the expiry and lets the designer update it', async () => {
    const sent: unknown[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        sent.push({ url: String(input), method: init?.method, body: JSON.parse(String(init?.body)) })
        return Promise.resolve(new Response(JSON.stringify(contact), { status: 200, headers: { 'Content-Type': 'application/json' } }))
      }),
    )
    const onSaved = vi.fn()
    render(<CrewInsuranceCard contact={contact} onSaved={onSaved} />)
    expect(screen.getByText('已過期')).toBeInTheDocument()
    expect(screen.getByText('富邦產險')).toBeInTheDocument()
    expect(screen.getByText(/^師傅自己填的・/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '編輯' }))
    fireEvent.change(screen.getByLabelText('意外險到期日'), { target: { value: '2099-01-31' } })
    fireEvent.click(screen.getByRole('button', { name: '儲存' }))
    await vi.waitFor(() => expect(onSaved).toHaveBeenCalled())
    expect(sent).toEqual([{ url: '/api/crew-contacts/3/insurance', method: 'PUT', body: { expiresOn: '2099-01-31', note: '富邦產險' } }])
  })

  it('invites filling in when nothing is recorded', () => {
    render(<CrewInsuranceCard contact={{ ...contact, insurance: undefined }} onSaved={() => {}} />)
    expect(screen.getByText(/還沒記意外險到期日/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '填寫' })).toBeInTheDocument()
  })
})
