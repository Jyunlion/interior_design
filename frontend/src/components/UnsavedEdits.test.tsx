import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { useRef, useState } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { useGuardedSend, useUnsavedEdit } from '../lib/unsavedEdits.ts'
import ShareActions from './ShareActions.tsx'
import UnsavedEdits from './UnsavedEdits.tsx'

type EditorProps = { what: string; onSave: (text: string) => Promise<boolean> }

function Editor({ what, onSave }: EditorProps) {
  const [saved, setSaved] = useState('60')
  const [text, setText] = useState('60')
  const form = useRef<HTMLDivElement>(null)

  async function save() {
    const done = await onSave(text)
    if (done) {
      setSaved(text)
    }
    return done
  }

  useUnsavedEdit({ dirty: text !== saved, what, save, element: form })
  return (
    <div ref={form}>
      <input aria-label={what} value={text} onChange={(event) => setText(event.target.value)} />
    </div>
  )
}

function SendButton({ name, onSend }: { name: string; onSend: () => void }) {
  const send = useGuardedSend(onSend)
  return (
    <button type="button" onClick={() => send()}>
      {name}
    </button>
  )
}

const type = (what: string, text: string) => fireEvent.change(screen.getByLabelText(what), { target: { value: text } })
const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }))

describe('UnsavedEdits', () => {
  it('sends at once when nothing is unsaved', () => {
    const send = vi.fn()
    render(
      <UnsavedEdits>
        <Editor what="衣櫃" onSave={vi.fn()} />
        <SendButton name="傳" onSend={send} />
      </UnsavedEdits>,
    )
    press('傳')
    expect(send).toHaveBeenCalledOnce()
    expect(screen.queryByRole('alertdialog')).toBeNull()
  })

  it('names what is unsaved and sends only after it is stored', async () => {
    const steps: string[] = []
    render(
      <UnsavedEdits>
        <Editor what="衣櫃" onSave={async (text) => steps.push(`save ${text}`) > 0} />
        <Editor what="鞋櫃" onSave={async (text) => steps.push(`save ${text}`) > 0} />
        <SendButton name="傳" onSend={() => steps.push('send')} />
      </UnsavedEdits>,
    )
    type('衣櫃', '90')
    type('鞋櫃', '120')
    press('傳')
    expect(screen.getByRole('alertdialog', { name: '還沒儲存' })).toHaveTextContent('「衣櫃」、「鞋櫃」改了還沒儲存。現在傳，對方看到的會是改之前的內容。')
    expect(steps).toEqual([])
    press('儲存後再傳')
    await waitFor(() => expect(steps).toEqual(['save 90', 'save 120', 'send']))
    expect(screen.queryByRole('alertdialog')).toBeNull()
  })

  it('keeps the typing and sends nothing when the designer waits', () => {
    const send = vi.fn()
    const save = vi.fn()
    render(
      <UnsavedEdits>
        <Editor what="衣櫃" onSave={save} />
        <SendButton name="傳" onSend={send} />
      </UnsavedEdits>,
    )
    type('衣櫃', '90')
    press('傳')
    press('先不傳')
    expect(screen.getByLabelText('衣櫃')).toHaveValue('90')
    expect(screen.queryByRole('alertdialog')).toBeNull()
    expect(send).not.toHaveBeenCalled()
    expect(save).not.toHaveBeenCalled()
  })

  it('leads back to the field when it cannot be stored', async () => {
    const send = vi.fn()
    render(
      <UnsavedEdits>
        <Editor what="衣櫃" onSave={async () => false} />
        <SendButton name="傳" onSend={send} />
      </UnsavedEdits>,
    )
    type('衣櫃', '90')
    press('傳')
    press('儲存後再傳')
    expect(await screen.findByText('「衣櫃」還沒存成，也還沒傳出去。先看看哪裡要改。')).toBeInTheDocument()
    await waitFor(() => expect(screen.getByRole('button', { name: '回去改' })).toHaveFocus())
    press('回去改')
    expect(screen.getByLabelText('衣櫃')).toHaveFocus()
    expect(screen.getByLabelText('衣櫃')).toHaveValue('90')
    expect(send).not.toHaveBeenCalled()
  })

  it('stops a LINE link and asks for a second tap, because the message may have changed', async () => {
    const shared = vi.fn()
    render(
      <UnsavedEdits>
        <Editor what="衣櫃" onSave={async () => true} />
        <ShareActions token="t1" message="請看" onShared={shared} />
      </UnsavedEdits>,
    )
    type('衣櫃', '90')
    expect(fireEvent.click(screen.getByRole('link', { name: '傳到 LINE' }))).toBe(false)
    expect(shared).not.toHaveBeenCalled()
    press('儲存後再傳')
    expect(await screen.findByText('已儲存。再按一次就能傳了。')).toBeInTheDocument()
    press('知道了')
    fireEvent.click(screen.getByRole('link', { name: '傳到 LINE' }))
    expect(shared).toHaveBeenCalledOnce()
  })

  it('keeps one row from stopping another, while the page around them knows both', () => {
    const row = vi.fn()
    const page = vi.fn()
    render(
      <UnsavedEdits>
        <UnsavedEdits>
          <Editor what="水電" onSave={vi.fn()} />
        </UnsavedEdits>
        <UnsavedEdits>
          <SendButton name="傳給木作" onSend={row} />
        </UnsavedEdits>
        <SendButton name="全部傳" onSend={page} />
      </UnsavedEdits>,
    )
    type('水電', '90')
    press('傳給木作')
    expect(row).toHaveBeenCalledOnce()
    press('全部傳')
    expect(page).not.toHaveBeenCalled()
    expect(screen.getByRole('alertdialog')).toHaveTextContent('「水電」')
  })
})
