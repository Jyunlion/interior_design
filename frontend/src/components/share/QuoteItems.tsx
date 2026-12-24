import { useState } from 'react'
import type { LineItemView, QuoteSample } from '../../api/types.ts'
import { firstView, itemSections, type ItemsView } from '../../lib/itemSections.ts'
import { sectionNumber } from '../../lib/items.ts'
import { usesSpaces } from '../../lib/itemSpaces.ts'
import { itemsShownOpen, leftOutNotes, samplesOf, tapeCuts } from '../../lib/quoteBook.ts'
import { isWideScreen } from '../../lib/useWideScreen.ts'
import { ItemRow, ItemsFoot, ItemsHead, type ItemsTotals, ItemsViewSwitch, SignedMoney } from '../ItemsTableRows.tsx'
import SpaceSamples from './SpaceSamples.tsx'
import TapeCut from './TapeCut.tsx'

type Props = ItemsTotals & { token: string; items: LineItemView[]; samples: QuoteSample[]; onOpenPhoto: (photoId: number) => void }

function QuoteItems({ token, items, samples, onOpenPhoto, ...totals }: Props) {
  const spaced = usesSpaces(items)
  const [view, setView] = useState<ItemsView>(() => firstView(items))
  const groups = itemSections(items, view)
  const headed = groups.length > 1 || view === 'space'
  const foldable = headed && items.length > itemsShownOpen
  const [everyOpen, setEveryOpen] = useState(() => !foldable || isWideScreen())
  const [turned, setTurned] = useState<ReadonlySet<string>>(new Set())
  const spaceColumn = spaced && view === 'trade'
  const cuts = tapeCuts(groups.map(({ subtotal }) => subtotal))
  const firstScene = groups.find(({ heading }) => samplesOf(heading, samples).some(({ state }) => state === 'scheme'))
  const columns = spaceColumn ? 4 : 3

  function turn(heading: string) {
    const next = new Set(turned)
    if (!next.delete(heading)) {
      next.add(heading)
    }
    setTurned(next)
  }

  function setAll(open: boolean) {
    setEveryOpen(open)
    setTurned(new Set())
  }

  function choose(next: ItemsView) {
    setView(next)
    setTurned(new Set())
  }

  const isOpen = (heading: string) => !foldable || everyOpen !== turned.has(heading)
  const allOpen = groups.every(({ heading }) => isOpen(heading))

  return (
    <section className="quote-items" aria-labelledby="quote-items-title">
      <div className="quote-items__head">
        <h2 id="quote-items-title">
          <span className="no-print">錢花在哪裡</span>
          <span className="print-only" aria-hidden="true">
            報價明細
          </span>
        </h2>
        {foldable && (
          <button type="button" className="button button--quiet button--small no-print" onClick={() => setAll(!allOpen)}>
            {allOpen ? '全部收合' : '全部展開'}
          </button>
        )}
      </div>
      {spaced && <ItemsViewSwitch view={view} onChoose={choose} />}
      <table className={`items-table quote-table${foldable ? ' quote-table--folds' : ''}`}>
        <ItemsHead spaceColumn={spaceColumn} />
        {groups.map(({ heading, items: listed, subtotal }, index) => {
          const open = isOpen(heading)
          const notes = open ? [] : leftOutNotes(listed)
          const title = `${sectionNumber(index)}、${heading}`
          return (
            <tbody key={heading}>
              {headed && (
                <>
                  <tr className="items-table__group">
                    <th colSpan={2} scope="rowgroup">
                      {foldable ? (
                        <button type="button" className="quote-table__fold" aria-expanded={open} onClick={() => turn(heading)}>
                          <span>{title}</span>{' '}
                          <span className="quote-table__count">{listed.length} 項</span>
                        </button>
                      ) : (
                        title
                      )}
                    </th>
                    {spaceColumn && <td className="items-table__print-space" />}
                    <td>
                      <SignedMoney amount={subtotal} />
                    </td>
                  </tr>
                  <tr className="quote-table__about">
                    <td colSpan={columns}>
                      <TapeCut cut={cuts[index]} />
                      {view === 'space' && <SpaceSamples token={token} space={heading} samples={samplesOf(heading, samples)} named={firstScene?.heading === heading} onOpen={onOpenPhoto} />}
                      {notes.length > 0 && (
                        <ul className="quote-table__left-out" aria-label={`${heading}另外計價或不含的`}>
                          {notes.map((note) => (
                            <li key={note}>{note}</li>
                          ))}
                        </ul>
                      )}
                    </td>
                  </tr>
                </>
              )}
              {listed.map((item, at) => (
                <ItemRow key={at} item={item} showTrade={view === 'space' || !headed} spaceColumn={spaceColumn} folded={!open} />
              ))}
            </tbody>
          )
        })}
        <ItemsFoot {...totals} spaceColumn={spaceColumn} />
      </table>
    </section>
  )
}

export default QuoteItems
