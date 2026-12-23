import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { useState } from 'react'
import { describe, expect, it, vi } from 'vitest'
import RowEditor from '../components/RowEditor.tsx'
import UnsavedEdits from '../components/UnsavedEdits.tsx'
import { useKeepTyping } from './unsavedEdits.ts'
import { useRowEditors } from './useRowEditors.ts'

type Item = { id: number; name: string }
type SaveItem = (item: Item) => Promise<boolean>

function Editor({ item, onSave, undoable }: { item: Item; onSave: SaveItem; undoable: boolean }) {
  const [name, setName] = useState(item.name)
  const save = async () => name.trim() !== '' && (await onSave({ ...item, name }))
  const { form, submit } = useKeepTyping({ value: name, what: item.name, save, undo: undoable ? () => onSave(item) : undefined })
  return (
    <form ref={form} onSubmit={(event) => void submit(event)}>
      <input aria-label={`名稱：${item.name}`} value={name} onChange={(event) => setName(event.target.value)} />
      <button type="submit">存</button>
    </form>
  )
}

function List({ store, undoable = true }: { store: SaveItem; undoable?: boolean }) {
  const [items, setItems] = useState<Item[]>([
    { id: 1, name: '衣櫃' },
    { id: 2, name: '鞋櫃' },
  ])
  const rows = useRowEditors()
  const save: SaveItem = async (item) => {
    const done = await store(item)
    if (done) {
      setItems((current) => current.map((other) => (other.id === item.id ? item : other)))
      rows.close(item.id)
    }
    return done
  }
  return (
    <UnsavedEdits>
      <ul>
        {items.map((item) => (
          <li key={item.id} data-testid={item.id}>
            <button type="button" aria-expanded={rows.isOpen(item.id)} onClick={() => rows.toggle(item.id)}>
              {item.name}
            </button>
            <RowEditor rows={rows} row={item.id}>
              <Editor item={item} onSave={save} undoable={undoable} />
            </RowEditor>
          </li>
        ))}
      </ul>
    </UnsavedEdits>
  )
}

const row = (id: number) => within(screen.getByTestId(id))
const tap = (name: string) => fireEvent.click(screen.getByRole('button', { name }))
const type = (name: string, text: string) => fireEvent.change(screen.getByLabelText(`名稱：${name}`), { target: { value: text } })

describe('moving between rows of a list', () => {
  it('closes an untouched row without saving or asking', () => {
    const store = vi.fn()
    render(<List store={store} />)
    tap('衣櫃')
    tap('鞋櫃')
    expect(screen.queryByLabelText('名稱：衣櫃')).toBeNull()
    expect(screen.getByLabelText('名稱：鞋櫃')).toBeInTheDocument()
    expect(store).not.toHaveBeenCalled()
    expect(screen.queryByRole('status')).toBeNull()
  })

  it('saves the changed row once, says so at the row just opened, and can undo', async () => {
    const store = vi.fn<SaveItem>(async () => true)
    render(<List store={store} />)
    tap('衣櫃')
    type('衣櫃', '主臥衣櫃')
    tap('鞋櫃')
    expect(await row(2).findByText('✓ 已儲存「衣櫃」')).toBeInTheDocument()
    expect(screen.queryByLabelText('名稱：主臥衣櫃')).toBeNull()
    expect(screen.getByLabelText('名稱：鞋櫃')).toBeInTheDocument()
    expect(store.mock.calls).toEqual([[{ id: 1, name: '主臥衣櫃' }]])
    tap('復原「衣櫃」')
    expect(await row(2).findByText('「衣櫃」已改回原來的內容')).toBeInTheDocument()
    expect(store).toHaveBeenLastCalledWith({ id: 1, name: '衣櫃' })
    expect(screen.getByRole('button', { name: '衣櫃' })).toBeInTheDocument()
  })

  it('saves once even when a third row is opened before the answer arrives', async () => {
    let answer: (done: boolean) => void = () => undefined
    const store = vi.fn<SaveItem>(() => new Promise((done) => (answer = done)))
    render(<List store={store} />)
    tap('衣櫃')
    type('衣櫃', '主臥衣櫃')
    tap('鞋櫃')
    tap('鞋櫃')
    tap('鞋櫃')
    await act(async () => answer(true))
    await waitFor(() => expect(screen.queryByLabelText('名稱：衣櫃')).toBeNull())
    expect(store).toHaveBeenCalledOnce()
  })

  it.each([
    ['cannot be saved', true, ' '],
    ['cannot be undone', false, '主臥衣櫃'],
  ])('keeps a row open and marks it when it %s', async (_, undoable, text) => {
    const store = vi.fn<SaveItem>(async () => true)
    render(<List store={store} undoable={undoable} />)
    tap('衣櫃')
    type('衣櫃', text)
    tap('鞋櫃')
    expect(await row(1).findByText('還沒存')).toBeInTheDocument()
    expect(screen.getByLabelText('名稱：衣櫃')).toHaveValue(text)
    expect(screen.getByLabelText('名稱：鞋櫃')).toBeInTheDocument()
    expect(store).not.toHaveBeenCalled()
  })

  it('keeps what was typed when tapping the row itself to fold it cannot save', async () => {
    render(<List store={vi.fn(async () => false)} />)
    tap('衣櫃')
    type('衣櫃', '主臥衣櫃')
    tap('衣櫃')
    expect(await row(1).findByText('還沒存')).toBeInTheDocument()
    expect(screen.getByLabelText('名稱：衣櫃')).toHaveValue('主臥衣櫃')
  })
})
