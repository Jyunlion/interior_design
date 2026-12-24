import { render, screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import type { ShareCrewSelection } from '../../api/types.ts'
import CrewSelections from './CrewSelections.tsx'

const tile: ShareCrewSelection = { location: '客浴', item: '地磚', spec: '霧面灰 60x60', note: '錯縫 1/3', photoIds: [4], waiting: false }
const wall: ShareCrewSelection = { location: '主浴', item: '壁磚', photoIds: [], waiting: true }

describe('CrewSelections', () => {
  it('shows what the client confirmed and tells the crew to hold the rest', () => {
    render(<CrewSelections token="tok" selections={[wall, tile]} />)
    const section = screen.getByRole('region', { name: '業主選定的材料' })
    expect(section.querySelector('details')).not.toHaveAttribute('open')
    expect(within(section).getByText('1 項先不要施作')).toBeTruthy()
    const [waiting, confirmed] = within(section).getAllByRole('listitem')
    expect(waiting).toHaveTextContent('主浴・壁磚待確認還在等業主確認，先不要施作')
    expect(confirmed).toHaveTextContent('客浴・地磚業主已選定霧面灰 60x60錯縫 1/3')
    expect(within(confirmed).getByAltText('客浴・地磚 樣品照片')).toHaveAttribute('src', expect.stringContaining('/api/share/tok/photos/4'))
  })

  it('holds a confirmed style whose price difference is not signed yet', () => {
    render(<CrewSelections token="tok" selections={[{ ...tile, priceUnsigned: true }]} />)
    expect(screen.getByText('1 項先不要施作')).toBeTruthy()
    const [row] = screen.getAllByRole('listitem')
    expect(row).toHaveTextContent('客浴・地磚價錢還沒簽款式定了，價錢還沒簽，先等設計師通知霧面灰 60x60')
    expect(row).not.toHaveTextContent('業主已選定')
    expect(row).not.toHaveTextContent('NT$')
  })

  it('says which surfaces a confirmed material covers', () => {
    render(<CrewSelections token="tok" selections={[{ ...tile, surfaces: ['客浴 地板', '客浴 牆面（不含腰帶）'] }]} />)
    expect(screen.getByRole('listitem')).toHaveTextContent('霧面灰 60x60用在：客浴 地板、客浴 牆面（不含腰帶）')
  })

  it('shows the count and disappears without selections', () => {
    const { rerender, container } = render(<CrewSelections token="tok" selections={[tile]} />)
    expect(screen.getByText('1 項')).toBeTruthy()
    rerender(<CrewSelections token="tok" selections={[]} />)
    expect(container).toBeEmptyDOMElement()
  })
})
