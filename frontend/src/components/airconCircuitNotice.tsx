import { Link } from 'react-router'
import type { OutletInput } from '../api/types.ts'
import { circuitGapText, type CircuitGap, missingCircuits } from '../lib/airconCircuits.ts'
import type { SheetNotice } from '../lib/sheetNotices.ts'

type Other = { name: string; to: string }

export function circuitNotice(gaps: CircuitGap[], other: Other, addOutlets: (outlets: OutletInput[]) => void, nothingListed = false): SheetNotice[] {
  if (gaps.length === 0) {
    return []
  }
  const missing = missingCircuits(gaps)
  const content = (
    <>
      <ul>
        {gaps.map((gap) => (
          <li key={gap.space}>{circuitGapText(gap)}</li>
        ))}
      </ul>
      {missing.length > 0 && <p className="hint">補進去以後，開關插座表要再傳給業主確認一次。</p>}
      <Link className="button button--secondary button--small" to={other.to}>
        看{other.name}
      </Link>
    </>
  )
  return [
    {
      id: 'circuits',
      kind: 'gap',
      quiet: true,
      title: nothingListed ? `冷氣要 ${gaps.reduce((sum, { needed }) => sum + needed, 0)} 迴專用迴路，還沒列進來` : `${gaps.length} 個空間的冷氣專用迴路，兩張表寫的不一樣`,
      details: { label: nothingListed ? '哪幾間' : '哪裡不一樣', content },
      action:
        missing.length > 0
          ? () => (
              <button type="button" className="button button--secondary button--small" onClick={() => addOutlets(missing)}>
                補進開關插座表
              </button>
            )
          : undefined,
    },
  ]
}
