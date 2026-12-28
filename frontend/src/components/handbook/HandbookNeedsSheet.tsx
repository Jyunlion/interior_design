import type { BookNeedGroup } from '../../lib/needLandings.ts'

function HandbookNeedsSheet({ groups }: { groups: BookNeedGroup[] }) {
  return (
    <article className="book-sheet book-open" aria-label="您要的，做在哪裡">
      <h2>您要的，做在哪裡</h2>
      <p>您說過的需求，一條一條對到設計裡的哪一項。</p>
      {groups.map(({ space, needs }) => (
        <section key={space} className={`book-block${needs.length <= 6 ? ' book-block--whole' : ''}`}>
          <h3>{space}</h3>
          <ul className="book-lines">
            {needs.map(({ id, text, where, detail }) => (
              <li key={id}>
                <strong>{text}</strong>
                {where && <span className="book-lines__value">{where}</span>}
                {detail && <span className="book-lines__detail">{detail}</span>}
              </li>
            ))}
          </ul>
        </section>
      ))}
    </article>
  )
}

export default HandbookNeedsSheet
