import type { ReactNode } from 'react'
import '../../styles/case-form.css'

type Props = { id: string; title: string; now: ReactNode; open: boolean; plain?: boolean; onOpen: (open: boolean) => void; children: ReactNode }

function FormFold({ id, title, now, open, plain = false, onOpen, children }: Props) {
  if (plain) {
    return (
      <fieldset className="stack fieldset">
        <legend>{title}</legend>
        {children}
      </fieldset>
    )
  }
  return (
    <details id={id} className="form-fold" open={open} onToggle={(event) => onOpen(event.currentTarget.open)} onInvalidCapture={(event) => event.currentTarget.setAttribute('open', '')}>
      <summary>
        {title}
        <span className="form-fold__later">{now}</span>
      </summary>
      <div className="stack">{children}</div>
    </details>
  )
}

export default FormFold
