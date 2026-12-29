import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { api } from '../api/client.ts'
import { casePageApi } from '../api/casePage.ts'
import { needsApi } from '../api/clientLists.ts'
import { finalDesignApi } from '../api/designSteps.ts'
import { furnishingsApi } from '../api/furnishings.ts'
import { handbookApi } from '../api/handbook.ts'
import { spacesApi } from '../api/spaces.ts'
import { studioLogoApi } from '../api/studioLogo.ts'
import type { Handbook } from '../api/types.ts'
import { cabinetOf, caseSpacesOf, outletOf, spaceOf } from '../test/spaces.ts'
import { stubScreenWidth } from '../test/wideScreen.ts'
import HandbookPage from './HandbookPage.tsx'

const all = { hiddenParts: [], hiddenRooms: [], withOpen: false }
const book: Handbook = { client: all, crew: all, version: 0, content: '', issuedOn: '' }
const spaces = caseSpacesOf([
  spaceOf('主臥', { cabinets: [cabinetOf(21, '衣櫃', 240), cabinetOf(22, '床頭櫃', null)], outlets: [outletOf(31, '床頭', 60)] }),
  spaceOf('次臥', { cabinets: [cabinetOf(23, '書桌', 120, { space: '次臥' })] }),
])

function open() {
  return render(
    <MemoryRouter initialEntries={['/cases/7/handbook']}>
      <Routes>
        <Route path="/cases/:caseId/handbook" element={<HandbookPage />} />
      </Routes>
    </MemoryRouter>,
  )
}

const button = (name: string) => screen.getByRole('button', { name })
const sheets = () => screen.getAllByRole('article').map((sheet) => sheet.getAttribute('aria-label'))

