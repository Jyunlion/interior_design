import type { ReactNode } from 'react'
import { thumbUrl } from '../api/client.ts'
import type { ProposalOption, ProposalReaction } from '../api/types.ts'
import { proposalOptionAnchor, reactionLabels, reactions } from '../lib/proposals.ts'
import { captionOf, sharedCaption } from '../lib/proposalCaptions.ts'
import '../styles/proposal-board.css'

type Props = {
  options: ProposalOption[]
  photoSrc: (id: number) => string
  marks?: Record<string, ProposalReaction>
  onMark?: (itemId: number, reaction: ProposalReaction) => void
  chosenLabel?: string
  photoAction?: (photoId: number, label: string, space: string) => ReactNode
}

function PhotoCaption({ title, spec }: { title: string; spec: string }) {
  if (!title && !spec) {
    return null
  }
  return (
    <p className="proposal-photo__caption">
      {title && <strong>{title}</strong>}
      {spec && <span className="muted">{spec}</span>}
    </p>
  )
}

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
          {(section.name || sharedCaption(section)) && (
            <div className="proposal-section__title">
              {section.name && <h3>{section.name}</h3>}
              {sharedCaption(section) && <span className="muted">{sharedCaption(section)}</span>}
            </div>
          )}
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
                    <PhotoCaption {...captionOf(item, section)} />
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
                        <span className={`badge ${item.reaction === 'like' ? 'badge--confirmed' : 'badge--rejected'}`}>
                          {reactionLabels[item.reaction]}
                          {item.reactionInPerson && '（當面）'}
                        </span>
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
