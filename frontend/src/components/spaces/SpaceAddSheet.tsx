import { useRef, useState } from 'react'
import { Link } from 'react-router'
import type { SpaceSheet } from '../../api/types.ts'
import { measuredArea } from '../../lib/brightness.ts'
import { doorwaysIn } from '../../lib/doors.ts'
import { addPath } from '../../lib/spacePaths.ts'
import type { SpacePart } from '../../lib/spaceSheet.ts'
import { useGuardedClose } from '../../lib/unsavedEdits.ts'
import { useDialogKeys } from '../../lib/useDialogKeys.ts'
import CabinetComposer from '../CabinetComposer.tsx'
import DoorComposer from '../DoorComposer.tsx'
import AirconComposer from '../AirconComposer.tsx'
import ErrorText from '../ErrorText.tsx'
import LightComposer from '../LightComposer.tsx'
import NeedComposer from '../NeedComposer.tsx'
import OutletComposer from '../OutletComposer.tsx'
import { partLabels } from './partLabels.ts'
import { needsApi, outletsApi, cabinetsApi, lightsApi, doorsApi, airconsApi } from '../../api/clientLists.ts'
import { errorMessage } from '../../api/request.ts'

type Props = { caseId: number; sheet: SpaceSheet; start: SpacePart | null; onAdded: () => void; onClose: () => void }

type Listed = Exclude<SpacePart, 'material' | 'photo'>

const isListed = (part: SpacePart | null): part is Listed => part === 'need' || part === 'cabinet' || part === 'outlet' || part === 'light' || part === 'door' || part === 'aircon'

function SpaceAddSheet({ caseId, sheet, start, onAdded, onClose }: Props) {
  const area = useRef<HTMLDivElement>(null)
  const [part, setPart] = useState<Listed | null>(isListed(start) ? start : null)
  const [error, setError] = useState('')
  const close = useGuardedClose(area, onClose)
  const show = useGuardedClose(area, (next: Listed) => {
    setPart(next)
    setError('')
  })
  const closeButton = useDialogKeys<HTMLButtonElement>({ Escape: close })
  const title = `加到${sheet.name}`

  async function add(request: Promise<unknown>): Promise<boolean> {
    try {
      await request
      setError('')
      onAdded()
      return true
    } catch (failure) {
      setError(errorMessage(failure))
      return false
    }
  }

  const composer = { spaces: [sheet.name], space: sheet.name }
  return (
    <>
      <button type="button" className="sheet-backdrop" aria-label={`關閉${title}`} tabIndex={-1} onClick={close} />
      <div ref={area} className={`sheet space-add${part ? '' : ' sheet--short'}`} role="dialog" aria-modal="true" aria-label={title}>
        <div className="sheet__header sheet__header--title">
          <h2 className="sheet__title">{title}</h2>
          <button ref={closeButton} type="button" className="button button--secondary" onClick={close}>
            {part ? '完成' : '關閉'}
          </button>
        </div>
        <div className="chip-row" role="group" aria-label="加什麼">
          {(['need', 'cabinet', 'outlet', 'light', 'door', 'aircon'] as const).map((listed) => (
            <button key={listed} type="button" className={`chip-link${part === listed ? ' chip-link--active' : ''}`} aria-pressed={part === listed} onClick={() => part !== listed && show(listed)}>
              {partLabels[listed]}
            </button>
          ))}
          <Link className="chip-link" to={addPath(caseId, sheet.name, 'material')}>
            {partLabels.material}
          </Link>
          <Link className="chip-link" to={addPath(caseId, sheet.name, 'photo')}>
            {partLabels.photo}
          </Link>
        </div>
        <ErrorText message={error} />
        {part === 'need' && <NeedComposer {...composer} needs={sheet.needs} onAdd={(needs) => add(needsApi.add(caseId, needs))} />}
        {part === 'cabinet' && <CabinetComposer {...composer} cabinets={sheet.cabinets} onAdd={(cabinets) => add(cabinetsApi.add(caseId, cabinets))} />}
        {part === 'outlet' && <OutletComposer {...composer} outlets={sheet.outlets} onAdd={(outlets) => add(outletsApi.add(caseId, outlets))} />}
        {part === 'light' && <LightComposer {...composer} lights={sheet.lights} areaOf={() => measuredArea(sheet.rooms)} onAdd={(lights) => add(lightsApi.add(caseId, lights))} />}
        {part === 'door' && <DoorComposer {...composer} doors={sheet.doors} doorways={doorwaysIn(sheet.rooms.map((room) => ({ ...room, name: sheet.name })))} onAdd={(doors) => add(doorsApi.add(caseId, doors))} />}
        {part === 'aircon' && <AirconComposer {...composer} aircons={sheet.aircons} areas={sheet.rooms.map((room) => ({ space: sheet.name, areaCm2: room.lengthCm * room.widthCm, heightCm: room.heightCm }))} onAdd={(aircons) => add(airconsApi.add(caseId, aircons))} />}
      </div>
    </>
  )
}

export default SpaceAddSheet
