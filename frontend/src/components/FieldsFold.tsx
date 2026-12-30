import { useState, type ReactNode } from 'react'
import '../styles/case-form.css'

type Props = { title: ReactNode; summary: string; matters: boolean; mustShow?: boolean; children: ReactNode }

function FieldsFold({ title, summary, matters, mustShow = false, children }: Props) {
  const [choice, setChoice] = useState<boolean | null>(null)
  const open = mustShow || (choice ?? matters)
  return (
    <details
      className="form-fold"
      open={open}
      onToggle={(event) => {
        if (event.currentTarget.open !== open) {
          setChoice(event.currentTarget.open)
        }
      }}
      onInvalidCapture={() => setChoice(true)}
    >
      <summary>
        {title}
        <span className="form-fold__later">{summary}</span>
      </summary>
      <div className="stack" onChangeCapture={() => setChoice(true)} onClickCapture={() => setChoice(true)}>
        {children}
      </div>
    </details>
  )
}

export default FieldsFold
