import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { stubScreenWidth } from '../test/wideScreen.ts'
import { MemoryRouter, Route, Routes } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Portfolio, PortfolioSource } from '../api/types.ts'
import { serveJson } from '../test/inspirations.ts'
import { portfolioLink, portfolioOf, portfolioSource, portfolioWork } from '../test/portfolio.ts'
import PortfolioPages from './PortfolioPages.tsx'

type Served = { portfolio?: Portfolio; source?: PortfolioSource; intakes?: unknown[] }

function serve({ portfolio = portfolioOf([]), source = portfolioSource(), intakes = [] }: Served = {}) {
  return serveJson(({ method, url }) => {
    if (url.endsWith('/portfolio-source')) {
      return source
    }
    if (url.endsWith('/client-intakes')) {
      return intakes
    }
    if (url.endsWith('/publish')) {
      return portfolioWork(1, method === 'DELETE' ? { published: false, visible: false } : {})
    }
    if (url.endsWith('/consent')) {
      return portfolioWork(1, { visible: false, consent: { state: 'withdrawn', on: '2026-12-20' } })
    }
    if (url.endsWith('/sends')) {
      return portfolioLink(9, { intakeId: 4, name: '張小姐' })
    }
    if (url.endsWith('/portfolio/link')) {
      return method === 'POST' ? portfolioLink(1) : undefined
    }
    if (url.endsWith('/portfolio/order')) {
      return portfolio.works
    }
    if (url.includes('/portfolio/works')) {
      return portfolio.works.find(({ id }) => url.endsWith(`/${id}`)) ?? portfolioWork(1, { title: '有光的家' })
    }
    return portfolio
  })
}

