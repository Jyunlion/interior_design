import { Link } from 'react-router'
import '../../styles/paper-edit.css'

export type PaperAction = { to: string } | { onPick: (opener: HTMLElement) => void }

type Props = { name: string; action?: PaperAction }

function PaperEdit({ name, action }: Props) {
  if (!action) {
    return null
  }
  const className = 'paper-edit no-print'
  return 'to' in action ? <Link className={className} to={action.to} aria-label={name} /> : <button type="button" className={className} aria-label={name} onClick={(event) => action.onPick(event.currentTarget)} />
}

export default PaperEdit
