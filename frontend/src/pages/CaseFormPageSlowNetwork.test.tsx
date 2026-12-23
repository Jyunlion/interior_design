import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { emptyLifestyle } from '../lib/intakeLifestyle.ts'
import { heldServer } from '../test/heldServer.ts'
import CaseFormPage from './CaseFormPage.tsx'

const intake = {
  id: 4, token: 't', label: '王小姐', note: '', status: 'submitted', contactName: '王美麗', phone: '0912345678', address: '台北市大安區',
  areaPing: 32.5, budget: 1500000, houseType: 'resale', spaces: '三房兩廳', finishBy: '2027-06', lifestyle: emptyLifestyle, photoIds: [11], referencePhotoIds: [],
  createdAt: '2026-12-01T00:00:00Z', submittedAt: '2026-12-02T00:00:00Z', updatedAt: null, disabledAt: null, caseId: null, convertedAt: null,
}
const intakeKey = 'GET /client-intakes/4'

function show(path: string) {
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/cases/new" element={<CaseFormPage />} />
        <Route path="/cases/:caseId/edit" element={<CaseFormPage />} />
        <Route path="/cases/:caseId" element={<p>案件頁</p>} />
      </Routes>
    </MemoryRouter>,
  )
}

describe('the case form on a slow network', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('offers nothing to submit until the intake answers are filled in', async () => {
    const server = heldServer({ [intakeKey]: { body: intake }, 'POST /client-intakes/4/case': { status: 201, body: { id: 9 } } })
    const release = server.hold(intakeKey)
    show('/cases/new?intake=4')
    expect(await screen.findByText('載入中…')).toBeVisible()
    expect(screen.queryByRole('button', { name: '建立案件' })).toBeNull()
    release()
    fireEvent.click(await screen.findByRole('button', { name: '建立案件' }))
    expect(await screen.findByText('案件頁')).toBeVisible()
    expect(server.sent('POST', '/client-intakes/4/case')[0].body).toMatchObject({ clientName: '王美麗', budget: 1500000 })
  })

  it('offers another try when the intake does not load', async () => {
    const server = heldServer({ [intakeKey]: { body: intake } })
    const recover = server.fail(intakeKey)
    show('/cases/new?intake=4')
    expect(await screen.findByText(/需求調查沒載入/)).toBeVisible()
    expect(screen.queryByRole('button', { name: '建立案件' })).toBeNull()
    recover()
    fireEvent.click(screen.getByRole('button', { name: '再試一次' }))
    expect(await screen.findByDisplayValue('王美麗 台北市大安區')).toBeVisible()
  })

  it('does not open the finish adjustment without the stop days it is based on', async () => {
    const server = heldServer({
      'GET /cases/3/stop-days': { body: { days: [], lastChangeOn: '' } },
      'GET /cases/3/warranty-items': { body: [] },
      'GET /cases/3/measurements': { body: [] },
      'GET /cases/3': { body: { id: 3, name: '王宅', clientName: '', warrantyMonths: 12, finishOn: '2027-01-20', summary: {} } },
    })
    const recover = server.fail('GET /cases/3/stop-days')
    show('/cases/3/edit?adjust=stops')
    const retry = await screen.findByRole('button', { name: '再試一次' })
    expect(screen.queryByLabelText('案件名稱')).toBeNull()
    recover()
    fireEvent.click(retry)
    await waitFor(() => expect(screen.getByLabelText('案件名稱')).toHaveValue('王宅'))
  })
})
