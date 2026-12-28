import { fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router'
import { afterEach, expect, it, vi } from 'vitest'
import type { CaseEvent, CaseHistory } from '../api/caseHistory.ts'
import { heldServer } from '../test/heldServer.ts'
import CaseHistoryPage from './CaseHistoryPage.tsx'

const signed: CaseEvent = {
  key: 'quote-1', kind: 'confirmed', at: '2026-12-02T02:30:00Z', who: '王太太', what: '簽名同意第 1 版報價', subject: '第 1 版報價', amount: 500000, later: '後來業主又確認了第 2 版報價',
  lines: [{ text: '木作 系統櫃，1 式', amount: 500000 }], document: { kind: 'change_order', id: 7 }, signature: { kind: 'quote', id: 7 },
}
const sent: CaseEvent = { key: 'sent-1', kind: 'sent', at: '2026-12-01T02:00:00Z', who: '設計師', what: '送出第 1 版報價', subject: '第 1 版報價' }
const crew: CaseEvent = { key: 'crew-1', kind: 'date_confirmed', at: '2026-12-01T01:00:00Z', who: '水電師傅', crewName: '阿明', what: '確認進場日期 2026/12/14', subject: '進場日期', privateNote: '工錢另外談' }

function open(events: CaseEvent[], status = 200) {
  const body: CaseHistory = { caseName: '王宅', clientName: '王太太', address: '', studio: { name: '木與光' } as CaseHistory['studio'], events }
  const server = heldServer({ 'GET /cases/5/history': { status, body: status === 200 ? body : { error: status === 404 ? 'not_found' : 'internal', message: '系統忙線中' } } })
  render(
    <MemoryRouter initialEntries={['/cases/5/history']}>
      <Routes>
        <Route path="/cases/:caseId/history" element={<CaseHistoryPage />} />
      </Routes>
    </MemoryRouter>,
  )
  return server
}

const paper = () => screen.getByRole('article', { name: '列印的確認紀錄' })

afterEach(() => vi.unstubAllGlobals())

it('opens on what the client agreed to and shows the signature with the exact content', async () => {
  open([signed, sent, crew])
  fireEvent.click(await screen.findByRole('button', { name: /王太太.*簽名同意第 1 版報價/ }))
  const sheet = within(screen.getByRole('dialog', { name: '簽名同意第 1 版報價' }))
  expect(sheet.getByRole('img')).toBeInTheDocument()
  expect(sheet.getByRole('list', { name: '當時的內容' })).toHaveTextContent('木作 系統櫃，1 式NT$ 500,000')
  expect(sheet.getByText('後來業主又確認了第 2 版報價')).toBeInTheDocument()
  expect(sheet.getByRole('link', { name: '看這份文件' })).toHaveAttribute('href', '/change-orders/7')
})

it('prints only what is shown, without the crew name or their private words', async () => {
  open([signed, sent, crew])
  fireEvent.click(await screen.findByRole('button', { name: /^全部/ }))
  expect(screen.getByText('工錢另外談')).toBeInTheDocument()
  expect(within(paper()).getAllByRole('row')).toHaveLength(4)
  expect(paper()).toHaveTextContent('水電師傅')
  expect(paper()).not.toHaveTextContent(/阿明|工錢另外談/)
  fireEvent.change(screen.getByRole('searchbox'), { target: { value: '系統櫃' } })
  expect(within(paper()).getAllByRole('row')).toHaveLength(2)
  expect(paper()).toHaveTextContent('只列找「系統櫃」的結果')
})

it('offers every record when the chosen kind has no match', async () => {
  open([signed, sent, crew])
  fireEvent.change(await screen.findByRole('searchbox'), { target: { value: '阿明' } })
  expect(screen.getByText('「業主確認」裡沒有「阿明」。')).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: '看全部 1 筆' }))
  expect(screen.getByRole('searchbox')).toHaveValue('阿明')
  expect(screen.getByRole('region', { name: '2026/12/1' })).toHaveTextContent('確認進場日期')
})

it('says so when nothing has happened', async () => {
  open([])
  expect(await screen.findByText(/還沒有紀錄/)).toBeInTheDocument()
  expect(screen.getByRole('button', { name: '列印 0 筆' })).toBeDisabled()
})

it('offers a retry when loading fails', async () => {
  open([], 500)
  expect(await screen.findByRole('button', { name: '再試一次' })).toBeInTheDocument()
})
