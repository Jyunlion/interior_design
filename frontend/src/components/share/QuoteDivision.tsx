import type { LineItemView, QuoteSample } from '../../api/types.ts'
import { itemSections, type ItemsView, itemsViewLabels } from '../../lib/itemSections.ts'
import { usesSpaces } from '../../lib/itemSpaces.ts'
import { sampleLabel, sampleNote, samplesOf, sharesOfWhole } from '../../lib/quoteBook.ts'
import { SignedMoney } from '../ItemsTableRows.tsx'
import TapeCut from './TapeCut.tsx'
import { sharePhotoUrl } from '../../api/shareUrls.ts'
import { thumbUrl } from '../../api/fileUrls.ts'

type Props = { token: string; items: LineItemView[]; samples: QuoteSample[] }

function QuoteDivision({ token, items, samples }: Props) {
  const views: ItemsView[] = usesSpaces(items) ? ['space', 'trade'] : ['trade']
  return (
    <div className="quote-division" aria-hidden="true">
      {views.map((view) => {
        const groups = itemSections(items, view)
        const shares = sharesOfWhole(groups.map(({ subtotal }) => subtotal))
        return (
          <section key={view} className={`quote-division__${view}`}>
            <h2>{itemsViewLabels[view]}</h2>
            <ul>
              {groups.map(({ heading, subtotal }, index) => {
                const shown = view === 'space' ? samplesOf(heading, samples) : []
                return (
                  <li key={heading}>
                    <span>{heading}</span>
                    <SignedMoney amount={subtotal} />
                    <TapeCut share={shares[index]} />
                    {shown.length > 0 && (
                      <div className="quote-division__samples">
                        {shown.map((sample) => (
                          <figure key={sample.photoId}>
                            <img src={thumbUrl(sharePhotoUrl(token, sample.photoId))} alt="" loading="lazy" />
                            <figcaption>
                              {sampleLabel(sample)}
                              {sample.state === 'proposed' && `（${sampleNote(sample)}）`}
                            </figcaption>
                          </figure>
                        ))}
                      </div>
                    )}
                  </li>
                )
              })}
            </ul>
          </section>
        )
      })}
    </div>
  )
}

export default QuoteDivision
