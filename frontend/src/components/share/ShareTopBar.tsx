import { useState } from 'react'
import type { StudioLogo } from '../../api/types.ts'
import { logoAlt } from '../../lib/logoAlt.ts'
import LargeTextToggle from './LargeTextToggle.tsx'
import '../../styles/studio-logo.css'
import { studioLogoUrl } from '../../api/fileUrls.ts'

function ShareTopBar({ logo, studioName, namesStudio }: { logo?: StudioLogo; studioName?: string; namesStudio?: boolean }) {
  const [broken, setBroken] = useState(false)
  if (!logo || broken) {
    return namesStudio ? (
      <div className="share-top-bar">
        {studioName && <strong className="share-top-bar__name">{studioName}</strong>}
        <LargeTextToggle />
      </div>
    ) : (
      <LargeTextToggle />
    )
  }
  return (
    <div className="share-top-bar">
      <img className="studio-logo" src={studioLogoUrl(logo)} width={logo.width} height={logo.height} alt={logoAlt(studioName)} onError={() => setBroken(true)} />
      <LargeTextToggle />
    </div>
  )
}

export default ShareTopBar
