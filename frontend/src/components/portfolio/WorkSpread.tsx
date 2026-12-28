import type { ReactNode } from 'react'
import type { SharedPortfolioWork } from '../../api/types.ts'
import { screenUrl } from '../../lib/photoSizes.ts'
import { comparedPhotos, workBoard, workFacts } from '../../lib/portfolio.ts'
import BeforeAfterCompare from '../BeforeAfterCompare.tsx'
import ProposalBoard from '../ProposalBoard.tsx'
import WorkBefores from './WorkBefores.tsx'
import '../../styles/proposal-hero.css'
import '../../styles/portfolio-share.css'
import { thumbUrl } from '../../api/fileUrls.ts'

type Props = {
  work: SharedPortfolioWork
  photoSrc: (id: number) => string
  top?: ReactNode
}

export function WorkFacts({ work }: { work: SharedPortfolioWork }) {
  return (
    <p className="work-facts">
      {workFacts(work).map((fact) => (
        <span key={fact}>{fact}</span>
      ))}
    </p>
  )
}

function WorkSpread({ work, photoSrc, top }: Props) {
  const cover = photoSrc(work.coverPhotoId)
  const board = workBoard(work)
  const coverHasCompany = work.items.filter(({ isBefore }) => !isBefore).length > 1
  const sections = board.sections.map((section) => ({ ...section, items: coverHasCompany ? section.items.filter(({ photoId }) => photoId !== work.coverPhotoId) : [] })).filter(({ items }) => items.length > 0)
  return (
    <article className="work-spread" aria-label={work.title}>
      <header className="proposal-hero">
        {top}
        <div className="proposal-hero__photo work-spread__cover">
          <img src={screenUrl(cover)} alt="" fetchPriority="high" style={{ backgroundImage: `url("${thumbUrl(cover)}")` }} />
        </div>
        <div className="proposal-hero__plate">
          <h1>{work.title}</h1>
          <WorkFacts work={work} />
        </div>
      </header>
      {work.story && <p className="work-spread__story pre-wrap">{work.story}</p>}
      {comparedPhotos(work).map(({ photoId, beforePhotoId, space }) => (
        <section key={photoId} className="work-spread__compare" aria-label={`${space}施工前後`}>
          {space && <h3>{space}</h3>}
          <BeforeAfterCompare before={photoSrc(beforePhotoId)} after={photoSrc(photoId)} space={space} tags={['施工前', '完工後']} />
        </section>
      ))}
      {sections.length > 0 && <ProposalBoard options={[{ ...board, sections }]} photoSrc={photoSrc} />}
      <WorkBefores work={work} photoSrc={photoSrc} />
    </article>
  )
}

export default WorkSpread
