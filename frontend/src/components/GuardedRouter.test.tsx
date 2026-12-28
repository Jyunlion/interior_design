import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { type ComponentType, lazy, Suspense, useEffect, useState } from 'react'
import { Link, Route, Routes, useNavigate, useSearchParams } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { leaveQuietly } from '../lib/leaving.ts'
import { type Save, useKeepTyping } from '../lib/unsavedEdits.ts'
import GuardedRouter from './GuardedRouter.tsx'
import UnsavedEdits from './UnsavedEdits.tsx'

function Note({ save }: { save?: Save }) {
  const [text, setText] = useState('')
  const { form } = useKeepTyping({ value: text, what: '備註', save })
  return (
    <form ref={form}>
      <input aria-label="備註" value={text} onChange={(event) => setText(event.target.value)} />
    </form>
  )
}

function Case({ save }: { save?: Save }) {
  const [params, setParams] = useSearchParams()
  const navigate = useNavigate()
  const tab = params.get('tab') ?? 'schedule'
  return (
    <>
      <Link to="/">回首頁</Link>
      <Link to="/case#top">到上面</Link>
      <button type="button" onClick={() => setParams({ tab: 'logs' }, { replace: true })}>
        日誌
      </button>
      <button type="button" onClick={() => leaveQuietly(() => navigate('/'))}>
        存好回首頁
      </button>
      <div data-tab-content>{tab === 'schedule' ? <Note save={save} /> : <p>日誌分頁</p>}</div>
    </>
  )
}

async function openCase(save?: Save) {
  render(
    <GuardedRouter>
      <UnsavedEdits page>
        <Routes>
          <Route path="/" element={<Link to="/case">開案件</Link>} />
          <Route path="/case" element={<Case save={save} />} />
        </Routes>
      </UnsavedEdits>
    </GuardedRouter>,
  )
  fireEvent.click(screen.getByRole('link', { name: '開案件' }))
  await screen.findByLabelText('備註')
}

const type = (text: string) => fireEvent.change(screen.getByLabelText('備註'), { target: { value: text } })
const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }))
const asked = () => screen.findByRole('alertdialog', { name: '還沒儲存' })
const phoneBack = () => act(async () => window.history.back())

describe('leaving a page with something typed', () => {
  beforeEach(() => window.history.replaceState(null, '', '/'))
  afterEach(() => vi.restoreAllMocks())

  it('leaves at once when nothing changed', async () => {
    await openCase(vi.fn())
    type('')
    fireEvent.click(screen.getByRole('link', { name: '回首頁' }))
    expect(await screen.findByRole('link', { name: '開案件' })).toBeInTheDocument()
  })

  it('asks on the phone back button, stays with the text, and asks again next time', async () => {
    const save = vi.fn()
    await openCase(save)
    type('先拆舊櫃')
    await phoneBack()
    expect(await asked()).toHaveTextContent('「備註」還沒儲存。')
    await waitFor(() => expect(window.location.pathname).toBe('/case'))
    press('留下')
    expect(screen.queryByRole('alertdialog')).toBeNull()
    expect(screen.getByLabelText('備註')).toHaveValue('先拆舊櫃')
    await phoneBack()
    await asked()
    press('不存')
    expect(await screen.findByRole('link', { name: '開案件' })).toBeInTheDocument()
    expect(window.location.pathname).toBe('/')
    expect(save).not.toHaveBeenCalled()
  })

  it('leaves even when the answer comes before the browser has returned to the page', async () => {
    await openCase(vi.fn())
    type('先拆舊櫃')
    const realGo = window.history.go.bind(window.history)
    const delayed: number[] = []
    const go = vi.spyOn(window.history, 'go').mockImplementation((delta) => void delayed.push(delta ?? 0))
    await phoneBack()
    await asked()
    press('不存')
    go.mockRestore()
    for (const delta of delayed) {
      await act(async () => {
        const landed = new Promise((resolve) => window.addEventListener('popstate', resolve, { once: true }))
        realGo(delta)
        await landed
      })
    }
    expect(await screen.findByRole('link', { name: '開案件' })).toBeInTheDocument()
    expect(window.location.pathname).toBe('/')
  })

  it('saves once and then goes where the designer was going', async () => {
    const save = vi.fn(async () => true)
    await openCase(save)
    type('先拆舊櫃')
    fireEvent.click(screen.getByRole('link', { name: '回首頁' }))
    await asked()
    press('儲存後離開')
    expect(await screen.findByRole('link', { name: '開案件' })).toBeInTheDocument()
    expect(save).toHaveBeenCalledOnce()
  })

  it('stays with the text when saving fails', async () => {
    await openCase(async () => false)
    type('先拆舊櫃')
    fireEvent.click(screen.getByRole('link', { name: '回首頁' }))
    await asked()
    press('儲存後離開')
    expect(await screen.findByText('「備註」還沒存成。先看看哪裡要改。')).toBeInTheDocument()
    press('回去改')
    expect(screen.getByLabelText('備註')).toHaveValue('先拆舊櫃')
    expect(screen.getByLabelText('備註')).toHaveFocus()
  })

  it('does not offer to save what can only be sent', async () => {
    await openCase()
    type('單據看不清楚')
    fireEvent.click(screen.getByRole('link', { name: '回首頁' }))
    expect(await asked()).toHaveTextContent('「備註」寫到一半，還沒送出。')
    expect(screen.queryByRole('button', { name: '儲存後離開' })).toBeNull()
  })

  it('asks before another tab replaces the form, but not for a link inside the page', async () => {
    await openCase(vi.fn())
    type('先拆舊櫃')
    fireEvent.click(screen.getByRole('link', { name: '到上面' }))
    await waitFor(() => expect(window.location.hash).toBe('#top'))
    expect(screen.queryByRole('alertdialog')).toBeNull()
    press('日誌')
    await asked()
    press('不存')
    expect(await screen.findByText('日誌分頁')).toBeInTheDocument()
  })

  it('does not ask when a finished save moves on by itself', async () => {
    await openCase(vi.fn())
    type('先拆舊櫃')
    press('存好回首頁')
    expect(await screen.findByRole('link', { name: '開案件' })).toBeInTheDocument()
  })
})

