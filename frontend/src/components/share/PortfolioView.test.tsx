import { fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { describe, expect, it } from 'vitest'
import type { PortfolioShare } from '../../api/types.ts'
import { portfolioShare } from '../../test/portfolio.ts'
import PortfolioView from './PortfolioView.tsx'

function open(view: PortfolioShare, path = '/s/tok') {
  render(
    <MemoryRouter initialEntries={[path]}>
      <PortfolioView token="tok" view={view} />
    </MemoryRouter>,
  )
}

describe('PortfolioView', () => {
  it('先看工作室和所有作品，點進去看一個，再看下一個', () => {
    open(portfolioShare())
    expect(screen.getByRole('heading', { level: 1, name: '光合設計' })).toBeInTheDocument()
    expect(screen.getByText('2 個完工作品')).toBeInTheDocument()
    fireEvent.click(within(screen.getByRole('list', { name: '作品' })).getByRole('link', { name: /留給餐桌的光/ }))
    expect(screen.getByRole('heading', { level: 1, name: '留給餐桌的光' })).toBeInTheDocument()
    expect(screen.getByText('餐桌有了窗。')).toBeInTheDocument()
    expect(screen.getByRole('slider', { name: '左右拖曳，比較客廳施工前和完工後' })).toHaveValue('50')
    fireEvent.click(screen.getByRole('link', { name: /下一個作品/ }))
    expect(screen.getByRole('heading', { level: 1, name: '老屋的新浴室' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('link', { name: '看全部 2 個作品' }))
    expect(screen.getByRole('heading', { level: 1, name: '光合設計' })).toBeInTheDocument()
  })

  it('下一步先是填需求，沒有需求連結就打電話', () => {
    open(portfolioShare({ intakeToken: 'intake1' }))
    expect(screen.getByRole('link', { name: '填我家的需求' })).toHaveAttribute('href', '/s/intake1')
  })

  it('沒有需求連結就打電話', () => {
    open(portfolioShare())
    expect(within(screen.getByRole('region', { name: '下一步' })).getByRole('link', { name: '打電話給光合設計' })).toHaveAttribute('href', 'tel:0223456789')
  })

  it('沒有配對的施工前照片放在最後，一定寫明是施工前', () => {
    const [, work] = portfolioShare().works
    open(portfolioShare({ works: [{ ...work, items: [{ photoId: 22, space: '客廳', isBefore: true }, { photoId: 21, space: '客廳' }, { photoId: 23, space: '客廳' }] }] }))
    const finished = screen.getByRole('button', { name: '看大圖：客廳照片 1' })
    const earlier = within(screen.getByRole('region', { name: '施工前' })).getByRole('button', { name: '看大圖：客廳 施工前' })
    expect(finished.compareDocumentPosition(earlier) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    fireEvent.click(earlier)
    expect(within(screen.getByRole('dialog', { name: '看大圖' })).getByText('客廳 施工前')).toBeInTheDocument()
  })

  it('只有一個作品就直接看那個作品', () => {
    open(portfolioShare({ works: portfolioShare().works.slice(1) }))
    expect(screen.getByRole('heading', { level: 1, name: '老屋的新浴室' })).toBeInTheDocument()
    expect(screen.queryByRole('navigation', { name: '其他作品' })).not.toBeInTheDocument()
  })

  it('作品都下架時請對方直接聯絡', () => {
    open(portfolioShare({ works: [] }))
    expect(screen.getByText('作品正在整理，請直接跟設計師聯絡。')).toBeInTheDocument()
  })
})
