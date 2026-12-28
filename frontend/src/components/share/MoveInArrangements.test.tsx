import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { MoveInArrangement } from '../../api/types.ts'
import MoveInArrangements from './MoveInArrangements.tsx'

const gas: MoveInArrangement = { key: 'gas', name: '申請開通瓦斯', why: '瓦斯公司要派人來。', by: '2027-02-20' }
const appliances: MoveInArrangement = { key: 'appliances', name: '約家電送到家', by: '2027-03-03', clientItems: ['雙門冰箱'] }
const cleaning: MoveInArrangement = { key: 'cleaning', name: '約入住前打掃', by: '2027-03-03', doneOn: '2027-02-18', doneFor: '2027-03-10' }

function show(arrangements: MoveInArrangement[], movingOn = '2027-03-17', answer: () => Response = () => new Response('{}', { headers: { 'Content-Type': 'application/json' } })) {
  const fetch = vi.fn((_url: RequestInfo | URL, _init?: RequestInit) => Promise.resolve(answer()))
  vi.stubGlobal('fetch', fetch)
  const onUpdated = vi.fn()
  const view = render(<MoveInArrangements token="tok" arrangements={arrangements} movingOn={movingOn} today="2027-02-20" onUpdated={onUpdated} />)
  return { fetch, onUpdated, container: view.container }
}

describe('MoveInArrangements', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('says what is left and by when, as advice', () => {
    show([gas, appliances, cleaning])
    expect(screen.getByRole('heading', { name: '搬進來之前要辦的事' }).closest('summary')).toHaveTextContent('還有 2 件，1 件現在就辦')
    const [first, second, third] = within(screen.getByRole('list')).getAllByRole('listitem')
    expect(first).toHaveTextContent('申請開通瓦斯建議現在就辦瓦斯公司要派人來。')
    expect(second).toHaveTextContent('建議最晚 3/3（三）「雙門冰箱」列在 您自備的物品')
    expect(third).toHaveTextContent('✓ 2/18 辦好您打勾時搬家是 3/10，現在是 3/17。')
    expect(screen.getByText(/不是規定/)).toBeInTheDocument()
  })

  it('ticks one line at a time for everyone on the link', async () => {
    const { fetch, onUpdated } = show([gas, cleaning])
    fireEvent.click(screen.getByRole('checkbox', { name: /申請開通瓦斯/ }))
    await waitFor(() => expect(onUpdated).toHaveBeenCalledTimes(1))
    fireEvent.click(screen.getByRole('button', { name: '已經確認過了' }))
    await waitFor(() => expect(onUpdated).toHaveBeenCalledTimes(2))
    expect(fetch.mock.calls.map(([url, init]) => [url, JSON.parse(String(init?.body))])).toEqual([
      ['/api/share/tok/move-in-arrangements', { key: 'gas', done: true, movingOn: '2027-03-17' }],
      ['/api/share/tok/move-in-arrangements', { key: 'cleaning', done: true, movingOn: '2027-03-17' }],
    ])
  })

  it('takes the tick back when it was not saved', async () => {
    show([gas], '2027-03-17', () => new Response(JSON.stringify({ error: 'invalid', message: '這一項已經不在清單上，請重新整理頁面' }), { status: 400, headers: { 'Content-Type': 'application/json' } }))
    fireEvent.click(screen.getByRole('checkbox', { name: /申請開通瓦斯/ }))
    expect(await screen.findByText('這一項已經不在清單上，請重新整理頁面')).toBeInTheDocument()
    expect(screen.getByRole('checkbox', { name: /申請開通瓦斯/ })).not.toBeChecked()
  })

  it('stays away without a moving day, and says when all is done', () => {
    expect(show([gas], '').container).toBeEmptyDOMElement()
    show([{ ...gas, doneOn: '2027-02-19' }])
    expect(screen.getByText('都辦好了')).toBeInTheDocument()
  })
})
