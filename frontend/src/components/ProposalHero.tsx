import type { ReactNode, Ref } from 'react'
import type { ProposalOption } from '../api/types.ts'
import { screenUrl } from '../lib/photoSizes.ts'
import { coverPhoto } from '../lib/proposalSpread.ts'
import { usePhotoViewing } from '../lib/usePhotoViewing.ts'
import '../styles/proposal-hero.css'
import { thumbUrl } from '../api/fileUrls.ts'

const coverColors = 5

function firstColors(options: ProposalOption[]): string[] {
  const colors = options.flatMap(({ sections }) => sections.flatMap((section) => section.colors.map(({ hex }) => hex)))
  return [...new Set(colors)].slice(0, coverColors)
}

type Props = {
  title: string
  options: ProposalOption[]
  photoSrc: (id: number) => string
  heading?: 'h1' | 'h2'
  headingRef?: Ref<HTMLHeadingElement>
  top?: ReactNode
  children?: ReactNode
}

function ProposalHero({ title, options, photoSrc, heading: Heading = 'h1', headingRef, top, children }: Props) {
  const { open } = usePhotoViewing()
  const cover = coverPhoto(options)
  const url = cover && photoSrc(cover.photoId)
  const colors = cover ? [] : firstColors(options)
  return (
    <header className={`proposal-hero${cover ? '' : ' proposal-hero--plain'}`}>
      {top}
      {cover && url && (
        <button type="button" className="proposal-hero__photo" aria-label="看大圖：封面" onClick={() => open(cover.id)}>
          <img src={screenUrl(url)} alt="" fetchPriority="high" style={{ backgroundImage: `url("${thumbUrl(url)}")` }} />
        </button>
      )}
      {colors.length > 0 && (
        <div className="proposal-hero__colors" aria-hidden="true">
          {colors.map((hex) => (
            <span key={hex} style={{ backgroundColor: hex }} />
          ))}
        </div>
      )}
      <div className="proposal-hero__plate">
        <Heading ref={headingRef} tabIndex={-1}>
          {title}
        </Heading>
        {children}
      </div>
    </header>
  )
}

export default ProposalHero
