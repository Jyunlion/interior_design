import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { openRowMenu, pickFromRowMenu } from '../test/rowMenu.ts'
import { useRowMenu } from './useRowMenu.tsx'

function Row({ onEdit, onDelete }: { onEdit: () => void; onDelete: () => Promise<unknown> }) {
  const { menu, confirm } = useRowMenu({ subject: '地磚', actions: [{ label: '編輯', onSelect: onEdit }], remove: { label: '地磚', onDelete } })
  return (
    <div>
      {menu}
      {confirm}
    </div>
  )
}

describe('useRowMenu', () => {
  it('works from the keyboard and gives the focus back', () => {
    render(<Row onEdit={vi.fn()} onDelete={vi.fn()} />)
    const trigger = screen.getByRole('button', { name: '更多：地磚' })
    fireEvent.keyDown(trigger, { key: 'ArrowDown' })
    expect(screen.getByRole('menuitem', { name: '編輯' })).toHaveFocus()
    fireEvent.keyDown(screen.getByRole('menu'), { key: 'ArrowDown' })
    expect(screen.getByRole('menuitem', { name: '刪除' })).toHaveFocus()
    fireEvent.keyDown(screen.getByRole('menu'), { key: 'Escape' })
    expect(screen.queryByRole('menu')).toBeNull()
    expect(trigger).toHaveFocus()
  })

  it('asks before deleting and returns to the menu button when she keeps it', async () => {
    const onDelete = vi.fn().mockResolvedValue(undefined)
    render(<Row onEdit={vi.fn()} onDelete={onDelete} />)
    pickFromRowMenu('刪除')
    expect(onDelete).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: '不刪除' }))
    expect(screen.getByRole('button', { name: '更多：地磚' })).toHaveFocus()
    pickFromRowMenu('刪除')
    fireEvent.click(screen.getByRole('button', { name: /^確定刪除/ }))
    await vi.waitFor(() => expect(onDelete).toHaveBeenCalledOnce())
  })

  it('closes when something else is touched', () => {
    render(<Row onEdit={vi.fn()} onDelete={vi.fn()} />)
    openRowMenu()
    fireEvent.pointerDown(document.body)
    expect(screen.queryByRole('menu')).toBeNull()
  })
})
