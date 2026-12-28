import { useState } from 'react'
import type { FamilyOpinion, Proposal, ProposalOption } from '../api/types.ts'
import { likedBy, photoOpinion, whoSaid } from '../lib/family.ts'
import { reactionSummary } from '../lib/proposals.ts'
import { spacesOf, type SpaceSide } from '../lib/proposalSlides.ts'
import { roomOfSpace } from '../lib/roomOfSpace.ts'
import { useKeptPhotos } from '../lib/useKeptPhotos.ts'
import '../styles/proposal-overview.css'
import FamilyNames from './FamilyNames.tsx'
import KeepPhoto, { KeepPhotoNotice } from './KeepPhoto.tsx'
import ProposalBoard from './ProposalBoard.tsx'
import { photoUrl, thumbUrl } from '../api/fileUrls.ts'

const shownPhotos = 4

function Side({ side: { option, section }, onOpen }: { side: SpaceSide; onOpen: (option: ProposalOption) => void }) {
  if (!section) {
    return <p className="muted">這裡沒有</p>
  }
  const hidden = section.items.length - shownPhotos
  const marked = reactionSummary([{ ...option, sections: [section] }])
  return (
    <button type="button" className="proposal-side" onClick={() => onOpen(option)}>
      <strong>{option.name}</strong>
      {section.items.length > 0 && (
        <span className="proposal-side__photos">
          {section.items.slice(0, shownPhotos).map((item, index) => (
            <span key={item.id} className="proposal-side__photo">
              <img src={thumbUrl(photoUrl(item.photoId))} alt="" loading="lazy" />
              {index === shownPhotos - 1 && hidden > 0 && <span className="proposal-side__more">＋{hidden}</span>}
            </span>
          ))}
        </span>
      )}
      {section.colors.length > 0 && (
        <span className="proposal-side__colors">
          {section.colors.map((color, index) => (
            <span key={index} className="swatch__color swatch__color--small" style={{ backgroundColor: color.hex }} />
          ))}
          <span>{section.colors.map((color) => color.name).filter(Boolean).join('、')}</span>
        </span>
      )}
      {section.description && <span className="proposal-side__note">{section.description}</span>}
      {marked && <span className="proposal-side__marked">{marked}</span>}
    </button>
  )
}

function OptionDetail({ caseId, option, family }: { caseId: number; option: ProposalOption; family: FamilyOpinion[] }) {
  const kept = useKeptPhotos(caseId)
  return (
    <>
      <ProposalBoard
        options={[option]}
        photoSrc={photoUrl}
        photoAction={(photoId, label, space) => <KeepPhoto kept={kept} photoId={photoId} label={label} room={roomOfSpace(space)} />}
        photoNote={(itemId) => {
          const said = photoOpinion(family, itemId)
          return said ? <FamilyNames text={said} /> : null
        }}
        optionNote={({ id }) => <FamilyNames text={likedBy(whoSaid(family, { optionId: id }))} />}
      />
      <KeepPhotoNotice kept={kept} photoIds={option.sections.flatMap(({ items }) => items.map(({ photoId }) => photoId))} />
    </>
  )
}

function ProposalOverview({ proposal: { caseId, options }, family }: { proposal: Proposal; family: FamilyOpinion[] }) {
  const [openId, setOpenId] = useState(options.length === 1 ? options[0].id : 0)
  const opened = options.find(({ id }) => id === openId)
  const views = [{ id: 0, name: '並排比較' }, ...options]
  return (
    <>
      {options.length > 1 && (
        <div className="chip-row proposal-nav" role="group" aria-label="看哪個方案">
          {views.map(({ id, name }) => (
            <button key={id} type="button" className={`chip-link${id === openId ? ' chip-link--active' : ''}`} aria-pressed={id === openId} onClick={() => setOpenId(id)}>
              {name}
            </button>
          ))}
        </div>
      )}
      {opened ? (
        <OptionDetail key={opened.id} caseId={caseId} option={opened} family={family} />
      ) : (
        spacesOf(options).map((space) => (
          <section key={space.name} className="card proposal-space" aria-label={`${space.name || '其他'}比較`}>
            <h3>{space.name || '其他'}</h3>
            <div className="proposal-space__sides">
              {space.sides.map((side) => (
                <Side key={side.option.id} side={side} onOpen={({ id }) => setOpenId(id)} />
              ))}
            </div>
          </section>
        ))
      )}
    </>
  )
}

export default ProposalOverview