function LateAddressTidy() {
  const navigate = useNavigate()
  useEffect(() => {
    const tidy = () => void navigate('/late', { replace: true })
    window.addEventListener('popstate', tidy)
    return () => window.removeEventListener('popstate', tidy)
  }, [navigate])
  return <p>晚一步載入的分頁</p>
}

describe('a page that tidies its address late', () => {
  beforeEach(() => window.history.replaceState(null, '', '/'))

  it('does not take over the page the phone went back to', async () => {
    render(
      <GuardedRouter>
        <Routes>
          <Route path="/" element={<Link to="/late?visit=meet">約見面</Link>} />
          <Route path="/late" element={<LateAddressTidy />} />
        </Routes>
      </GuardedRouter>,
    )
    fireEvent.click(screen.getByRole('link', { name: '約見面' }))
    await screen.findByText('晚一步載入的分頁')
    await phoneBack()
    expect(await screen.findByRole('link', { name: '約見面' })).toBeInTheDocument()
    expect(window.location.pathname).toBe('/')
  })

  it('does not take the address of the page a link is opening', async () => {
    let arrive: (page: { default: ComponentType }) => void = () => {}
    const Slow = lazy(() => new Promise<{ default: ComponentType }>((resolve) => (arrive = resolve)))
    render(
      <GuardedRouter>
        <Suspense fallback={null}>
          <Routes>
            <Route path="/" element={<TidiesWhenAsked />} />
            <Route path="/slow" element={<Slow />} />
          </Routes>
        </Suspense>
      </GuardedRouter>,
    )
    fireEvent.click(screen.getByRole('link', { name: '慢慢開' }))
    act(() => void window.dispatchEvent(new Event('tidy')))
    await act(async () => arrive({ default: () => <p>開好了</p> }))
    expect(await screen.findByText('開好了')).toBeInTheDocument()
    expect(window.location.pathname).toBe('/slow')
  })
})

function TidiesWhenAsked() {
  const navigate = useNavigate()
  useEffect(() => {
    const tidy = () => void navigate('/?tidy', { replace: true })
    window.addEventListener('tidy', tidy)
    return () => window.removeEventListener('tidy', tidy)
  }, [navigate])
  return <Link to="/slow">慢慢開</Link>
}

describe('an answer that arrives after the page was left', () => {
  beforeEach(() => window.history.replaceState(null, '', '/'))

  const answers: (() => void)[] = []
  const answer = () => act(async () => answers.splice(0).forEach((arrive) => arrive()))

  function Creates({ replace }: { replace: boolean }) {
    const navigate = useNavigate()
    const create = async () => {
      await new Promise<void>((arrive) => answers.push(arrive))
      void navigate('/made/1', { replace })
      await new Promise<void>((arrive) => answers.push(arrive))
      void navigate('/made/2', { replace })
    }
    return (
      <button type="button" onClick={() => void create()}>
        新增
      </button>
    )
  }

  const open = async (replace: boolean) => {
    render(
      <GuardedRouter>
        <Routes>
          <Route path="/" element={<Link to="/new">去新增</Link>} />
          <Route path="/new" element={<Creates replace={replace} />} />
          <Route path="/made/:id" element={<p>新的那一份</p>} />
        </Routes>
      </GuardedRouter>,
    )
    fireEvent.click(screen.getByRole('link', { name: '去新增' }))
    fireEvent.click(await screen.findByRole('button', { name: '新增' }))
  }

  it.each([['opens a page', false], ['replaces the page', true]])('leaves her where she went when it %s', async (_, replace) => {
    await open(replace)
    await phoneBack()
    await screen.findByRole('link', { name: '去新增' })
    await answer()
    expect(window.location.pathname).toBe('/')
    expect(screen.getByRole('link', { name: '去新增' })).toBeInTheDocument()
  })

  it('still goes on from the address the page gave itself', async () => {
    await open(true)
    await answer()
    await screen.findByText('新的那一份')
    expect(window.location.pathname).toBe('/made/1')
    await answer()
    await waitFor(() => expect(window.location.pathname).toBe('/made/2'))
  })
})
