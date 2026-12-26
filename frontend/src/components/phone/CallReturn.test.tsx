import { act, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { phoneAgreementsApi } from '../../api/phoneAgreements.ts'
import type { PhoneAgreementDraft, PlacedPhoneAgreement } from '../../api/types.ts'
import { forgetCall } from '../../lib/phoneCalls.ts'
import CallReturn from './CallReturn.tsx'

const visit = { id: 12, caseId: 7, caseName: '中正路老屋', trade: '水電', startsOn: '2026-12-14', endsOn: '2026-12-16' }
const later = { ...visit, id: 13, trade: '燈具', startsOn: '2026-12-28', endsOn: '2026-12-28' }
const draft: PhoneAgreementDraft = { visitId: 12, contactId: 3, crewName: '阿明', visits: [visit, later] }
const saved: PlacedPhoneAgreement = { id: 5, kind: 'price', text: '加一個迴路 3000', crewName: '阿明', agreedAt: '2026-12-10T06:00:00Z', toldAt: null, caseId: 7, caseName: '中正路老屋', visit }

let now = 1_765_000_000_000

beforeEach(() => {
  forgetCall()
  vi.useFakeTimers({ now, shouldAdvanceTime: true })
  vi.spyOn(phoneAgreementsApi, 'draft').mockResolvedValue(draft)
})

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

function open() {
  return render(
    <MemoryRouter>
      <a href="tel:0911222333" data-call="visit:12" onClick={(event) => event.preventDefault()}>
        撥打
      </a>
      <CallReturn />
    </MemoryRouter>,
  )
}

async function callAndComeBack(minutes = 3) {
  fireEvent.click(screen.getByRole('link', { name: '撥打' }))
  now += minutes * 60_000
  vi.setSystemTime(now)
  await act(async () => {
    document.dispatchEvent(new Event('visibilitychange'))
  })
}

it('asks once after a call, and records in one tap and one sentence', async () => {
  const record = vi.spyOn(phoneAgreementsApi, 'record').mockResolvedValue(saved)
  open()
  expect(screen.queryByRole('complementary')).toBeNull()
  await callAndComeBack()
  fireEvent.click(await screen.findByRole('button', { name: /剛和阿明講了什麼？/ }))
  fireEvent.change(await screen.findByLabelText('和阿明講好什麼？'), { target: { value: '加一個迴路 3000' } })
  expect(screen.getByRole('button', { name: '價錢' })).toHaveAttribute('aria-pressed', 'true')
  expect(screen.getByLabelText('哪一次進場')).toHaveValue('12')
  await act(async () => fireEvent.click(screen.getByRole('button', { name: '記下來' })))
  expect(record).toHaveBeenCalledWith({ visitId: 12, contactId: 0, kind: 'price', text: '加一個迴路 3000' })
  expect(screen.getByRole('link', { name: '去改工錢 ›' })).toHaveAttribute('href', '/cases/7?tab=schedule#schedule-12')
  expect(screen.getByRole('link', { name: '傳 LINE 請他回一聲' })).toHaveAttribute('href', expect.stringContaining(encodeURIComponent('加一個迴路 3000')))
  fireEvent.click(screen.getByRole('button', { name: '好了' }))
  await act(async () => {
    document.dispatchEvent(new Event('visibilitychange'))
  })
  expect(screen.queryByText(/剛和阿明講了什麼/)).toBeNull()
})

it('never nags: gone when dismissed and by itself after a while', async () => {
  open()
  await callAndComeBack()
  fireEvent.click(await screen.findByRole('button', { name: '不用記' }))
  await act(async () => {
    window.dispatchEvent(new Event('focus'))
  })
  expect(screen.queryByText(/講了什麼/)).toBeNull()
  await callAndComeBack()
  await screen.findByText('剛和阿明講了什麼？')
  await act(async () => vi.advanceTimersByTime(46_000))
  expect(screen.queryByText(/講了什麼/)).toBeNull()
  expect(sessionStorage.getItem('phoneCall')).toBeNull()
})

it('still asks when the phone closed the page during the call', async () => {
  const page = open()
  fireEvent.click(screen.getByRole('link', { name: '撥打' }))
  page.unmount()
  now += 60_000
  vi.setSystemTime(now)
  open()
  expect(await screen.findByText('剛和阿明講了什麼？')).toBeVisible()
})
