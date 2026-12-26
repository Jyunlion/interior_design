import { useEffect, useState } from 'react'
import type { ProposalColor, StudioLogo } from '../api/types.ts'
import { oklchOf } from '../lib/colorMath.ts'
import { colorsOfPhotos } from '../lib/photoColors.ts'
import { studioHex, studioLook } from '../lib/studioLook.ts'
import { defaultStudioColor, studioPalettes } from '../lib/studioPalettes.ts'
import StudioLookPreview from './StudioLookPreview.tsx'
import '../styles/studio-color.css'
import { studioLogoUrl } from '../api/fileUrls.ts'

type Props = { color: string; studioName: string; logo: StudioLogo | null; onChange: (color: string) => void }

const paperWhite = 0.95

function ColorChip({ name, hex, pressed, onPick }: { name: string; hex: string; pressed: boolean; onPick: () => void }) {
  return (
    <button type="button" aria-pressed={pressed} onClick={onPick}>
      <span className="studio-colors__chip" style={{ backgroundColor: hex }} />
      {name}
    </button>
  )
}

function StudioColorField({ color, studioName, logo, onChange }: Props) {
  const [fromLogo, setFromLogo] = useState<{ version: string; colors: ProposalColor[] }>({ version: '', colors: [] })
  const [typed, setTyped] = useState<string | null>(null)
  const version = logo?.version ?? ''

  useEffect(() => {
    let current = true
    if (version) {
      void colorsOfPhotos([studioLogoUrl({ version, width: 0, height: 0 })]).then((colors) => current && setFromLogo({ version, colors: colors.filter(({ hex }) => oklchOf(hex).light < paperWhite) }))
    }
    return () => {
      current = false
    }
  }, [version])

  function pick(hex: string) {
    setTyped(null)
    onChange(hex)
  }

  function type(text: string) {
    setTyped(text)
    const hex = studioHex(text)
    if (hex && text.replace(/^#/, '').length === 6) {
      onChange(hex)
    }
  }

  function settle() {
    const hex = typed === null ? null : studioHex(typed)
    if (typed?.trim() === '') {
      pick('')
    } else if (hex) {
      pick(hex)
    }
  }

  const logoColors = version && fromLogo.version === version ? fromLogo.colors : []
  const look = color ? studioLook(color) : null
  const unreadable = typed !== null && typed.trim() !== '' && !studioHex(typed)
  return (
    <div className="field stack" role="group" aria-labelledby="studio-color-label">
      <span id="studio-color-label">主色（業主連結與作品集）</span>
      <div className="studio-colors">
        <ColorChip name="預設" hex={defaultStudioColor} pressed={!color} onPick={() => pick('')} />
        {studioPalettes.map(({ name, hex }) => (
          <ColorChip key={hex} name={name} hex={hex} pressed={color === hex} onPick={() => pick(hex)} />
        ))}
      </div>
      {logoColors.length > 0 && (
        <>
          <span id="studio-logo-colors">標誌裡的顏色</span>
          <div className="studio-colors" role="group" aria-labelledby="studio-logo-colors">
            {logoColors.map(({ name, hex }) => (
              <ColorChip key={hex} name={name} hex={hex} pressed={color === hex} onPick={() => pick(hex)} />
            ))}
          </div>
        </>
      )}
      <div className="studio-color__hex">
        <label htmlFor="studio-color-hex">色號</label>
        <input type="color" aria-label="自己調色" value={color || defaultStudioColor} onChange={(event) => pick(event.target.value)} />
        <input
          id="studio-color-hex"
          className="input"
          value={typed ?? color.toUpperCase()}
          maxLength={9}
          placeholder="#0E5E57"
          autoCapitalize="characters"
          autoComplete="off"
          spellCheck={false}
          aria-invalid={unreadable || undefined}
          aria-describedby="studio-color-note"
          onChange={(event) => type(event.target.value)}
          onBlur={settle}
        />
      </div>
      <p id="studio-color-note" className="studio-color__text" role="status">
        {unreadable ? (
          <span className="error">色號是 6 碼，例如 #27415E</span>
        ) : (
          look && look.primary !== color && (
            <>
              <span className="swatch__color swatch__color--small" style={{ backgroundColor: look.primary }} />
              按鈕和連結用深一點的 {look.primary.toUpperCase()}
            </>
          )
        )}
      </p>
      <StudioLookPreview color={color} studioName={studioName} logo={logo} />
    </div>
  )
}

export default StudioColorField
