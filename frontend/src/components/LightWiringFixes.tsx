import { useState } from 'react'
import { casePageApi } from '../api/casePage.ts'
import { outletsApi } from '../api/clientLists.ts'
import type { LightList, OutletInput } from '../api/types.ts'
import { feedChanges, feedKind, type WiringGap } from '../lib/lightWiring.ts'
import type { RunChange } from './ClientListPage.tsx'
import '../styles/lights.css'

async function fixOutlets(caseId: number, { space, fix }: WiringGap): Promise<void> {
  const added: OutletInput[] = []
  if (fix?.outlets) {
    const { outlets } = await outletsApi.list(caseId)
    const changes = feedChanges(outlets, space, fix.outlets)
    for (const row of changes) {
      await (row.quantity > 0 ? outletsApi.update(row.id, row) : outletsApi.remove(row.id))
    }
    if (changes.length === 0) {
      added.push({ space: space.name, kind: feedKind, quantity: fix.outlets, heightCm: null, purpose: '天花', note: '' })
    }
  }
  if (fix?.switch) {
    added.push({ space: space.name, kind: '單切開關', quantity: 1, heightCm: 120, purpose: '主燈', note: '' })
  }
  if (added.length > 0) {
    await outletsApi.add(caseId, added)
  }
}

function LightWiringFixes({ caseId, gaps, run }: { caseId: number; gaps: WiringGap[]; run: RunChange<LightList> }) {
  const [busy, setBusy] = useState(false)

  async function fix(gap: WiringGap) {
    setBusy(true)
    await run(async () => {
      await fixOutlets(caseId, gap)
      return casePageApi.listLights(caseId)
    })
    setBusy(false)
  }

  return (
    <ul className="wiring-gaps">
      {gaps.map((gap) => (
        <li key={gap.space.name}>
          <span>
            {gap.space.name}：{gap.text}
          </span>
          {gap.fix && (
            <button type="button" className="button button--secondary button--small" aria-label={`${gap.space.name}：${gap.fix.label}`} disabled={busy} onClick={() => void fix(gap)}>
              {gap.fix.label}
            </button>
          )}
        </li>
      ))}
    </ul>
  )
}

export default LightWiringFixes
