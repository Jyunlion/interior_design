import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import type { CrewCabinetLine, ShareCrewCabinets } from '../../api/types.ts'
import CrewCabinets from './CrewCabinets.tsx'

const line: CrewCabinetLine = { id: 1, space: '玄關', name: '鞋櫃', kind: '系統櫃', form: '高櫃', widthCm: 120, depthCm: 40, heightCm: null, toCeiling: true, door: '平光白', board: '', hardware: '抽屜', interior: '', note: '避開總開關' }
const table: ShareCrewCabinets = { lines: [line], confirmedAt: '2026-12-22T03:00:00Z', version: 2 }

describe('CrewCabinets', () => {
  it('shows sizes, materials and the confirmed version', () => {
    render(<CrewCabinets trade="系統櫃" cabinets={table} changed={false} />)
    for (const text of ['業主已確認', '業主 2026/12/22 確認的第 2 版', '寬 120 × 深 40 cm × 高到頂', '門板：平光白', '五金：抽屜', '備註：避開總開關']) {
      expect(screen.getByText(text)).toBeInTheDocument()
    }
    expect(screen.queryByText(/先不要下料。/)).toBeNull()
  })

  it('lists what this trade makes first and folds the rest', () => {
    const wood: CrewCabinetLine = { ...line, id: 2, space: '客廳', name: '電視櫃', kind: '木作' }
    const wish: CrewCabinetLine = { ...line, id: 3, name: '行李櫃', kind: '業主想加', form: '' }
    const lines = [{ ...line, widthCm: null }, wood]
    const { rerender } = render(<CrewCabinets trade="木工" cabinets={{ ...table, lines }} changed={false} />)
    expect(screen.getByText('業主已確認，你要做 1 座')).toBeInTheDocument()
    const others = screen.getByText('其他人做的 1 座：系統櫃 1').closest('details')
    expect(others).not.toHaveAttribute('open')
    expect(others).toContainElement(screen.getByText('鞋櫃'))
    expect(screen.getByRole('region', { name: '你要做的' })).toHaveTextContent('電視櫃')
    rerender(<CrewCabinets trade="木工" cabinets={{ ...table, lines: [...lines, wish] }} changed={false} />)
    expect(screen.getByRole('region', { name: '還不確定誰做的' })).toHaveTextContent('行李櫃')
  })

  it.each([
    ['廚具', [line]],
    ['系統櫃', [line, { ...line, id: 2, name: '電器櫃', kind: '廚具' as const }]],
    ['系統櫃', [line]],
  ])('folds nothing when it is unclear who makes them (%s)', (trade, lines) => {
    render(<CrewCabinets trade={trade} cabinets={{ ...table, lines }} changed={false} />)
    expect(screen.getByText('鞋櫃')).toBeInTheDocument()
    expect(screen.queryByText(/其他人做的/)).toBeNull()
  })

  it('lists nothing before the client confirms', () => {
    render(<CrewCabinets trade="系統櫃" cabinets={{ lines: [], confirmedAt: null, revising: true }} changed={false} />)
    expect(screen.getByText('業主還沒確認')).toBeInTheDocument()
    expect(screen.queryByText(/單位是公分/)).toBeNull()
  })

  it('keeps the confirmed table while the designer edits, and marks what is still open', () => {
    const { rerender } = render(<CrewCabinets trade="系統櫃" cabinets={{ ...table, revising: true }} changed={false} />)
    expect(screen.getByText(/設計師正在修改，先不要下料。下面還是業主 2026\/12\/22 確認的第 2 版/)).toBeInTheDocument()
    rerender(<CrewCabinets trade="系統櫃" cabinets={{ ...table, lines: [line, { ...line, id: 2, name: '穿鞋椅', depthCm: null }, { ...line, id: 3, name: '展示櫃', checking: true }] }} changed />)
    expect(screen.getByText('業主已確認，2 座待定')).toBeInTheDocument()
    expect(screen.getByText('尺寸還沒定，先不要下料')).toBeInTheDocument()
    expect(screen.getByText('業主有補充，等設計師確認後再下料')).toBeInTheDocument()
  })
})
