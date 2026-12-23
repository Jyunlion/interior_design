import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import type { CrewCabinetLine, ShareCrewCabinets } from '../../api/types.ts'
import CrewCabinets from './CrewCabinets.tsx'

const line: CrewCabinetLine = { id: 1, space: '玄關', name: '鞋櫃', kind: '系統櫃', form: '高櫃', widthCm: 120, depthCm: 40, heightCm: null, toCeiling: true, door: '平光白', board: '', hardware: '抽屜', interior: '', note: '避開總開關' }
const table: ShareCrewCabinets = { lines: [line], confirmedAt: '2026-12-22T03:00:00Z', version: 2 }

describe('CrewCabinets', () => {
  it('shows sizes, materials and the confirmed version', () => {
    render(<CrewCabinets cabinets={table} changed={false} />)
    for (const text of ['業主已確認', '業主 2026/12/22 確認的第 2 版', '寬 120 × 深 40 cm × 高到頂', '門板：平光白', '五金：抽屜', '備註：避開總開關']) {
      expect(screen.getByText(text)).toBeInTheDocument()
    }
    expect(screen.queryByText(/先不要下料。/)).toBeNull()
  })

  it('lists nothing before the client confirms', () => {
    render(<CrewCabinets cabinets={{ lines: [], confirmedAt: null, revising: true }} changed={false} />)
    expect(screen.getByText('業主還沒確認')).toBeInTheDocument()
    expect(screen.queryByText(/單位是公分/)).toBeNull()
  })

  it('keeps the confirmed table while the designer edits, and marks what is still open', () => {
    const { rerender } = render(<CrewCabinets cabinets={{ ...table, revising: true }} changed={false} />)
    expect(screen.getByText(/設計師正在修改，先不要下料。下面還是業主 2026\/12\/22 確認的第 2 版/)).toBeInTheDocument()
    rerender(<CrewCabinets cabinets={{ ...table, lines: [line, { ...line, id: 2, name: '穿鞋椅', depthCm: null }, { ...line, id: 3, name: '展示櫃', checking: true }] }} changed />)
    expect(screen.getByText('業主已確認，2 座待定')).toBeInTheDocument()
    expect(screen.getByText('尺寸還沒定，先不要下料')).toBeInTheDocument()
    expect(screen.getByText('業主有補充，等設計師確認後再下料')).toBeInTheDocument()
  })
})
