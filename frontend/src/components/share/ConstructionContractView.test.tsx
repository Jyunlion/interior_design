import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ShareConstructionContract } from '../../api/types.ts'
import { sampleContract } from '../../test/contract.ts'
import ConstructionContractView from './ConstructionContractView.tsx'

const sent: ShareConstructionContract = { ...sampleContract, status: 'sent', sentAt: '2026-12-20T01:00:00Z', signableFrom: '2026-12-28', quoteToken: 'quote-tok', latestVersion: 1, latestSigned: false }

function renderView(change: Partial<ShareConstructionContract> = {}) {
  render(
    <MemoryRouter>
      <ConstructionContractView token="tok" contract={{ ...sent, ...change }} questions={{ items: [], canAsk: true }} onUpdated={() => undefined} />
    </MemoryRouter>,
  )
}

const signButton = () => screen.queryByRole('button', { name: '我同意並簽約' })

describe('ConstructionContractView', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-28T02:00:00Z'))
  })
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it('shows the money, the dates and every clause unfolded, and needs a drawn signature', () => {
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    renderView()
    const facts = screen.getByRole('region', { name: '合約重點' })
    expect(facts).toHaveTextContent('合約總價（含稅）NT$ 1,000,000')
    expect(facts).toHaveTextContent('每晚一天 NT$ 1,000')
    expect(facts).toHaveTextContent('驗收後 12 個月')
    expect(document.querySelectorAll('details.contract-clause:not([open])')).toHaveLength(0)
    expect(screen.getByText('設計師請款後 7 天內付款。')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /報價單 第 2 版/ })).toHaveAttribute('href', expect.stringContaining('/s/quote-tok'))
    fireEvent.change(screen.getByLabelText('您的姓名'), { target: { value: '林小姐' } })
    fireEvent.click(signButton()!)
    expect(screen.getByRole('alert')).toHaveTextContent('請在框內簽名')
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('lists every payment open, on its construction stage', () => {
    const retention = { name: '保留款', amount: 50000, after: '' as const, trade: '', retentionMonths: 3 }
    renderView({ facts: { ...sent.facts, installments: [...sent.facts.installments, retention] } })
    const payments = screen.getByRole('region', { name: '付款方式' })
    const stages = [...payments.querySelectorAll('li')]
    expect(stages.map((stage) => stage.textContent)).toEqual([
      '第一期業主確認報價後NT$ 200,000',
      '木作進場木作進場後NT$ 300,000',
      '油漆完成油漆完工後NT$ 300,000',
      '尾款驗收完成後NT$ 200,000',
      '保留款驗收後 3 個月NT$ 50,000',
    ])
    expect(stages[1].querySelector('.trade-icon')).toHaveAttribute('data-shape', 'carpentry')
    expect(payments.querySelector('details')).toBeNull()
  })

  it('says until when to read and hides signing during the review period', () => {
    vi.setSystemTime(new Date('2026-12-27T15:59:00Z'))
    renderView()
    expect(screen.getByText(/審閱期到 12\/27（日），有問題現在就能問。12\/28（一）起在這裡簽名。/)).toBeInTheDocument()
    expect(signButton()).toBeNull()
  })

  it('never says 未約定 about money, only about what the case left open', () => {
    renderView({ facts: { ...sent.facts, finishOn: '', warrantyMonths: 0 }, delayBasisPoints: 0 })
    expect(screen.getAllByText('未約定')).toHaveLength(3)
  })

  it.each([
    [{ quoteOutdated: true }, '報價已經更新，這一版合約不能簽，請等設計師傳新版。'],
    [{ superseded: true, latestVersion: 2, latestToken: 'new' }, '這是舊版，設計師已傳第 2 版，請看新版。'],
    [{ superseded: true, latestVersion: 2, latestToken: 'new', latestSigned: true }, '這是舊版，合約已改用第 2 版。'],
  ])('cannot be signed when %j', (change, text) => {
    renderView(change)
    expect(screen.getByText(text)).toBeInTheDocument()
    expect(signButton()).toBeNull()
  })

  it('keeps the signature and both parties on the signed contract', () => {
    renderView({ status: 'confirmed', confirmedBy: '林小姐', confirmedAt: '2026-12-28T02:00:00Z' })
    expect(screen.getByText(/林小姐 已於 .+ 簽名/)).toBeInTheDocument()
    expect(screen.getByRole('img', { name: '林小姐 的簽名' })).toBeInTheDocument()
    expect(signButton()).toBeNull()
  })
})
