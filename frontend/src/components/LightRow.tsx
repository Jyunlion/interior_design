import type { Light, LightInput } from '../api/types.ts'
import { amountText, blankLight, isRequestedLight, lengthMissing, lightDetails, lightListed, lightTitle, wattsText, withKind } from '../lib/lights.ts'
import { ownSpecs, type Spec, specsText } from '../lib/sharedSpecs.ts'
import type { RowEditors } from '../lib/useRowEditors.ts'
import LightFields from './LightFields.tsx'
import ListItemPanel from './ListItemPanel.tsx'
import { KelvinSwatch, LightSymbol, SymbolLine } from './share/EquipmentSymbols.tsx'
import SheetRow from './sheet/SheetRow.tsx'

type Props = {
  light: Light
  others: Light[]
  spaces: string[]
  confirmed: boolean
  shared: Spec[]
  rows: RowEditors
  onSave: (input: LightInput) => Promise<boolean>
  onRemove: () => Promise<boolean>
}

function startingDraft(light: Light): LightInput {
  const usual = blankLight(light.space)
  return isRequestedLight(light) ? withKind({ ...light, kind: usual.kind, watts: usual.watts, kelvin: light.kelvin ?? usual.kelvin }, usual.kind) : light
}

function LightRow({ light, others, spaces, confirmed, shared, rows, onSave, onRemove }: Props) {
  const requested = isRequestedLight(light)
  const own = requested ? lightDetails(light) : ownSpecs(lightDetails(light), shared)
  return (
    <SheetRow
      id={light.id}
      rows={rows}
      needsReview={light.needsReview}
      editor={
        <ListItemPanel
          start={startingDraft(light)}
          what={lightTitle(startingDraft(light))}
          spaces={spaces}
          confirmed={confirmed}
          undoable={!requested}
          fields={(draft, onChange) => <LightFields value={draft} onChange={onChange} />}
          incomplete={(draft) => !draft.kind.trim()}
          missing="請選種類，或寫下種類名稱"
          problemOf={(draft) => (lightListed(others, draft) ? '這個空間已經有一樣的燈' : '')}
          onDone={() => rows.close(light.id)}
          onSave={onSave}
          onRemove={onRemove}
        />
      }
    >
      <SymbolLine as="span" symbol={<LightSymbol kind={light.kind} />}>
        <span className="sheet-row__line">
          <span className="sheet-row__what">
            <span className="sheet-row__title">{requested ? light.purpose : light.kind}</span>
            {!requested && light.purpose && <> {light.purpose}</>}
          </span>{' '}
          {!requested && <strong className={`light-amount${lengthMissing(light) ? ' text-warning' : ''}`}>{amountText(light)}</strong>}
        </span>
        {!requested && (
          <span className={`sheet-row__note${light.watts === null || light.kelvin === null ? ' text-warning' : ''}`}>
            {wattsText(light) || '瓦數未定'}・{light.kelvin === null ? '色溫未定' : <KelvinSwatch kelvin={light.kelvin} />}
            {own.length > 0 && `・${specsText(own)}`}
          </span>
        )}
        {requested && own.length > 0 && <span className="sheet-row__note">{specsText(own)}</span>}
        {light.clientNote && <span className="sheet-row__note">業主備註：{light.clientNote}</span>}
        {light.addedByClient && <span className="sheet-row__note">{requested ? '業主想加的，點開填種類和瓦數' : '業主補充的'}</span>}
      </SymbolLine>
    </SheetRow>
  )
}

export default LightRow
