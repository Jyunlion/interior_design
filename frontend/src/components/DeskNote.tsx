import type { ReactNode } from 'react'
import '../styles/desk-note.css'

type Props = { text: string; children?: ReactNode }

function DeskNote({ text, children }: Props) {
  return (
    <div className="notice notice--action" role="status">
      <span>{text}</span>
      {children && <span className="desk-note__actions">{children}</span>}
    </div>
  )
}

export default DeskNote
