import { useState } from 'react'
import { Link } from 'react-router'
import { loadRecents } from '../../lib/recents.ts'

function RecentList({ onSearch }: { onSearch: (query: string) => void }) {
  const [{ searches, cases }] = useState(loadRecents)
  if (searches.length === 0 && cases.length === 0) {
    return null
  }
  return (
    <>
      {searches.length > 0 && (
        <section className="stack" aria-label="最近找的">
          <h2 className="section-title">最近找的</h2>
          <div className="search-recent">
            {searches.map((query) => (
              <button key={query} type="button" className="chip-link" onClick={() => onSearch(query)}>
                {query}
              </button>
            ))}
          </div>
        </section>
      )}
      {cases.length > 0 && (
        <section className="stack" aria-label="最近打開的案件">
          <h2 className="section-title">最近打開的案件</h2>
          <ul className="group">
            {cases.map(({ id, name, clientName }) => (
              <li key={id}>
                <Link className="group__link" to={`/cases/${id}`}>
                  <span className="group__title search-recent__case">
                    <span>{name}</span>
                    {clientName && !name.includes(clientName) && <span className="search-answers__client">{clientName}</span>}
                  </span>
                  <span className="chevron" aria-hidden="true">
                    ›
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  )
}

export default RecentList
