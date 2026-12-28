import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import type { CrewAirconLine, ShareCrew, ShareCrewAircons } from '../../api/types.ts'
import { blankAircon } from '../../lib/aircons.ts'
import { crewHolds } from '../../lib/crewHolds.ts'
import CrewAircons from './CrewAircons.tsx'

const line: CrewAirconLine = { ...blankAircon('主臥'), id: 1, place: '床尾上方', coolingW: 3600, outdoor: '後陽台', drain: '排水器抽水', westSun: true, note: '留維修孔' }
const table: ShareCrewAircons = { lines: [line], confirmedAt: '2026-12-22T03:00:00Z', version: 2 }
const holdsOf = (aircons: ShareCrewAircons) => crewHolds({ neighbors: [], startsOn: '2026-12-28', doneAt: null, aircons } as unknown as ShareCrew, '2026-12-26').map(({ what, why }) => `${what}：${why}`)

describe('CrewAircons', () => {
  it('shows the size, both positions, the drain and the circuit of the confirmed version', () => {
    render(<CrewAircons aircons={table} changed={false} />)
    for (const text of ['業主已確認', '業主 2026/12/22 確認的第 2 版', '壁掛式', '3.6 kW', '床尾上方', '室外機在後陽台・排水器抽水・220V 專用迴路', '備註：留維修孔', '共 1 台：壁掛式 1']) {
      expect(screen.getByText(text)).toBeInTheDocument()
    }
    expect(holdsOf(table)).toEqual([])
  })

  it('says to wait before the client confirms, while it is being changed, and for a unit not settled', () => {
    const { rerender } = render(<CrewAircons aircons={{ lines: [], confirmedAt: null, revising: true }} changed={false} />)
    expect(screen.getByText(/業主還沒確認冷氣的位置和大小，先不要配管、拉冷氣的電/)).toBeInTheDocument()
    rerender(<CrewAircons aircons={{ ...table, revising: true }} changed={false} />)
    expect(screen.getByText(/設計師正在修改，先不要配管、拉冷氣的電。下面還是業主/)).toBeInTheDocument()
    rerender(<CrewAircons aircons={{ ...table, lines: [{ ...line, coolingW: null, drain: '' }] }} changed={false} />)
    expect(screen.getByText('大小、排水還沒定，先不要做')).toBeInTheDocument()
    rerender(<CrewAircons aircons={{ ...table, lines: [{ ...line, checking: true }] }} changed={false} />)
    expect(screen.getByText('業主有補充，等設計師確認後再做這一台')).toBeInTheDocument()
    expect(holdsOf({ lines: [], confirmedAt: null, revising: true })).toEqual(['冷氣：業主還沒確認冷氣的位置和大小，先不要配管、拉冷氣的電'])
    expect(holdsOf({ ...table, revising: true })).toEqual(['冷氣：設計師正在修改，先不要配管、拉冷氣的電'])
    expect(holdsOf({ ...table, lines: [{ ...line, outdoor: '' }] })).toEqual(['主臥：壁掛式（床尾上方）：還有沒定的地方，等設計師通知再做'])
  })
})
