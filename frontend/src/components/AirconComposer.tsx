import type { Aircon, AirconArea, AirconInput } from '../api/types.ts'
import { airconListed, airconTitle, blankAircon, movedAircon } from '../lib/aircons.ts'
import AirconFields from './AirconFields.tsx'
import SpecComposer from './SpecComposer.tsx'

type Props = { aircons: Aircon[]; areas: AirconArea[]; spaces: string[]; space?: string; onAdd: (aircons: AirconInput[]) => Promise<boolean> }

function AirconComposer({ aircons, areas, spaces, space, onAdd }: Props) {
  return (
    <SpecComposer<AirconInput>
      name="加冷氣"
      formName="加一台"
      thing="冷氣"
      kindMissing="請選室內機種類，或寫下名稱"
      taken="這個空間的同一個位置已經有一台，請換個位置，或點清單裡那一項改"
      spaces={spaces}
      space={space}
      listed={aircons}
      blank={(inSpace, _, listed) => blankAircon(inSpace, listed)}
      moved={(draft, chosen) => movedAircon(draft, chosen, aircons)}
      isListed={(aircon) => airconListed(aircons, aircon)}
      addedText={(aircon) => `${airconTitle(aircon)} ${aircon.quantity} 台`}
      fields={(draft, onChange) => <AirconFields folded key={aircons.length} value={draft} areas={areas} onChange={onChange} />}
      onAdd={onAdd}
    />
  )
}

export default AirconComposer
