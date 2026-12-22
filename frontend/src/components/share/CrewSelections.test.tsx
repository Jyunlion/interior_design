import { render, screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import type { ShareCrewSelection } from '../../api/types.ts'
import CrewSelections from './CrewSelections.tsx'

const tile: ShareCrewSelection = { location: '客浴', item: '地磚', spec: '霧面灰 60x60', note: '錯縫 1/3', photoIds: [4], waiting: false }
const wall: ShareCrewSelection = { location: '主浴', item: '壁磚', photoIds: [], waiting: true }

describe('CrewSelections', () => {
  it('shows what the client confirmed and tells the crew to hold the rest', () => {
    render(<CrewSelections token="tok" selections={[wall, tile]} done={false} />)
    const section = screen.getByRole('region', { name: '業主選定的材料' })
    expect(section.querySelector('details')).toHaveAttribute('open')
    expect(within(section).getByText('1 項先不要施作')).toBeTruthy()
    const [waiting, confirmed] = within(section).getAllByRole('listitem')
    expect(waiting).toHaveTextContent('主浴・壁磚待確認還在等業主確認，先不要施作')
    expect(confirmed).toHaveTextContent('客浴・地磚業主已確認霧面灰 60x60錯縫 1/3')
    expect(within(confirmed).getByAltText('客浴・地磚 樣品照片')).toHaveAttribute('src', expect.stringContaining('/api/share/tok/photos/4'))
  })

  it('folds after the work is done and disappears without selections', () => {
    const { rerender, container } = render(<CrewSelections token="tok" selections={[tile]} done />)
    expect(container.querySelector('details')).not.toHaveAttribute('open')
    expect(screen.getByText('1 項')).toBeTruthy()
    rerender(<CrewSelections token="tok" selections={[]} done={false} />)
    expect(container).toBeEmptyDOMElement()
  })
})
