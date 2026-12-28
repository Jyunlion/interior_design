import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import GuardedRouter from '../components/GuardedRouter.tsx'
import LeaveChecksPage from './LeaveChecksPage.tsx'

const lists = [
  { trade: '每個工種', lines: ['水關了'], example: true },
  { trade: '最後離開的人', lines: ['門鎖了'], example: true },
  { trade: '油漆', lines: ['蓋子蓋緊'], example: true },
]

let saved: unknown[]

beforeEach(() => {
  saved = []
  vi.stubGlobal('fetch', vi.fn((_url: string, init?: RequestInit) => {
    const body = init?.body ? (JSON.parse(String(init.body)) as { lists: object[] }) : null
    if (body) {
      saved.push(body)
    }
    return Promise.resolve(new Response(JSON.stringify(body ? body.lists.map((list) => ({ ...list, example: false })) : lists), { status: 200, headers: { 'Content-Type': 'application/json' } }))
  }))
})

afterEach(() => vi.unstubAllGlobals())

describe('離開前要看的地方', () => {
  it('共用的兩列不能改名，只能改項目；各工種照舊', async () => {
    render(
      <GuardedRouter>
        <LeaveChecksPage />
      </GuardedRouter>,
    )
    fireEvent.click(await screen.findByRole('button', { name: /^最後離開的人/ }))
    const editor = document.querySelector('form') as HTMLFormElement
    expect(within(editor).queryByLabelText('工種')).toBeNull()
    expect(within(editor).getByText('還有別的師傅在的時候，只問最後離開的人。')).toBeVisible()
    expect(within(editor).getByRole('button', { name: '刪除這一列：最後離開的人' })).toBeVisible()
    fireEvent.change(within(editor).getByDisplayValue('門鎖了'), { target: { value: '大門和頂樓門鎖了' } })
    fireEvent.click(within(editor).getByRole('button', { name: '儲存' }))
    await waitFor(() => expect(saved).toHaveLength(1))
    expect(saved[0]).toEqual({ lists: [{ trade: '每個工種', lines: ['水關了'] }, { trade: '最後離開的人', lines: ['大門和頂樓門鎖了'] }, { trade: '油漆', lines: ['蓋子蓋緊'] }] })
    fireEvent.click(screen.getByRole('button', { name: /^油漆/ }))
    expect(await screen.findByLabelText('工種')).toHaveValue('油漆')
  })
})
