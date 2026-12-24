import { Suspense, useState } from 'react'
import type { ProposalColor } from '../api/types.ts'
import { maxProposalColors, presetColors } from '../lib/proposals.ts'
import { lazyPage } from '../lib/lazyPage.ts'
import { useUndoableRemoval } from '../lib/useUndoableRemoval.ts'
import UndoNotice from './UndoNotice.tsx'
import { useKeepTyping } from '../lib/unsavedEdits.ts'

const PhotoColorPicker = lazyPage(() => import('./PhotoColorPicker.tsx'))

type Props = {
  sectionName: string
  photos: number[]
  colors: ProposalColor[]
  onChange: (colors: ProposalColor[]) => void
}

const defaultCustomHex = '#b9a58c'

function ProposalColors({ sectionName, photos, colors, onChange }: Props) {
  const [custom, setCustom] = useState<ProposalColor>({ name: '', hex: defaultCustomHex })
  const [sampling, setSampling] = useState(false)
  const removal = useUndoableRemoval(colors, onChange)
  const full = colors.length >= maxProposalColors
  const unused = presetColors.filter((preset) => !colors.some((color) => color.hex === preset.hex && color.name === preset.name))

  function addCustom() {
    onChange([...colors, { ...custom, name: custom.name.trim() }])
    setCustom({ name: '', hex: custom.hex })
  }

  const { form } = useKeepTyping<HTMLDivElement>({
    value: custom.name.trim(),
    what: `配色 ${custom.name.trim()}`,
    save: async () => {
      addCustom()
      return true
    },
  })

  return (
    <div className="stack">
      {colors.length > 0 && (
        <ul className="swatches" aria-label={`${sectionName}配色`}>
          {colors.map((color, index) => (
            <li key={index}>
              <button
                type="button"
                className="swatch swatch--button"
                aria-label={`移除配色 ${color.name || color.hex}`}
                onClick={() => removal.remove(color, color.name || color.hex)}
              >
                <span className="swatch__color" style={{ backgroundColor: color.hex }} />
                <span>{color.name || color.hex}</span>
                <span aria-hidden="true">×</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {!full && <UndoNotice removal={removal} />}
      {full ? (
        <p className="hint">一個區塊最多 {maxProposalColors} 個配色</p>
      ) : (
        <details className="help-fold">
          <summary>加配色</summary>
          <div className="stack">
            {photos.length > 0 && (
              <button type="button" className="button button--secondary button--block" onClick={() => setSampling(true)}>
                從照片吸色
              </button>
            )}
            <div className="chip-row">
              {unused.map((preset) => (
                <button key={preset.hex} type="button" className="chip-link" onClick={() => onChange([...colors, preset])}>
                  <span className="swatch__color swatch__color--small" style={{ backgroundColor: preset.hex }} />
                  {preset.name}
                </button>
              ))}
            </div>
            <div ref={form} className="proposal-custom-color">
              <input type="color" aria-label="自訂顏色" value={custom.hex} onChange={(e) => setCustom({ ...custom, hex: e.target.value })} />
              <input className="input" aria-label="自訂顏色名稱" placeholder="色名或色號（選填）" maxLength={60} value={custom.name} onChange={(e) => setCustom({ ...custom, name: e.target.value })} />
              <button type="button" className="button button--secondary button--small" onClick={addCustom}>
                加入
              </button>
            </div>
          </div>
        </details>
      )}
      {sampling && (
        <Suspense>
          <PhotoColorPicker photos={photos} colors={colors} room={maxProposalColors - colors.length} onAdd={(picked) => onChange([...colors, ...picked])} onClose={() => setSampling(false)} />
        </Suspense>
      )}
    </div>
  )
}

export default ProposalColors