beforeEach(() => {
  stubScreenWidth(1280)
  vi.spyOn(casePageApi, 'getCase').mockResolvedValue({ id: 7, name: '林宅', clientName: '林美華', address: '新北市新店區安康路 8 號' } as Awaited<ReturnType<typeof casePageApi.getCase>>)
  vi.spyOn(spacesApi, 'get').mockResolvedValue(spaces)
  vi.spyOn(furnishingsApi, 'get').mockResolvedValue({ rooms: [] } as unknown as Awaited<ReturnType<typeof furnishingsApi.get>>)
  vi.spyOn(finalDesignApi, 'get').mockResolvedValue({ open: [], unsigned: [], settled: [], absent: [] })
  vi.spyOn(needsApi, 'list').mockResolvedValue({ needs: [{ id: 1, space: '主臥', text: '衣服要掛得下', priority: 'must', status: 'planned', skipReason: '', landings: [{ id: 5, needId: 1, kind: 'cabinet', targetId: 21, space: '主臥', name: '衣櫃', facts: [] }] }] } as unknown as Awaited<ReturnType<typeof needsApi.list>>)
  vi.spyOn(api, 'getStudio').mockResolvedValue({ name: '木光設計', color: '#2a4a42' } as Awaited<ReturnType<typeof api.getStudio>>)
  vi.spyOn(studioLogoApi, 'get').mockResolvedValue({ logo: null })
  vi.spyOn(handbookApi, 'get').mockResolvedValue(book)
  vi.spyOn(handbookApi, 'choose').mockResolvedValue(book)
  vi.stubGlobal('print', vi.fn())
})

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('HandbookPage', () => {
  it('previews the cover, the contents and a sheet per room, and keeps open things off the paper', async () => {
    open()
    await screen.findByRole('article', { name: '封面' })
    expect(sheets()).toEqual(['封面', '這本裡有', '主臥', '次臥'])
    expect(screen.getByText('還有 1 件沒定')).toBeDefined()
    expect(screen.getByText('不會印進去')).toBeDefined()
    fireEvent.click(screen.getByLabelText('還沒定的也印一頁'))
    expect(sheets().at(-1)).toBe('還沒定的')
    expect(screen.getByText('會印在最後一頁')).toBeDefined()
  })

  it('does not call an empty book settled', async () => {
    vi.mocked(spacesApi.get).mockResolvedValue({ ...spaces, spaces: [] })
    open()
    await screen.findByText(/還沒有定下來的內容/)
    expect(screen.queryByText(/都定了/)).toBeNull()
  })

  it('remembers the choices of each reader apart', async () => {
    open()
    await screen.findByRole('article', { name: '封面' })
    fireEvent.click(within(screen.getByRole('group', { name: '放哪些空間' })).getByRole('button', { name: '次臥' }))
    expect(sheets()).toEqual(['封面', '主臥'])
    await waitFor(() => expect(handbookApi.choose).toHaveBeenLastCalledWith(7, { ...all, hiddenRooms: ['次臥'], audience: 'client' }))
    fireEvent.click(button('給師傅'))
    expect(sheets()).toContain('次臥')
    fireEvent.click(within(screen.getByRole('group', { name: '放哪些內容' })).getByRole('button', { name: '開關插座' }))
    await waitFor(() => expect(handbookApi.choose).toHaveBeenLastCalledWith(7, { ...all, hiddenParts: ['outlets'], audience: 'crew' }))
  })

  it('prints where each need went only when asked, and never for crews', async () => {
    const issue = vi.spyOn(handbookApi, 'issue').mockImplementation(async (_, content) => ({ ...book, client: { ...all, withNeeds: true }, version: 1, content, issuedOn: '2026-12-28' }))
    open()
    await screen.findByRole('article', { name: '封面' })
    expect(sheets()).not.toContain('您要的，做在哪裡')
    fireEvent.click(button('列印或存成 PDF'))
    await waitFor(() => expect(window.print).toHaveBeenCalledTimes(1))
    fireEvent.click(screen.getByLabelText('附上業主的需求，寫明做在哪裡'))
    const sheet = within(screen.getByRole('article', { name: '您要的，做在哪裡' }))
    expect(sheet.getByText('衣服要掛得下')).toBeDefined()
    expect(sheet.getByText('主臥 衣櫃')).toBeDefined()
    await waitFor(() => expect(handbookApi.choose).toHaveBeenLastCalledWith(7, { ...all, withNeeds: true, audience: 'client' }))
    fireEvent.click(button('列印或存成 PDF'))
    await waitFor(() => expect(issue).toHaveBeenCalledTimes(2))
    fireEvent.click(button('給師傅'))
    expect(sheets()).not.toContain('您要的，做在哪裡')
    expect(screen.queryByLabelText('附上業主的需求，寫明做在哪裡')).toBeNull()
  })

  it('leaves the client out of the copy for crews', async () => {
    open()
    await screen.findByRole('heading', { name: '林宅' })
    fireEvent.click(button('給師傅'))
    expect(screen.queryByText(/林宅|林美華/)).toBeNull()
    expect(document.title).not.toContain('林')
    expect(screen.getByText(/施工用/)).toBeDefined()
  })

  it('numbers the version before printing, and only again once the content changes', async () => {
    const issue = vi.spyOn(handbookApi, 'issue').mockImplementation(async (_, content) => ({ ...book, version: 1, content, issuedOn: '2026-12-28' }))
    open()
    await screen.findByRole('article', { name: '封面' })
    fireEvent.click(button('列印或存成 PDF'))
    await waitFor(() => expect(window.print).toHaveBeenCalledTimes(1))
    fireEvent.click(button('列印或存成 PDF'))
    await waitFor(() => expect(window.print).toHaveBeenCalledTimes(2))
    expect(issue).toHaveBeenCalledTimes(1)
  })

  it('does not print a version that was not recorded', async () => {
    vi.spyOn(handbookApi, 'issue').mockRejectedValue(new Error('連不上'))
    open()
    await screen.findByRole('article', { name: '封面' })
    fireEvent.click(button('列印或存成 PDF'))
    expect((await screen.findByRole('alert')).textContent).toContain('網路不穩')
    expect(window.print).not.toHaveBeenCalled()
  })

  it('opens the choices from the bottom bar on a phone', async () => {
    stubScreenWidth(390)
    open()
    fireEvent.click(await screen.findByRole('button', { name: '選內容' }))
    const sheet = screen.getByRole('dialog', { name: '選內容' })
    fireEvent.click(within(sheet).getByRole('button', { name: '主臥' }))
    fireEvent.click(within(sheet).getByRole('button', { name: '完成' }))
    expect(sheets()).toEqual(['封面', '次臥'])
  })

  it('points to the space overview when nothing is settled yet', async () => {
    vi.spyOn(spacesApi, 'get').mockResolvedValue(caseSpacesOf([]))
    open()
    expect((await screen.findByRole('link', { name: '去空間總覽' })).getAttribute('href')).toBe('/cases/7/spaces')
    expect((button('列印或存成 PDF') as HTMLButtonElement).disabled).toBe(true)
  })
})
