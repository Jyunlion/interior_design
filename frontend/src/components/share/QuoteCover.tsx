import { type Ref, useState } from 'react'
import type { ClientPhoto, StudioLogo } from '../../api/types.ts'
import { screenUrl } from '../../lib/photoSizes.ts'
import { clientPhotoCaption } from '../../lib/progressPhotos.ts'
import ShareTopBar from './ShareTopBar.tsx'
import { sharePhotoUrl } from '../../api/shareUrls.ts'
import { thumbUrl } from '../../api/fileUrls.ts'

export type QuoteMasthead = { caseName: string; address: string; period: string; studioName?: string; logo?: StudioLogo; titleRef?: Ref<HTMLHeadingElement> }

type Props = { token: string; masthead: QuoteMasthead; photo?: ClientPhoto; onOpen: (photoId: number) => void }

function QuoteCover({ token, masthead: { caseName, address, period, studioName, logo, titleRef }, photo, onOpen }: Props) {
  const [broken, setBroken] = useState(false)
  const shown = broken ? undefined : photo
  const url = shown && sharePhotoUrl(token, shown.id)
  const caption = shown && clientPhotoCaption(shown)
  return (
    <header className={`quote-cover${shown ? '' : ' quote-cover--cloth'}`}>
      <ShareTopBar logo={logo} studioName={studioName} namesStudio />
      {shown && url && (
        <button type="button" className="quote-cover__photo" aria-label={`看大圖：${caption || '您的新家'}`} onClick={() => onOpen(shown.id)}>
          <img src={screenUrl(url)} alt="" fetchPriority="high" style={{ backgroundImage: `url("${thumbUrl(url)}")` }} onError={() => setBroken(true)} />
        </button>
      )}
      <div className="quote-cover__plate">
        <h1 ref={titleRef} tabIndex={-1}>
          {caseName}
        </h1>
        {address && !caseName.includes(address) && <p>{address}</p>}
        {period && <p>{period}</p>}
        {caption && <p className="quote-cover__caption">照片：{caption}</p>}
      </div>
    </header>
  )
}

export default QuoteCover
