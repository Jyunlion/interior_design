import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import StopNoticeBanners from './StopNoticeBanners.tsx'

describe('StopNoticeBanners', () => {
  it('shows each notice with a LINE forward link that carries no share link', () => {
    render(
      <StopNoticeBanners
        caseName="林宅"
        notices={[{ title: '春節停工公告', startsOn: '2099-02-05', endsOn: '2099-02-14', message: '有急事請 LINE 設計師' }]}
      />,
    )
    const banner = screen.getByRole('status', { name: '春節停工公告' })
    expect(banner).toHaveTextContent('有急事請 LINE 設計師')
    const forward = screen.getByRole('link', { name: '用 LINE 轉傳' })
    const text = decodeURIComponent(forward.getAttribute('href')?.split('text=')[1] ?? '')
    expect(text).toContain('春節停工公告：「林宅」')
    expect(text).not.toContain('/s/')
  })

  it('lists affected cases on the crew schedule and renders nothing without notices', () => {
    const { container, rerender } = render(<StopNoticeBanners notices={[]} />)
    expect(container).toBeEmptyDOMElement()
    rerender(<StopNoticeBanners notices={[{ title: '停工公告', startsOn: '2099-02-05', endsOn: '2099-02-05', message: '', caseNames: ['林宅', '陳宅'] }]} />)
    expect(screen.getByText('影響案件：林宅、陳宅')).toBeInTheDocument()
  })

  it('shows the resume day instead of the stop notice once the stop has ended', () => {
    render(
      <StopNoticeBanners
        notices={[{ title: '春節停工公告', startsOn: '2099-02-05', endsOn: '2099-02-14', message: '有急事請 LINE', resumesOn: '2099-02-15', caseNames: ['林宅'] }]}
      />,
    )
    expect(screen.getByText('年後復工：2/15（週日）起進場')).toBeInTheDocument()
    expect(screen.getByText('案件：林宅')).toBeInTheDocument()
    expect(screen.queryByText('有急事請 LINE')).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: '用 LINE 轉傳' })).not.toBeInTheDocument()
  })

  it('says only 復工 when the title is not a new-year notice', () => {
    render(<StopNoticeBanners notices={[{ title: '颱風停工', startsOn: '2099-02-05', endsOn: '2099-02-06', message: '', resumesOn: '2099-02-07' }]} />)
    expect(screen.getByText('復工：2/7（週六）起進場')).toBeInTheDocument()
  })
})
