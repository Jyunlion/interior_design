import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router'
import type { CaseDimensions } from '../lib/caseDimensions.ts'
import { CaseDimensionsContext } from '../lib/caseDimensions.ts'
import { afterEach, describe, expect, it, vi } from 'vitest'
import MeasurementsPage from './MeasurementsPage.tsx'

vi.mock('../lib/caseRooms.ts', () => ({ useCaseRooms: () => ({ rooms: [], ready: true }) }))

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

async function openRoom(name: string) {
  fireEvent.click(await screen.findByRole('button', { name: new RegExp(`^${name}`), expanded: false }))
}

function pickRoom(name: string) {
  if (!screen.queryByRole('group', { name: '新增空間' })) {
    fireEvent.click(screen.getByRole('button', { name: '＋ 加空間' }))
  }
  fireEvent.click(within(screen.getByRole('group', { name: '新增空間' })).getByRole('button', { name }))
}

describe('MeasurementsPage', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    localStorage.clear()
  })

  it('draws each measured room to one scale, and leaves the unmeasured one empty', async () => {
    const room = (name: string, lengthCm: number, widthCm: number) => ({ name, lengthCm, widthCm, heightCm: 0, note: '', openings: [] })
    vi.stubGlobal('fetch', vi.fn((input: RequestInfo | URL) => Promise.resolve(jsonResponse(String(input).endsWith('/measurements') ? [room('客廳', 500, 400), room('主臥', 250, 200)] : { id: 7, name: '王宅', areaPing: 30 }))))
    renderPage()
    await screen.findByRole('button', { name: /^客廳/ })
    const widths = [...document.querySelectorAll('.measure-row__outline rect')].map((drawn) => Number(drawn.getAttribute('width')))
    expect(widths[0]).toBeCloseTo(widths[1] * 2)
    pickRoom('廚房')
    expect(document.querySelectorAll('.measure-row__outline--open')).toHaveLength(1)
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

    expect(await screen.findByText(/還沒有量好的空間/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '儲存丈量' })).toBeNull()
    pickRoom('客廳')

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
    await openRoom('客廳')
    expect(screen.getByText('6.4 坪・21.3 m²・周長 61.4 尺・牆面 52.1 m²')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '＋ 門' }))
    expect(screen.getByLabelText('門寬 cm')).toHaveValue('90')
    expect(screen.getByText('6.4 坪・21.3 m²・周長 61.4 尺・牆面 50.2 m²（已扣門窗 1.9）')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: '＋ 窗' }))
    expect(screen.getByLabelText('窗寬 cm')).toHaveFocus()
    fireEvent.change(screen.getByLabelText('窗寬 cm'), { target: { value: '180' } })
    expect(screen.getByText('窗還缺高度，先不扣牆面，也可以先儲存')).toBeInTheDocument()
    expect(screen.getByText('6.4 坪・21.3 m²・周長 61.4 尺・牆面 50.2 m²（已扣門窗 1.9）')).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('窗高 cm'), { target: { value: '1200' } })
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
    await screen.findByRole('button', { name: /^客廳/ })
    pickRoom('主臥')
    const height = () => screen.getByLabelText('天花高 cm')
    expect(height()).toHaveValue('285')
    expect(screen.getByText('天花高沿用客廳')).toBeInTheDocument()
    fireEvent.change(height(), { target: { value: '240' } })
    expect(screen.queryByText('天花高沿用客廳')).toBeNull()
    pickRoom('浴室')
    expect(height()).toHaveValue('240')
    expect(screen.getByText('天花高沿用主臥')).toBeInTheDocument()
  })

  it('goes field by field, then to the next space, and offers the names after the last one', async () => {
    const room = { lengthCm: 500, widthCm: 400, heightCm: 280, note: '' }
    vi.stubGlobal('fetch', vi.fn((input: RequestInfo | URL) => Promise.resolve(jsonResponse(String(input).endsWith('/measurements') ? [{ ...room, name: '客廳' }, { ...room, name: '主臥', openings: [{ kind: 'window', widthCm: 150, heightCm: 120, count: 1 }] }] : { id: 7, name: '王宅', areaPing: 30 }))))
    renderPage()
    expect(await screen.findByRole('button', { name: /^主臥/ })).toHaveTextContent('主臥6.0 坪500 × 400 × 280 cm・窗 1')
    await openRoom('客廳')
    const next = (name: string) => fireEvent.click(screen.getByRole('button', { name }))
    next('下一格')
    expect(screen.getByLabelText('長 cm')).toHaveFocus()
    fireEvent.keyDown(screen.getByLabelText('長 cm'), { key: 'Enter' })
    expect(screen.getByLabelText('寬 cm')).toHaveFocus()
    next('下一格')
    expect(screen.getByLabelText('天花高 cm')).toHaveFocus()
    next('下一個空間')
    expect(screen.getByLabelText('空間')).toHaveValue('主臥')
    expect(screen.getByLabelText('長 cm')).toHaveFocus()
    fireEvent.focus(screen.getByLabelText('窗寬 cm'))
    next('下一格')
    expect(screen.getByLabelText('窗高 cm')).toHaveFocus()
    next('下一格')
    expect(screen.getByLabelText('數量')).toHaveFocus()
    next('下一個空間')
    expect(screen.getByLabelText('數量')).toHaveFocus()
    pickRoom('浴室')
    expect(screen.queryByRole('group', { name: '新增空間' })).toBeNull()
    expect(screen.getByLabelText('空間')).toHaveValue('浴室')
    expect(screen.getByLabelText('長 cm')).toHaveFocus()
  })

  it('brings back a space deleted by mistake', async () => {
    vi.stubGlobal('fetch', vi.fn((input: RequestInfo | URL) => Promise.resolve(jsonResponse(String(input).endsWith('/measurements') ? [{ name: '客廳', lengthCm: 500, widthCm: 400, heightCm: 0, note: '' }] : { id: 7, name: '王宅', areaPing: 30 }))))
    renderPage()
    await openRoom('客廳')
    fireEvent.click(screen.getByRole('button', { name: '刪除客廳' }))
    expect(screen.queryByRole('button', { name: /^客廳/, expanded: false })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: '復原「客廳」' }))
    expect(screen.getByRole('button', { name: /^客廳/, expanded: true })).toBeInTheDocument()
  })

  it('stops on a missing width and marks the field', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL) =>
        Promise.resolve(jsonResponse(String(input).endsWith('/measurements') ? [{ name: '主臥', lengthCm: 420, widthCm: 360, heightCm: 0, note: '' }] : { id: 7, name: '王宅', areaPing: 0 })),
      ),
    )
    renderPage()
    expect(await screen.findByText('1 個空間，共 4.6 坪')).toBeInTheDocument()
    await openRoom('主臥')
    fireEvent.change(screen.getByLabelText('寬 cm'), { target: { value: '' } })
    fireEvent.click(screen.getByRole('button', { name: /^主臥/ }))
    expect(screen.queryByLabelText('寬 cm')).toBeNull()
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
    expect(await screen.findByText('2 個空間，共 11.0 坪')).toBeInTheDocument()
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

  it('takes sizes from photos into empty fields, stores them at once, and undo puts the old ones back', async () => {
    const bath = { name: '浴室', lengthCm: 240, widthCm: 180, heightCm: 0, note: '' }
    const puts: unknown[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        if (init?.method === 'PUT') {
          puts.push(JSON.parse(String(init.body)).items)
          return Promise.resolve(jsonResponse(puts.at(-1)))
        }
        return Promise.resolve(jsonResponse(String(input).endsWith('/measurements') ? [bath] : { id: 7, name: '王宅', areaPing: 30 }))
      }),
    )
    const line = (id: string, label: string, lengthCm: number) => ({ id, label, lengthCm, fromX: 0, fromY: 0, toX: 1, toY: 0 })
    const measured: CaseDimensions = { photos: [{ photoId: 3, space: '浴室', measurePhoto: true, lines: [line('a', '長', 250), line('b', '天花高', 230)] }], waiting: [], sentByOthers: [], phase: 'ready', reload: () => undefined }
    render(
      <CaseDimensionsContext value={measured}>
        <MemoryRouter initialEntries={['/cases/7/measurements']}>
          <Routes>
            <Route path="/cases/:caseId/measurements" element={<MeasurementsPage />} />
          </Routes>
        </MemoryRouter>
      </CaseDimensionsContext>,
    )
    expect(await screen.findByText('照片上量好、丈量還空著：浴室 天花高 230')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '把照片上的尺寸帶入丈量' }))
    expect(await screen.findByText('已儲存 1 個空間')).toBeInTheDocument()
    expect(puts).toEqual([[{ ...bath, heightCm: 230 }]])
    expect(screen.getByText('已帶入丈量：浴室 天花高 230')).toBeInTheDocument()
    expect(screen.getByLabelText('天花高 cm')).toHaveValue('230')
    fireEvent.click(screen.getByRole('button', { name: '復原帶入丈量' }))
    await waitFor(() => expect(puts).toEqual([[{ ...bath, heightCm: 230 }], [bath]]))
    await waitFor(() => expect(screen.getByLabelText('天花高 cm')).toHaveValue(''))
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
      await openRoom('客廳')
      fireEvent.change(screen.getByLabelText('寬 cm'), { target: { value } })
      expect(screen.getByText(/已自動暫存在這台裝置/)).toBeInTheDocument()
      view.unmount()
    }

    it('restores what was typed before leaving, and forgets it once saved', async () => {
      const server = serve([living])
      await editWidthAndLeave('450')
      const view = renderPage()
      expect(await screen.findByText(/已還原 .+ 還沒儲存的丈量/)).toBeInTheDocument()
      await openRoom('客廳')
      expect(screen.getByLabelText('寬 cm')).toHaveValue('450')
      fireEvent.click(screen.getByRole('button', { name: '儲存丈量' }))
      expect(await screen.findByText('已儲存 1 個空間')).toBeInTheDocument()
      expect(server.puts).toEqual([[{ ...living, widthCm: 450 }]])
      view.unmount()
      renderPage()
      await openRoom('客廳')
      expect(screen.getByLabelText('寬 cm')).toHaveValue('450')
      expect(screen.queryByText(/已還原/)).toBeNull()
    })

    it('goes back to the saved rooms when the draft is dropped', async () => {
      serve([living])
      await editWidthAndLeave('450')
      renderPage()
      fireEvent.click(await screen.findByRole('button', { name: '放棄修改' }))
      fireEvent.click(screen.getByRole('button', { name: '確定放棄修改' }))
      await openRoom('客廳')
      expect(screen.getByLabelText('寬 cm')).toHaveValue('410')
      expect(localStorage.getItem('measurementDraft:7')).toBeNull()
    })

    it('asks which one to keep when newer rooms were saved elsewhere', async () => {
      const server = serve([living])
      await editWidthAndLeave('450')
      server.rooms = [{ ...living, widthCm: 500 }]
      const view = renderPage()
      const choice = within(await screen.findByRole('region', { name: '選要用哪一份丈量' }))
      expect(choice.getByText(/這台裝置的.+客廳 7.1 坪/)).toBeInTheDocument()
      expect(choice.getByText('系統已存的：客廳 7.9 坪')).toBeInTheDocument()
      expect(screen.queryByRole('button', { name: '儲存丈量' })).toBeNull()
      view.unmount()
      renderPage()
      fireEvent.click(await screen.findByRole('button', { name: '用這台裝置的' }))
      await openRoom('客廳')
      expect(screen.getByLabelText('寬 cm')).toHaveValue('450')
      expect(server.puts).toEqual([])
      fireEvent.click(screen.getByRole('button', { name: '放棄修改' }))
      fireEvent.click(screen.getByRole('button', { name: '確定放棄修改' }))
      await openRoom('客廳')
      expect(screen.getByLabelText('寬 cm')).toHaveValue('500')
    })

    it('drops a draft the server already has', async () => {
      const server = serve([living])
      await editWidthAndLeave('450')
      server.rooms = [{ ...living, widthCm: 450, openings: [] }]
      renderPage()
      await openRoom('客廳')
      expect(screen.getByLabelText('寬 cm')).toHaveValue('450')
      expect(screen.queryByText(/已還原/)).toBeNull()
      expect(localStorage.getItem('measurementDraft:7')).toBeNull()
    })

    it('keeps an edit made while the save is still running', async () => {
      serve([living])
      renderPage()
      await openRoom('客廳')
      fireEvent.change(screen.getByLabelText('寬 cm'), { target: { value: '450' } })
      fireEvent.click(screen.getByRole('button', { name: '儲存丈量' }))
      fireEvent.change(screen.getByLabelText('寬 cm'), { target: { value: '460' } })
      await waitFor(() => expect(screen.getByRole('button', { name: '儲存丈量' })).toBeEnabled())
      expect(screen.getByLabelText('寬 cm')).toHaveValue('460')
      expect(localStorage.getItem('measurementDraft:7')).toContain('460')
    })
  })
})
