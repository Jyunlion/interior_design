import type { ReactNode } from 'react'

type Props = { title: string; children?: ReactNode; open?: boolean; does?: string; disabled?: boolean; onSelect?: () => void }

function NoticeRow({ title, children, open, does, disabled, onSelect }: Props) {
  if (onSelect) {
    return (
      <button type="button" className="notice-row notice-row__line" disabled={disabled} onClick={onSelect}>
        <span className="notice-row__title">{title}</span>
        <span className="notice-row__does">
          {does}
          <span className="chevron" aria-hidden="true">
            ›
          </span>
        </span>
      </button>
    )
  }
  if (!children) {
    return <p className="notice-row notice-row__line">{title}</p>
  }
  return (
    <details className="notice-row" open={open}>
      <summary className="notice-row__line">{title}</summary>
      <div className="notice-row__more">{children}</div>
    </details>
  )
}

export default NoticeRow
