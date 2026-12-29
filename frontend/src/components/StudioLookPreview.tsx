import { type CSSProperties, type ReactNode, useEffect, useState } from 'react'
import { portfolioApi, portfolioPhotoUrl } from '../api/portfolio.ts'
import type { StudioLogo } from '../api/types.ts'
import { beforeSigning } from '../lib/questionWords.ts'
import { lookVars } from '../lib/studioLook.ts'
import { screenUrl } from '../lib/photoSizes.ts'
import '../styles/progress-hero.css'
import '../styles/proposal-hero.css'
import '../styles/portfolio-share.css'
import '../styles/quote-book.css'
import '../styles/studio-look.css'
import { thumbUrl, studioLogoUrl } from '../api/fileUrls.ts'

const caseName = '大安區 林宅'

function Sheet({ name, children }: { name: string; children: ReactNode }) {
  return (
    <figure>
      <div className="look-preview__page">
        <div>{children}</div>
      </div>
      <figcaption>{name}</figcaption>
    </figure>
  )
}

function StudioLookPreview({ color, studioName, logo }: { color: string; studioName: string; logo: StudioLogo | null }) {
  const [photos, setPhotos] = useState<number[]>([])

  useEffect(() => {
    portfolioApi
      .get()
      .then(({ works }) => setPhotos(works.flatMap(({ coverPhotoId }) => coverPhotoId || [])))
      .catch(() => setPhotos([]))
  }, [])

  const name = studioName.trim() || '工作室名稱'
  const top = (
    <div className="share-top-bar">
      {logo ? <img className="studio-logo" src={studioLogoUrl(logo)} width={logo.width} height={logo.height} alt="" /> : <strong className="share-top-bar__name">{name}</strong>}
    </div>
  )
  const photo = (id: number | undefined) =>
    id ? <img className="look-preview__photo" src={screenUrl(portfolioPhotoUrl(id))} alt="" style={{ backgroundImage: `url("${thumbUrl(portfolioPhotoUrl(id))}")` }} /> : <span className="look-preview__photo" />
  return (
    <div className={`look-preview${color ? ' studio-look' : ''}`} style={color ? (lookVars(color) as CSSProperties) : undefined} role="img" aria-label="業主看到的樣子">
      <Sheet name="進度">
        <div className="progress-hero">
          {top}
          <span className="progress-hero__photo">{photo(photos[0])}</span>
          <div className="progress-hero__plate">
            <div className="progress-hero__name">
              <h1>{caseName}</h1>
            </div>
            <p className="progress-hero__news">
              <span>泥作進場第 3 天</span>
              <span className="look-preview__link">看照片</span>
            </p>
          </div>
        </div>
      </Sheet>
      <Sheet name="報價封面">
        <div className="quote-cover quote-cover--cloth">
          {top}
          <div className="quote-cover__plate">
            <h1>{caseName}</h1>
            <p>報價單 第 1 版</p>
          </div>
        </div>
        <span className="look-preview__link">看工程明細</span>
      </Sheet>
      <Sheet name="作品集">
        <div className="proposal-hero">
          {top}
          <span className="proposal-hero__photo">{photo(photos[1] ?? photos[0])}</span>
          <div className="proposal-hero__plate">
            <h1>{name}</h1>
            <p className="work-facts">作品集</p>
          </div>
        </div>
      </Sheet>
      <Sheet name="簽名確認">
        <div className="doc-header">
          <p className="doc-header__kind">{name}・變更單</p>
          <h1>{caseName}</h1>
        </div>
        <p className="row">
          <span>追加金額</span>
          <strong>NT$ 28,000</strong>
        </p>
        <span className="button button--quiet">{beforeSigning.ask}</span>
        <span className="button button--primary button--block">確認並簽名</span>
        <span className="look-preview__link">看原本的報價單</span>
      </Sheet>
    </div>
  )
}

export default StudioLookPreview
