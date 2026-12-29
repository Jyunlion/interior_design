import type { Door, DoorInput, Doorway } from '../api/types.ts'
import { blankDoor, doorListed, doorTitle, measuredSize, movedTo } from '../lib/doors.ts'
import DoorFields from './DoorFields.tsx'
import SpecComposer from './SpecComposer.tsx'

type Props = { doors: Door[]; doorways: Doorway[]; spaces: string[]; space?: string; onAdd: (doors: DoorInput[]) => Promise<boolean> }

function DoorComposer({ doors, doorways, spaces, space, onAdd }: Props) {
  return (
    <SpecComposer<DoorInput>
      name="加室內門"
      formName="加一樘"
      thing="門"
      kindMissing="請選門種，或寫下門種名稱"
      taken="這個空間已經有一樣的門，請點清單裡那一項改樘數"
      spaces={spaces}
      space={space}
      listed={doors}
      blank={(inSpace, kind, listed) => ({ ...blankDoor(inSpace, kind, listed), ...measuredSize(doorways, inSpace, listed) })}
      moved={(draft, chosen) => movedTo(draft, chosen, doorways, doors)}
      isListed={(door) => doorListed(doors, door)}
      addedText={(door) => `${doorTitle(door)} ${door.quantity} 樘`}
      fields={(draft, onChange) => <DoorFields folded key={doors.length} value={draft} doorways={doorways} listed={doors} onChange={onChange} />}
      onAdd={onAdd}
    />
  )
}

export default DoorComposer
