import type { Ref } from 'react'
import type { LineItemView } from '../../api/types.ts'
import { leftOutNotes } from '../../lib/quoteBook.ts'
import '../../styles/quote-exclusions.css'

type Props = { exclusions?: string[]; items: LineItemView[]; box?: Ref<HTMLElement> }

function QuoteLeftOut({ exclusions = [], items, box }: Props) {
  const notes = leftOutNotes(items, exclusions)
  if (exclusions.length + notes.length === 0) {
    return null
  }
  return (
    <section ref={box} tabIndex={-1} className="left-out" aria-labelledby="left-out-title">
      <h2 id="left-out-title">不含這些</h2>
      {exclusions.length > 0 && (
        <ul className="left-out__list">
          {exclusions.map((text) => (
            <li key={text}>{text}</li>
          ))}
        </ul>
      )}
      {notes.length > 0 && (
        <>
          {exclusions.length > 0 && <h3>項目裡另外註明的</h3>}
          <ul className="left-out__list">
            {notes.map((note) => (
              <li key={note}>{note}</li>
            ))}
          </ul>
        </>
      )}
    </section>
  )
}

export default QuoteLeftOut
