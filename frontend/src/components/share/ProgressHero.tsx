import { type ReactNode, type Ref, useState } from 'react'
import type { ClientPhoto, StudioLogo } from '../../api/types.ts'
import { screenUrl } from '../../lib/photoSizes.ts'
import { clientPhotoCaption } from '../../lib/progressPhotos.ts'
import ShareTopBar from './ShareTopBar.tsx'
import '../../styles/progress-hero.css'
import { sharePhotoUrl } from '../../api/shareUrls.ts'
import { thumbUrl } from '../../api/fileUrls.ts'

export type ProgressMasthead = { caseName: string; title?: string; words?: string; address: string; period: string; studioName?: string; logo?: StudioLogo; titleRef?: Ref<HTMLHeadingElement> }

type Props = { token: string; masthead: ProgressMasthead; photo?: ClientPhoto; onOpen: (photoId: number) => void; news?: ReactNode; children?: ReactNode }

function ProgressHero({ token, masthead, photo, onOpen, news, children }: Props) {
  const [broken, setBroken] = useState(false)
  const { caseName, words, address, period, studioName, logo, titleRef } = masthead
  const title = masthead.title || caseName
  const place = address && !title.includes(address) ? address : ''
  const shown = broken ? undefined : photo
  const caption = shown && clientPhotoCaption(shown)
  const url = shown && sharePhotoUrl(token, shown.id)
  return (
    <header className={`progress-hero${shown ? '' : ' progress-hero--plain'}`}>
      <ShareTopBar logo={logo} studioName={studioName} namesStudio />
      {shown && url && (
        <button type="button" className="progress-hero__photo" aria-label={`看大圖：${caption || '您的新家'}`} onClick={() => onOpen(shown.id)}>
          <img src={screenUrl(url)} alt="" fetchPriority="high" style={{ backgroundImage: `url("${thumbUrl(url)}")` }} onError={() => setBroken(true)} />
        </button>
      )}
      <div className="progress-hero__plate">
        <div className="progress-hero__name">
          <h1 ref={titleRef} tabIndex={-1}>
            {title}
          </h1>
          {caption && <p className="progress-hero__caption">{caption}</p>}
        </div>
        {words && <p className="progress-hero__words">{words}</p>}
        {(place || period) && (
          <p className="progress-hero__small">
            {place && <span>{place}</span>}
            {period && <span>{period}</span>}
          </p>
        )}
        {children}
      </div>
      {news}
    </header>
  )
}

export default ProgressHero
