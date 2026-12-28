import { useState } from 'react'
import { photoUrl, studioLogoUrl } from '../../api/fileUrls.ts'
import type { StudioLogo } from '../../api/types.ts'
import { slashDate } from '../../lib/dateText.ts'
import { handbookTitle } from '../../lib/handbook.ts'
import { logoAlt } from '../../lib/logoAlt.ts'
import '../../styles/studio-logo.css'

export type CoverFacts = { name: string; address: string; photoId: number; studioName: string; logo: StudioLogo | null; version: number; issuedOn: string; forCrew: boolean }

function HandbookCover({ name, address, photoId, studioName, logo, version, issuedOn, forCrew }: CoverFacts) {
  const [missing, setMissing] = useState(false)
  return (
    <article className="book-cover" aria-label="封面">
      <p className="book-cover__spine">
        {[...handbookTitle].map((character, index) => (
          <span key={index}>{character}</span>
        ))}
      </p>
      <div className="book-cover__photo">{photoId > 0 && <img src={photoUrl(photoId)} alt="" />}</div>
      <div className="book-cover__plate">
        <h2>{name}</h2>
        {address && <p>{address}</p>}
      </div>
      <div className="book-cover__foot">
        {logo && !missing ? <img className="studio-logo" src={studioLogoUrl(logo)} width={logo.width} height={logo.height} alt={logoAlt(studioName)} onError={() => setMissing(true)} /> : <strong>{studioName}</strong>}
        <p>
          <span>第 {version} 版{forCrew && '，施工用'}</span>
          <span>{slashDate(issuedOn)}</span>
        </p>
      </div>
    </article>
  )
}

export default HandbookCover
