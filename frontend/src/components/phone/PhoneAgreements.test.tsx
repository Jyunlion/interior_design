import { act, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, expect, it, vi } from 'vitest'
import { phoneAgreementsApi } from '../../api/phoneAgreements.ts'
import { announceAgreement } from '../../lib/phoneAgreements.ts'
import type { CrewAssignment, PhoneAgreement } from '../../api/types.ts'
import PhoneAgreements from './PhoneAgreements.tsx'

const visit = { id: 12, caseId: 7, caseName: '中正路老屋', trade: '水電', startsOn: '2026-12-14', endsOn: '2026-12-16' }
const agreed: PhoneAgreement = { id: 5, kind: 'price', text: '加一個迴路 3000', crewName: '阿明', agreedAt: '2026-12-10T06:00:00Z', toldAt: null }

afterEach(() => vi.restoreAllMocks())

function show(agreements: PhoneAgreement[], onChanged = vi.fn(), hiddenWhenEmpty = false) {
  render(
    <MemoryRouter>
      <PhoneAgreements place={{ visitId: 12, contactId: 0 }} crewName="阿明" visit={visit} agreements={agreements} hiddenWhenEmpty={hiddenWhenEmpty} onChanged={onChanged} />
    </MemoryRouter>,
  )
  return onChanged
}

it('takes no room on a visit without a word on the phone, but hears about a new one', () => {
  const onChanged = show([], vi.fn(), true)
  expect(screen.queryByText('電話講好的')).toBeNull()
  act(() => announceAgreement({ ...agreed, caseId: 7, caseName: '', visit: { ...visit, id: 99 } }, 0))
  expect(onChanged).not.toHaveBeenCalled()
  act(() => announceAgreement({ ...agreed, caseId: 7, caseName: '', visit }, 0))
  expect(onChanged).toHaveBeenCalledTimes(1)
})

it('names the crew who said it when the visit has another crew now, without offering to send it', () => {
  show([agreed, { ...agreed, id: 6, crewName: '阿德', text: '含料' }])
  expect(screen.getByText(/和阿德講的/)).toBeVisible()
  expect(screen.getAllByRole('link', { name: /傳 LINE 給師傅/ })).toHaveLength(1)
})

it('offers a one-tap confirmation while the visit is not confirmed, without writing a sentence', async () => {
  vi.spyOn(phoneAgreementsApi, 'draft').mockResolvedValue({ visitId: 12, contactId: 0, crewName: '阿明', visits: [{ ...visit, unconfirmed: true }] })
  const confirm = vi.spyOn(phoneAgreementsApi, 'confirm').mockImplementation((id, confirmed) => Promise.resolve({ id, confirmedByPhone: confirmed } as CrewAssignment))
  const onChanged = show([])
  fireEvent.click(screen.getByRole('button', { name: '記下講好的' }))
  fireEvent.click(await screen.findByRole('button', { name: '阿明電話確認了' }))
  expect(await screen.findByText(/✓ 電話確認 12\/14/)).toBeVisible()
  expect(onChanged).toHaveBeenCalledTimes(1)
  await act(async () => fireEvent.click(screen.getByRole('button', { name: '復原阿明的電話確認' })))
  expect(confirm).toHaveBeenLastCalledWith(12, false)
  expect(screen.getByRole('button', { name: '阿明電話確認了' })).toBeVisible()
})

it('asks before removing', async () => {
  const remove = vi.spyOn(phoneAgreementsApi, 'remove').mockResolvedValue(undefined)
  const onChanged = show([agreed])
  fireEvent.click(screen.getByRole('button', { name: '更多：加一個迴路 3000' }))
  fireEvent.click(await screen.findByRole('menuitem', { name: '刪除' }).catch(() => screen.getByRole('button', { name: '刪除' })))
  expect(remove).not.toHaveBeenCalled()
  expect(screen.getByRole('alertdialog')).toBeVisible()
  await act(async () => fireEvent.click(screen.getByRole('button', { name: '確定刪除' })))
  expect(remove).toHaveBeenCalledWith(5)
  expect(onChanged).toHaveBeenCalled()
})
