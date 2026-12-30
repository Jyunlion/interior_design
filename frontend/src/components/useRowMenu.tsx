import { useId, useState, type ReactNode } from 'react'
import DeleteConfirm from './DeleteConfirm.tsx'
import ItemActionsMenu, { type ItemAction } from './ItemActionsMenu.tsx'

type Removal = { label: string; action?: string; consequence?: string; linkSent?: boolean; onDelete: () => Promise<unknown> }

type RowMenu = { subject: string; actions?: ItemAction[]; remove?: Removal; bare?: boolean }

export function useRowMenu({ subject, actions = [], remove, bare = false }: RowMenu): { menu: ReactNode; confirm: ReactNode } {
  const [deleting, setDeleting] = useState(false)
  const id = useId()
  const listed: ItemAction[] = remove ? [...actions, { label: remove.action ?? '刪除', danger: true, onSelect: () => setDeleting(true) }] : actions

  function keep() {
    setDeleting(false)
    document.getElementById(id)?.querySelector('button')?.focus()
  }

  return {
    menu: listed.length > 0 && (
      <ItemActionsMenu id={id} label={`更多：${subject}`} text={bare ? undefined : '更多'} bare={bare} actions={listed} />
    ),
    confirm: deleting && remove && <DeleteConfirm label={remove.label} consequence={remove.consequence} linkSent={remove.linkSent} onDelete={remove.onDelete} onCancel={keep} />,
  }
}
