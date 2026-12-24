import type { ReactNode } from 'react'
import { thumbUrl } from '../api/client.ts'
import type { ProposalOption, ProposalReaction } from '../api/types.ts'
import { proposalOptionAnchor } from '../lib/proposals.ts'

type Props = {
  options: ProposalOption[]
  photoSrc: (id: number) => string
  marks?: Record<string, ProposalReaction>
  onMark?: (itemId: number, reaction: ProposalReaction) => void
  chosenLabel?: string
  photoAction?: (photoId: number, label: string, space: string) => ReactNode
}

const reactionLabels: Record<ProposalReaction, string> = { like: '喜歡', dislike: '不要' }

const reactions: ProposalReaction[] = ['like', 'dislike']

function ProposalBoard({ options, photoSrc, marks = {}, onMark, chosenLabel = '業主選這個', photoAction }: Props) {
  return options.map((option) => (
    <section key={option.id} id={proposalOptionAnchor(option)} className="proposal-option" aria-label={option.name}>
      <div className="row">
        <h2>{option.name}</h2>
        {option.chosen && <span className="badge badge--confirmed">{chosenLabel}</span>}
      </div>
      {option.description && <p className="pre-wrap">{option.description}</p>}
      {option.sections.map((section) => (
        <div key={section.id} className="card stack proposal-section">
          {section.name && <h3>{section.name}</h3>}
          {section.description && <p className="pre-wrap">{section.description}</p>}
          {section.colors.length > 0 && (
            <ul className="swatches" aria-label={`${section.name}配色`}>
              {section.colors.map((color, index) => (
                <li key={index} className="swatch">
                  <span className="swatch__color" style={{ backgroundColor: color.hex }} />
                  <span>{color.name || color.hex}</span>
                </li>
              ))}
            </ul>
          )}
          {section.items.length > 0 && (
            <ul className="proposal-photos">
              {section.items.map((item, index) => {
                const label = item.title || `${section.name || option.name}照片 ${index + 1}`
                return (
                  <li key={item.id} className="proposal-photo">
                    <a href={photoSrc(item.photoId)} target="_blank" rel="noreferrer">
                      <img src={thumbUrl(photoSrc(item.photoId))} alt={label} loading="lazy" />
                    </a>
                    {photoAction?.(item.photoId, label, section.name)}
                    {(item.title || item.spec) && (
                      <p className="proposal-photo__caption">
                        {item.title && <strong>{item.title}</strong>}
                        {item.spec && <span className="muted">{item.spec}</span>}
                      </p>
                    )}
                    {onMark ? (
                      <div className="proposal-photo__marks" role="group" aria-label={label}>
                        {reactions.map((reaction) => (
                          <button
                            key={reaction}
                            type="button"
                            className={`proposal-mark proposal-mark--${reaction}`}
                            aria-pressed={marks[item.id] === reaction}
                            onClick={() => onMark(item.id, reaction)}
                          >
                            {reactionLabels[reaction]}
                          </button>
                        ))}
                      </div>
                    ) : (
                      item.reaction && (
                        <span className={`badge ${item.reaction === 'like' ? 'badge--confirmed' : 'badge--rejected'}`}>{reactionLabels[item.reaction]}</span>
                      )
                    )}
                  </li>
                )
              })}
            </ul>
          )}
        </div>
      ))}
    </section>
  ))
}

export default ProposalBoard
