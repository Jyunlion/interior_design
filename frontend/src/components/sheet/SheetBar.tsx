import { Children, type ReactNode } from 'react'
import { useSheetActions } from '../../lib/sheetActions.ts'
import ActionBar from '../ActionBar.tsx'
import ItemActionsMenu from '../ItemActionsMenu.tsx'
import '../../styles/sheets.css'

type Props = { name: string; children?: ReactNode }

function SheetBar({ name, children }: Props) {
  const actions = useSheetActions()
  const given = Children.toArray(children).length > 0
  const main = given ? [] : actions.filter((action) => action.main).slice(0, 1)
  const listed = actions.filter((action) => !main.includes(action))
  if (!given && actions.length === 0) {
    return null
  }
  return (
    <ActionBar>
      {listed.length > 0 && <ItemActionsMenu label={`更多：${name}`} text="更多" actions={listed} />}
      {main.map(({ id, label, disabled, onSelect }) => (
        <button key={id} type="button" className="button button--secondary" disabled={disabled} onClick={onSelect}>
          {label}
        </button>
      ))}
      {children}
    </ActionBar>
  )
}

export default SheetBar
