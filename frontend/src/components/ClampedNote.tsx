import { useState } from 'react'
import '../styles/list-cards.css'

const shownCharacters = 80
const shownLines = 3

function isLong(text: string): boolean {
  return text.length > shownCharacters || text.split('\n').length > shownLines
}

function ClampedNote({ text, about }: { text: string; about: string }) {
  const [open, setOpen] = useState(false)
  if (!isLong(text)) {
    return <p className="pre-wrap">{text}</p>
  }
  const action = open ? '收起' : '看全文'
  return (
    <div className="clamped-note">
      <p className={`clamped-note__text pre-wrap${open ? '' : ' clamped-note__text--short'}`}>{text}</p>
      <button type="button" className="button button--quiet button--small" aria-expanded={open} aria-label={`${action}：${about}`} onClick={() => setOpen(!open)}>
        {action}
      </button>
    </div>
  )
}

export default ClampedNote
