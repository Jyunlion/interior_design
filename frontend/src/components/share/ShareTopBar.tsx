import { useState } from 'react'
import { studioLogoUrl } from '../../api/client.ts'
import type { StudioLogo } from '../../api/types.ts'
import { logoAlt } from '../../lib/logoAlt.ts'
import LargeTextToggle from './LargeTextToggle.tsx'
import '../../styles/studio-logo.css'

function ShareTopBar({ logo, studioName }: { logo?: StudioLogo; studioName?: string }) {
  const [broken, setBroken] = useState(false)
  if (!logo || broken) {
    return <LargeTextToggle />
  }
  return (
    <div className="share-top-bar">
      <img className="studio-logo" src={studioLogoUrl(logo)} width={logo.width} height={logo.height} alt={logoAlt(studioName)} onError={() => setBroken(true)} />
      <LargeTextToggle />
    </div>
  )
}

export default ShareTopBar
