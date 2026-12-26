import { render, screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import type { MoveInItem } from '../../api/types.ts'
import MoveInDays from './MoveInDays.tsx'

const items: MoveInItem[] = [
  { key: 'internet', name: '網路裝機', on: '2027-03-15', after: { trade: '油漆', endsOn: '2027-03-13' }, bookBy: '2027-02-20', bookWhy: '電信公司要排時間。', why: '插座和牆面好了，才能牽線裝機。', was: '2027-03-10' },
  { key: 'moving', name: '搬家', on: '2027-04-01', byFinish: true, why: '驗收後再搬。' },
  { key: 'furniture', name: '家具進場', why: '打掃乾淨再進。' },
]

describe('MoveInDays', () => {
  it('answers in one line and explains each day inside', () => {
    render(<MoveInDays items={items} today="2027-02-20" />)
    expect(screen.getByRole('heading', { name: '哪天可以搬進來' }).closest('summary')).toHaveTextContent('大約 4/1（四）之後，可以先約網路裝機了')
    const [internet, moving, furniture] = within(screen.getByRole('list')).getAllByRole('listitem')
    expect(internet).toHaveTextContent('網路裝機大約 3/15（一）之後晚了一點，原本說 3/10現在就可以先約電信公司要排時間。油漆排到 3/13（六）。插座和牆面好了，才能牽線裝機。')
    expect(moving).toHaveTextContent('預計 3/31（三）完工。')
    expect(furniture).toHaveTextContent('日期還沒定')
  })

  it('stays away when the designer has not shown it', () => {
    const { container } = render(<MoveInDays items={[]} today="2027-02-20" />)
    expect(container).toBeEmptyDOMElement()
  })
})
