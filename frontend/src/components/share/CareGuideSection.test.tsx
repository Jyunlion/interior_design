import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import CareGuideSection from './CareGuideSection.tsx'

describe('CareGuideSection', () => {
  it('lists each trade collapsed and expands its tips on tap', () => {
    render(
      <CareGuideSection
        guides={[
          { trade: '防水/浴室', tips: ['洗澡後開抽風機通風。', '排水孔毛髮定期清理。'] },
          { trade: '水電', tips: ['跳電反覆發生請報修。'] },
        ]}
      />,
    )
    expect(screen.getByRole('heading', { name: '保養與使用須知' })).toBeInTheDocument()
    const bathroom = screen.getByText('防水/浴室').closest('details')
    const electric = screen.getByText('水電').closest('details')
    expect(bathroom).not.toHaveAttribute('open')
    expect(electric).not.toHaveAttribute('open')
    fireEvent.click(screen.getByText('防水/浴室'))
    expect(bathroom).toHaveAttribute('open')
    expect(screen.getByText('排水孔毛髮定期清理。')).toBeInTheDocument()
  })

  it('renders nothing when no trade of the case has a guide', () => {
    const { container } = render(<CareGuideSection guides={[]} />)
    expect(container).toBeEmptyDOMElement()
  })
})
