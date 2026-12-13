import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import MeasurementsPage from './MeasurementsPage.tsx'

function jsonResponse(body: unknown) {
  return new Response(JSON.stringify(body), { headers: { 'Content-Type': 'application/json' } })
}

function renderPage() {
  return render(
    <MemoryRouter initialEntries={['/cases/7/measurements']}>
      <Routes>
        <Route path="/cases/:caseId/measurements" element={<MeasurementsPage />} />
      </Routes>
    </MemoryRouter>,
  )
}

describe('MeasurementsPage', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('adds rooms from quick picks, shows ping and perimeter, and saves integer centimetres', async () => {
    const saved = [{ name: '客廳', lengthCm: 520, widthCm: 410, heightCm: 280, note: '' }]
    const fetchMock = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      if (url.endsWith('/measurements')) {
        return Promise.resolve(jsonResponse(init?.method === 'PUT' ? saved : []))
      }
      return Promise.resolve(jsonResponse({ id: 7, name: '王宅', areaPing: 30 }))
    })
    vi.stubGlobal('fetch', fetchMock)
    renderPage()

    expect(await screen.findByText(/現場量好各空間/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '儲存丈量' })).toBeDisabled()
    fireEvent.click(within(screen.getByRole('group', { name: '新增空間' })).getByRole('button', { name: '客廳' }))

    const length = screen.getByLabelText('長 cm')
    expect(length).toHaveFocus()
    expect(length).toHaveAttribute('inputmode', 'numeric')
    expect(screen.getByLabelText('空間')).toHaveValue('客廳')
    fireEvent.change(length, { target: { value: '520' } })
    fireEvent.change(screen.getByLabelText('寬 cm'), { target: { value: '410' } })
    expect(screen.getByText('6.4 坪・21.3 m²・周長 61.4 尺')).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('天花高 cm'), { target: { value: '280' } })
    expect(screen.getByText('6.4 坪・21.3 m²・周長 61.4 尺・牆面 52.1 m²')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: '儲存丈量' }))
    expect(await screen.findByText('已儲存 1 個空間')).toBeInTheDocument()
    const put = fetchMock.mock.calls.find(([, init]) => init?.method === 'PUT')
    expect(String(put?.[0])).toContain('/api/cases/7/measurements')
    expect(JSON.parse(String(put?.[1]?.body))).toEqual({ items: saved })
  })

  it('stops on a missing width and marks the field', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL) =>
        Promise.resolve(jsonResponse(String(input).endsWith('/measurements') ? [{ name: '主臥', lengthCm: 420, widthCm: 360, heightCm: 0, note: '' }] : { id: 7, name: '王宅', areaPing: 0 })),
      ),
    )
    renderPage()
    expect(await screen.findByText('共 1 個空間，地坪合計 4.6 坪')).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('寬 cm'), { target: { value: '' } })
    fireEvent.click(screen.getByRole('button', { name: '儲存丈量' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('「主臥」的寬請填 1 到 10000 的整數公分')
    await waitFor(() => expect(screen.getByLabelText('寬 cm')).toHaveAttribute('aria-invalid', 'true'))
  })
})