function open(path: string) {
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/catalog/portfolio/*" element={<PortfolioPages />} />
      </Routes>
    </MemoryRouter>,
  )
}

afterEach(() => vi.unstubAllGlobals())

describe('作品集', () => {
  it('列出作品，沒公開的標出原因，可以換順序', async () => {
    const sent = serve({ portfolio: portfolioOf([portfolioWork(1), portfolioWork(2, { visible: false, published: false })]) })
    open('/catalog/portfolio')
    const works = await screen.findByRole('list', { name: '作品' })
    expect(within(works).getByText('草稿')).toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent('1 個公開中')
    fireEvent.click(screen.getByRole('button', { name: '排順序' }))
    fireEvent.click(screen.getByRole('button', { name: '「作品2」往前' }))
    await waitFor(() => expect(sent.find(({ method }) => method === 'PUT')?.body).toEqual({ workIds: [2, 1] }))
  })

  it('傳作品集不浮在作品上：手機在導覽上方，電腦在標題那一列', async () => {
    serve({ portfolio: portfolioOf([portfolioWork(1)]) })
    open('/catalog/portfolio')
    expect((await screen.findByRole('button', { name: '傳作品集' })).closest('.library-bar')).not.toBeNull()
    cleanup()
    stubScreenWidth(1280)
    open('/catalog/portfolio')
    expect((await screen.findByRole('button', { name: '傳作品集' })).closest('.inspirations__count')).not.toBeNull()
  })

  it('還沒有作品時只有一個主要動作', async () => {
    serve()
    open('/catalog/portfolio')
    expect(await screen.findByRole('link', { name: '＋ 新作品' })).toHaveAttribute('href', '/catalog/portfolio/new')
    expect(screen.queryByRole('button', { name: '傳作品集' })).not.toBeInTheDocument()
  })
})

describe('傳作品集', () => {
  const works = [portfolioWork(1), portfolioWork(2), portfolioWork(3, { visible: false, published: false })]

  it('給新客準備連結，沒挑作品就是全部', async () => {
    const sent = serve({ portfolio: portfolioOf(works) })
    open('/catalog/portfolio?send=new')
    fireEvent.change(await screen.findByLabelText('稱呼'), { target: { value: '張小姐' } })
    expect(screen.getByText('全部 2 個作品')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '準備連結' }))
    const line = await screen.findByRole('link', { name: '傳到 LINE' })
    expect(sent.find(({ method }) => method === 'POST')?.body).toEqual({ intakeId: 0, label: '張小姐', workIds: [] })
    expect(decodeURIComponent(line.getAttribute('href') ?? '')).toContain('張小姐您好')
  })

  it('只傳挑好的作品，一個都不留就不能傳', async () => {
    const sent = serve({ portfolio: portfolioOf(works) })
    open('/catalog/portfolio?send=new')
    fireEvent.click(await screen.findByRole('button', { name: '挑作品' }))
    const choices = screen.getByRole('list', { name: '要傳的作品' })
    fireEvent.click(within(choices).getByRole('button', { name: '作品1' }))
    fireEvent.click(within(choices).getByRole('button', { name: '作品2' }))
    fireEvent.click(screen.getByRole('button', { name: '準備連結' }))
    expect(await screen.findByText('請至少留一個作品')).toBeInTheDocument()
    fireEvent.click(within(choices).getByRole('button', { name: '作品2' }))
    fireEvent.click(screen.getByRole('button', { name: '準備連結' }))
    await screen.findByRole('link', { name: '傳到 LINE' })
    expect(sent.find(({ method }) => method === 'POST')?.body).toMatchObject({ workIds: [2] })
  })

  it('傳過的新客看得到打開幾次，再傳的文字說是再傳一次', async () => {
    const intake = { id: 4, label: '張小姐', contactName: '', status: 'waiting' }
    serve({ portfolio: portfolioOf(works, { sends: [portfolioLink(9, { intakeId: 4, name: '張小姐', openCount: 2, lastOpenedAt: '2026-12-11T02:00:00Z' })] }), intakes: [intake] })
    open('/catalog/portfolio?send=4')
    expect(await screen.findByText('作品集看過 2 次，12/11 10:00')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '準備連結' }))
    const line = await screen.findByRole('link', { name: '傳到 LINE' })
    expect(decodeURIComponent(line.getAttribute('href') ?? '')).toContain('張小姐您好，再傳一次我們的作品集')
  })

  it('不指定人的連結要確認後才停用', async () => {
    const sent = serve({ portfolio: portfolioOf(works, { link: portfolioLink(1) }) })
    open('/catalog/portfolio?send=0')
    fireEvent.click(await screen.findByRole('button', { name: '停用連結' }))
    expect(sent.some(({ method }) => method === 'DELETE')).toBe(false)
    fireEvent.click(screen.getByRole('button', { name: '確定停用' }))
    expect(await screen.findByRole('button', { name: '準備連結' })).toBeInTheDocument()
    expect(sent.some(({ method, url }) => method === 'DELETE' && url.endsWith('/portfolio/link'))).toBe(true)
  })
})

describe('作品編輯', () => {
  it('業主同意過的案件：照片先挑好，寫名稱就能發布', async () => {
    const sent = serve()
    open('/catalog/portfolio/new?case=7')
    const photos = await screen.findByRole('list', { name: '作品照片' })
    expect(within(photos).getByRole('button', { name: '照片 1，封面 客廳，有施工前' })).toBeInTheDocument()
    expect(screen.getByLabelText('作品名稱')).toHaveValue('')
    fireEvent.click(screen.getByRole('button', { name: '發布' }))
    expect(await screen.findByText('請先寫作品名稱')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '用「信義區 28 坪」' }))
    fireEvent.click(screen.getByRole('button', { name: '發布' }))
    await waitFor(() => expect(sent.some(({ url }) => url.endsWith('/publish'))).toBe(true))
    const created = sent.find(({ method, url }) => method === 'POST' && url.endsWith('/portfolio/works'))
    expect(created?.body).toMatchObject({ caseId: 7, title: '信義區 28 坪', items: [{ photo: { casePhotoId: 102 }, before: { casePhotoId: 101 }, cover: true }, { photo: { casePhotoId: 103 }, before: null }] })
  })

  it('沒有同意紀錄時，要記下誰、哪天、怎麼同意才發布', async () => {
    const sent = serve({ source: portfolioSource({ consent: { state: 'unknown' } }) })
    open('/catalog/portfolio/new?case=7')
    expect(await screen.findByText('還沒有業主同意公開的紀錄')).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('作品名稱'), { target: { value: '有光的家' } })
    fireEvent.click(screen.getByRole('button', { name: '發布' }))
    expect(await screen.findByText('請記下誰同意公開、哪一天、怎麼同意')).toBeInTheDocument()
    expect(sent.some(({ method }) => method === 'POST')).toBe(false)
    fireEvent.change(screen.getByLabelText('誰同意的'), { target: { value: '王先生' } })
    fireEvent.change(screen.getByLabelText('哪一天'), { target: { value: '2026-11-30' } })
    fireEvent.click(screen.getByRole('button', { name: '電話' }))
    fireEvent.click(screen.getByRole('button', { name: '發布' }))
    await waitFor(() => expect(sent.find(({ url }) => url.endsWith('/publish'))?.body).toEqual({ agreedBy: '王先生', agreedOn: '2026-11-30', agreedHow: 'phone' }))
  })

  it('業主不同意就不能發布，但草稿可以存', async () => {
    const sent = serve({ source: portfolioSource({ consent: { state: 'declined', on: '2026-12-01' } }) })
    open('/catalog/portfolio/new?case=7')
    fireEvent.change(await screen.findByLabelText('作品名稱'), { target: { value: '有光的家' } })
    fireEvent.click(screen.getByRole('button', { name: '發布' }))
    expect(await screen.findByText('業主不同意公開，不能發布')).toBeInTheDocument()
    expect(screen.queryByLabelText('誰同意的')).not.toBeInTheDocument()
    expect(sent.some(({ method }) => method === 'POST')).toBe(false)
    fireEvent.click(screen.getByRole('button', { name: '先存草稿' }))
    await waitFor(() => expect(sent.some(({ method }) => method === 'POST')).toBe(true))
    expect(sent.some(({ url }) => url.endsWith('/publish'))).toBe(false)
  })

  it('業主收回同意要再確認一次，確認後變成不能公開', async () => {
    serve({ portfolio: portfolioOf([portfolioWork(1)]) })
    open('/catalog/portfolio/1')
    fireEvent.click(await screen.findByRole('button', { name: '業主收回同意' }))
    fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: '確定下架' }))
    expect(await screen.findByText('2026/12/20 業主收回同意')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '業主後來同意了' })).toBeInTheDocument()
  })

  it('照片可以設封面和拿掉，成品頁照著變', async () => {
    serve()
    open('/catalog/portfolio/new?case=7')
    fireEvent.click(await screen.findByRole('button', { name: '照片 2' }))
    fireEvent.click(screen.getByRole('button', { name: '設成封面' }))
    fireEvent.click(screen.getByRole('button', { name: '主臥' }))
    fireEvent.click(screen.getByRole('button', { name: '好了' }))
    expect(screen.getByRole('button', { name: '照片 2，封面 主臥' })).toHaveTextContent('封面 主臥')
    fireEvent.click(screen.getByRole('button', { name: '照片 1，客廳，有施工前' }))
    fireEvent.click(screen.getByRole('button', { name: '不放這張' }))
    expect(screen.queryByRole('button', { name: /有施工前/ })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '看成品' }))
    expect(screen.getByRole('heading', { name: '作品名稱' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '回去編輯' }))
    expect(screen.getByLabelText('作品名稱')).toBeInTheDocument()
  })

  it('草稿記得誰同意的，再打開還在，但不算已經同意', async () => {
    const draft = { agreedBy: '王先生', agreedOn: '2026-11-30', agreedHow: 'line' as const }
    const sent = serve({ portfolio: portfolioOf([portfolioWork(1, { published: false, visible: false, consent: { state: 'unknown' }, agreementDraft: draft })]) })
    open('/catalog/portfolio/1')
    expect(await screen.findByLabelText('誰同意的')).toHaveValue('王先生')
    expect(screen.getByLabelText('哪一天')).toHaveValue('2026-11-30')
    expect(screen.getByText('這筆同意在發布時記下')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '電話' }))
    fireEvent.click(screen.getByRole('button', { name: '先存草稿' }))
    await waitFor(() => expect(sent.find(({ method }) => method === 'PUT')?.body).toMatchObject({ agreementDraft: { ...draft, agreedHow: 'phone' } }))
    expect(sent.some(({ url }) => url.endsWith('/publish'))).toBe(false)
  })

  it('沒動過同意欄位時，存草稿不留下空的紀錄', async () => {
    const sent = serve({ source: portfolioSource({ consent: { state: 'unknown' } }) })
    open('/catalog/portfolio/new?case=7')
    fireEvent.change(await screen.findByLabelText('作品名稱'), { target: { value: '有光的家' } })
    fireEvent.click(screen.getByRole('button', { name: '先存草稿' }))
    await waitFor(() => expect(sent.find(({ method }) => method === 'POST')?.body).toMatchObject({ agreementDraft: null }))
  })

  it('照片標成施工前，配一張完工照變成對照，也能拆開', async () => {
    serve()
    open('/catalog/portfolio/new?case=7')
    fireEvent.click(await screen.findByRole('button', { name: '照片 1，封面 客廳，有施工前' }))
    fireEvent.click(screen.getByRole('button', { name: '拆開這組對照' }))
    fireEvent.click(screen.getByRole('button', { name: '好了' }))
    fireEvent.click(screen.getByRole('button', { name: '照片 3' }))
    fireEvent.click(screen.getByRole('button', { name: '施工前' }))
    expect(screen.getByRole('button', { name: '設成封面' })).toBeDisabled()
    fireEvent.click(screen.getByRole('button', { name: '和第 1 張（客廳）做成對照' }))
    expect(screen.getByRole('dialog', { name: '照片 1，封面 客廳，有施工前' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '好了' }))
    expect(screen.getByRole('button', { name: '照片 2，施工前 客廳' })).toHaveTextContent('施工前 客廳')
  })
})
