import type { BookOpenGroup } from '../../lib/handbook.ts'

function HandbookOpenSheet({ open }: { open: BookOpenGroup[] }) {
  return (
    <article className="book-sheet book-open" aria-label="還沒定的">
      <h2>還沒定的</h2>
      <p>定了之後會印在下一版。</p>
      {open.map(({ room, name, items }) => (
        <section key={room} className="book-block book-block--whole">
          <h3>{name}</h3>
          <ul className="book-lines">
            {items.map(({ key, title, paper }) => (
              <li key={key}>
                <strong>{title}</strong>
                <span className="book-lines__value">{paper}</span>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </article>
  )
}

export default HandbookOpenSheet
