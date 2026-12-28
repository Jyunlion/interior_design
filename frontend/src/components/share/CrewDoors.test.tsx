import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import type { CrewDoorLine, ShareCrew, ShareCrewDoors } from '../../api/types.ts'
import { crewHolds } from '../../lib/crewHolds.ts'
import { blankDoor } from '../../lib/doors.ts'
import CrewDoors from './CrewDoors.tsx'

const line: CrewDoorLine = { ...blankDoor('主臥'), id: 1, widthCm: 90, heightCm: 210, swing: '往內推，鉸鏈在左', finish: '木紋美耐板', lock: '水平鎖', stopper: '地上門止', note: '門下留 1 公分' }
const table: ShareCrewDoors = { lines: [line], confirmedAt: '2026-12-22T03:00:00Z', version: 2 }
const holdsOf = (doors: ShareCrewDoors) => crewHolds({ neighbors: [], startsOn: '2026-12-28', doneAt: null, doors } as unknown as ShareCrew, '2026-12-26').map(({ what, why }) => `${what}：${why}`)

describe('CrewDoors', () => {
  it('shows the doorway, the swing and the making of the confirmed version', () => {
    render(<CrewDoors doors={table} changed={false} />)
    for (const text of ['業主已確認', '業主 2026/12/22 確認的第 2 版', '房間門', '寬 90 × 高 210 cm', '單開，往內推，鉸鏈在左', '材質：木紋美耐板・鎖：水平鎖・門止：地上門止', '備註：門下留 1 公分']) {
      expect(screen.getByText(text)).toBeInTheDocument()
    }
    expect(screen.getByText(/共 1 樘：房間門 1。尺寸是門洞，單位公分。左右、內外都是站在門外、面向門看。/)).toBeInTheDocument()
    expect(holdsOf(table)).toEqual([])
  })

  it('says to wait before the client confirms, while it is being changed, and for a door not settled', () => {
    const { rerender } = render(<CrewDoors doors={{ lines: [], confirmedAt: null, revising: true }} changed={false} />)
    expect(screen.getByText(/業主還沒確認尺寸和開向，先不要做門框、訂門/)).toBeInTheDocument()
    rerender(<CrewDoors doors={{ ...table, revising: true }} changed={false} />)
    expect(screen.getByText(/設計師正在修改，先不要做門框、訂門。下面還是業主/)).toBeInTheDocument()
    rerender(<CrewDoors doors={{ ...table, lines: [{ ...line, swing: '' }] }} changed={false} />)
    expect(screen.getByText('開向還沒定，先不要做')).toBeInTheDocument()
    rerender(<CrewDoors doors={{ ...table, lines: [{ ...line, checking: true }] }} changed={false} />)
    expect(screen.getByText('業主有補充，等設計師確認後再做這一樘')).toBeInTheDocument()
    rerender(<CrewDoors doors={{ ...table, lines: [{ ...line, finish: '', lock: '' }] }} changed={false} />)
    expect(screen.getByText('材質、鎖還沒定，門框可以先做，訂門前先問設計師')).toBeInTheDocument()
    expect(screen.getByText('業主已確認，1 項待定')).toBeInTheDocument()
    expect(holdsOf({ ...table, lines: [{ ...line, lock: '' }] })).toEqual([])
    expect(holdsOf({ lines: [], confirmedAt: null, revising: true })).toEqual(['室內門：業主還沒確認尺寸和開向，先不要做門框、訂門'])
    expect(holdsOf({ ...table, revising: true })).toEqual(['室內門：設計師正在修改，先不要做門框、訂門'])
    expect(holdsOf({ ...table, lines: [{ ...line, heightCm: null }] })).toEqual(['主臥：房間門：尺寸或開向還沒定案，等設計師通知再做'])
  })
})
