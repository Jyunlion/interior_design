import type { ReactNode } from 'react'
import { photoUrl, thumbUrl } from '../../api/client.ts'
import type { Proposal, ProposalItem, ProposalReaction } from '../../api/types.ts'
import { captionOf } from '../../lib/proposalCaptions.ts'
import { reactionLabels, reactions } from '../../lib/proposals.ts'
import { firstPhoto, type Slide } from '../../lib/proposalSlides.ts'
import ChooseSlide from './ChooseSlide.tsx'
import Swatches from './Swatches.tsx'

type Props = {
  slide: Slide
  proposal: Proposal
  caseName: string
  editable: boolean
  edges: ReactNode
  onStart: () => void
  onMark: (item: ProposalItem, reaction: ProposalReaction) => void
  onChoose: (optionId: number) => Promise<void>
  onExit: () => void
}

function Photo({ item, label }: { item: ProposalItem; label: string }) {
  const src = photoUrl(item.photoId)
  return <img src={src} alt={label} draggable={false} style={{ backgroundImage: `url("${thumbUrl(src)}")` }} />
}

function Cover({ proposal, caseName, edges, onStart }: Pick<Props, 'proposal' | 'caseName' | 'edges' | 'onStart'>) {
  return (
    <>
      <ul className="present-cover__photos" aria-label="方案">
        {proposal.options.map((option) => {
          const photo = firstPhoto(option)
          return (
            <li key={option.id}>
              {photo ? <Photo item={photo} label={`${option.name}照片`} /> : <span className="present-cover__blank" style={{ backgroundColor: option.sections.flatMap(({ colors }) => colors)[0]?.hex }} />}
              {proposal.options.length > 1 && <span className="present-cover__name">{option.name}</span>}
            </li>
          )
        })}
      </ul>
      {edges}
      <div className="present__panel present__panel--cover">
        <h2>{proposal.title}</h2>
        {caseName && <p className="muted">{caseName}</p>}
        <button type="button" className="button button--primary button--block" onClick={onStart}>
          開始看
        </button>
      </div>
    </>
  )
}

function Marks({ item, label, editable, onMark }: { item: ProposalItem; label: string } & Pick<Props, 'editable' | 'onMark'>) {
  if (!editable) {
    return item.reaction ? <span className={`badge ${item.reaction === 'like' ? 'badge--confirmed' : 'badge--rejected'}`}>{reactionLabels[item.reaction]}</span> : null
  }
  return (
    <div className="present__marks" role="group" aria-label={label}>
      {reactions.map((reaction) => (
        <button key={reaction} type="button" className={`proposal-mark proposal-mark--${reaction}`} aria-pressed={item.reaction === reaction} onClick={() => onMark(item, reaction)}>
          {reactionLabels[reaction]}
        </button>
      ))}
    </div>
  )
}

function SpaceSlide({ slide, editable, edges, onMark }: { slide: Extract<Slide, { kind: 'space' }> } & Pick<Props, 'editable' | 'edges' | 'onMark'>) {
  const { option, section, item, photo, opensOption } = slide
  const label = item?.title || `${option.name}${section.name}照片 ${photo}`
  const { title, spec } = item ? captionOf(item, section) : { title: '', spec: '' }
  const introduction = photo === 1 ? [opensOption && option.description, section.description].filter(Boolean).join('\n') : ''
  return (
    <>
      <div className="present__stage">
        {item ? <Photo item={item} label={label} /> : <p className="present__statement pre-wrap">{introduction || section.name || option.name}</p>}
        {edges}
      </div>
      <div className="present__panel">
        {(title || spec) && (
          <p className="present__caption">
            {title && <strong>{title}</strong>}
            {spec && <span>{spec}</span>}
          </p>
        )}
        {item && introduction && <p className="pre-wrap">{introduction}</p>}
        <Swatches section={section} />
        {item && <Marks item={item} label={label} editable={editable} onMark={onMark} />}
      </div>
    </>
  )
}

function CompareSlide({ slide, edges }: { slide: Extract<Slide, { kind: 'compare' }>; edges: ReactNode }) {
  const { name, sides } = slide.space
  return (
    <div className="present__stage present__stage--compare">
      <ul className={`present-compare${sides.length > 2 ? ' present-compare--many' : ''}`} aria-label={`${name}比較`}>
        {sides.map(({ option, section }) => {
          const photo = section?.items.find(({ reaction }) => reaction === 'like') ?? section?.items[0]
          return (
            <li key={option.id}>
              {photo && <Photo item={photo} label={`${option.name}${name}`} />}
              <div className="present-compare__text">
                <strong>{option.name}</strong>
                {section && <Swatches section={section} small />}
              </div>
            </li>
          )
        })}
      </ul>
      {edges}
    </div>
  )
}

function SlideView({ slide, proposal, caseName, editable, edges, onStart, onMark, onChoose, onExit }: Props) {
  switch (slide.kind) {
    case 'cover':
      return <Cover proposal={proposal} caseName={caseName} edges={edges} onStart={onStart} />
    case 'space':
      return <SpaceSlide slide={slide} editable={editable} edges={edges} onMark={onMark} />
    case 'compare':
      return <CompareSlide slide={slide} edges={edges} />
    case 'choose':
      return <ChooseSlide proposal={proposal} editable={editable} onChoose={onChoose} onExit={onExit} />
  }
}

export default SlideView
