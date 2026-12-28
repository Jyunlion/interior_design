import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import type { CrewLightLine, ShareCrew, ShareCrewLights } from '../../api/types.ts'
import { crewHolds } from '../../lib/crewHolds.ts'
import { blankLight } from '../../lib/lights.ts'
import CrewLights from './CrewLights.tsx'

const line: CrewLightLine = { ...blankLight('客廳'), id: 1, quantity: 8, purpose: '天花', hole: '9.5 公分', model: '舞光', note: '可調光' }
const table: ShareCrewLights = { lines: [line], confirmedAt: '2026-12-22T03:00:00Z', version: 2 }
const holdsOf = (lights: ShareCrewLights) => crewHolds({ neighbors: [], startsOn: '2026-12-28', doneAt: null, lights } as unknown as ShareCrew, '2026-12-26').map(({ what, why }) => `${what}：${why}`)

describe('CrewLights', () => {
  it('shows the count, colour, watts and hole of the confirmed version', () => {
    render(<CrewLights lights={table} changed={false} />)
    for (const text of ['業主已確認', '業主 2026/12/22 確認的第 2 版', '嵌燈 ×8', '3000K 黃光', '9W・型號：舞光・開孔：9.5 公分', '備註：可調光', '共 8 盞：嵌燈 8']) {
      expect(screen.getByText(text)).toBeInTheDocument()
    }
    expect(holdsOf(table)).toEqual([])
  })

  it('says to wait before the client confirms, while it is being changed, and for a line not settled', () => {
    const { rerender } = render(<CrewLights lights={{ lines: [], confirmedAt: null, revising: true }} changed={false} />)
    expect(screen.getByText(/業主還沒確認種類和數量，先不要開孔裝燈/)).toBeInTheDocument()
    rerender(<CrewLights lights={{ ...table, revising: true }} changed={false} />)
    expect(screen.getByText(/設計師正在修改，先不要開孔裝燈。下面還是業主/)).toBeInTheDocument()
    rerender(<CrewLights lights={{ ...table, lines: [{ ...line, checking: true }] }} changed={false} />)
    expect(screen.getByText('業主有補充，等設計師確認後再裝這一項')).toBeInTheDocument()
    expect(holdsOf({ lines: [], confirmedAt: null, revising: true })).toEqual(['燈具：業主還沒確認種類和數量，先不要開孔裝燈'])
    expect(holdsOf({ ...table, revising: true })).toEqual(['燈具：設計師正在修改，先不要開孔裝燈'])
    expect(holdsOf({ ...table, lines: [{ ...line, kind: '燈條', lengthCm: null }] })).toEqual(['客廳：燈條（天花）：還沒定案，等設計師通知再裝'])
  })
})
