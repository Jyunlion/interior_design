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
  afterEach(() => {
    vi.unstubAllGlobals()
    localStorage.clear()
  })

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

  it('focuses the new room when a quick pick is tapped right after the rooms load', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL) => Promise.resolve(jsonResponse(String(input).endsWith('/measurements') ? [] : { id: 7, name: '王宅', areaPing: 0 }))),
    )
    const actEnvironment = globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
    actEnvironment.IS_REACT_ACT_ENVIRONMENT = false
    try {
      const tapped = new Promise<void>((resolve) => {
        const observer = new MutationObserver(() => {
          const group = screen.queryByRole('group', { name: '新增空間' })
          if (group) {
            observer.disconnect()
            within(group).getByRole('button', { name: '客廳' }).click()
            resolve()
          }
        })
        observer.observe(document.body, { childList: true, subtree: true })
      })
      renderPage()
      await tapped
      await waitFor(() => expect(screen.getByLabelText('長 cm')).toHaveFocus())
    } finally {
      actEnvironment.IS_REACT_ACT_ENVIRONMENT = true
    }
  })

  it('deducts doors and windows from the wall and saves them', async () => {
    const room = { name: '客廳', lengthCm: 520, widthCm: 410, heightCm: 280, note: '' }
    const openings = [
      { kind: 'door', widthCm: 90, heightCm: 210, count: 1 },
      { kind: 'window', widthCm: 180, heightCm: 120, count: 2 },
    ]
    const fetchMock = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      if (String(input).endsWith('/measurements')) {
        return Promise.resolve(jsonResponse(init?.method === 'PUT' ? [{ ...room, openings }] : [{ ...room, openings: [] }]))
      }
      return Promise.resolve(jsonResponse({ id: 7, name: '王宅', areaPing: 30 }))
    })
    vi.stubGlobal('fetch', fetchMock)
    renderPage()
    expect(await screen.findByText('6.4 坪・21.3 m²・周長 61.4 尺・牆面 52.1 m²')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '＋ 門' }))
    expect(screen.getByLabelText('門寬 cm')).toHaveValue('90')
    expect(screen.getByText('6.4 坪・21.3 m²・周長 61.4 尺・牆面 50.2 m²（已扣門窗 1.9）')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: '＋ 窗' }))
    expect(screen.getByLabelText('窗寬 cm')).toHaveFocus()
    fireEvent.change(screen.getByLabelText('窗寬 cm'), { target: { value: '180' } })
    fireEvent.click(screen.getByRole('button', { name: '儲存丈量' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('「客廳」的窗高請填 1 到 1000 的整數公分')
    expect(screen.getByLabelText('窗高 cm')).toHaveAttribute('aria-invalid', 'true')
    fireEvent.change(screen.getByLabelText('窗高 cm'), { target: { value: '120' } })
    expect(screen.queryByRole('alert')).toBeNull()
    fireEvent.change(within(screen.getByRole('group', { name: '客廳的窗' })).getByLabelText('數量'), { target: { value: '2' } })
    expect(screen.getByText('6.4 坪・21.3 m²・周長 61.4 尺・牆面 45.9 m²（已扣門窗 6.2）')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: '儲存丈量' }))
    expect(await screen.findByText('已儲存 1 個空間')).toBeInTheDocument()
    const put = fetchMock.mock.calls.find(([, init]) => init?.method === 'PUT')
    expect(JSON.parse(String(put?.[1]?.body))).toEqual({ items: [{ ...room, openings }] })
  })

  it('carries the ceiling height over from the last room and says where it came from', async () => {
    vi.stubGlobal('fetch', vi.fn((input: RequestInfo | URL) => Promise.resolve(jsonResponse(String(input).endsWith('/measurements') ? [{ id: 1, name: '客廳', lengthCm: 500, widthCm: 400, heightCm: 285, note: '' }] : { id: 7, name: '王宅', areaPing: 30 }))))
    renderPage()
    const add = within(await screen.findByRole('group', { name: '新增空間' }))
    fireEvent.click(add.getByRole('button', { name: '主臥' }))
    const heights = () => screen.getAllByLabelText('天花高 cm')
    expect(heights()[1]).toHaveValue('285')
    expect(screen.getByText('天花高沿用客廳')).toBeInTheDocument()
    fireEvent.change(heights()[1], { target: { value: '240' } })
    expect(screen.queryByText('天花高沿用客廳')).toBeNull()
    fireEvent.click(add.getByRole('button', { name: '浴室' }))
    expect(heights()[2]).toHaveValue('240')
    expect(screen.getByText('天花高沿用主臥')).toBeInTheDocument()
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
  it('sets an empty case area to the measured total, sending only case input fields', async () => {
    const input = { name: '王宅', clientName: '王先生', clientPhone: '', address: '', areaPing: 0, needsPermit: false, permitStage: '', notes: '', warrantyStart: '', warrantyMonths: 12, startOn: '', finishOn: '2027-01-31', siteRules: '' }
    const caseData = { ...input, id: 7, createdAt: '2026-12-01T00:00:00Z', acceptedBy: '', summary: {} }
    const fetchMock = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      if (String(input).endsWith('/measurements')) {
        return Promise.resolve(jsonResponse([{ name: '客廳', lengthCm: 520, widthCm: 410, heightCm: 0, note: '' }, { name: '主臥', lengthCm: 420, widthCm: 360, heightCm: 0, note: '' }]))
      }
      return Promise.resolve(jsonResponse(init?.method === 'PUT' ? { ...caseData, areaPing: 11 } : caseData))
    })
    vi.stubGlobal('fetch', fetchMock)
    renderPage()
    expect(await screen.findByText('共 2 個空間，地坪合計 11.0 坪')).toBeInTheDocument()
    expect(screen.getByText('案件坪數：還沒填')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '設為案件坪數' }))
    expect(await screen.findByText('已將案件坪數設為 11.0 坪')).toBeInTheDocument()
    expect(screen.getByText('案件坪數：11 坪')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '設為案件坪數' })).toBeNull()
    const put = fetchMock.mock.calls.find(([, init]) => init?.method === 'PUT')
    expect(String(put?.[0])).toMatch(/\/api\/cases\/7$/)
    expect(JSON.parse(String(put?.[1]?.body))).toEqual({ ...input, areaPing: 11, finishChangeReason: '' })
  })

  it('asks before replacing a different case area', async () => {
    const fetchMock = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      if (String(input).endsWith('/measurements')) {
        return Promise.resolve(jsonResponse([{ name: '客廳', lengthCm: 520, widthCm: 410, heightCm: 0, note: '' }]))
      }
      return Promise.resolve(jsonResponse({ id: 7, name: '王宅', areaPing: init?.method === 'PUT' ? 6.4 : 30 }))
    })
    vi.stubGlobal('fetch', fetchMock)
    renderPage()
    expect(await screen.findByText('案件坪數：30 坪')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '設為案件坪數' }))
    const dialog = within(screen.getByRole('alertdialog', { name: '更新案件坪數' }))
    expect(dialog.getByText('案件坪數會從 30 坪改成丈量合計 6.4 坪。')).toBeInTheDocument()
    fireEvent.click(dialog.getByRole('button', { name: '不改' }))
    expect(screen.queryByRole('alertdialog')).toBeNull()
    expect(fetchMock.mock.calls.some(([, init]) => init?.method === 'PUT')).toBe(false)

    fireEvent.click(screen.getByRole('button', { name: '設為案件坪數' }))
    fireEvent.click(screen.getByRole('button', { name: '確定更新' }))
    expect(await screen.findByText('案件坪數：6.4 坪')).toBeInTheDocument()
    const put = fetchMock.mock.calls.find(([, init]) => init?.method === 'PUT')
    expect(JSON.parse(String(put?.[1]?.body))).toMatchObject({ name: '王宅', areaPing: 6.4 })
  })

  describe('unsaved drafts on this phone', () => {
    const living = { name: '客廳', lengthCm: 520, widthCm: 410, heightCm: 0, note: '' }

    function serve(first: unknown[]) {
      const server = { rooms: first, puts: [] as unknown[] }
      vi.stubGlobal(
        'fetch',
        vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
          if (!String(input).endsWith('/measurements')) {
            return Promise.resolve(jsonResponse({ id: 7, name: '王宅', areaPing: 30 }))
          }
          if (init?.method === 'PUT') {
            server.rooms = JSON.parse(String(init.body)).items
            server.puts.push(server.rooms)
          }
          return Promise.resolve(jsonResponse(server.rooms))
        }),
      )
      return server
    }

    async function editWidthAndLeave(value: string) {
      const view = renderPage()
      fireEvent.change(await screen.findByLabelText('寬 cm'), { target: { value } })
      expect(screen.getByText(/已自動暫存在這支手機/)).toBeInTheDocument()
      view.unmount()
    }

    it('restores what was typed before leaving, and forgets it once saved', async () => {
      const server = serve([living])
      await editWidthAndLeave('450')
      const view = renderPage()
      expect(await screen.findByText(/已還原 .+ 還沒儲存的丈量/)).toBeInTheDocument()
      expect(screen.getByLabelText('寬 cm')).toHaveValue('450')
      fireEvent.click(screen.getByRole('button', { name: '儲存丈量' }))
      expect(await screen.findByText('已儲存 1 個空間')).toBeInTheDocument()
      expect(server.puts).toEqual([[{ ...living, widthCm: 450 }]])
      view.unmount()
      renderPage()
      expect(await screen.findByLabelText('寬 cm')).toHaveValue('450')
      expect(screen.queryByText(/已還原/)).toBeNull()
    })

    it('goes back to the saved rooms when the draft is dropped', async () => {
      serve([living])
      await editWidthAndLeave('450')
      renderPage()
      fireEvent.click(await screen.findByRole('button', { name: '放棄修改' }))
      fireEvent.click(screen.getByRole('button', { name: '確定放棄修改' }))
      expect(screen.getByLabelText('寬 cm')).toHaveValue('410')
      expect(localStorage.getItem('measurementDraft:7')).toBeNull()
    })

    it('asks which one to keep when newer rooms were saved elsewhere', async () => {
      const server = serve([living])
      await editWidthAndLeave('450')
      server.rooms = [{ ...living, widthCm: 500 }]
      const view = renderPage()
      const choice = within(await screen.findByRole('region', { name: '選要用哪一份丈量' }))
      expect(choice.getByText(/手機上的.+客廳 7.1 坪/)).toBeInTheDocument()
      expect(choice.getByText('系統已存的：客廳 7.9 坪')).toBeInTheDocument()
      expect(screen.queryByRole('button', { name: '儲存丈量' })).toBeNull()
      view.unmount()
      renderPage()
      fireEvent.click(await screen.findByRole('button', { name: '用手機上的' }))
      expect(screen.getByLabelText('寬 cm')).toHaveValue('450')
      expect(server.puts).toEqual([])
      fireEvent.click(screen.getByRole('button', { name: '放棄修改' }))
      fireEvent.click(screen.getByRole('button', { name: '確定放棄修改' }))
      expect(screen.getByLabelText('寬 cm')).toHaveValue('500')
    })

    it('drops a draft the server already has', async () => {
      const server = serve([living])
      await editWidthAndLeave('450')
      server.rooms = [{ ...living, widthCm: 450, openings: [] }]
      renderPage()
      expect(await screen.findByLabelText('寬 cm')).toHaveValue('450')
      expect(screen.queryByText(/已還原/)).toBeNull()
      expect(localStorage.getItem('measurementDraft:7')).toBeNull()
    })

    it('keeps an edit made while the save is still running', async () => {
      serve([living])
      renderPage()
      fireEvent.change(await screen.findByLabelText('寬 cm'), { target: { value: '450' } })
      fireEvent.click(screen.getByRole('button', { name: '儲存丈量' }))
      fireEvent.change(screen.getByLabelText('寬 cm'), { target: { value: '460' } })
      await waitFor(() => expect(screen.getByRole('button', { name: '儲存丈量' })).toBeEnabled())
      expect(screen.getByLabelText('寬 cm')).toHaveValue('460')
      expect(localStorage.getItem('measurementDraft:7')).toContain('460')
    })
  })
})
