import { Link } from 'react-router'
import { type BookOpenGroup, openCount } from '../../lib/handbook.ts'

function HandbookOpenList({ open, empty, printed }: { open: BookOpenGroup[]; empty: boolean; printed: boolean }) {
  if (open.length === 0) {
    if (empty) {
      return null
    }
    return <p className="book-all-settled">✓ 都定了</p>
  }
  return (
    <details className="book-pending">
      <summary>
        <strong>還有 {openCount(open)} 件沒定</strong>
        <span>{printed ? '會印在最後一頁' : '不會印進去'}</span>
      </summary>
      {open.map(({ room, name, items }) => (
        <section key={room} aria-label={`${name}還沒定的`}>
          <h3>{name}</h3>
          <ul>
            {items.map(({ key, title, label, to }) => (
              <li key={key}>
                <Link to={to}>
                  <span>{title}</span>
                  <span className="muted">{label}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </details>
  )
}

export default HandbookOpenList
